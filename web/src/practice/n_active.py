# requires: numpy
"""라벨 예산 곡선에서 경계 학습과 드문 결함 발견을 함께 확인합니다."""

import numpy as np

EXPLORE = 0  # 매 4장 중 코어셋으로 뽑을 장수 (0~4)
BUDGET = 12  # 초기 4장 포함 학습 예산 (4, 8, …, 36장)
SEED = 100  # 연속한 64개 시드의 시작값


def sample(rng: np.random.Generator, size: int):
    x = rng.uniform(-2, 2, size)
    y = rng.uniform(-1, 1, size)
    rare = rng.random(size) < .02
    x[rare] = rng.uniform(-3.2, -2.8, rare.sum())
    y[rare] = rng.uniform(3.3, 3.7, rare.sum())
    # 두 무차원 특징을 복소수의 실수부와 허수부에 저장한다.
    return x + 1j*y, (x > .45*y) | rare, rare


def dataset(seed: int):
    rng = np.random.default_rng(seed)
    pool = sample(rng, 400)
    test = sample(rng, 1200)
    anchors = np.array([-1.9-.6j, -1.9+.6j, .9-.6j, .9+.6j])
    features = np.concatenate([anchors, pool[0], test[0]])
    labels = np.concatenate([[False, False, True, True], pool[1], test[1]])
    rare = np.concatenate([np.zeros(4, bool), pool[2], test[2]])
    return features, labels, rare


def choose(d: np.ndarray, free: np.ndarray, features: np.ndarray,
           explore: int, rng: np.random.Generator) -> list[int]:
    if explore == -1:
        return rng.choice(np.flatnonzero(free), 4, replace=False).tolist()
    nearest = d.min(axis=0)
    margin = abs(d[0]-d[1])
    available = free.copy()
    batch = []
    for j in range(4):
        score = nearest if j < explore else -margin
        i = int(np.argmax(np.where(available, score, -np.inf)))
        batch.append(i)
        available[i] = False
        nearest = np.minimum(nearest, abs(features-features[i]))
    return batch


def curve(data: tuple, explore: int, seed: int) -> np.ndarray:
    features, labels, rare = data
    rng = np.random.default_rng([seed, 1])
    free = np.zeros(len(features), bool)
    free[4:404] = True
    test = np.arange(len(features)) >= 404
    selected = list(range(4))
    d = np.full((2, len(features)), np.inf)
    rows = []
    for budget in range(4, 37, 4):
        for i in selected[-4:]:
            c = int(labels[i])
            d[c] = np.minimum(d[c], abs(features-features[i]))
        predicted = d[1] < d[0]
        correct = predicted == labels
        rows.append([budget, rare[selected].any(), (predicted & test & rare).sum(),
                     (test & rare).sum(), correct[test].mean(), labels[selected].mean(),
                     labels[test].mean(), correct[selected].mean()])
        if budget < 36:
            batch = choose(d, free, features, explore, rng)
            free[batch] = False
            selected.extend(batch)
    return np.array(rows)


def summarize(rows: np.ndarray):
    capture = rows[:, 2].sum()/rows[:, 3].sum() if rows[:, 3].sum() else None
    return int(rows[:, 1].sum()), capture, *rows[:, 4:].mean(axis=0)


def goal(rows: np.ndarray) -> bool:
    found, capture, accuracy, *_ = summarize(rows)
    return (rows[0, 0] <= 20 and found >= .9*len(rows) and capture is not None
            and capture >= .9 and accuracy >= .96)


if __name__ == "__main__":
    if EXPLORE not in range(5) or BUDGET not in range(4, 37, 4):
        raise ValueError("탐색 장수와 학습 예산을 확인하세요.")
    print(f"합성 데이터 · 시드 {SEED}~{SEED+63} · 평가 1200장/회 별도")
    seeds = range(SEED, SEED+64)
    datasets = [dataset(s) for s in seeds]
    for count in dict.fromkeys([-1, 0, 4, 1, EXPLORE]):
        name = {-1: "무작위", 0: "불확실성", 4: "다양성"}.get(count, f"혼합 {count}/4")
        print(name, "| 예산 | 발견 시드 | 희귀 Capture | 평가 정확도 | 학습 결함률")
        curves = np.array([curve(data, count, s) for data, s in zip(datasets, seeds)])
        for group in curves.transpose(1, 0, 2):
            found, capture, accuracy, fraction, prevalence, training = summarize(group)
            rate = "미정" if capture is None else f"{capture:.1%}"
            print(f"{int(group[0, 0])}장 | {found}/64 | {rate} | {accuracy:.1%} | {fraction:.1%}")
            if count == EXPLORE and group[0, 0] == BUDGET:
                passed = goal(group)
                print(f"  선택 · 학습 정확도 {training:.1%} · 무작위 평가 결함률 {prevalence:.1%}")
    print(f"탐색 {EXPLORE}/4 · {BUDGET}장 과제", "달성" if passed else "미달")
