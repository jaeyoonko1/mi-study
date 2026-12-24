# requires: torch
"""작은 쿼리 검출기를 두 할당 규칙으로 학습하고 NMS 없이 남은 중복을 셉니다."""

from itertools import permutations
from math import ceil
import os

os.environ["CUBLAS_WORKSPACE_CONFIG"] = ":4096:8"
import torch
from torch import nn
from torch.nn import functional as F


SEED = 101  # 합성 원본과 모델 초기화
COPIES = 2  # 검증 과제에서 정답 하나를 맡는 쿼리 수 (1 또는 2)
TARGET = 0.65  # 검증 Capture 목표
STEPS = 180  # 모델별 갱신 횟수

torch.set_num_threads(1)
torch.use_deterministic_algorithms(True)
torch.backends.cudnn.benchmark = False
device = "cuda" if torch.cuda.is_available() else "cpu"
if device == "cuda":
    total = torch.cuda.get_device_properties(0).total_memory
    torch.cuda.set_per_process_memory_fraction(min(1.0, 768 * 2**20 / total))


def wafers(n: int) -> tuple:
    # 4×12 px 원본의 세 구역 중 서로 다른 두 곳에 입자를 놓는다.
    slots = torch.rand(n, 3).argsort(1)[:, :2]
    cx = 2 + slots * 4 + torch.rand(n, 2) - .5
    cy = 1.5 + torch.rand(n, 2)
    size = 2.2 + .8 * torch.rand(n, 2)
    truth = torch.stack((cx, cy, size, size), -1)
    y, x = torch.meshgrid(torch.arange(4) + .5, torch.arange(12) + .5, indexing="ij")
    r2 = (x - cx[..., None, None])**2 + (y - cy[..., None, None])**2
    signal = torch.exp(-r2 / (size[..., None, None]**2 / 4))
    image = (signal * (.6 + 1.6 * torch.rand(n, 2, 1, 1))).sum(1)
    return (image + .55 * torch.randn_like(image))[:, None].to(device), truth.to(device)


class TinyDETR(nn.Module):
    def __init__(self):
        super().__init__()
        self.embed = nn.Conv2d(1, 16, 4, 4)
        self.pos = nn.Parameter(torch.eye(3, 16) * 3)
        self.query = nn.Parameter(self.pos.detach().repeat_interleave(2, 0) + .15 * torch.randn(6, 16))
        self.self_attn = nn.MultiheadAttention(16, 2, batch_first=True)
        self.cross = nn.MultiheadAttention(16, 2, batch_first=True)
        # 두 쿼리씩 같은 구역을 먼저 보도록 초기화한다. 학습 중에는 바뀔 수 있다.
        self.bias = nn.Parameter(3 * torch.eye(3).repeat_interleave(2, 0))
        self.head = nn.Sequential(nn.Linear(32, 32), nn.GELU(), nn.Linear(32, 5))

    def forward(self, images: torch.Tensor) -> tuple:
        tokens = self.embed(images).flatten(2).transpose(1, 2)
        q = self.query.expand(len(images), -1, -1)
        q = q + self.self_attn(q, q, q)[0]
        context, attn = self.cross(q, tokens + self.pos, tokens, attn_mask=self.bias)
        out = self.head(torch.cat((q, context), -1))
        cx = attn @ locations + out[..., 1].tanh()
        cy = 2 + out[..., 2].tanh()
        size = 1 + 3 * out[..., 3:].sigmoid()
        return out[..., 0], torch.cat((cx[..., None], cy[..., None], size), -1)


scale = torch.tensor([12., 4., 12., 4.], device=device)
locations = torch.tensor([2., 6., 10.], device=device)


def overlap(a: torch.Tensor, b: torch.Tensor) -> tuple:
    x, w = a.chunk(2, -1)
    y, h = b.chunk(2, -1)
    lo, hi = x - w/2, x + w/2
    left, right = y - h/2, y + h/2
    meet = (torch.minimum(hi, right) - torch.maximum(lo, left)).clamp_min(0).prod(-1)
    union = w.prod(-1) + h.prod(-1) - meet
    hull = (torch.maximum(hi, right) - torch.minimum(lo, left)).prod(-1)
    iou = meet / union
    return iou, iou - (hull - union) / hull


def fit(seed: int, train: tuple, copies: int) -> nn.Module:
    torch.manual_seed(seed + 1000)
    net = TinyDETR().to(device)
    opt = torch.optim.Adam(net.parameters(), lr=.005)
    # 정답을 복제하되 한 쿼리는 한 번만 쓴다. 두 정답이면 최대 360가지다.
    choices = torch.tensor(list(permutations(range(6), 2 * copies)), device=device)
    columns = torch.arange(2, device=device).repeat(copies)
    batch = torch.arange(48, device=device)[:, None]
    for _ in range(STEPS):
        ids = torch.randint(len(train[0]), (48,), device=device)
        truth = train[1][ids]
        scores, boxes = net(train[0][ids])
        a, b = boxes[:, :, None], truth[:, None]
        _, giou = overlap(a, b)
        reg = 5 * ((a - b) / scale).abs().sum(-1) + 2 * (1 - giou)
        with torch.no_grad():
            cost = reg - scores.sigmoid()[:, :, None]
            totals = cost[:, choices, columns].sum(2)
            selected = choices[totals.argmin(1)]
            labels = torch.zeros_like(scores)
            labels[batch, selected] = 1
        loss = F.binary_cross_entropy_with_logits(scores, labels) + reg[batch, selected, columns].mean()
        opt.zero_grad()
        loss.backward()
        opt.step()
    return net.eval()


@torch.no_grad()
def evaluate(net: nn.Module, data: tuple, cut: float | None = None) -> tuple:
    images, truth = data
    logits, boxes = net(images)
    iou, _ = overlap(boxes[:, :, None], truth[:, None])
    valid = iou >= .5
    # 두 정답은 떨어져 있어 한 예측이 동시에 두 곳에 맞을 수 없다.
    scores = logits.sigmoid()
    if cut is None:
        best = (scores[:, :, None] * valid).amax(1).flatten().sort(descending=True).values
        kth = best[ceil(TARGET * len(best)) - 1]
        cut = max(float(kth), 1e-6)
    keep = scores >= cut
    matches = (keep[:, :, None] & valid).sum(1)
    tp = int((matches > 0).sum())
    dup = int((matches - 1).clamp_min(0).sum())
    return cut, tp, dup, int(keep.sum()) - tp


def trial(seed: int) -> list:
    torch.manual_seed(seed)
    train, valid = wafers(512), wafers(240)
    nets = [fit(seed, train, k) for k in (1, 2)]
    rows = [evaluate(net, valid) for net in nets]
    torch.manual_seed(seed + 10000)
    test = wafers(400)
    return [(v, evaluate(net, test, v[0])) for net, v in zip(nets, rows)]


if __name__ == "__main__":
    print(f"장치 {device} · 합성 데이터 · 시드 {SEED} · 학습 512장 · 검증 240장 · 시험 400장")
    for k, (v, e) in enumerate(trial(SEED), 1):
        print(f"정답당 {k}개 · 문턱 {v[0]:.5f}")
        for title, n, (_, tp, dup, fp) in (("검증", 240, v), ("시험", 400, e)):
            print(f"{title} Capture {tp}/{2*n} ({tp/(2*n):.1%}) · 중복 {dup}건 · 과검 {fp}건")
        if k == COPIES:
            ok = v[1] >= 312 and v[2] <= 40 and v[3] <= 60
            print("검증 과제", "달성" if ok else "미달")
