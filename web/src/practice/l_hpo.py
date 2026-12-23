# requires: numpy
"""같은 48회 예산에서 탐색 폭과 반복 수를 정하고 검증 1등의 낙관을 측정합니다."""

import numpy as np

SCALE = "선형"  # 무작위 과제의 눈금 (선형, 로그)
REPEATS = 1  # 설정당 독립 학습·검증 묶음 수 (1, 2, 4, 8)
SEED = 100  # 연속 256개 실험의 첫 시드


def coverage(q: float, n: int) -> float:
    if not 0 <= q <= 1 or n < 0:
        raise ValueError("상위 비율과 추출 수를 확인하세요.")
    return 1 - (1 - q)**n


def candidates(unit: np.ndarray, scale: str) -> np.ndarray:
    if scale == "로그":
        return 10**(-3 + 6*unit)
    if scale == "선형":
        return .001 + (1000-.001)*unit
    raise ValueError("눈금은 로그 또는 선형입니다.")


def fit(train: np.ndarray, penalty: np.ndarray) -> np.ndarray:
    # 한 행은 독립 측정 8개다. 앞뒤 네 패턴의 감쇠를 따로 고른다.
    return train / (1 + np.repeat(penalty, 4, axis=-1))


def search(data: np.ndarray, settings: np.ndarray, stages: tuple[int, ...]):
    # 단계마다 살아남은 후보만 추가 시드에서 평가한다.
    ids = np.arange(len(settings))
    total = np.zeros(len(ids))
    start = cost = 0
    for stop in stages:
        train, valid, _ = data[:, start:stop]
        pred = fit(train, settings[ids, None, :])
        total[ids] += ((pred-valid)**2).mean(axis=-1).sum(axis=1)
        cost += len(ids)*(stop-start)
        ids = ids[np.argsort(total[ids], kind="stable")]
        if stop != stages[-1]:
            ids = ids[:len(ids)//2]
        start = stop
    winner = ids[0]
    # 같은 예측을 독립 재측정과 비교한다. 선택에는 이 값을 쓰지 않는다.
    train, _, audit = data[:, :start]
    pred = fit(train, settings[winner])
    return total[winner]/start, ((pred-audit)**2).mean(), cost, winner


def experiment(seed: int, scale: str, repeats: int) -> dict:
    if repeats not in (1, 2, 4, 8):
        raise ValueError("반복 수는 1, 2, 4, 8 중 하나입니다.")
    rng = np.random.default_rng(seed)
    truth = np.array([3, -3, 3, -3, .2, -.2, .2, -.2])  # nm
    data = truth + rng.normal(size=(3, 8, 8))
    unit = rng.random((48, 2))
    grid = np.array([(a, b) for a in np.linspace(0, 1, 4) for b in (0, .5, 1)])
    plans = {
        "격자": (grid, "로그", (4,)),
        "무작위": (unit[:12], "로그", (4,)),
        "연속 반감": (unit[:24], "로그", (1, 2, 4)),
        "한 번씩": (unit, "로그", (1,)),
        "선택": (unit[:48//repeats], scale, (repeats,)),
    }
    results = {}
    for name, (u, axis, stages) in plans.items():
        params = candidates(u, axis)
        val, audit, cost, idx = search(data, params, stages)
        results[name] = (val, audit, cost, *params[idx])
    return results


if __name__ == "__main__":
    runs = [experiment(s, SCALE, REPEATS) for s in range(SEED, SEED+256)]
    print(f"합성 데이터 · 선폭 v1 · 시드 {SEED}~{SEED+255} · 선택 {SCALE} {REPEATS}회")
    print("방법 | 비용 | 평균 검증 / 재측정 / 낙관 / 재측정 표준편차 (nm²)")
    for name in runs[0]:
        val, audit, cost, x, y = np.array([run[name] for run in runs]).T
        gap = (audit-val).mean()
        print(f"{name} | {int(cost[0])}회 | {val.mean():.3f} / {audit.mean():.3f}"
              f" / {gap:+.3f} / {audit.std(ddof=1):.3f}")
        print(f"  첫 시드 감쇠 {x[0]:.4g}, {y[0]:.4g}")
        if name == "선택":
            reliable = audit.mean() <= 1.85 and abs(gap) <= .12
    n = 48//REPEATS
    hit = coverage(.1, n)
    print(f"무작위 {n}개 · 해당 눈금의 상위 10% 포함 확률 {hit:.1%}")
    passed = hit >= .70 and reliable
    print("선택 과제", "달성" if passed else "미달")
