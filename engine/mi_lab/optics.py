"""Synthetic wafer inspection, with pre-gain decision statistics in DN."""

from collections.abc import Callable
from concurrent.futures import CancelledError
from dataclasses import dataclass
from math import pi, sqrt

import numpy as np

W, H = 96, 60
K = 0.12
BITS = 12


@dataclass(frozen=True)
class Config:
    mode: str
    wavelength_nm: float
    na: float
    pixel_nm: float
    exposure_e: float
    digital_gain: float
    defect_nm: float
    read_noise_e: float
    seed: int
    noise: bool

    @property
    def background_e(self) -> float:
        return self.exposure_e * (0.004 if self.mode == "DF" else 0.6)

    @property
    def sigma_nm(self) -> float:
        return 0.21 * self.wavelength_nm / self.na

    @property
    def sigma_dn(self) -> float:
        variance = self.background_e + self.read_noise_e**2 if self.noise else 0
        return K * sqrt(variance + 1 / (12 * K * K))


@dataclass(frozen=True)
class Image:
    config: Config
    mean_e: np.ndarray
    raw: np.ndarray

    @property
    def background_e(self) -> float:
        return self.config.background_e

    @property
    def display(self) -> np.ndarray:
        return np.clip(self.config.digital_gain * self.raw.astype(float), 0, 4095)


def adc(e: np.ndarray, k: float, bits: int) -> np.ndarray:
    return np.clip(np.floor(k * e + 0.5), 0, 2**bits - 1).astype(
        np.uint8 if bits == 8 else np.uint16
    )


def electrons(mu: np.ndarray, rng: np.random.Generator | None, read_noise_e: float = 6) -> np.ndarray:
    if rng is None:
        return mu
    return rng.poisson(mu) + read_noise_e * rng.standard_normal(mu.shape)


def _erf(x: np.ndarray) -> np.ndarray:
    # Use the prototype polynomial on both engines, including its behavior at zero.
    t = 1 / (1 + 0.3275911 * np.abs(x))
    poly = ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t
             - 0.284496736) * t + 0.254829592) * t
    y = 1 - poly * np.exp(-x * x)
    return np.where(x < 0, -y, y)


def _mean(c: Config, d: float, x: np.ndarray, y: np.ndarray) -> np.ndarray:
    scale = sqrt(2) * sqrt(c.sigma_nm**2 + d * d / 16)
    pitch = c.pixel_nm

    def fraction(offset: np.ndarray) -> np.ndarray:
        return 0.5 * (_erf((offset + pitch / 2) / scale) - _erf((offset - pitch / 2) / scale))

    dark = c.mode == "DF"
    contrast = min(1, (1.5 * d / c.wavelength_nm) ** 4) if dark else -0.27
    area = pi * d * d / (4 * pitch * pitch)
    fill = np.minimum(1, area * fraction(x) * fraction(y))
    return c.exposure_e * np.maximum(0, (0.004 if dark else 0.6) + contrast * fill)


def forward(
    *, mode: str, wavelength_nm: float, na: float, pixel_nm: float,
    exposure_e: float, digital_gain: float, defect_nm: float, read_noise_e: float = 6,
    seed: int = 7, noise: bool = True, report: Callable[[float], None] | None = None,
) -> Image:
    config = Config(mode, wavelength_nm, na, pixel_nm, exposure_e, digital_gain,
                    defect_nm, read_noise_e, seed, noise)
    mu = np.full((H, W), config.background_e, dtype=float)
    offsets = np.arange(-13, 14, dtype=float) * pixel_nm
    mu[17:44, 35:62] = _mean(config, defect_nm, offsets, offsets[:, None])
    rng = np.random.default_rng(seed) if noise else None
    raw = np.empty((H, W), dtype=np.uint16)
    for y in range(0, H, 6):
        rows = slice(y, y + 6)
        raw[rows] = adc(electrons(mu[rows], rng, read_noise_e), K, BITS)
        if report:
            report((y + 6) / H)
    return Image(config, mu, raw)


def pod(
    config: Config, *, size_nm: float, trials: int = 400, k: float = 5,
) -> tuple[float, tuple[float, float]]:
    """Return detection fraction and the 95% Wilson interval for sampled trials."""
    if trials <= 0:
        raise ValueError("trials must be positive")
    if config.noise:
        rng = np.random.default_rng([config.seed, int(size_nm)])
        x, y = rng.random((2, trials))
    else:
        if trials != 400:
            raise ValueError("noiseless POD requires a 20 by 20 grid")
        rng = None
        axis = (np.arange(20) + 0.5) / 20
        x, y = axis, axis[:, None]
    mu = _mean(config, size_nm, (x - 0.5) * config.pixel_nm, (y - 0.5) * config.pixel_nm)
    raw = adc(electrons(mu, rng, config.read_noise_e), K, BITS)
    hits = np.count_nonzero(np.abs((raw - K * config.background_e) / config.sigma_dn) > k)
    rate = int(hits) / trials
    z = 1.959963984540054
    denom = 1 + z**2 / trials
    center = (rate + z**2 / (2 * trials)) / denom
    radius = z * sqrt((rate * (1 - rate) + z**2 / (4 * trials)) / trials) / denom
    # Preserve the exact Wilson endpoints despite roundoff in center ± radius.
    return rate, (0.0 if hits == 0 else center - radius,
                  1.0 if hits == trials else center + radius)


def simulate(
    params: dict, seed: int = 7, *, read_noise_e: float = 6, noise: bool = True,
    report: Callable[[float], None] | None = None,
) -> dict:
    p = params
    img = forward(
        mode=p["mode"], wavelength_nm=p["wl"], na=p["na"], pixel_nm=p["px"],
        exposure_e=p["expo"], digital_gain=p["gain"], defect_nm=p["size"],
        read_noise_e=read_noise_e, noise=noise, seed=seed,
        report=(lambda v: report(0.25 * v)) if report else None,
    )
    bg = K * img.background_e
    sd = img.config.sigma_dn
    dif = (img.raw - bg) / sd
    quiet = (adc(img.mean_e, K, BITS) - bg) / sd
    y, x = np.ogrid[:H, :W]
    outside = (np.abs(x - 48) > 4) | (np.abs(y - 30) > 4)
    fp = np.count_nonzero(outside & (np.abs(dif) > p["k"]) & (np.abs(quiet) <= p["k"]))
    center = np.clip(K * img.mean_e[30, 48], 0, 4095)
    cnr = abs(center - np.clip(bg, 0, 4095)) / sd
    curve = []
    for d in range(30, 501, 10):
        rate, _ = pod(img.config, size_nm=d, trials=400, k=p["k"])
        curve.append([d, rate])
        if report:
            report(0.25 + 0.75 * len(curve) / 48)
    metrics = dict(cnr=float(cnr), pod=curve[int((p["size"] - 30) / 10)][1],
                   psf=2.355 * img.config.sigma_nm, fp=int(fp))
    return dict(p=p, m=metrics, W=W, H=H, raw=img.raw.ravel().tolist(),
                dif=dif.ravel().tolist(), cur=curve)


def run(params: dict, seed: int, report: Callable[[float], None],
        cancelled: Callable[[], bool]) -> dict:
    def checkpoint(value: float) -> None:
        if cancelled():
            raise CancelledError
        report(value)

    checkpoint(0)
    return simulate(params, seed, report=checkpoint)
