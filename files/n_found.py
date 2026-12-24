# requires: numpy
"""자동 라벨을 고쳐 학습하고 무작위 감사로 남은 오류의 범위를 확인합니다."""

from functools import lru_cache
from math import comb

import numpy as np

THRESHOLD = 0.5  # 이 점수 미만을 검수 (0~1)
AUDIT = 40  # 무작위 감사 장수 (40, 160, 320)
SEED = 100  # 연속 128개 시드의 시작값


def labeler(seed: int, confident: bool):
    rng = np.random.default_rng(seed)
    # 일반 정상, 반사 무늬, 뚜렷한 흠, 옅은 흠. 각 패턴 안에서 오류를 섞는다.
    x = np.repeat(np.arange(4), [740, 60, 120, 80])
    truth = x >= 2
    errors = np.zeros(len(x), bool)
    for pattern, count in [(1, 40), (3, 60)]:
        errors[rng.choice(np.flatnonzero(x == pattern), count, replace=False)] = True
    wrong, right = [rng.permutation(np.flatnonzero(errors == flag)) for flag in (True, False)]
    # 점수별 장수와 총 오류 수는 유지하고 오류 위치만 바꾼다.
    k = 10 if confident else 84
    score = np.full(len(x), .98)
    score[np.r_[wrong[:k], right[:200-k]]] = .58
    test = rng.choice(4, 2000, p=[.74, .06, .12, .08])
    return x, truth, truth ^ errors, score, test


def majority(x: np.ndarray, labels: np.ndarray) -> np.ndarray:
    return 2*np.bincount(x, weights=labels, minlength=4) > np.bincount(x, minlength=4)


@lru_cache(maxsize=None)
def interval(size: int, n: int, k: int) -> tuple[int, int]:
    """비복원 감사. 양쪽 꼬리가 각각 1/40 이상인 총 오류 건수를 남긴다."""
    if not 0 <= k <= n <= size:
        raise ValueError("감사 모집단, 표본 수와 오류 수를 확인하세요.")
    denominator = comb(size, n)

    def upper(observed: int) -> int:
        left, right = observed, size-n+observed
        while left < right:
            mid = (left+right+1)//2
            # 오류와 정답 중 짧은 쪽 꼬리만 정수로 합산한다.
            if observed <= n//2:
                mass = sum(comb(mid, i)*comb(size-mid, n-i) for i in range(observed+1))
            else:
                mass = denominator - sum(comb(size-mid, i)*comb(mid, n-i)
                                         for i in range(n-observed))
            if 40*mass >= denominator:
                left = mid
            else:
                right = mid-1
        return left

    return size-upper(n-k), upper(k)


def review(seed: int, threshold: float, audit: int, confident: bool):
    if not 0 <= threshold <= 1 or audit not in (40, 160, 320):
        raise ValueError("검수 문턱과 감사 장수를 확인하세요.")
    x, truth, auto, score, test = labeler(seed, confident)
    checked = score < threshold
    labels = np.where(checked, truth, auto)
    errors = labels != truth
    models = majority(x, labels)
    accuracy = (models[test] == (test >= 2)).mean()
    # 감사는 검수 직후의 스냅숏을 평가한다. 학습이나 추가 교정에 쓰지 않는다.
    pool = np.flatnonzero(~checked)
    size = len(pool)
    n = min(audit, size)
    sample = np.random.default_rng([seed, 1]).choice(pool, n, replace=False)
    k = int(errors[sample].sum())
    lo, hi = interval(size, n, k)
    estimate = size*k/n if n else 0
    minutes = (int(checked.sum())+n)*6/60
    passed = minutes <= 40 and hi <= 60 and accuracy >= .95
    return minutes, int(errors.sum()), accuracy, k, n, estimate, lo, hi, passed


if __name__ == "__main__":
    print(f"합성 데이터 · 학습 1000장 · 시험 2000장 · 시드 {SEED}~{SEED+127}")
    plans = [(0, 40), (.8, 40), (.8, 160), (.8, 320), (1, 160), (THRESHOLD, AUDIT)]
    for confident in (False, True):
        print("과신" if confident else "점수 보정")
        for threshold, audit in dict.fromkeys(plans):
            rows = [review(s, threshold, audit, confident) for s in range(SEED, SEED+128)]
            time, left, _, k, n, est, lo, hi, _ = rows[0]
            accuracy = np.mean([r[2] for r in rows])
            hits = sum(r[-1] for r in rows)
            print(f"문턱 {threshold:g} · 감사 예산 {audit}장 | {time:g}분 | 잔류 {left}건"
                  f" | 평균 시험 정확도 {accuracy:.1%} | 통과 {hits}/128")
            print(f"  첫 감사 {k}/{n}장" if n else "  검수 전수 · 감사 대상 없음",
                  f"· 전체 오류율 추정 {est/1000:.1%} · 95% 구간 {lo/1000:.1%}~{hi/1000:.1%}")
            if not confident and (threshold, audit) == (THRESHOLD, AUDIT):
                passed = hits >= 116
    print("보정 조건 과제", "달성" if passed else "미달")
