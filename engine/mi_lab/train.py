"""Learning-rate experiment with a NumPy gradient reference and optional PyTorch."""

from __future__ import annotations

from collections.abc import Callable, Iterator
from concurrent.futures import CancelledError
from typing import TYPE_CHECKING

import numpy as np

from .data import gauss, nuisance_candidates, rng

if TYPE_CHECKING:
    import torch


def device() -> str | None:
    try:
        import torch
    except (ImportError, OSError):
        return None
    return "cuda" if torch.cuda.is_available() else "cpu"


def initial_weights(h: int, seed: int) -> tuple[np.ndarray, Callable[[], float]]:
    """Return the flat JS layout and the same stream continued for shuffling."""
    random = rng(seed)
    w = np.zeros(4 * h + 1)
    for i in range(4 * h):
        w[i] = gauss(random) * (1 if i < 2 * h else 0.5)
    return w, random


def loss_gradient(w: np.ndarray, samples: np.ndarray, wd: float) -> tuple[float, np.ndarray]:
    """Mean BCE with logits plus coupled L2 on every parameter, including biases."""
    h = (w.size - 1) // 4
    x, target = samples[:, :2], samples[:, 2]
    out = w[3*h:4*h]
    z = np.tanh(x @ w[:2*h].reshape(h, 2).T + w[2*h:3*h])
    logits = z @ out + w[-1]
    loss = np.mean(np.logaddexp(0, logits) - target * logits) + wd * (w @ w) / 2
    delta = (np.exp(-np.logaddexp(0, -logits)) - target) / len(x)
    hidden = delta[:, None] * out * (1 - z**2)
    grad = np.concatenate(((hidden.T @ x).ravel(), hidden.sum(0), z.T @ delta, [delta.sum()]))
    return float(loss), grad + wd * w


def initialize(model: torch.nn.Sequential, seed: int) -> Callable[[], float]:
    import torch

    h = model[0].out_features
    w, random = initial_weights(h, seed)
    with torch.no_grad():
        for parameter, values in zip(model.parameters(), np.split(w, [2*h, 3*h, 4*h]), strict=True):
            parameter.copy_(torch.from_numpy(values).reshape_as(parameter))
    return random


def batches(samples: torch.Tensor, order: list[int], random: Callable[[], float],
            batch_size: int) -> Iterator[torch.Tensor]:
    for i in range(len(order) - 1, 0, -1):
        j = int(random() * (i + 1))
        order[i], order[j] = order[j], order[i]
    for start in range(0, len(order), batch_size):
        yield samples[order[start:start + batch_size]]


def probabilities(model: torch.nn.Sequential, x: torch.Tensor) -> torch.Tensor:
    return model(x).squeeze(1).clamp(-30, 30).sigmoid()


def run(params: dict, seed: int, report: Callable[[float], None],
        cancelled: Callable[[], bool]) -> dict:
    def check_cancel() -> None:
        if cancelled():
            raise CancelledError

    check_cancel()
    target = device()
    if target is None:
        raise RuntimeError("PyTorch 없음 · 브라우저 엔진 사용 중")

    import torch
    from torch import nn

    p = params
    training, validation = nuisance_candidates(n_train=int(p["n"]), split="wafer")
    tr = torch.as_tensor(training, dtype=torch.float64, device=target)
    va = torch.as_tensor(validation, dtype=torch.float64, device=target)
    h = int(p["hid"])
    model = nn.Sequential(nn.Linear(2, h), nn.Tanh(), nn.Linear(h, 1))
    model.to(device=target, dtype=torch.float64)
    random = initialize(model, seed)
    optimizer = {"sgd": torch.optim.SGD, "adam": torch.optim.Adam}[p["opt"]]
    optim = optimizer(model.parameters(), lr=10 ** p["lr"], weight_decay=p["wd"])
    order = list(range(len(tr)))

    @torch.no_grad()
    def loss(rows: torch.Tensor) -> float:
        q = probabilities(model, rows[:, :2]).clamp(1e-7, 1 - 1e-7)
        return nn.functional.binary_cross_entropy(q, rows[:, 2]).item()

    lt, lv = [[0, loss(tr)]], [[0, loss(va)]]
    for epoch in range(1, int(p["ep"]) + 1):
        for batch in batches(tr, order, random, batch_size=2 ** int(p["bs"])):
            check_cancel()
            optim.zero_grad()
            logits = model(batch[:, :2]).squeeze(1)
            nn.functional.binary_cross_entropy_with_logits(logits, batch[:, 2]).backward()
            optim.step()
        lt.append([epoch, loss(tr)])
        lv.append([epoch, loss(va)])
        report(epoch / p["ep"])

    check_cancel()
    with torch.no_grad():
        pred = probabilities(model, va[:, :2]) >= p["t"]
        actual = va[:, 2].bool()
        tp = (pred & actual).sum().item()
        fp = (pred & ~actual).sum().item()
        size = 72
        axis = torch.arange(size, dtype=torch.float64, device=target) / size
        y, x = torch.meshgrid(axis, axis, indexing="ij")
        grid = torch.stack(((x - 0.5) * 3.6, (0.5 - y) * 3.2), dim=-1)
        surface = probabilities(model, grid.reshape(-1, 2)).tolist()
    vl = lv[-1][1]
    return {
        "p": p, "G": size, "map": surface, "va": validation.tolist(), "lt": lt, "lv": lv,
        "m": {"vl": vl, "cap": tp / actual.sum().item(), "nui": fp / max(1, tp + fp),
              "gap": vl - lt[-1][1]},
    }
