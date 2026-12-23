---
{"order":20,"id":"i_filter","ko":"합성곱·스무딩·잡음 제거","st":3,"tier":"core","pre":["o_pixel"],"rec":[]}
---

```json
[
  [
    "합성곱 · 경계 패딩 · 분리 필터",
    "2D Convolution & Separable",
    "모든 공간 필터와 CNN의 원형. rank-1 커널(Gaussian, Sobel 등)은 가로 1D × 세로 1D로 분리해 연산량을 O(k²)에서 O(2k)로 획기적으로 줄인다.",
    "Correlation vs Convolution, 경계 패딩(Reflect/Replicate/Zero), Separable 분해 조건을 설명한다.",
    "cv2.sepFilter2D로 큰 커널(k=15~31)을 가속하고, CNN의 Depthwise Separable Conv와의 수학적 연결을 이해한다.",
    "k=15일 때 225회 곱셈이 30회로 7.5배 줄고, Zero 패딩을 쓰면 이미지 외곽 테두리에 항상 검은 엣지 반응이 튀는 것을 바로 본다.",
    "커스텀 필터 최적화, CNN 수용영역 계산, 엣지 디바이스 고속 전처리.",
    "k=21 FHD CPU: 직접 2D Conv ~40ms → Separable ~3ms (10× 이상 절감).",
    "Zero 패딩 경계 아티팩트 및 int8 오버플로(CV_16S/CV_32F 필수)",
    "cv2.filter2D, cv2.sepFilter2D, BORDER_REFLECT_101"
  ],
  [
    "박스 · 가우시안 블러 · 스케일 스페이스",
    "Box & Gaussian Blur",
    "가장 기본적인 저역통과(LPF) 스무딩. Box는 적분영상/슬라이딩 윈도우로 커널 크기와 무관하게 O(1), Gaussian은 등방성·링잉 없는 완벽한 블러.",
    "σ(표준편차)와 커널 크기(≈6σ+1) 관계, Box의 사각 링잉 vs Gaussian의 등방성/주파수 가우시안 특성을 안다.",
    "전처리 노이즈 제거·피라미드 생성에는 GaussianBlur, 거대 배경 평균(Dyn Threshold)에는 Box/Blur나 다운샘플링을 택한다.",
    "σ=3을 걸면 폭 1~2px 모래알 노이즈는 완전히 녹고, 폭 30px 물체 윤곽은 살짝 부드러워지며 명암 대비 경사가 완만해짐이 보인다.",
    "에지 검출 전 노이즈 억제, Dynamic Threshold 배경 추정(I − Blur(I)), 피사계 심도 연출.",
    "k≤9 FHD CPU 0.4~2ms; 큰 σ(≥15)는 1/4 축소 후 블러+업샘플로 10× 이상 가속.",
    "σ=5 이상을 원본 해상도에서 직접 돌려 CPU 지연이 5~10× 폭증",
    "cv2.GaussianBlur, cv2.boxFilter, integral image"
  ],
  [
    "미디언 · 순위 필터 · 임펄스 제거",
    "Median · Rank & Order Filter",
    "커널 내 픽셀을 정렬해 중앙값(또는 p-th 분위수)을 택하는 비선형 필터. 에지는 비교적 보존하면서 Salt-and-Pepper 스파이크 노이즈를 완벽 제거.",
    "평균/가우시안(스파이크에 끌려감) vs 미디언(이상치 완전 무시) 차이와 Percentile/Rank 필터 확장을 안다.",
    "센서 데드픽셀·먼지 점·불량 화소 제거에 k=3 또는 5로 적용하며, 2D 큰 커널은 히스토그램 기반 알고리즘 또는 축소를 쓴다.",
    "흰 점 1px(값 255)이 검은 배경(0)에 박혀 있을 때 Gaussian은 흐릿한 얼룩을 남기지만 k=3 Median은 흔적도 없이 0으로 지워버림을 안다.",
    "데드픽셀·임펄스 노이즈 제거, 배경 추정(시간축 중앙값), 강건 전처리 1순위.",
    "k=3 FHD CPU 0.5~2ms; k≥9는 정렬 비용 급증(GPU 또는 Huang 히스토그램 활용).",
    "큰 커널 적용으로 미세 결함·모서리가 둥글게 깎여 계측 오차 발생",
    "cv2.medianBlur, scipy.ndimage.percentile_filter"
  ],
  [
    "양방향 · 가이디드 · 비지역 평균",
    "Bilateral · Guided & NLM",
    "공간 거리뿐 아니라 밝기 차이(range σ_r)를 함께 가중해 에지를 보존하며 평탄면 노이즈를 지우는 필터. Guided Filter는 O(HW) 고속 대안.",
    "Bilateral(공간×휘도 가중), Guided Filter(가이드 이미지 선형모델, O(1)/px), NLM(패치 유사도 가중) 차이를 안다.",
    "실시간 HDR 톤매핑·마스크 경계 정제는 Guided Filter, 고화질 정지영상 디노이징은 NLM을 우선 적용한다.",
    "강한 명암 경계(σ_r보다 큰 단차) 양쪽은 서로 섞이지 않아 피부가 매끄러워져도 눈썹과 윤곽선은 면도날처럼 살아남이 보인다.",
    "피부/표면 텍스처 보존 디노이징, 세그멘테이션 마스크 경계(edge-aware) 스무딩, 저조도 전처리.",
    "Bilateral(d=9) FHD CPU 15~40ms → Guided Filter(박스필터 기반) 2~4ms; NLM 수백 ms.",
    "Bilateral 과적용으로 만화 같은 계단(cartooning)/그라데이션 역전 발생",
    "cv2.bilateralFilter, cv2.ximgproc.guidedFilter, cv2.fastNlMeansDenoising"
  ]
]
```
