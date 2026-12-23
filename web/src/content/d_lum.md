---
{"order":48,"id":"d_lum","ko":"휘도·색도·감마 계측","st":5,"tier":"디스플레이","pre":["o_pixel","m_uncert"],"rec":["o_ffc","o_ipu"]}
---

```json
[
  [
    "색공간 · RGB · YCbCr · Lab · OKLab",
    "Color Spaces (RGB/HSV/Lab)",
    "인간 지각(휘도 L·색차 ab)·조명 불변성(HSV/Lab)·압축 효율(YCbCr)에 맞춰 표현 좌표를 바꾸는 핵심 변환.",
    "RGB(가산), YCbCr(휘도/색차 분리), HSV(색상/채도/명도), CIELAB(지각 균일 ΔE) 차이를 설명할 수 있다.",
    "cv2.cvtColor로 BGR/RGB/HSV/Lab을 오가며 조명 편차 상황의 색 분리, ΔE 색차 계측, Y채널 전용 전처리를 구현한다.",
    "붉은 물체가 그림자에 들어가면 RGB는 세 채널 다 무너지지만, Lab의 a*·HSV의 H는 거의 유지됨을 즉각 떠올린다.",
    "색상 판별·피부톤·코팅 균일도는 Lab/ΔE, 압축·전송은 YCbCr, UI·모델 입력은 sRGB/Linear로 반사적으로 선택한다.",
    "FHD cvtColor CPU 0.3~1.2ms, GPU <0.05ms. Lab 변환은 감마 보정 포함이라 HSV보다 약 2배 무겁다.",
    "OpenCV 기본 BGR을 RGB 모델에 그대로 넣어 색 반전·mAP 폭락",
    "cv2.cvtColor, ΔE2000, OKLab, BGR vs RGB 함정"
  ]
]
```
