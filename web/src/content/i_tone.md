---
{"order":19,"id":"i_tone","ko":"히스토그램·감마·LUT·CLAHE","st":3,"tier":"core","pre":["o_pixel"],"rec":[]}
---

```json
[
  [
    "감마 인코딩 · 선형광 · 룩업테이블",
    "Gamma · Linear & LUT",
    "sRGB(γ≈2.2)는 인간 시각에 맞춘 비선형 압축이며, 물리적 블러·조명 합성·알파 블렌딩은 선형광(Linear) 공간에서 수행해야 정확하다.",
    "sRGB vs Linear Light 차이, 감마 곡선(x^γ), 256-entry LUT가 거듭제곱 연산을 O(1) 테이블 조회로 바꾸는 원리를 안다.",
    "cv2.LUT로 대비/감마 보정을 실시간화하고, 리사이즈·블러·렌더링 합성 전후로 Linear 변환을 적용한다.",
    "빨강(255,0,0)과 초록(0,255,0) 경계를 sRGB에서 그냥 블러하면 중간이 어두운 흙색이 되고, Linear에서 하면 밝은 노란색이 됨을 바로 예측한다.",
    "저조도 암부 살리기, 고속 화이트밸런스/톤커브, 물리 기반 조명 시뮬레이션과 고품질 다운샘플링.",
    "pow() 픽셀별 실행 대비 cv2.LUT는 10~20× 빠름(FHD <0.3ms, 메모리 256B 캐시 상주).",
    "sRGB 상태에서 다운샘플·블러해 얇은 밝은 선이 어둡게 죽는 현상",
    "cv2.LUT, sRGB↔Linear, Tone curve"
  ],
  [
    "히스토그램 · 평활화 · 스트레칭",
    "Histogram & Equalization",
    "밝기 빈도 분포(히스토그램)를 파악해 동적 범위를 펴거나(Stretching/Equalization) 노출 불량·포화를 즉시 진단한다.",
    "PDF/CDF 누적분포로 평활화하는 원리와, 전역 평활화가 배경 노이즈를 과증폭할 수 있다는 한계를 안다.",
    "cv2.calcHist로 포화(0/255 스파이크)를 감지하고 퍼센타일 스트레칭(p2~p98) 및 히스토그램 매칭으로 카메라 간 밝기를 맞춘다.",
    "전체가 어두운 야간 영상의 80%가 0~30에 몰려 있으면 평활화 후 하늘 노이즈가 자글자글 끓어오를 것이 바로 그려진다.",
    "데이터셋 노출 편차 진단, X-ray/열화상 가시화, 색감 일치(Histogram Matching).",
    "FHD 256-bin calcHist + LUT remap = CPU 0.4~1.2ms(단일 스캔 O(HW)).",
    "컬러 R·G·B 각 채널 독립 평활화로 색조가 완전히 무너짐(Lab L채널만 적용)",
    "cv2.calcHist, cv2.equalizeHist, percentile stretch"
  ],
  [
    "국소 적응형 히스토그램 평활화",
    "CLAHE",
    "영상을 타일(예: 8×8)로 나눠 국소 평활화하되 clipLimit으로 노이즈 증폭을 자르고 경계는 쌍선형 보간한다.",
    "일반 HE(전역) vs CLAHE(타일+clipLimit+보간)의 차이와 clipLimit/tileGridSize의 물리적 역할을 설명한다.",
    "Lab의 L 채널에만 clipLimit 1.5~3.0, grid 8×8로 적용해 역광·그림자 영역 결함/문서 대비를 살린다.",
    "clipLimit=10이면 균일 배경에 바둑판형 노이즈가 폭발하고, tile=2×2면 전역 평활화와 거의 같아짐을 즉시 짐작한다.",
    "역광 번호판·의료 X-ray/내시경·어두운 PCB 표면 검사 전처리의 현업 1순위 대비 강화.",
    "FHD L채널 CPU 1.2~3.5ms, GPU ~0.2ms. 타일 수보다 보간 대역폭이 주 비용.",
    "전처리로 과도하게 걸어 학습·추론 분포가 어긋나거나 평탄면 노이즈를 결함으로 오탐",
    "cv2.createCLAHE(clipLimit, tileGridSize)"
  ]
]
```
