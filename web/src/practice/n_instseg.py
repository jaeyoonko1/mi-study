# requires: torch
"""같은 결함 영역을 연결 성분과 학습한 중심점으로 나누고 개체별로 채점합니다."""

import os

os.environ["CUBLAS_WORKSPACE_CONFIG"] = ":4096:8"
import torch
from torch import nn
from torch.nn import functional as F


SEED = 100  # 원본과 가중치 초기화
METHOD = "연결"  # 연결 또는 중심
CUTS = (0.2, 0.4, 0.6, 0.8)  # 검증에서 비교할 중심 점수 문턱
STEPS = 110  # 학습 갱신 횟수
NOISE = 0.45  # 상대 밝기 잡음 표준편차

torch.set_num_threads(1)
torch.use_deterministic_algorithms(True)
torch.backends.cudnn.benchmark = False
device = "cuda" if torch.cuda.is_available() else "cpu"
if device == "cuda":
    total = torch.cuda.get_device_properties(0).total_memory
    torch.cuda.set_per_process_memory_fraction(min(1.0, 768 * 2**20 / total))


def wafers(n: int) -> tuple:
    # 세 장 중 한 장은 단독, 두 장은 접촉이다. 겹친 화소는 가까운 중심에 준다.
    y, x = torch.meshgrid(torch.arange(16), torch.arange(16), indexing="ij")
    cx = torch.randint(4, 7, (n, 1))
    cx = torch.cat((cx, cx + torch.randint(4, 7, (n, 1))), 1)
    cy = torch.randint(6, 10, (n, 1))
    cy = torch.cat((cy, cy + torch.randint(-1, 2, (n, 1))), 1)
    d2 = (x - cx[..., None, None])**2 + (y - cy[..., None, None])**2
    d2[::3, 1] = 1000
    near, index = d2.min(1)
    mask = (near <= 12) * (index + 1)
    peaks = (near <= 1).float()
    strength = .7 + 1.5 * torch.rand(n, 2, 1, 1)
    image = (strength * torch.exp(-d2 / 7)).amax(1) + NOISE * torch.randn(n, 16, 16)
    return image[:, None].to(device), mask, peaks


def components(pixels: set[int]) -> list[set[int]]:
    remaining = pixels.copy()
    parts = []
    while remaining:
        stack = [remaining.pop()]
        part = set(stack)
        while stack:
            i = stack.pop()
            for j in (i-16, i+16, i-1, i+1):
                if j in remaining and abs(j % 16 - i % 16) <= 1:
                    remaining.remove(j)
                    part.add(j)
                    stack.append(j)
        if len(part) >= 6:
            parts.append(part)
    return parts


def split(parts: list, peaks: set[int]) -> list:
    result = []
    for part in parts:
        centers = sorted(part & peaks)
        if len(centers) <= 1:
            result.append(part)
            continue
        masks = {c: set() for c in centers}
        for i in part:
            c = min(centers, key=lambda j: (i % 16 - j % 16)**2 + (i // 16 - j // 16)**2)
            masks[c].add(i)
        result.extend(masks.values())
    return result


def hits(pred: list, truth: list) -> int:
    pairs = [(len(a & b) / len(a | b), i, j)
             for i, a in enumerate(pred) for j, b in enumerate(truth)]
    used, found = set(), set()
    for iou, i, j in sorted(pairs, reverse=True):
        if iou >= .5 and i not in used and j not in found:
            used.add(i)
            found.add(j)
    return len(found)


@torch.no_grad()
def measure(net: nn.Module, data: tuple, cuts: tuple) -> dict:
    images, masks, _ = data
    fg, score = net(images).sigmoid().cpu().unbind(1)
    maxima = score == F.max_pool2d(score, 5, stride=1, padding=2)
    totals = {t: [0, 0, 0, 0, 0] for t in (None, *cuts)}
    for marked, points, labels in zip(fg >= .5, score * maxima, masks):
        parts = components(set(marked.flatten().nonzero().flatten().tolist()))
        truth = [set((labels.flatten() == j).nonzero().flatten().tolist())
                 for j in range(1, int(labels.max()) + 1)]
        for t, row in totals.items():
            pred = parts if t is None else split(parts, set((points.flatten() >= t).nonzero().flatten().tolist()))
            row[0] += hits(pred, truth)
            row[1] += len(pred)
            row[2] += len(truth)
            row[3] += abs(len(pred) - len(truth))
            row[4] += len(truth) == 2 and len(pred) == 1
    return totals


def trial(seed: int) -> tuple:
    torch.manual_seed(seed)
    images, masks, centers = wafers(240)
    targets = torch.stack(((masks > 0).float(), centers), 1).to(device)
    net = nn.Sequential(nn.Conv2d(1, 12, 3, padding=1), nn.LeakyReLU(.1),
                        nn.Conv2d(12, 16, 3, padding=1), nn.LeakyReLU(.1),
                        nn.Conv2d(16, 12, 3, padding=1), nn.LeakyReLU(.1), nn.Conv2d(12, 2, 1)).to(device)
    opt = torch.optim.Adam(net.parameters(), lr=.008)
    weights = torch.tensor([1., 6.], device=device)[:, None, None]
    for _ in range(STEPS):
        ids = torch.randint(len(images), (32,), device=device)
        loss = F.binary_cross_entropy_with_logits(net(images[ids]), targets[ids], pos_weight=weights)
        opt.zero_grad()
        loss.backward()
        opt.step()
    val = measure(net.eval(), wafers(150), CUTS)

    def rank(t: float) -> tuple:
        tp, count, total, error, _ = val[t]
        return 2 * tp / (count + total), -error, t

    chosen = max(CUTS, key=rank)
    torch.manual_seed(seed + 10000)
    return val, chosen, measure(net, wafers(240), (chosen,))


if __name__ == "__main__":
    print(f"장치 {device} · 합성 데이터 · 시드 {SEED} · 학습 240장 · 검증 150장 · 시험 240장")
    val, chosen, exam = trial(SEED)
    for title, n, results in (("검증", 150, val), ("시험", 240, exam)):
        for cut, (tp, count, total, error, merged) in results.items():
            name = "연결" if cut is None else f"중심 {cut:.1f}"
            precision = f"{tp/count:.1%}" if count else "미정"
            print(f"{title} {name} · 일치 {tp} / 예측 {count} / 정답 {total}개 · 절대오차 합 {error}개")
            print(f"  정밀도 {precision} · 재현율 {tp/total:.1%} · MAE {error/n:.3f}개/장 · 접촉 중 한 덩어리 {merged}/{2*n//3}장")
    tp, count, total, error, _ = val[chosen if METHOD == "중심" else None]
    ok = tp >= .72 * total and tp >= .72 * count and error <= .35 * 150
    print(f"검증 선택 문턱 {chosen:.1f} · 검증 과제 {METHOD}", "달성" if ok else "미달")
