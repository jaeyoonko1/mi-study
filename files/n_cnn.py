# requires: torch
"""가로 흠집을 찾는 작은 CNN을 처음부터 학습하거나 합성 방향 분류기에서 옮겨 옵니다."""

from copy import deepcopy
from math import ceil
import os

os.environ["CUBLAS_WORKSPACE_CONFIG"] = ":4096:8"
import torch
from torch import nn
from torch.nn import functional as F


METHOD = "처음"  # 과제 후보 프리셋은 처음, 고정, 미세조정
SEEDS = range(100, 112)  # 같은 시드 안에서 세 학습법을 비교한다.
TRAIN = 16  # 목표 과제 학습 웨이퍼 수 (짝수)
TARGET = 0.90  # 검증 Capture 하한, 0 초과 1 이하
STEPS = 24  # 목표 과제 전체 배치 갱신 횟수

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


def wafers(n: int, source: bool = False) -> tuple[torch.Tensor, torch.Tensor]:
    # 웨이퍼 한 장당 정렬된 후보 한 곳. 호출마다 새 원본을 만든다.
    label = torch.arange(n) % 2
    y, x = torch.meshgrid(torch.arange(12), torch.arange(12), indexing="ij")
    dx = (x - torch.randint(4, 8, (n, 1, 1))).abs()
    dy = (y - torch.randint(4, 8, (n, 1, 1))).abs()
    half = 4 if source else 3
    horizontal = (dx <= half) & (dy == 0)
    vertical = (dy <= half) & (dx == 0)
    # 원 과제는 긴 표식의 방향, 목표 과제는 세로 배선 위 가로 흠집의 유무다.
    mark = torch.where(label[:, None, None].bool(), horizontal, vertical)
    if not source:
        mark = vertical | (horizontal & label[:, None, None].bool())
    strength = (1.6 if source else 0.65) + torch.rand(n, 1, 1) * 1.5
    image = mark * strength + torch.randn(n, 12, 12) * 0.85
    return image[:, None].to(device), label.float().to(device)


def network() -> nn.Sequential:
    features = nn.Sequential(nn.Conv2d(1, 6, 3, padding=1), nn.ReLU(),
                             nn.MaxPool2d(2), nn.Conv2d(6, 8, 3, padding=1), nn.ReLU())
    return nn.Sequential(features, nn.AdaptiveAvgPool2d(1), nn.Flatten(), nn.Linear(8, 1))


def fit(model: nn.Sequential, data: tuple, steps: int, rate: float) -> None:
    x, y = data
    opt = torch.optim.Adam([{"params": model[0].parameters(), "lr": rate},
                            {"params": model[-1].parameters(), "lr": 0.04}])
    for _ in range(steps):
        opt.zero_grad()
        F.binary_cross_entropy_with_logits(model(x).flatten(), y).backward()
        opt.step()


def trial(seed: int) -> list[tuple]:
    torch.manual_seed(seed)
    source = wafers(96, True)
    vx, vy = wafers(160)
    initial = network().to(device)
    train = wafers(TRAIN)
    # 공개 사전학습 가중치를 쓰지 않는다. 세 분류 헤드는 같은 초기값이다.
    pretrained = deepcopy(initial)
    fit(pretrained, source, 32, 0.02)
    fixed, tuned = deepcopy(initial), deepcopy(initial)
    fixed[0] = deepcopy(pretrained[0]).requires_grad_(False)
    tuned[0] = deepcopy(pretrained[0])
    models = (initial, fixed, tuned)
    decisions = []
    for model, rate in zip(models, (0.02, 0.0, 0.005)):
        fit(model, train, STEPS, rate)
        with torch.no_grad():
            score = model(vx).flatten()
            cut = score[vy == 1].sort(descending=True).values[ceil(TARGET * 80) - 1]
            decisions.append((cut, int((score[vy == 0] >= cut).sum())))
    # 모든 판정선을 고정한 뒤 같은 독립 시험 웨이퍼를 한 번씩 판정한다.
    torch.manual_seed(seed + 1000)
    tx, ty = wafers(240)
    rows = []
    with torch.no_grad():
        for model, (cut, fp_val) in zip(models, decisions):
            pred = model(tx).flatten() >= cut
            fp, tp = (int(pred[ty == k].sum()) for k in (0, 1))
            rows.append((fp_val, fp, tp))
    return rows


print(f"장치 {device} · 합성 데이터 · 학습 {TRAIN}장 · 검증 Capture 목표 {TARGET:.0%}")
names = ("처음", "고정", "미세조정")
runs = [trial(seed) for seed in SEEDS]
print("시드 · 처음 | 고정 | 미세조정 · 각 열은 검증 FP/80장, 시험 FP와 TP 각 /120장")
for seed, run in zip(SEEDS, runs):
    print(seed, "·", " | ".join(f"{val} {fp} {tp}" for val, fp, tp in run))

print(f"{len(runs)}개 시드 평균 [최소~최대] · 혼동 행렬은 합계 (TN, FP, FN, TP)장")
total = 120 * len(runs)
for i, (name, rows) in enumerate(zip(names, zip(*runs))):
    val, fp, tp = zip(*rows)
    print(name, "검증 과검률", summary(val, 80))
    print("시험 Capture", summary(tp, 120), "과검률", summary(fp, 120))
    print("혼동 행렬", (total-sum(fp), sum(fp), total-sum(tp), sum(tp)))
    if name == METHOD:
        ok = TARGET >= 0.90 and sum(val)/(80*len(val)) <= 0.60
        print("검증 과제", name, "달성" if ok else "미달")
    if i:
        # 같은 시험 정상 120장의 과검 수를 먼저 뺀다. 동점은 승리로 세지 않는다.
        delta = [run[0][1] - run[i][1] for run in runs]
        mean = 100 * sum(delta) / total
        wins = sum(d > 0 for d in delta)
        print(f"시험 과검률 처음−{name} {mean:+.1f}%p "
              f"[{100*min(delta)/120:+.1f}~{100*max(delta)/120:+.1f}]%p "
              f"· {name} 승리 {wins}/{len(runs)} · 동점 {delta.count(0)}")

# 이전 강의의 세 시드도 다시 학습한다. 위 비교와 과제 판정에는 섞지 않는다.
previous = (7, 23, 41)
old_runs = [trial(seed) for seed in previous]
print("이전 시드", *previous, "· 별도 재현 · 시험 과검률")
for i, name in enumerate(names):
    print(name, summary([run[i][1] for run in old_runs], 120))
