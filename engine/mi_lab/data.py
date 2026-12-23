"""Synthetic two-moon candidates with independent training and validation draws."""

import math
from collections.abc import Callable

import numpy as np

_MASK = 0xFFFFFFFF


def rng(seed: int) -> Callable[[], float]:
    """Match the prototype's uint32 arithmetic, including its zero seed rule."""
    state = seed & _MASK or 1

    def random() -> float:
        nonlocal state
        state = (state + 0x6D2B79F5) & _MASK
        t = ((state ^ (state >> 15)) * (1 | state)) & _MASK
        t = ((t + (t ^ (t >> 7)) * (61 | t)) & _MASK) ^ t
        return (t ^ (t >> 14)) / 2**32

    return random


def gauss(random: Callable[[], float]) -> float:
    return math.sqrt(-2 * math.log(1 - random())) * math.cos(2 * math.pi * random())


def _candidates(count: int, seed: int) -> np.ndarray:
    random = rng(seed)
    rows = np.empty((count, 3), dtype=np.float64)
    for row in rows:
        positive = random() < 0.4
        angle = random() * math.pi
        x, y = math.cos(angle) * 0.9, math.sin(angle) * 0.9
        row[0] = (x - 0.45 if positive else 0.45 - x) + 0.2 * gauss(random)
        row[1] = (y - 0.3 if positive else 0.25 - y) + 0.2 * gauss(random)
        row[2] = positive
    return rows


def nuisance_candidates(n_train: int, split: str = "wafer") -> tuple[np.ndarray, np.ndarray]:
    """Return [x, y, defect] rows. 'wafer' represents separate synthetic seeds."""
    if split != "wafer":
        raise ValueError("Only the synthetic wafer split is supported")
    return _candidates(n_train, 101), _candidates(400, 202)
