# requires: numpy
"""반복 배선과 고유 마크에서 특징점 정합이 한 피치 틀리는 횟수를 비교합니다."""

import math

import numpy as np
from numpy.lib.stride_tricks import sliding_window_view

MARK = 0  # 선택한 고유 마크 폭 (0, 48, 66, 72 px)
RATIO = 0.75  # 최근접 거리 / 두 번째 거리의 상한
TOL = 1.0  # 합의에 허용할 거리 (px)
SEED = 100  # 연속한 12개 시드의 시작값


def images(seed: int, width: int) -> tuple[np.ndarray, np.ndarray]:
    rng = np.random.default_rng(seed)
    # 피치 24 px인 배선. 시료만 이동하고 센서의 고정 패턴은 같은 자리에 남는다.
    tile = rng.integers(0, 2, (24, 8))
    sample = np.tile(tile.astype(float).repeat(3, 0).repeat(3, 1), (1, 6))
    mark = (rng.integers(0, 5, (24, 24))/4).repeat(3, 0).repeat(3, 1)
    sample[:, 24:24+width] = mark[:, :width]
    fixed = rng.normal(0, 6, sample.shape)
    return tuple(50 + 130*np.roll(sample, dx, axis=1) + fixed
                 + rng.normal(0, 0.8, sample.shape) for dx in (0, 24))


def features(image: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    gy, gx = np.gradient(image)

    def box(a: np.ndarray) -> np.ndarray:
        rows = a[:-2] + a[1:-1] + a[2:]
        return rows[:, :-2] + rows[:, 1:-1] + rows[:, 2:]

    a, b, c = box(gx*gx), box(gx*gy), box(gy*gy)
    score = (a+c-np.hypot(a-c, 2*b))/2
    # 7 × 7 국소 최대. 원본 좌표에서 기술자 반경 6 px를 확보한다.
    vertical = sliding_window_view(score, 7, axis=0).max(axis=-1)
    peak = sliding_window_view(vertical, 7, axis=1).max(axis=-1)
    y, x = np.nonzero((score[3:-3, 3:-3] == peak) & (peak > 3000))
    y, x = y+4, x+4
    valid = (x>=6) & (x<image.shape[1]-6) & (y>=6) & (y<image.shape[0]-6)
    y, x = y[valid], x[valid]
    # 두 영상에서 같은 128쌍의 밝기를 비교한다.
    dy, dx = np.random.default_rng(7).integers(-6, 7, (2, 2, 128))
    first, second = image[y[:, None]+dy[:, None], x[:, None]+dx[:, None]]
    return x + 1j*y, first < second


def matches(a: np.ndarray, b: np.ndarray, ratio: float) -> tuple[np.ndarray, np.ndarray]:
    if len(b) < 2:
        return np.array([], int), np.array([], int)
    d = np.count_nonzero(a[:, None] != b[None, :], axis=2)
    best = np.argsort(d, axis=1, kind="stable")[:, :2]
    first, second = np.take_along_axis(d, best, axis=1).T
    keep = np.flatnonzero(first < ratio*second)
    return keep, best[keep, 0]


def trials(prob: float, good: int, total: int) -> int:
    # 한 회 안에서 서로 다른 두 쌍을 뽑고 회차끼리는 독립이다.
    if not (0 < prob < 1 and 2 <= good <= total):
        raise ValueError("목표 확률은 0과 1 사이, 올바른 대응은 최소 두 쌍이어야 합니다.")
    success = good*(good-1)/(total*(total-1))
    return 1 if success == 1 else math.ceil(math.log1p(-prob)/math.log1p(-success))


def ransac(x: np.ndarray, y: np.ndarray, seed: int) -> tuple[complex, complex, int] | None:
    if len(x) < 2:
        return None
    rng = np.random.default_rng(seed)
    n = trials(0.99, 40, 100)
    i = rng.integers(len(x), size=n)
    j = (i+rng.integers(1, len(x), size=n)) % len(x)
    valid = (x[i] != x[j]) & (y[i] != y[j])
    if not valid.any():
        return None
    i, j = i[valid], j[valid]
    a = (y[j]-y[i])/(x[j]-x[i])
    b = y[i]-a*x[i]
    errors = abs(a[:, None]*x+b[:, None]-y)
    keep = errors <= TOL
    mask = keep[keep.sum(axis=1).argmax()]
    # 합의 집합에서 복소 최소제곱으로 배율·회전과 이동을 다시 맞춘다.
    u, v = x[mask], y[mask]
    if len(u) < 2 or np.all(u == u[0]):
        return None
    z = u-u.mean()
    scale = np.vdot(z, v-v.mean())/np.vdot(z, z).real
    offset = v.mean()-scale*u.mean()
    return scale, offset, int(np.count_nonzero(abs(scale*x+offset-y) <= TOL))


def inspect(seed: int, width: int, ratio: float) -> tuple[str, int, int]:
    ref, obs = images(seed, width)
    x, a = features(ref)
    y, b = features(obs)
    i, j = matches(a, b, ratio)
    result = ransac(x[i], y[j], seed+1000)
    if result is None:
        return "기타", len(i), 0
    scale, offset, count = result
    # 정합에 넣지 않은 네 좌표에서 참이동 +24 px와 한 피치 뒤의 0 px를 구분한다.
    probe = np.array([12.5+12j, 108.5+12j, 12.5+60j, 108.5+60j])
    shift = (scale-1)*probe+offset
    status = "정답" if max(abs(shift-24)) <= 1 else "한 피치" if max(abs(shift)) <= 1 else "기타"
    return status, len(i), count


if __name__ == "__main__":
    if MARK not in (0, 48, 66, 72) or not (0 < RATIO <= 1) or TOL <= 0:
        raise ValueError("마크 폭과 비율 상한, 양수인 거리 허용값을 확인하세요.")
    print(f"합성 데이터 · 시드 {SEED}~{SEED+11} · 참이동 (+24, 0) px")
    print(f"40/100쌍 가정 · RANSAC {trials(.99, 40, 100)}회")
    presets = [(w, RATIO) for w in (0, 48, 66, 72)] + [(66, 0.85), (MARK, RATIO)]
    for width, ratio in dict.fromkeys(presets):
        rows = [inspect(seed, width, ratio) for seed in range(SEED, SEED+12)]
        status, pairs, votes = zip(*rows)
        right, wrong = status.count("정답"), status.count("한 피치")
        print(f"마크 {width} px · 비율 {ratio} | 비율 통과 {sum(pairs)}쌍 | 합의 {sum(votes)}쌍"
              f" | 정답 {right}회 | 한 피치 {wrong}회 | 기타 {12-right-wrong}회")
        if (width, ratio) == (MARK, RATIO):
            passed = width <= 66 and right == 12
    print(f"선택 {MARK} px · 비율 {RATIO} · 과제", "달성" if passed else "미달")
