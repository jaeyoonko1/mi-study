# requires: torch
"""같은 검증 Capture에서 세 검사법을 고정하고, 새 결함과 정상 웨이퍼를 짝지어 비교합니다."""

from functools import cache
from itertools import combinations
from math import ceil, comb
import os

os.environ["CUBLAS_WORKSPACE_CONFIG"] = ":4096:8"
import torch
from torch import nn
from torch.nn import functional as F


METHOD = "룰"  # 검증 과제 후보 프리셋은 룰, CNN, 이상
HOLD = ()  # 선택한 방법에서 검증 과검률 10%를 넘긴 시드 번호들
SEEDS = range(100, 112)  # 웨이퍼와 CNN 초기화 시드
TARGET = 0.95  # 기존 결함 검증 Capture 하한, 0 초과 1 이하
PANEL = 10  # 후보를 고를 때 한 번에 검토할 정상 검증 웨이퍼 수
STEPS = 32  # CNN 전체 배치 갱신 횟수

torch.set_num_threads(1)
torch.use_deterministic_algorithms(True)
torch.backends.cudnn.benchmark = False
device = "cuda" if torch.cuda.is_available() else "cpu"
if device == "cuda":
    total = torch.cuda.get_device_properties(0).total_memory
    torch.cuda.set_per_process_memory_fraction(min(1.0, 768 * 2**20 / total))


def summary(counts: list[int] | tuple[int, ...], n: int) -> str:
    mean = sum(counts) / (n * len(counts))
    return f"{mean:.1%} [{min(counts)/n:.1%}~{max(counts)/n:.1%}]"


names = ("룰", "CNN", "이상")
groups = ("과검률", "기존 Capture", "신규 Capture")


def wafers(n: int, kind: str) -> torch.Tensor:
    # 정렬된 무잡음 기준 패턴을 뺀 차영상. 웨이퍼마다 독립 후보 하나다.
    y, x = torch.meshgrid(torch.arange(10), torch.arange(10), indexing="ij")
    dx = x - torch.randint(3, 7, (n, 1, 1))
    dy = y - torch.randint(3, 7, (n, 1, 1))
    image = torch.randn(n, 10, 10) * 0.75 + 0.15 * torch.randn(n, 1, 1)
    if kind == "기존":
        image += ((dx.abs() <= 3) & (dy == 0)) * (1.2 + 1.7 * torch.rand(n, 1, 1))
    elif kind == "신규":
        image -= ((dx.abs() <= 1) & (dy.abs() <= 1)) * (0.9 + 1.6 * torch.rand(n, 1, 1))
    return image[:, None]


@cache
def interval(hits: int, n: int) -> tuple[float, float]:
    # Clopper–Pearson 양측 95%. 이항 꼬리의 유한 합을 이분법으로 뒤집는다.
    def lower(k: int) -> float:
        if k == 0:
            return 0.0
        lo, hi = 0.0, 1.0
        terms = [(j, comb(n, j)) for j in range(k, n+1)]
        for _ in range(50):
            p = (lo + hi) / 2
            if sum(c * p**j * (1-p)**(n-j) for j, c in terms) < 0.025:
                lo = p
            else:
                hi = p
        return (lo + hi) / 2

    return lower(hits), 1-lower(n-hits)


def paired(a: torch.Tensor, b: torch.Tensor) -> str:
    left, right = int((a & ~b).sum()), int((~a & b).sum())
    n = left + right
    tail = sum(comb(n, i) for i in range(min(left, right)+1))
    p = min(1, 2 * tail / 2**n)
    return f"{left}/{right} p={p:.4g}"


def trial(seed: int) -> tuple:
    torch.manual_seed(seed)
    normal, known = wafers(80, "정상"), wafers(80, "기존")
    train = torch.cat((normal, known)).to(device)
    label = torch.arange(160, device=device) >= 80
    net = nn.Sequential(nn.Conv2d(1, 8, 3, padding=1), nn.ReLU(),
                        nn.Conv2d(8, 4, 3, padding=1), nn.ReLU(),
                        nn.MaxPool2d(10), nn.Flatten(), nn.Linear(4, 1)).to(device)
    opt = torch.optim.Adam(net.parameters(), lr=0.025)
    for _ in range(STEPS):
        opt.zero_grad()
        F.binary_cross_entropy_with_logits(net(train).flatten(), label.float()).backward()
        opt.step()
    sd, mean = torch.std_mean(F.avg_pool2d(normal, 2), dim=0)

    @torch.no_grad()
    def score(data: torch.Tensor) -> torch.Tensor:
        rule = data.abs().flatten(1).amax(1)
        cnn = net(data.to(device)).flatten().cpu()
        anomaly = ((F.avg_pool2d(data, 2) - mean) / sd).abs().flatten(1).amax(1)
        return torch.stack((rule, cnn, anomaly))

    pos = score(wafers(80, "기존"))
    cut = pos.sort(descending=True).values[:, ceil(TARGET*80)-1, None]
    val = score(wafers(120, "정상")) >= cut
    # 시험을 열기 전에 방법별로 검증 과검 수를 기록한다.
    val_fp = val.sum(1).tolist()
    # 같은 판정선으로 독립 검증 묶음마다 1등을 고르고 새 정상 묶음에서 재평가한다.
    pick, audit = (score(wafers(64*PANEL, "정상")) >= cut for _ in range(2))
    panels = pick.reshape(3, 64, PANEL).sum(2)
    checks = audit.reshape(3, 64, PANEL).sum(2)
    # 두 묶음의 역할도 바꿔 표본 난이도 차이를 상쇄한다.
    a, b = panels.argmin(0), checks.argmin(0)
    idx = torch.arange(64)
    bias = (int((panels[a, idx] + checks[b, idx]).sum()),
            int((checks[a, idx] + panels[b, idx]).sum()))

    # 정상, 기존 밝은 선, 본 적 없는 어두운 얼룩을 각 120장씩 한 번에 판정한다.
    torch.manual_seed(seed + 1000)
    test = torch.cat([wafers(120, kind) for kind in ("정상", "기존", "신규")])
    pred = (score(test) >= cut).reshape(3, 3, 120)
    return val_fp, pred, bias


print(f"장치 {device} · 합성 데이터 · 검증 Capture 목표 {TARGET:.1%} · 최소 {ceil(TARGET*80)}/80장")
validation, results, bias = zip(*(trial(s) for s in SEEDS))
print("검증 정상 120장 중 과검 수 · 룰 CNN 이상 · 1등은 과검 최소")
for seed, row in zip(SEEDS, validation):
    print(seed, *row, "· 1등", names[row.index(min(row))])

print(f"{len(SEEDS)}개 시드 평균 [최소~최대] · 한도 초과도 포함")
for i, name in enumerate(names):
    val = [row[i] for row in validation]
    over = tuple(seed for seed, fp in zip(SEEDS, val) if fp > 12)
    print(name, "검증 과검률", summary(val, 120))
    print("검증 10% 초과", over)
    if name == METHOD:
        ok = TARGET >= 0.95 and sum(val) <= 12*len(val) and sorted(HOLD) == sorted(over)
        print("검증 과제", name, "달성" if ok else "미달")
    for j, group in enumerate(groups):
        print("시험", group, summary([int(r[i, j].sum()) for r in results], 120))

# 실패 여부는 검증에서만 판정한다. 아래 시험 수치는 원인을 단정할 근거가 아니다.
for seed, row, pred in zip(SEEDS, validation, results):
    if row[1] > 12:
        fp, known, novel = pred[1].sum(1).tolist()
        print(f"CNN 검증 한도 초과 · 시드 {seed} · 검증 과검률 {row[1]/120:.1%} "
              f"· 시험 과검률 {fp/120:.1%} · 기존 Capture {known/120:.1%} · 신규 Capture {novel/120:.1%}")

chosen, unseen = zip(*bias)
print(f"정상 {PANEL}장씩 64쌍 · 1등 과검률 · 선택", summary(chosen, 128*PANEL),
      "재평가", summary(unseen, 128*PANEL))
print("열 순서", *groups, "· 맥니마 양측 정확검정은 앞만/뒤만 검출")
for seed, pred in zip(SEEDS, results):
    print(f"시드 {seed} · 검출 수/120장 [95% 구간]")
    for name, counts in zip(names, pred.sum(2).tolist()):
        parts = []
        for k in counts:
            lo, hi = interval(k, 120)
            parts.append(f"{k} [{lo:.1%}~{hi:.1%}]")
        print(name, " | ".join(parts))
    for i, j in combinations(range(3), 2):
        print(names[i], "대", names[j], " | ".join(paired(a, b) for a, b in zip(pred[i], pred[j])))
