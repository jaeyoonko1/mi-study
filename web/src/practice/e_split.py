"""같은 분류기로 이미지 무작위 분할과 웨이퍼 단위 분할의 정확도를 비교합니다."""

import numpy as np

SEED = 7  # 데이터와 분할을 다시 만들 때 쓸 시드
TILES = 20  # 웨이퍼 한 장에서 자른 이미지 수
BACKGROUND = 1.0  # 같은 웨이퍼가 공유하는 배경의 세기
SIGNAL = 0.6  # 결함이 첫 번째 특징에 더하는 값

rng = np.random.default_rng(SEED)
wafers = np.arange(40)
wafer = np.repeat(wafers, TILES)
# 이 예에서는 웨이퍼 전체에 생기는 막 이상을 검사한다. 절반이 불량이다.
bad = rng.permutation(wafers) < 20
label = bad[wafer]
texture = rng.normal(size=(40, 6))
features = BACKGROUND * texture[wafer] + rng.normal(0, 0.2, (len(wafer), 6))
features[:, 0] += SIGNAL * label


def evaluate(name: str, test: np.ndarray) -> None:
    train = ~test
    # 시험 이미지와 여섯 특징의 거리가 가장 가까운 학습 이미지의 라벨을 쓴다.
    reference = features[train]
    answers = label[train]
    predictions = []
    for image in features[test]:
        distance = np.sum((reference - image) ** 2, axis=1)
        predictions.append(answers[np.argmin(distance)])
    hits = np.count_nonzero(predictions == label[test])
    shared = np.intersect1d(wafer[train], wafer[test])
    print(f"{name} | 중복 웨이퍼 {len(shared)}장 | 시험 불량 {label[test].sum()}개"
          f" | 정답 {hits}/{test.sum()} | 정확도 {hits / test.sum():.3%}")


print("합성 데이터 · 웨이퍼 40장 · 시험 비율 20%")
evaluate("이미지 무작위", rng.permutation(len(wafer)) < 8 * TILES)
evaluate("웨이퍼 단위", np.isin(wafer, rng.permutation(wafers)[:8]))
