# requires: numpy
"""축약 합성 KLARF를 읽고 별도 기준 마크로 두 장비의 결함 지도를 맞춥니다."""

import numpy as np

ALIGN = False  # 독립 마크로 닮음 변환 보정
RADIUS = 20  # 짝을 허용할 거리 (0~100 µm)
READ_AS = "정상"  # 정상, 노치, 원점, 단위, Y축


def encode(points: np.ndarray, unit: str) -> str:
    # 교육용 문법이다. 길이 단위와 축 규약은 파일 밖의 장비별 약속이다.
    factor = {"nm": 1000, "µm": 1}[unit]
    pitch, origin, center = 2000+2000j, 120+80j, 6000+6000j

    def pair(z: complex) -> str:
        return f"{z.real*factor:.6f} {z.imag*factor:.6f}"

    lines = ["FileVersion DEMO", "DiePitch "+pair(pitch), "DieOrigin "+pair(origin),
             "SampleCenterLocation "+pair(center), "DefectRecordSpec 4 i j u v", "DefectList"]
    records = []
    for p in points:
        z = p+center-origin
        i, j = int(z.real//pitch.real), int(z.imag//pitch.imag)
        records.append(f"{i} {j} "+pair(z-i*pitch.real-1j*j*pitch.imag))
    lines[-1] += "\n"+"\n".join(records)
    lines.append(f"SummaryList {len(records)}")
    return ";\n".join(lines)+";"


def parse(text: str, unit: str, mode: str = "정상") -> np.ndarray:
    sections = [s.split() for s in text.strip().split(";")]
    if len(sections) != 8 or sections[-1] or sections[0] != ["FileVersion", "DEMO"]:
        raise ValueError("파일 끝, 버전 또는 구역 수 오류")
    if sections[4] != "DefectRecordSpec 4 i j u v".split() or sections[5][:1] != ["DefectList"]:
        raise ValueError("레코드 정의 또는 목록 오류")
    summary = sections[6]
    if len(summary) != 2 or summary[0] != "SummaryList":
        raise ValueError("요약 누락")
    count = int(summary[1])
    records = sections[5][1:]
    if count < 0 or len(records) != 4*count:
        raise ValueError("레코드 수 불일치")
    if unit not in ("nm", "µm") or mode not in ("정상", "노치", "원점", "단위", "Y축"):
        raise ValueError("길이 단위와 좌표 규약을 확인하세요.")

    def field(index: int, name: str) -> complex:
        row = sections[index]
        if len(row) != 3 or row[0] != name:
            raise ValueError(name+" 누락")
        z = complex(float(row[1]), float(row[2]))
        if not np.isfinite(z):
            raise ValueError(name+" 길이 오류")
        return z

    pitch = field(1, "DiePitch")
    origin = field(2, "DieOrigin")
    center = field(3, "SampleCenterLocation")
    if pitch.real <= 0 or pitch.imag <= 0:
        raise ValueError("피치는 양수여야 합니다.")
    points = []
    for k in range(0, len(records), 4):
        i, j, u, v = records[k:k+4]
        u, v = float(u), float(v)
        if not (0 <= u < pitch.real and 0 <= v < pitch.imag):
            raise ValueError("다이 내부 좌표 범위 오류")
        z = complex(int(i)*pitch.real+u, int(j)*pitch.imag+v)
        points.append(z+(0 if mode == "원점" else origin)-center)
    p = np.array(points, dtype=complex)
    if unit == "nm" and mode != "단위":
        p /= 1000
    if mode == "노치":
        return 1j*p
    return p.conj() if mode == "Y축" else p


def fit(a: np.ndarray, b: np.ndarray) -> tuple[complex, complex]:
    if len(a) != len(b) or len(a) < 2:
        raise ValueError("기준 마크 쌍 부족")
    x, y = a-a.mean(), b-b.mean()
    if not np.vdot(x, x).real:
        raise ValueError("마크 간격이 0입니다.")
    scale = np.vdot(x, y)/np.vdot(x, x).real
    if not np.isfinite(scale) or scale == 0:
        raise ValueError("마크 변환 퇴화")
    return scale, b.mean()-scale*a.mean()


def match(a: np.ndarray, b: np.ndarray, radius: float) -> list:
    if not 0 <= radius <= 100:
        raise ValueError("허용 거리는 0~100 µm입니다.")
    distances = abs(a[:, None]-b)
    edges = sorted((distances[i, j], i, j) for i, j in zip(*np.where(distances <= radius)))
    used_a, used_b, pairs = set(), set(), []
    for _, i, j in edges:
        if i not in used_a and j not in used_b:
            used_a.add(i)
            used_b.add(j)
            pairs.append((i, j))
    return pairs


def study(align: bool, radius: float, mode: str):
    a = np.array([-4400+2700j, -2300+2700j, 600+2700j, 3400+2700j,
                  -3700-1700j, 2800-2400j, 1400+600j, -800-3100j])
    # 앞 여섯 건만 같은 결함이다. 7번째는 8 µm 떨어진 별개 결함이다.
    other = np.r_[a[:6]+[.5, .9j, -1.5, -2j, 2.5, 3j], a[6]+8, 4300-800j, -1500+300j]
    marks = np.array([-4500-4000j, 4200-3800j, 100+4500j])

    def device(z: np.ndarray) -> np.ndarray:
        return 1.0004*np.exp(1j*np.deg2rad(.1))*z + 35-22j

    scale, offset = fit(marks, device(marks))
    ref = parse(encode(a, "µm"), "µm")
    obs = parse(encode(device(other), "nm"), "nm", mode)
    if align:
        obs = (obs-offset)/scale
    pairs = match(ref, obs, radius)
    correct = sum(i == j and i < 6 for i, j in pairs)
    # 독립 균일 귀무 모형. 모든 A 중심의 원이 12 mm 정사각형 안에 있다.
    expected = len(ref)*len(obs)*np.pi*(radius/12000)**2
    return ref, obs, pairs, correct, expected, scale, offset


def wafer_map(a: np.ndarray, b: np.ndarray, pairs: list) -> list[str]:
    cells = [["." for _ in range(6)] for _ in range(6)]
    used_a, used_b = {i for i, j in pairs}, {j for i, j in pairs}

    def put(z: complex, symbol: str) -> None:
        col, row = int((z.real+6000)//2000), int((z.imag+6000)//2000)
        if 0 <= col < 6 and 0 <= row < 6:
            line = cells[5-row]
            line[col] = symbol if line[col] == "." else "*"

    for i, z in enumerate(a):
        put(z, "C" if i in used_a else "A")
    for j, z in enumerate(b):
        if j not in used_b:
            put(z, "B")
    return [" ".join(row) for row in cells]


if __name__ == "__main__":
    chosen = (ALIGN, RADIUS, READ_AS)
    plans = [(False, 20, "정상"), (True, 1, "정상"), (True, 4, "정상"), (True, 20, "정상")]
    plans += [(True, 4, m) for m in ("노치", "원점", "단위", "Y축")]
    print("합성 데이터 · 축약 KLARF · 장비 A → B")
    for align, r, mode in dict.fromkeys(plans+[chosen]):
        a, b, pairs, hits, chance, s, t = study(align, r, mode)
        count = len(pairs)
        print(f"{mode} · 보정 {int(align)} · {r:g} µm | 공통 {count} · A만 {len(a)-count}"
              f" · B만 {len(b)-count} · 오짝 {count-hits}건 | 균일 후보 기댓값 {chance:.2g}건")
        if (align, r, mode) == chosen:
            passed = hits == 6 and count == 6
            print(f"마크 추정 · 이동 ({t.real:.1f}, {t.imag:.1f}) µm"
                  f" · 회전 {np.angle(s, deg=True):.3f}° · 배율 {abs(s):.6f}")
            print("선택 지도 · 위 +Y · 오른쪽 +X · 2 mm/칸")
            print("C 공통 · A/B 단독 · * 중첩 · . 빈칸")
            print(*wafer_map(a, b, pairs), sep="\n")
            print("창 밖 B", int((np.maximum(abs(b.real), abs(b.imag)) >= 6000).sum()), "건")
    print("선택 과제", "달성" if passed else "미달")
