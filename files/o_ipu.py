"""같은 판정 지도를 프레임과 줄 단위로 만들고 창 크기와 전송 예산을 맞춥니다."""

import numpy as np

K = 5  # 합성곱 한 변, 3~15 px 홀수
WIDTH = 256  # 카메라 왼쪽부터 읽는 폭, 192~256 px
RATE = 100000  # 줄/s
CUT = 965  # 이 값보다 어두우면 후보(DN)


def scene(width: int) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    y, x = np.indices((128, width))
    dark = 25 + x % 7
    flat = dark + 800 + (x * 47 + y * 13) % 401
    signal = 1000 - 72 * ((x - 156)**2 + (y - 63)**2 < 12**2)
    signal -= 55 * ((x >= 207) & (x < 211))
    signal[(17*x + 19*y) % 257 == 0] = 2000
    raw = dark + (signal * (flat - dark) + 500) // 1000
    return tuple(a.astype(np.uint16) for a in (raw, dark, flat))


def ffc(raw: np.ndarray, dark: np.ndarray, flat: np.ndarray) -> np.ndarray:
    span = flat.astype(np.int64) - dark
    if np.any(span <= 0):
        raise ValueError("플랫은 다크보다 커야 합니다")
    value = (raw.astype(np.int64) - dark) * 1000
    return np.clip((value + span // 2) // span, 0, 65535).astype(np.uint16)


def median(a: np.ndarray) -> np.ndarray:
    windows = np.lib.stride_tricks.sliding_window_view(a, (3, 3))
    return np.median(windows, axis=(-2, -1)).astype(np.uint16)


def box(a: np.ndarray, k: int) -> np.ndarray:
    windows = np.lib.stride_tricks.sliding_window_view(a, (k, k))
    total = windows.sum(axis=(-2, -1), dtype=np.int64)
    return ((total + k*k//2) // (k*k)).astype(np.uint16)


def frame(data: tuple, k: int, cut: int) -> np.ndarray:
    return (box(median(ffc(*data)), k) < cut).astype(np.uint8)


def stream(rows, k: int, cut: int):
    # 고정 길이 원형 버퍼. 두 필터 모두 줄의 순서를 바꿔도 값이 같다.
    for i, (raw, dark, flat) in enumerate(rows):
        if i == 0:
            first = np.empty((3, len(raw)), np.uint16)
            second = np.empty((k, len(raw)-2), np.uint16)
        first[i % 3] = ffc(raw, dark, flat)
        if i >= 2:
            second[(i-2) % k] = median(first)[0]
        if i >= k+1:
            yield (box(second, k)[0] < cut).astype(np.uint8)


def budget(w: int, k: int, rate: int) -> tuple:
    if not (192 <= w <= 256 and 3 <= k <= 15 and k % 2 and rate > 0):
        raise ValueError("폭, 홀수 창, 양의 줄 속도를 확인하세요")
    # 입력과 각 단계 출력의 크기(B). 보정표와 필터 내부 산술 임시 공간 제외.
    a = w * 128
    b = (w-2) * 126
    c = (w-k-1) * (127-k)
    sizes = [2*a, 2*a, 2*b, 2*c, c]
    peak = max(x+y for x, y in zip(sizes, sizes[1:]))
    ring = 2 * (3*w + k*(w-2))
    return ring, peak, sizes[0], c, sum(sizes[1:-1])*2


def meets_budget(w: int, k: int) -> bool:
    ring, _, incoming, outgoing, _ = budget(w, k, RATE)
    return w >= 220 and k >= 9 and ring <= 5500 and incoming + outgoing <= 82000


def main() -> None:
    ring, peak, incoming, outgoing, extra = budget(WIDTH, K, RATE)
    data = scene(WIDTH)
    raw, dark, flat = data
    ref = frame(data, K, CUT)
    result = np.stack(list(stream(zip(*data), K, CUT)))  # 검증용 수집
    assert np.array_equal(ref, result)
    swapped = ffc(median(raw), dark[1:-1, 1:-1], flat[1:-1, 1:-1])
    early = median(ffc(*data)) < CUT
    vote = box(early.astype(np.uint16), K)
    print(f"합성 데이터 · {WIDTH}×128 px · {K}×{K} 합성곱")
    print(f"출력 {ref.shape[1]}×{len(ref)} px · 후보 {ref.sum()} px · 불일치 {np.count_nonzero(ref != result)} px")
    print(f"중앙값 먼저 {np.count_nonzero((box(swapped, K) < CUT) != ref)} px 차이"
          f" · 임계값 먼저 {np.count_nonzero(vote != ref)} px 차이")
    for name, lines, size, delay in [("프레임", 256, peak, 128), ("스트림", 3+K, ring, K+2)]:
        print(f"{name} | 버퍼 {lines}줄 · {size} B | 첫 출력 대기 {delay}줄 · {delay*1e6/RATE:.2f} µs")
    fps = RATE / 128
    print(f"입력 {incoming*fps/1e6:.3f} MB/s · 출력 {outgoing*fps/1e6:.3f} MB/s"
          f" · 프레임 중간 왕복 {extra*fps/1e6:.3f} MB/s")
    print(f"입출력 합 {incoming+outgoing} B/장")
    print("창 9 px 이상 · 폭 220 px 이상 · 링 5500 B 이하 · 입출력 82000 B/장 이하")
    print("과제 달성" if meets_budget(WIDTH, K) else "과제 미달")
    for name, w, k in [("넓은 시야", 256, 9), ("두 예산", 222, 9), ("큰 창", 222, 11)]:
        size, _, rx, tx, _ = budget(w, k, RATE)
        status = "달성" if meets_budget(w, k) else "미달"
        print(f"{name} | 폭 {w} px · 창 {k} px | 링 {size} B · 입출력 {rx+tx} B/장 | {status}")


if __name__ == "__main__":
    main()
