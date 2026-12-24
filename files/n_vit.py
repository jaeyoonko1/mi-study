# requires: torch
"""두 배선 표식의 밝은 쪽과 방향 일치를 판정하고 패치별 어텐션을 읽습니다."""

import os

os.environ["CUBLAS_WORKSPACE_CONFIG"] = ":4096:8"
import torch
from torch import nn
from torch.nn import functional as F


SEED = 101  # 원본과 가중치 초기화
PATCH = 4  # 패치 한 변 (2, 4, 8 px)
POSITION = False  # 과제에 쓸 ViT의 위치 임베딩
STEPS = 200  # 모델마다 같은 미니배치 갱신 횟수
NOISE = 1.1  # 상대 밝기 잡음 표준편차

torch.set_num_threads(1)
torch.use_deterministic_algorithms(True)
torch.backends.cudnn.benchmark = False
device = "cuda" if torch.cuda.is_available() else "cpu"
if device == "cuda":
    total = torch.cuda.get_device_properties(0).total_memory
    torch.cuda.set_per_process_memory_fraction(min(1.0, 768 * 2**20 / total))


def wafers(n: int) -> tuple:
    # 서로 독립인 방향 두 개와 밝은 쪽을 균등 배치한다.
    i = torch.arange(n)
    left, right, bright = i % 2, i // 2 % 2, i // 4 % 2
    labels = torch.stack((bright, left == right), 1).float()
    image = torch.randn(n, 8, 16) * NOISE
    y, x = torch.meshgrid(torch.arange(4), torch.arange(4), indexing="ij")
    stripe = ((x == 1) | (x == 2)).float() - .5
    for side, direction in enumerate((left, right)):
        pattern = torch.where(direction[:, None, None].bool(), stripe, stripe.T)
        sign = 2 * (bright == side).float() - 1
        image[:, :4, 12*side:12*side+4] += 1.6 * pattern + .36 * sign[:, None, None]
    return image[:, None].to(device), labels.to(device)


class ViT(nn.Module):
    def __init__(self, patch: int, position: bool):
        super().__init__()
        self.embed = nn.Conv2d(1, 24, patch, stride=patch)
        self.cls = nn.Parameter(torch.randn(1, 1, 24) * .1)
        self.pos = nn.Parameter(torch.randn(1, 1 + 128 // patch**2, 24) * .2)
        self.position = position
        self.attention = nn.MultiheadAttention(24, 2, batch_first=True)
        self.head = nn.Sequential(nn.LayerNorm(24), nn.Linear(24, 48),
                                  nn.GELU(), nn.Linear(48, 2))

    def forward(self, image: torch.Tensor) -> tuple:
        tokens = self.embed(image).flatten(2).transpose(1, 2)
        z = torch.cat((self.cls.expand(len(image), -1, -1), tokens), 1)
        if self.position:
            z = z + self.pos
        out, weights = self.attention(z, z, z, average_attn_weights=False)
        return self.head((z + out)[:, 0]), weights[:, :, 0, 1:]


class LocalCNN(nn.Module):
    def __init__(self):
        super().__init__()
        self.net = nn.Sequential(nn.Conv2d(1, 24, 3, padding=1), nn.ReLU(),
                                 nn.AdaptiveAvgPool2d(1), nn.Flatten(), nn.Linear(24, 2))

    def forward(self, image: torch.Tensor) -> tuple:
        return self.net(image), None


def trial(seed: int) -> list:
    torch.manual_seed(seed)
    train, labels = wafers(768)
    valid, answers = wafers(384)
    batches = torch.randint(len(train), (STEPS, 64), device=device)
    models = []
    for mode in (False, True, None):
        torch.manual_seed(seed + 1000)
        net = (LocalCNN() if mode is None else ViT(PATCH, mode)).to(device)
        opt = torch.optim.AdamW(net.parameters(), lr=.008)
        for ids in batches:
            score, _ = net(train[ids])
            opt.zero_grad()
            F.binary_cross_entropy_with_logits(score, labels[ids]).backward()
            opt.step()
        models.append(net.eval())

    def accuracy(scores: torch.Tensor, target: torch.Tensor) -> list:
        # 두 라벨 모두 균형을 맞췄다. 로짓 0을 사전에 고정한다.
        return ((scores >= 0) == target).double().mean(0).tolist()

    with torch.no_grad():
        val = [accuracy(net(valid)[0], answers) for net in models]
        torch.manual_seed(seed + 10000)
        test, truth = wafers(512)
        results = []
        for net, v in zip(models, val):
            scores, weights = net(test)
            top = []
            if weights is not None:
                for head in weights[0]:
                    values, ids = head.topk(min(3, len(head)))
                    top.append(" ".join(f"{i+1}번 {w:.1%}" for i, w in zip(ids.tolist(), values.tolist())))
            results.append((v, accuracy(scores, truth), top))
    return results


if __name__ == "__main__":
    print(f"장치 {device} · 합성 데이터 · 시드 {SEED} · 학습 768장 · 검증 384장 · 시험 512장")
    for p in (2, 4, 8):
        n = 128 // p**2
        print(f"패치 {p} px · 패치 토큰 {n}개 · CLS 포함 두 헤드 {(n+1)**2*2}칸")
    rows = trial(SEED)
    for name, (v, e, top) in zip(("위치 없음", "위치 있음", "국소 CNN"), rows):
        print(f"{name} · 검증 위치 {v[0]:.1%} 일치 {v[1]:.1%} · 시험 위치 {e[0]:.1%} 일치 {e[1]:.1%}")
        for j, line in enumerate(top):
            print(f"  첫 시험 영상 · 헤드 {j+1} · {line}")
    a, b = rows[int(POSITION)][0]
    ok = a >= .75 and b >= .75 and 2 * (1 + 128 // PATCH**2)**2 <= 200
    print(f"검증 과제 {PATCH} px · 위치 {POSITION}", "달성" if ok else "미달")
