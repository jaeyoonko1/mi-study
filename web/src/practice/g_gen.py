# requires: torch
"""작은 DDPM으로 단선 패치를 만들고 중복과 배선 위반을 걸러 독립 원본에서 검사합니다."""

import os

os.environ["CUBLAS_WORKSPACE_CONFIG"] = ":4096:8"
import torch
from torch import nn
from torch.nn import functional as F


SEED = 100  # 원본, 학습과 역방향 표집
CHECK_WIRE = False  # 배선 밖이나 끊어진 여러 조각을 제외할지
TAIL = 25  # 중복 경계에 쓸 검증 거리의 하위 비율(%), 1 / 5 / 25
STEPS = 24  # 확산 단계 수, 16 / 24 / 32

torch.set_num_threads(1)
torch.use_deterministic_algorithms(True)
torch.backends.cudnn.benchmark = False
device = "cuda" if torch.cuda.is_available() else "cpu"
if device == "cuda":
    total = torch.cuda.get_device_properties(0).total_memory
    torch.cuda.set_per_process_memory_fraction(min(1.0, 768 * 2**20 / total))


def wafers(n: int, defect: bool) -> torch.Tensor:
    # 한 장에서 4×6 px 차영상 하나. 첫 행은 0번이다.
    x = 0.19 * torch.randn(n, 4, 6)
    if defect:
        row = 1 + torch.randint(2, (n, 1))
        col = torch.randint(5, (n, 1)) + torch.arange(2)
        x[torch.arange(n)[:, None], row, col] += 0.5 + 0.65 * torch.rand(n, 1)
    return x.flatten(1).to(device)


def noise(net, x, a):
    # 깨끗한 영상의 추정값을 거쳐 잡음을 예측한다.
    clean = net(torch.cat((x, a), 1))
    return (x - a.sqrt() * clean) / (1 - a).sqrt()


def generate(train: torch.Tensor) -> tuple:
    beta = torch.linspace(0.02, 0.70, STEPS, device=device)
    alpha = 1 - beta
    keep = alpha.cumprod(0)
    # 각 학습 원본의 마지막 전방 분포와 표준정규분포 사이의 정확한 KL 상한.
    a = keep[-1].double()
    kl = (a * train.double().square().sum(1).max() - 24 * (a + torch.log1p(-a))) / 2
    if kl > 0.002:
        raise ValueError("근사 밖: 마지막 전방 분포의 KL이 0.002 nat를 넘습니다.")
    net = nn.Sequential(nn.Linear(25, 64), nn.SiLU(), nn.Linear(64, 64),
                        nn.SiLU(), nn.Linear(64, 24)).to(device)
    opt = torch.optim.Adam(net.parameters(), lr=0.006)
    for _ in range(260):
        a = keep[torch.randint(STEPS, (len(train), 1), device=device)]
        eps = torch.randn_like(train)
        x = a.sqrt() * train + (1 - a).sqrt() * eps
        loss = F.mse_loss(noise(net, x, a), eps)
        opt.zero_grad()
        loss.backward()
        opt.step()

    with torch.no_grad():
        x = torch.randn(256, 24, device=device)
        for t in reversed(range(STEPS)):
            a = keep[t]
            eps = noise(net, x, a.expand(len(x), 1))
            x = (x - beta[t] * eps / (1 - a).sqrt()) / alpha[t].sqrt()
            if t:
                var = beta[t] * (1 - keep[t-1]) / (1 - a)
                x += var.sqrt() * torch.randn_like(x)
        return x, kl.item()


def nearest(x, bank):
    return torch.cdist(x, bank, compute_mode="donot_use_mm_for_euclid_dist").amin(1) / 24**0.5


def valid(x: torch.Tensor) -> torch.Tensor:
    # 허용한 두 배선 중 한 줄의 연속한 두 화소에서만 큰 감소가 있어야 한다.
    mask = (x > 0.45).reshape(-1, 4, 6)
    line = mask[:, 1:3]
    pair = (line[:, :, :-1] & line[:, :, 1:]).any(dim=(1, 2))
    return pair & (mask.sum((1, 2)) == 2)


def main(seed: int) -> None:
    torch.manual_seed(seed)
    normal, train = wafers(64, False), wafers(64, True)
    val_n, val_d = wafers(200, False), wafers(200, True)
    fake, kl = generate(train)
    dist = nearest(fake, train)
    reference = nearest(val_d, train).sort().values
    legal = valid(fake)
    print(f"장치 {device} · 합성 데이터 · 시드 {seed} · DDPM {STEPS}단계 · 생성 {len(fake)}장")
    outside = (fake.reshape(-1, 4, 6)[:, [0, 3]] > 0.45).any(dim=(1, 2))
    print(f"마지막 KL 최댓값 {kl:.3g} nat · 배선 밖 {int(outside.sum())}장 ({outside.float().mean():.1%})")
    print(f"배선 위반 {int((~legal).sum())}장 ({(~legal).float().mean():.1%}) · 최소 RMS {dist.min():.3f}")
    real_bad = ~valid(val_d)
    print(f"비교 기준 · 검증 원본 결함의 위반 {int(real_bad.sum())}장 ({real_bad.float().mean():.1%})")
    for tail in (1, 5, 25):
        cut = reference[2 * tail - 1]
        duplicate = dist <= cut
        keep = ~duplicate & legal
        print(f"하위 {tail}% · 경계 {cut:.3f} · 중복 의심 {int(duplicate.sum())}장 · 규칙까지 통과 {int(keep.sum())}장")
    suspect = dist <= reference[2 * TAIL - 1]
    use = ~suspect & legal if CHECK_WIRE else ~suspect
    count = int(use.sum())
    wrong = int((use & ~legal).sum())
    print(f"선택 {count}장 · 위반 {wrong}장")
    print("검증 과제", "달성" if TAIL >= 5 and count >= 30 and wrong == 0 else "미달")
    print("첫 생성 차영상 · 상대 밝기 감소")
    for row in fake[0].reshape(4, 6).tolist():
        print(" ".join(f"{v:5.2f}" for v in row))

    # 최근접 분류기에 추가한다. 두 자료실의 판정선을 정상 검증에서 따로 고정한다.
    def score(x, bank):
        return nearest(x, normal) - nearest(x, bank)

    # 과제 선택과 무관하게 미리 정한 하위 5% 제외 + 배선 검사로 비교한다.
    approved = legal & (dist > reference[9])
    banks = (train, torch.cat((train, fake[approved])))
    cuts = [score(val_n, bank).sort().values[189] for bank in banks]
    torch.manual_seed(seed + 1000)
    test_n, test_d = wafers(240, False), wafers(240, True)
    print("독립 합성 원본 시험 · 정상 검증 목표 5% · 추가는 하위 5% 제외와 배선 검사 고정")
    hits = []
    for name, bank, cut in zip(("원본", "추가"), banks, cuts):
        fp = int((score(test_n, bank) > cut).sum())
        tp = int((score(test_d, bank) > cut).sum())
        hits.append(tp)
        print(f"{name} 과검 {fp}/240 ({fp/240:.1%}) · Capture {tp}/240 ({tp/240:.1%})")
    print(f"Capture 차이 {100*(hits[1]-hits[0])/240:+.1f}%p")


if __name__ == "__main__":
    main(SEED)
