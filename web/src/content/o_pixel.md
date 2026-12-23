---
{"order":7,"id":"o_pixel","ko":"픽셀·비트 심도·RAW 선형성","st":2,"tier":"core","pre":["o_forward"],"rec":[]}
---

```json
[
  [
    "픽셀 배열 · 비트 심도 · 양자화",
    "Pixel · Bit Depth & HDR",
    "이미지는 H×W×C 텐서이며 uint8/10/12/16-bit 및 float32 정밀도가 다이나믹 레인지(DR)와 양자화 밴딩을 결정한다.",
    "해상도, 채널(C), 비트 심도(8/10/12/16-bit), uint8 오버플로·클리핑 개념을 안다.",
    "OpenCV/NumPy에서 dtype 변환 시 float32 연산 후 clip·rescale하고, 의료(12~16bit)·RAW 영상의 Windowing을 다룬다.",
    "하늘 그라데이션에 8-bit 강대비 보정을 걸면 계단(밴딩)이 터지고, 16-bit RAW는 포화 전 미세 음영이 16×~256× 살아 있음을 바로 본다.",
    "HDR·의료 CT/X-ray·산업 12bit 카메라에서 LUT/감마/톤매핑 전 bit 유실 여부를 가장 먼저 점검한다.",
    "uint8→float32 변환만으로 메모리와 대역폭이 정확히 4배 증가(FHD RGB: 6.2MB → 24.9MB).",
    "uint8 덧셈·뺄셈 wrap-around 및 16→8bit 단순 >>8로 저휘도 신호 소실",
    "np.uint8/uint16/float32, cv2.convertScaleAbs, clip"
  ],
  [
    "무손실/HDR 마스터 포맷 · Float",
    "RAW · DNG · OpenEXR · TIFF",
    "ISP 전 센서 원본(DNG/RAW), 시각효과/3D 선형 float32(OpenEXR), 의료·위성 멀티페이지/지리 메타(TIFF/DICOM).",
    "RAW Bayer 12~16bit, EXR(half/float16 선형 HDR), DICOM/GeoTIFF의 용도와 메타데이터 구조를 안다.",
    "선형 깊이맵/광학흐름/HDR 환경맵은 EXR, 정밀 의료/위성은 16-bit TIFF/DICOM으로 손실 없이 주고받는다.",
    "깊이맵(0~50m)을 8-bit PNG로 내보내면 계단 양자화로 3D 복원 표면이 줄무늬로 깨짐을 즉시 안다.",
    "반도체/의료 원시 데이터 보관, 3D 렌더링·광학 시뮬레이션·디지털 트윈 파이프라인.",
    "무압축 16MP 16-bit = 32MB/장(TIFF ZIP 무손실 압축 시 40~60% 축소 가능).",
    "EXR/TIFF 선형 float 데이터를 감마 적용 뷰어에서 보고 과노출/저노출로 오판",
    "OpenEXR, tifffile, pydicom, rawpy"
  ]
]
```
