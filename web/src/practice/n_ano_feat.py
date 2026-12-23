# requires: torch
"""합성 무늬로 CNN을 학습하고, 정상 패치만으로 두 거리의 과검 예산을 맞춥니다."""

from math import ceil
import os

os.environ["CUBLAS_WORKSPACE_CONFIG"] = ":4096:8"
import torch
from torch import nn
from torch.nn import functional as F


SEEDS = (7, 23, 41)  # 합성 원본과 CNN 초기화
NORMAL = 12  # 정상 학습 웨이퍼 수, 2 이상
RIDGE = 0.05  # 공분산 대각선에 더할 양수
KEEP = 0.5  # 저장할 패치 비율, 0 초과 1 이하
ALPHA = 0.05  # 정상 검증 과검률 목표, 0 이상 1 미만
SWAP = 0.0  # 시험에서만 가로·세로 패치 위치가 바뀔 확률

torch.set_num_threads(1)
torch.use_deterministic_algorithms(True)
torch.backends.cudnn.benchmark = False
device = "cuda" if torch.cuda.is_available() else "cpu"
if device == "cuda":
    total = torch.cuda.get_device_properties(0).total_memory
    torch.cuda.set_per_process_memory_fraction(min(1.0, 768 * 2**20 / total))


def summary(values: list[float]) -> str:
    return f"{sum(values)/len(values):.1%} [{min(values):.1%}~{max(values):.1%}]"


def patches(kind: torch.Tensor) -> torch.Tensor:
    y, x = torch.meshgrid(torch.arange(8), torch.arange(8), indexing="ij")
    n = kind.numel()
    dx = x - torch.randint(3, 5, (n, 1, 1))
    dy = y - torch.randint(3, 5, (n, 1, 1))
    line = torch.where(kind.reshape(-1, 1, 1) == 0, dy == 0, dx == 0)
    return line * (1.2 + torch.rand(n, 1, 1)) + 0.6 * torch.randn(n, 8, 8)


def encoder() -> nn.Sequential:
    # 96장에 한 패치씩. 공개 사전학습 가중치 없이 별도 방향 과제를 푼다.
    label = torch.arange(96) % 2
    x = patches(label)[:, None].to(device)
    features = nn.Sequential(nn.Conv2d(1, 6, 3, padding=1), nn.ReLU(),
                             nn.MaxPool2d(2), nn.Conv2d(6, 8, 3, padding=1), nn.ReLU(),
                             nn.AvgPool2d(2), nn.Flatten())
    net = nn.Sequential(features, nn.Linear(32, 2)).to(device)
    opt = torch.optim.Adam(net.parameters(), lr=0.015)
    for _ in range(20):
        opt.zero_grad()
        F.cross_entropy(net(x), label.to(device)).backward()
        opt.step()
    return features.eval()


@torch.no_grad()
def wafers(net: nn.Module, n: int, bad: bool = False, swap: float = 0) -> torch.Tensor:
    # 먼저 원본을 만들고 각 원본의 네 위치를 끝까지 함께 유지한다.
    order = (torch.arange(4) + (torch.rand(n, 1) < swap)) % 2
    image = patches(order).reshape(n, 4, 8, 8)
    image += torch.randn(n, 1, 1, 1) * 0.15
    if bad:
        pos = torch.randint(4, (n,))
        image[torch.arange(n), pos, 2:5, 2:5] += 1 + 1.6 * torch.rand(n, 1, 1)
    z = net(image.reshape(-1, 1, 8, 8).to(device))
    return z.cpu().double().reshape(n, 4, 32)


def coreset(bank: torch.Tensor) -> torch.Tensor:
    # 선발된 집합까지의 최단 거리가 가장 긴 패치를 추가한다.
    ids = [0]
    nearest = torch.full((len(bank),), torch.inf, dtype=bank.dtype)
    while len(ids) < ceil(KEEP * len(bank)):
        distance = (bank - bank[ids[-1]]).square().sum(1)
        nearest = torch.minimum(nearest, distance)
        nearest[ids] = -1
        ids.append(int(nearest.argmax()))
    return bank[ids]


def trial(seed: int) -> list:
    torch.manual_seed(seed)
    net = encoder()
    train = wafers(net, NORMAL)
    mean = train.mean(0)
    x = (train - mean).transpose(0, 1)
    cov = x.mT @ x / (NORMAL - 1)
    chol = torch.linalg.cholesky(cov + RIDGE * torch.eye(32, dtype=train.dtype))
    bank = coreset(train.flatten(0, 1))

    def scores(z: torch.Tensor) -> torch.Tensor:
        delta = (z - mean).permute(1, 2, 0)
        white = torch.linalg.solve_triangular(chol, delta, upper=False)
        gaussian = white.norm(dim=1).amax(0)
        nn_dist = torch.cdist(z.flatten(0, 1), bank, compute_mode="donot_use_mm_for_euclid_dist")
        nearest = nn_dist.amin(1).reshape(-1, 4).amax(1)
        return torch.stack((gaussian, nearest))

    torch.manual_seed(seed + 100)
    val = scores(wafers(net, 100))
    cut = val.sort().values[:, ceil(100 * (1-ALPHA)) - 1, None]
    torch.manual_seed(seed + 1000)
    normal = scores(wafers(net, 240, swap=SWAP))
    defect = scores(wafers(net, 120, bad=True, swap=SWAP))
    return [(s > cut).double().mean(1).tolist() for s in (val, normal, defect)]


print(f"장치 {device} · 합성 데이터 · 위치당 정상 {NORMAL}장 · 32차원 · 뱅크 {ceil(4*NORMAL*KEEP)}개")
print("시드", *SEEDS, f"· 과검률 목표 {ALPHA:.1%} · 평균 [최소~최대]")
runs = [trial(seed) for seed in SEEDS]
for i, name in enumerate(("마할라노비스", "최근접")):
    print(name)
    ok = all(run[0][i] == 0.03 for run in runs) and ceil(4*NORMAL*KEEP) <= 12
    print("검증 과제", "달성" if ok else "미달")
    for label, rows in zip(("검증 과검률", "시험 과검률", "시험 Capture"), zip(*runs)):
        print(label, summary([row[i] for row in rows]))
