# requires: torch
"""정상 배선만 학습하고 같은 과검 예산에서 특징 차이와 복원 오차를 비교합니다."""

from math import comb
import os

os.environ["CUBLAS_WORKSPACE_CONFIG"] = ":4096:8"
import torch
from torch import nn
from torch.nn import functional as F


SEED = 100  # 원본과 학생 초기화
WIDTH = 1  # 검증할 선형 오토인코더 병목 차원, 1 / 8 / 48
BUDGET = 10  # 정상 검증 과검 허용률(%), 1 / 5 / 10

torch.set_num_threads(1)
torch.use_deterministic_algorithms(True)
torch.backends.cudnn.benchmark = False
device = "cuda" if torch.cuda.is_available() else "cpu"
if device == "cuda":
    total = torch.cuda.get_device_properties(0).total_memory
    torch.cuda.set_per_process_memory_fraction(min(1.0, 768 * 2**20 / total))


def wafers(n: int, defect: bool = False) -> tuple:
    # 원본 하나에 세로 에지 하나. 열을 따라 함께 흔들리는 밝기도 있다.
    col = torch.arange(8)
    edge = torch.randint(2, 7, (n, 1, 1))
    x = (col >= edge).float() * (0.8 + torch.rand(n, 1, 1) * 0.4)
    x += 0.08 * torch.randn(n, 1, 8)
    x = x + 0.07 * torch.randn(n, 8, 8)
    change = torch.zeros_like(x)
    if defect:
        # 이웃한 세 행의 한 열이 어두워진다.
        row = torch.randint(0, 6, (n, 1)) + torch.arange(3)
        change[torch.arange(n)[:, None], row, torch.randint(0, 8, (n, 1))] -= 0.12 + 0.5 * torch.rand(n, 1)
        x += change
    near = ((col == edge) | (col == edge-1)).expand_as(x)
    return x.flatten(1).to(device), near.flatten(1).to(device), change.flatten(1).to(device)


def teacher(x: torch.Tensor) -> torch.Tensor:
    # 고정 교사는 같은 열의 평균을 뺀 국소 변화와 열 평균을 함께 본다.
    mean = x.reshape(-1, 8, 8).mean(1, keepdim=True)
    return x - 0.8 * mean.expand(-1, 8, -1).flatten(1)


def fit(x: torch.Tensor) -> tuple:
    student = nn.Sequential(nn.Linear(64, 12), nn.ReLU(), nn.Linear(12, 64)).to(device)
    opt = torch.optim.Adam(student.parameters(), lr=0.025)
    target = teacher(x)
    for _ in range(90):
        loss = F.mse_loss(student(x), target)
        opt.zero_grad()
        loss.backward()
        opt.step()
    # 선형 오토인코더의 최소제곱 해. 같은 기저의 앞 d축만 남긴다.
    mean = x.mean(0)
    _, _, axes = torch.linalg.svd((x - mean).cpu().double(), full_matrices=False)
    return student.eval(), mean, axes.float().to(device)


@torch.no_grad()
def errors(model: tuple, x: torch.Tensor) -> dict:
    student, mean, axes = model
    result = {"학생": (student(x) - teacher(x)).abs()}
    for d in (1, 8, 48):
        code = (x - mean) @ axes[:d].T
        restored = mean + code @ axes[:d]
        result[f"복원{d}"] = (x - restored).abs()
    return result


def rate(k: int, n: int) -> str:
    # 양측 95% Clopper–Pearson. 이항확률의 유한 합을 이분법으로 역산한다.
    def lower(hits):
        if hits == 0:
            return 0.0
        terms = [(j, comb(n, j)) for j in range(hits, n+1)]
        lo, hi = 0.0, 1.0
        for _ in range(50):
            p = (lo + hi) / 2
            if sum(c * p**j * (1-p)**(n-j) for j, c in terms) < 0.025:
                lo = p
            else:
                hi = p
        return (lo + hi) / 2

    return f"{k}/{n} {k/n:.1%} [{lower(k):.1%}~{1-lower(n-k):.1%}]"


def main(seed: int) -> None:
    torch.manual_seed(seed)
    model = fit(wafers(256)[0])
    val, near, _ = wafers(200)
    cuts = {}
    print(f"장치 {device} · 합성 데이터 · 시드 {seed} · 학습 정상 256장")
    print(f"검증 정상 200장 · 목표 {BUDGET}% · 판정선 과검 수 에지/나머지 평균 절대오차")
    for name, error in errors(model, val).items():
        score = error.amax(1)
        cut = score.sort().values[199 - 2 * BUDGET]
        cuts[name] = cut
        fp = int((score > cut).sum())
        edge, flat = error[near].mean().item(), error[~near].mean().item()
        print(f"검증 {name} {cut:.3f} {fp}장 {edge:.3f} {flat:.3f}")
        if name == f"복원{WIDTH}":
            ok = WIDTH <= 12 and edge <= 0.09 and fp == 10
            print("검증 과제", "달성" if ok else "미달")
    torch.manual_seed(seed + 1000)
    normal = errors(model, wafers(240)[0])
    test, _, change = wafers(240, True)
    bad = errors(model, test)
    # 선형 복원에서 입력 변화 중 출력에도 남은 에너지 비율을 직접 계산한다.
    for d in (1, 8, 48):
        code = change @ model[2][:d].T
        share = code.square().sum(1) / change.square().sum(1)
        print(f"복원{d} 결함 에너지 보존 {share.mean():.1%}")
    print("시험 과검률과 Capture [95% 구간] · 결함 영상 최대 오차의 평균")
    for name, cut in cuts.items():
        fp = int((normal[name].amax(1) > cut).sum())
        peak = bad[name].amax(1)
        tp = int((peak > cut).sum())
        print(f"{name} {rate(fp, 240)} {rate(tp, 240)} · {peak.mean():.3f}")


if __name__ == "__main__":
    main(SEED)
