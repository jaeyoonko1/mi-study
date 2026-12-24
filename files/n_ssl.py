# requires: torch
"""두 보기로 방향 특징을 배운 뒤 다른 웨이퍼의 흠을 코사인 순으로 찾습니다."""

from copy import deepcopy
import numpy as np
import os

os.environ["CUBLAS_WORKSPACE_CONFIG"] = ":4096:8"
import torch
from torch import nn
from torch.nn import functional as F


SEED = 100  # 웨이퍼와 초기 가중치
ROTATE = True  # 두 보기를 독립적으로 90도 돌릴지 선택
K = 4  # 검토 장수, 4 / 10 / 20

torch.set_num_threads(1)
torch.use_deterministic_algorithms(True)
torch.backends.cudnn.benchmark = False
device = "cuda" if torch.cuda.is_available() else "cpu"
if device == "cuda":
    total = torch.cuda.get_device_properties(0).total_memory
    torch.cuda.set_per_process_memory_fraction(min(1.0, 768 * 2**20 / total))


def wafers(n: int, start: int) -> tuple:
    # 한 장당 흠 하나. 가로, 세로, 두 대각선의 순서를 섞는다.
    y = torch.randperm(n) % 4
    row, col = torch.meshgrid(torch.arange(10), torch.arange(10), indexing="ij")
    u = col - torch.randint(3, 7, (n, 1, 1))
    v = row - torch.randint(3, 7, (n, 1, 1))
    axes = torch.stack((v, u, u-v, u+v), 1)
    line = (axes[torch.arange(n), y] == 0) & (u.abs() <= 3) & (v.abs() <= 3)
    x = line * (0.9 + torch.rand(n, 1, 1) * 1.3)
    x += 0.56 * torch.randn_like(x) + 0.6 * torch.randn(n, 1, 1)
    return x[:, None].to(device), y.to(device), np.arange(start, start+n)


def view(x: torch.Tensor, rotate: bool) -> torch.Tensor:
    coin = torch.rand(len(x), 1, 1, 1, device=device)
    if rotate:
        x = torch.where(coin < 0.5, x.rot90(1, (2, 3)), x)
    return x + 0.4 * torch.randn_like(x) + 0.6 * torch.randn_like(coin)


def learn(initial: nn.Module, x: torch.Tensor, y=None, rotate=False) -> nn.Module:
    net = deepcopy(initial)
    head = nn.Linear(16, 4).to(device)
    opt = torch.optim.Adam([*net.parameters(), *head.parameters()], lr=0.008)
    for _ in range(55):
        a, b = view(x, rotate), view(x, rotate)
        z = net(torch.cat((a, b)))
        if y is None:
            # InfoNCE. 두 보기의 i번째끼리만 같은 원본이다.
            left, right = F.normalize(z).chunk(2)
            similarity = left @ right.T / 0.15
            ids = torch.arange(len(x), device=device)
            loss = (F.cross_entropy(similarity, ids) + F.cross_entropy(similarity.T, ids)) / 2
        else:
            loss = F.cross_entropy(head(z), y.repeat(2))
        opt.zero_grad()
        loss.backward()
        opt.step()
    return net.eval()


def search(features: np.ndarray, labels: np.ndarray, wafer: np.ndarray, k: int) -> tuple:
    # 앞 48장이 자료실이다. 정렬을 끝낸 다음에만 유형을 본다.
    length = np.linalg.norm(features, axis=1, keepdims=True)
    if np.any(length == 0):
        raise ValueError("길이가 0인 특징은 코사인을 정의할 수 없습니다.")
    unit = features / length
    cosine = unit[48:] @ unit[:48].T
    allowed = wafer[48:, None] != wafer[None, :48]
    if k < 1 or k > allowed.sum(axis=1).min():
        raise ValueError("다른 웨이퍼 후보가 부족합니다.")
    order = np.argsort(-np.where(allowed, cosine, -np.inf), axis=1, kind="stable")
    relevant = (labels[48:, None] == labels[None, :48]) & allowed
    hits = np.take_along_axis(relevant, order[:, :k], axis=1).sum(axis=1)
    recall = np.mean(hits / relevant.sum(axis=1))
    precision = np.mean(hits / k)
    spread = unit[48:].var(axis=0).sum()
    top = order[0, :k]
    return recall, precision, spread, top, cosine[0, top]


@torch.no_grad()
def report(models: dict, bank: tuple, queries: tuple, stage: str) -> None:
    x = torch.cat((bank[0], queries[0]))
    y = torch.cat((bank[1], queries[1])).cpu().numpy()
    ids = np.concatenate((bank[2], queries[2]))
    for name, net in models.items():
        z = net(x).cpu().numpy().astype(float)
        for k in ((4, 10, 20) if stage == "검증" else (K,)):
            r, p, spread, top, similarities = search(z, y, ids, k)
            print(f"{stage} {name} @{k} · {r:.1%} {p:.1%} {spread:.3f}")
            if stage == "검증" and k == K and name == ("회전" if ROTATE else "보존"):
                ok = r >= 0.45 and p >= 0.6 and spread >= 0.1
                print("검증 과제", "달성" if ok else "미달")
                print("첫 질의 유형", y[48], "· 이웃 유형", *y[top])
                print("질의 웨이퍼", ids[48], "· 이웃 웨이퍼와 코사인")
                for i, sim in zip(top, similarities):
                    print(f"  {ids[i]} · {sim:.3f}")


def main(seed: int) -> None:
    torch.manual_seed(seed)
    x, y, _ = wafers(128, 0)
    bank = wafers(48, 128)
    val = wafers(120, 176)
    initial = nn.Sequential(nn.InstanceNorm2d(1), nn.Conv2d(1, 12, 3), nn.ReLU(), nn.Conv2d(12, 16, 3),
                            nn.ReLU(), nn.AdaptiveAvgPool2d(1), nn.Flatten(),
                            nn.Linear(16, 16)).to(device)
    models = {"화소": nn.Flatten(), "초기": initial}
    for name, rotate in (("보존", False), ("회전", True)):
        torch.manual_seed(seed + 100)
        models[name] = learn(initial, x, rotate=rotate)
    torch.manual_seed(seed + 100)
    models["지도"] = learn(initial, x, y)
    print(f"장치 {device} · 합성 데이터 · 시드 {seed} · 학습 128장 · 자료실 48장")
    print("검증 120장 · 시험 160장 · Recall@k 정밀도@k 분산합")
    report(models, bank, val, "검증")
    torch.manual_seed(seed + 1000)
    report(models, bank, wafers(160, 296), "시험")


if __name__ == "__main__":
    main(SEED)
