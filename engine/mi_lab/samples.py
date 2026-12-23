"""Synthetic die pair with subpixel optics and ordered defect matching."""

from collections.abc import Callable
from concurrent.futures import CancelledError
from math import sqrt

import cv2
import numpy as np

from .optics import adc, electrons

W, H = 132, 92
DEFECTS = ((35, 24, 2.2, -70), (82, 60, 1.7, 58), (112, 33, 1.4, -52))
# Combining the normalized PSF with the pixel average gives 16 taps per axis.
_PSF = np.exp(-np.arange(-6, 7, dtype=float) ** 2 / 8)
_WEIGHTS = np.convolve(_PSF / _PSF.sum(), np.full(4, 0.25))


def _edge(v: np.ndarray, width: float) -> np.ndarray:
    return 1 / (1 + np.exp(3.2 * (np.abs(v) - width)))


def _integrate(
    reference: bool, shift: tuple[float, float], cd_delta: float, brightness: float,
    report: Callable[[float], None] | None,
) -> np.ndarray:
    dx, dy = shift if reference else (0, 0)
    cd = cd_delta if reference else 0
    x = np.arange(4 * (W - 1) + 16) / 4 - 1.875 + dx
    line = _edge(x % 14 - 7, 3 + cd / 2)
    gx = x % 28 - 14
    result = np.empty((H, W), dtype=float)
    for start in range(0, H, 8):
        stop = min(start + 8, H)
        y = np.arange(4 * start, 4 * (stop - 1) + 16)[:, None] / 4 - 1.875 + dy
        hole = _edge(np.sqrt(gx**2 + (y % 23 - 11.5) ** 2), 3.4 + cd / 2)
        light = 58 + 92 * line + 60 * hole * (1 - 0.4 * line)
        if reference:
            light *= 1 + brightness
        else:
            for cx, cy, s, h in DEFECTS:
                if y[-1, 0] < cy - 4 * s or y[0, 0] > cy + 4 * s:
                    continue
                rho2 = (x - cx) ** 2 + (y - cy) ** 2
                mask = rho2 <= 16 * s * s
                light[mask] += h * np.exp(-rho2[mask] / (2 * s * s))
        horizontal = np.zeros((len(y), W))
        for j, weight in enumerate(_WEIGHTS):
            horizontal += weight * light[:, j:j + W * 4:4]
        rows = result[start:stop]
        rows.fill(0)
        for j, weight in enumerate(_WEIGHTS):
            rows += weight * horizontal[j:j + len(rows) * 4:4]
        if report:
            report((0.4 if reference else 0) + 0.4 * stop / H)
    return result


def die_pair(
    *, shift: tuple[float, float], cd_delta: float, brightness: float, noise_dn: float,
    read_noise_e: float = 6, noise: bool = True, seed: int = 7,
    report: Callable[[float], None] | None = None,
) -> tuple[np.ndarray, np.ndarray]:
    """Return two 8-bit DN images. Brightness is fractional, noise_dn is RMS at 100 DN."""
    test, ref = (_integrate(reference, shift, cd_delta, brightness, report)
                 for reference in (False, True))
    n = noise_dn if noise else 0
    k = 2 * n**2 / (100 + sqrt(10000 + 4 * read_noise_e**2 * n**2)) if n else 0.1
    rng = np.random.default_rng(seed) if n else None
    images = np.empty((2, H, W), dtype=np.uint8)
    for start in range(0, H, 8):
        stop = min(start + 8, H)
        for index, light in enumerate((test, ref)):
            mu = np.maximum(0, light[start:stop]) / k
            images[index, start:stop] = adc(electrons(mu, rng, read_noise_e), k, 8)
        if report:
            report(0.8 + 0.15 * stop / H)
    return images[0], images[1]


def classify(diff: np.ndarray, th: float, ar: float) -> tuple[np.ndarray, int, int]:
    mask = (np.abs(diff) > th).astype(np.uint8)
    # SAUF numbers components in row-major order, so equal distances retain the first.
    count, labels, stats, centers = cv2.connectedComponentsWithStatsWithAlgorithm(
        mask, 8, cv2.CV_32S, cv2.CCL_SAUF
    )
    keep = np.flatnonzero(stats[1:, cv2.CC_STAT_AREA] >= ar) + 1
    classes = np.zeros(count, dtype=np.uint8)
    classes[keep] = 2
    tp = 0
    for cx, cy, _, _ in DEFECTS:
        unused = keep[classes[keep] == 2]
        if not unused.size:
            break
        distances = (centers[unused, 0] - cx) ** 2 + (centers[unused, 1] - cy) ** 2
        nearest = np.argmin(distances)
        if distances[nearest] < 25:
            classes[unused[nearest]] = 1
            tp += 1
    return classes[labels], tp, len(keep) - tp


def simulate(
    params: dict, seed: int = 7, *, read_noise_e: float = 6, noise: bool = True,
    report: Callable[[float], None] | None = None,
) -> dict:
    p = params
    test, ref = die_pair(
        shift=(p["dx"], p["dy"]), cd_delta=p["cd"], brightness=p["br"] / 100,
        noise_dn=p["ns"], seed=seed, noise=noise, read_noise_e=read_noise_e, report=report,
    )
    diff = test.astype(float) - ref.astype(float)
    cls, tp, fp = classify(diff, th=p["th"], ar=p["ar"])
    metrics = dict(tp=tp, fp=fp, rms=sqrt(np.mean(diff**2)))
    if report:
        report(1)
    return dict(p=p, m=metrics, W=W, H=H, A=test.ravel().tolist(), Bb=ref.ravel().tolist(),
                D=diff.ravel().tolist(), cls=cls.ravel().tolist())


def run(params: dict, seed: int, report: Callable[[float], None],
        cancelled: Callable[[], bool]) -> dict:
    def checkpoint(value: float) -> None:
        if cancelled():
            raise CancelledError
        report(value)

    checkpoint(0)
    return simulate(params, seed, report=checkpoint)
