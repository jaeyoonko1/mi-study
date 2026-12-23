# requires: torch
"""중심 격자와 상자 회귀를 학습하고 과검 예산 안에서 검증 문턱을 고릅니다."""

import os

os.environ["CUBLAS_WORKSPACE_CONFIG"] = ":4096:8"
import torch
from torch import nn
from torch.nn import functional as F


SEED = 100  # 원본 생성과 초기화
BUDGET = 0.10  # 검증 영상당 허용 과검 수 (건/장)
STEPS = 160  # 미니배치 학습 횟수
NOISE = 0.65  # 상대 밝기 잡음 표준편차

torch.set_num_threads(1)
torch.use_deterministic_algorithms(True)
torch.backends.cudnn.benchmark = False
device = "cuda" if torch.cuda.is_available() else "cpu"
if device == "cuda":
    total = torch.cuda.get_device_properties(0).total_memory
    torch.cuda.set_per_process_memory_fraction(min(1.0, 768 * 2**20 / total))


def wafers(n: int) -> tuple:
    # 원본 한 장당 영상 한 장. 네 장 중 하나는 정상이다.
    y, x = torch.meshgrid(torch.arange(16) + .5, torch.arange(16) + .5, indexing="ij")
    center = 3 + 10 * torch.rand(n, 2)
    size = 3 + 2 * torch.rand(n, 2)
    present = torch.arange(n) % 4 != 0
    inside = ((x - center[:, 0, None, None]).abs() < size[:, 0, None, None] / 2)
    inside &= ((y - center[:, 1, None, None]).abs() < size[:, 1, None, None] / 2)
    image = NOISE * torch.randn(n, 16, 16)
    image += inside * present[:, None, None] * (.45 + 1.55 * torch.rand(n, 1, 1))
    cell = (center / 4).long()
    positive = F.one_hot(cell[:, 1] * 4 + cell[:, 0], 16).float() * present[:, None]
    return image[:, None].to(device), positive.to(device), torch.cat((center, size), 1).to(device)


def predict(net: nn.Module, image: torch.Tensor) -> tuple:
    out = net(image).flatten(2).transpose(1, 2)
    offset = out[:, :, 1:3].sigmoid()
    size = 2 + 4 * out[:, :, 3:].sigmoid()
    index = torch.arange(16, device=device)
    grid = torch.stack((index % 4, index // 4), 1)
    return out[:, :, 0], torch.cat((4 * (grid + offset), size), 2)


@torch.no_grad()
def evaluate(net: nn.Module, data: tuple, cuts: list[float]) -> list:
    image, positive, truth = data
    logits, boxes = predict(net, image)
    a, b = boxes.chunk(2, 2)
    c, d = truth[:, None].chunk(2, 2)
    overlap = torch.minimum(a + b/2, c + d/2) - torch.maximum(a - b/2, c - d/2)
    hit = overlap.clamp_min(0).prod(2)
    iou = hit / (b.prod(2) + d.prod(2) - hit)
    valid = (iou >= .5) & positive.any(1, keepdim=True)
    scores = logits.sigmoid()
    pred = scores >= torch.tensor(cuts, device=device)[:, None, None]
    tp = (pred & valid).any(2).sum(1)
    fp = pred.sum((1, 2)) - tp
    n = int(positive.sum())
    return [(a / n, b / len(image), t) for a, b, t in zip(tp.tolist(), fp.tolist(), cuts)]


def trial(seed: int) -> tuple:
    torch.manual_seed(seed)
    images, labels, truth = wafers(384)
    valid = wafers(400)
    net = nn.Sequential(nn.Conv2d(1, 12, 3, padding=1), nn.ReLU(),
                        nn.Conv2d(12, 16, 4, stride=4), nn.ReLU(),
                        nn.Conv2d(16, 16, 3, padding=1), nn.ReLU(),
                        nn.Conv2d(16, 5, 1)).to(device)
    opt = torch.optim.Adam(net.parameters(), lr=.008)
    for _ in range(STEPS):
        ids = torch.randint(len(images), (48,), device=device)
        target = labels[ids]
        logits, boxes = predict(net, images[ids])
        cls = F.binary_cross_entropy_with_logits(logits, target, weight=1 + 7 * target)
        error = F.smooth_l1_loss(boxes, truth[ids, None].expand_as(boxes), reduction="none")
        reg = (error.mean(2) * target).sum() / target.sum().clamp_min(1)
        opt.zero_grad()
        (cls + reg).backward()
        opt.step()
    rows = evaluate(net, valid, [i / 100 for i in range(1, 101)])
    best = max((r for r in rows if r[1] <= BUDGET), key=lambda r: (r[0], -r[1], r[2]))
    torch.manual_seed(seed + 10000)
    exam = evaluate(net, wafers(600), [best[2]])[0]
    return rows, best, exam


if __name__ == "__main__":
    print(f"장치 {device} · 합성 데이터 · 시드 {SEED} · 학습 384장 · 검증 400장 · 시험 600장")
    rows, best, exam = trial(SEED)
    for t in (.25, .5, .75):
        cap, fp, _ = next(r for r in rows if r[2] == t)
        print(f"검증 문턱 {t:.2f} · Capture {cap:.1%} · 과검 {fp:.3f}건/장")
    cap, fp, cut = best
    print(f"선택 문턱 {cut:.2f} · 검증 Capture {cap:.1%} · 과검 {fp:.3f}건/장")
    print("검증 과제", "달성" if cap >= .64 and fp <= .32 else "미달")
    print(f"시험 Capture {exam[0]:.1%} · 과검 {exam[1]:.3f}건/장")
