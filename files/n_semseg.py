# requires: torch
"""작은 U-Net에서 스킵과 손실을 바꾸고, 면적 점수와 작은 흠집 검출률을 나란히 봅니다."""

import os

os.environ["CUBLAS_WORKSPACE_CONFIG"] = ":4096:8"
import torch
from torch import nn
from torch.nn import functional as F


CHOICE = ("스킵 없음+혼합", 0.4)  # 검증 과제 프리셋 (구조와 손실, 임계값)
SEEDS = (7, 23, 41)  # 초기화와 웨이퍼 생성 시드
STEPS = 48  # 전체 배치 학습 횟수
DICE_WEIGHT = 1.0  # 혼합 손실에서 soft Dice 손실에 곱할 값
CUTS = (0.2, 0.4, 0.6, 0.8)  # 검증할 픽셀 확률 임계값

torch.set_num_threads(1)
torch.use_deterministic_algorithms(True)
torch.backends.cudnn.benchmark = False
device = "cuda" if torch.cuda.is_available() else "cpu"
if device == "cuda":
    total = torch.cuda.get_device_properties(0).total_memory
    torch.cuda.set_per_process_memory_fraction(min(1.0, 768 * 2**20 / total))


def summary(values: list[float]) -> str:
    return f"{sum(values)/len(values):.1%} [{min(values):.1%}~{max(values):.1%}]"


def wafers(n: int) -> tuple[torch.Tensor, ...]:
    # 독립 원본마다 5×5 얼룩과 2×2 입자를 한 개씩 둔다. 좌우는 무작위다.
    y, x = torch.meshgrid(torch.arange(16), torch.arange(16), indexing="ij")
    big_side = torch.randint(2, (n, 1, 1))

    def square(side: torch.Tensor, width: int) -> torch.Tensor:
        dx = x - (8 * side + torch.randint(9-width, (n, 1, 1)))
        dy = y - torch.randint(17-width, (n, 1, 1))
        return (0 <= dx) & (dx < width) & (0 <= dy) & (dy < width)

    big, small = square(big_side, 5), square(1-big_side, 2)
    signal = (big | small) * (1.2 + 1.4 * torch.rand(n, 1, 1))
    image = signal + 0.8 * torch.randn(n, 16, 16) + 0.2 * torch.randn(n, 1, 1)
    return image[:, None].to(device), big.to(device), small.to(device)


class MiniUNet(nn.Module):
    def __init__(self, skip: bool):
        super().__init__()
        self.skip = skip
        self.enc = nn.Sequential(nn.Conv2d(1, 6, 3, padding=1), nn.ReLU())
        self.low = nn.Sequential(nn.MaxPool2d(2), nn.Conv2d(6, 8, 3, padding=1), nn.ReLU())
        self.dec = nn.Sequential(nn.Conv2d(14, 6, 3, padding=1), nn.ReLU(), nn.Conv2d(6, 1, 1))

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        edge = self.enc(x)
        up = F.interpolate(self.low(edge), scale_factor=2, mode="nearest")
        # 채널 수와 초기값을 맞추고 스킵으로 들어오는 정보만 끈다.
        side = edge if self.skip else torch.zeros_like(edge)
        return self.dec(torch.cat((up, side), dim=1))[:, 0]


@torch.no_grad()
def measure(model: MiniUNet, data: tuple, cuts: tuple) -> list:
    image, big, small = data
    truth = big | small
    mask = model(image).sigmoid()[None] >= torch.tensor(cuts, device=device)[:, None, None, None]
    hit = (mask & truth).sum((-2, -1))
    total = mask.sum((-2, -1)) + truth.sum((-2, -1))
    dice, iou = 2 * hit / total, hit / (total-hit)

    def capture(obj: torch.Tensor) -> torch.Tensor:
        return (2 * (mask & obj).sum((-2, -1)) >= obj.sum((-2, -1))).float()

    return torch.stack((dice, iou, capture(big), capture(small)), -1).mean(1).tolist()


def trial(seed: int) -> list:
    torch.manual_seed(seed)
    image, big, small = wafers(48)
    truth = (big | small).float()
    validation = wafers(64)
    fitted = []
    for skip, weight in ((False, DICE_WEIGHT), (True, 0), (True, DICE_WEIGHT)):
        torch.manual_seed(seed + 100)
        model = MiniUNet(skip).to(device)
        opt = torch.optim.Adam(model.parameters(), lr=0.02)
        for _ in range(STEPS):
            opt.zero_grad()
            logits = model(image)
            p = logits.sigmoid()
            overlap = (p * truth).sum((1, 2))
            soft = 2 * overlap / (p + truth).sum((1, 2))
            loss = F.binary_cross_entropy_with_logits(logits, truth) + weight * (1-soft.mean())
            loss.backward()
            opt.step()
        curve = measure(model, validation, CUTS)
        best = max(range(len(CUTS)), key=lambda i: curve[i][0])
        fitted.append((model, curve, CUTS[best]))
    torch.manual_seed(seed + 1000)
    test = wafers(96)
    return [(curve, cut, measure(model, test, (cut,))[0]) for model, curve, cut in fitted]


def report(label: str, rows: tuple) -> None:
    print(label, " ".join(name + " " + summary(col) for name, col in
                          zip(("Dice", "IoU", "큰 Capture", "작은 Capture"), zip(*rows))))


print(f"장치 {device} · 합성 데이터 · 한 장에 25 px와 4 px 결함 각 한 개")
print("시드", *SEEDS, "· 영상별 평균의 시드 평균 [최소~최대]")
runs = [trial(seed) for seed in SEEDS]
for name, rows in zip(("스킵 없음+혼합", "스킵+BCE", "스킵+혼합"), zip(*runs)):
    curves, cuts, final = zip(*rows)
    print(name, "· 검증 Dice 최대 임계값", *cuts)
    for cut, points in zip(CUTS, zip(*curves)):
        report(f"검증 {cut}", points)
        if CHOICE == (name, cut):
            dice, _, _, small = (sum(col)/len(col) for col in zip(*points))
            print("검증 과제", name, cut, "달성" if dice >= 0.84 and small >= 0.78 else "미달")
    report("시험", final)
