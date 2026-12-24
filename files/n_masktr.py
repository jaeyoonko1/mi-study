# requires: torch
"""붙은 두 흠을 쿼리 마스크와 화소별 분류로 각각 세어 봅니다."""

from itertools import permutations
import os

os.environ["CUBLAS_WORKSPACE_CONFIG"] = ":4096:8"
import torch
from torch import nn
from torch.nn import functional as F


SEED = 101  # 웨이퍼와 초기 가중치
MASK = 0.999  # 검증할 마스크 문턱, 0.25 / 0.5 / 0.999
SCORE = 0.4  # 검증할 유형 확률 하한, 0.4 / 0.8 / 0.98

torch.set_num_threads(1)
torch.use_deterministic_algorithms(True)
torch.backends.cudnn.benchmark = False
device = "cuda" if torch.cuda.is_available() else "cpu"
if device == "cuda":
    total = torch.cuda.get_device_properties(0).total_memory
    torch.cuda.set_per_process_memory_fraction(min(1.0, 768 * 2**20 / total))


def wafers(n: int) -> tuple:
    # 원본마다 한 시야. 두 흠은 같은 종류이고 좌우로 맞닿는다.
    row, col = torch.meshgrid(torch.arange(8), torch.arange(8), indexing="ij")
    side = torch.tensor([2, 5, 10])
    dy = row.flatten() - torch.randint(2, 6, (n, 3, 1))
    # 중심 높이가 3 px 차이면 한쪽을 옮겨 최소 한 변이 맞닿게 한다.
    dy[:, 1] = dy[:, 0] + (dy[:, 1] - dy[:, 0]).clamp(-2, 2)
    dx = col.flatten() - side[:, None]
    count = torch.arange(n) % 4
    active = torch.zeros(n, 3, dtype=torch.bool)
    active[:, 0], active[:, 1] = count > 0, count >= 2
    right = (count == 1) & (torch.rand(n) < 0.5)
    active[right] = torch.tensor([False, True, False])
    labels = active * torch.randint(1, 3, (n, 1))
    masks = (dy.abs() <= 1) & (dx.abs() <= 1) & active[:, :, None]
    target = (labels[:, :, None] * masks).sum(1)
    gain = 0.45 + 1.25 * torch.rand(n, 3, 1)
    image = (masks * gain * (2 * labels[:, :, None] - 3)).sum(1)
    image += 0.65 * torch.randn_like(image)
    # 고정된 기준선에 대한 가로 좌표와 기준선까지의 거리도 양쪽에 준다.
    x = (col.flatten() - 3.5).expand(n, -1) / 3.5
    data = torch.stack((image, x, x.abs()), 1).reshape(n, 3, 8, 8)
    return tuple(t.to(device) for t in (data, masks.float(), labels, target))


class Segmenter(nn.Module):
    def __init__(self):
        super().__init__()
        self.features = nn.Sequential(nn.Conv2d(3, 16, 3, padding=1), nn.ReLU(),
                                      nn.Conv2d(16, 16, 3, padding=1), nn.ReLU())
        self.pixel = nn.Linear(16, 3)
        self.query = nn.Parameter(torch.randn(3, 16) * 0.3)
        self.kind = nn.Linear(16, 3)

    def forward(self, x):
        f = self.features(x).flatten(2).transpose(1, 2)
        # 정렬된 두 패드 중심으로 약한 위치 선호를 준다. 영역 자체는 학습한다.
        x_pos = x[:, 1].flatten(1)
        prior = torch.stack((-x_pos, x_pos, torch.full_like(x_pos, -1)), 1)
        mask = (self.query @ f.mT + 6 * prior).sigmoid()
        pooled = (mask @ f) / (1 + mask.sum(2, keepdim=True))
        return mask, self.kind(pooled + self.query), self.pixel(f)


def fit() -> Segmenter:
    data, y, labels, target = wafers(192)
    model = Segmenter().to(device)
    opt = torch.optim.Adam(model.parameters(), lr=0.02)
    orders = torch.tensor(list(permutations(range(3))), device=device)
    # 순열마다 쿼리 하나에 정답 하나씩. 빈 자리에는 유형 손실만 준다.
    assignment = F.one_hot(orders, 3).float().flatten(1)
    for _ in range(75):
        mask, logits, pixels = model(data)
        overlap = mask @ y.mT
        area = mask.sum(2, keepdim=True) + y.sum(2)[:, None, :]
        dice = 2 * overlap / area.clamp_min(1e-6)
        ce = -logits.log_softmax(2).gather(2, labels[:, None].expand(-1, 3, -1))
        cost = ce + 3 * (1 - dice) * (labels[:, None] > 0)
        matched = (cost.flatten(1) @ assignment.T).min(1).values.mean() / 3
        loss = matched + F.cross_entropy(pixels.flatten(0, 1), target.flatten())
        opt.zero_grad()
        loss.backward()
        opt.step()
    return model.eval()


def components(labels: list[int]) -> list:
    todo = {i for i, v in enumerate(labels) if v}
    found = []
    while todo:
        i = min(todo)
        todo.remove(i)
        region, stack = {i}, [i]
        while stack:
            j = stack.pop()
            for k in (j-8, j+8, j-1, j+1):
                if k in todo and labels[k] == labels[i] and (abs(k-j) == 8 or k//8 == j//8):
                    todo.remove(k)
                    region.add(k)
                    stack.append(k)
        found.append((labels[i], region))
    return found


def hits(pred: list, truth: list) -> int:
    # IoU가 절반을 넘으면 한 예측이 서로 겹치지 않는 두 정답을 동시에 맞힐 수 없다.
    return sum(any(c == t and 2*len(p & g) > len(p | g) for c, p in pred) for t, g in truth)


@torch.no_grad()
def infer(model: Segmenter, n: int) -> list:
    data, y, labels, _ = wafers(n)
    mask, logits, pixels = model(data)
    prob, kind = logits.softmax(2).max(2)
    rows = []
    for m, p, c, a, b, s in zip(mask.tolist(), prob.tolist(), kind.tolist(), y.tolist(),
                                 labels.tolist(), pixels.argmax(2).tolist()):
        truth = [(t, {i for i, v in enumerate(g) if v}) for t, g in zip(b, a) if t]
        rows.append((truth, list(zip(c, p, m)), components(s)))
    return rows


def evaluate(rows: list, cut: float, score: float, semantic: bool = False) -> tuple:
    tp = fp = missed = empty = pairs = 0
    for truth, queries, regions in rows:
        pred = regions if semantic else [
            (c, {i for i, v in enumerate(m) if v >= cut})
            for c, p, m in queries if c and p >= score and max(m) >= cut]
        h = hits(pred, truth)
        tp += h
        missed += len(truth) - h
        fp += len(pred) - h
        empty += sum(c == 0 for c, _, _ in queries)
        pairs += h == 2
    return tp, missed, fp, pairs, empty


def main(seed: int) -> None:
    torch.manual_seed(seed)
    model = fit()
    val = infer(model, 120)
    print(f"장치 {device} · 합성 데이터 · 시드 {seed} · 학습 192장 · 검증 120장")
    print("검증 마스크 유형 · 참검 미검 과검 두 개 모두(60쌍 중)")
    grid = {}
    for cut in (0.25, 0.5, 0.999):
        for score in (0.4, 0.8, 0.98):
            result = evaluate(val, cut, score)
            grid[cut, score] = result
            print(f"검증 {cut} {score} ·", *result[:4])
    _, _, fp, pairs, _ = grid[MASK, SCORE]
    print("검증 과제", "달성" if pairs >= 36 and fp <= 20 else "미달")
    # 과제와 별개로 검증 개체 F1이 가장 높은 조합을 고정한다.
    def f1(key):
        tp, fn, fp = grid[key][:3]
        return 2 * tp / (2 * tp + fn + fp)

    cut, score = max(grid, key=f1)
    torch.manual_seed(seed + 1000)
    test = infer(model, 200)
    print(f"시험 200장 · 마스크 {cut} 유형 {score} · 참검 미검 과검 두 개 모두(100쌍 중)")
    for name in ("의미", "쿼리"):
        result = evaluate(test, cut, score, name == "의미")
        print(name, *result[:4])
    print("물체 없음", result[4], "/ 600개 · 미출력", 600-result[0]-result[2], "개")
    truth, queries, _ = test[2]
    print("붙은 첫 쌍 · 정답 유형", truth[0][0], "· 0 없음 1 어두움 2 밝음")
    for i, (c, p, mask) in enumerate(queries):
        area = {j for j, v in enumerate(mask) if v >= cut}
        print(f"Q{i+1} 유형 {c} 확률 {p:.2f} · 면적 {len(area)} px · 좌우 교집합",
              *(len(area & g) for _, g in truth), "px", "채택" if c and p >= score and area else "제외")


if __name__ == "__main__":
    main(SEED)
