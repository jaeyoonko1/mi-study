---
{"order":29,"id":"a_feature","ko":"특징점·학습형 정합","st":4,"tier":"계측","pre":["a_warp","i_edge"],"rec":[]}
---

```json
[
  [
    "코너 검출기 · 고유값 & 속도 최적화",
    "Harris · Shi-Tomasi & FAST",
    "모든 방향으로 밝기가 급변하는 지점(코너)을 구조 텐서(M) 고유값(Harris/Shi-Tomasi) 또는 주변 16px 링 비교(FAST)로 고속 탐지한다.",
    "평탄면/에지/코너에서 고유값 λ1, λ2의 크기 패턴과 FAST가 왜 극단적으로 빠른지 설명한다.",
    "광학 흐름(Lucas-Kanade) 추적점 선정엔 Shi-Tomasi(goodFeaturesToTrack), SLAM/ORB 전처리엔 FAST를 택한다.",
    "직선 모서리(λ1≫λ2)에 점을 찍으면 선을 따라 미끄러지지만(Aperture Problem), L자 모서리(λ1≈λ2≫0)는 위치가 딱 고정됨을 본다.",
    "SLAM/VO 키포인트, 특징 기반 추적기 초기화, 정밀 서브픽셀 코너(cornerSubPix).",
    "FAST FHD CPU <1ms, Harris/Shi-Tomasi 2~4ms.",
    "스케일 변화(2× 확대) 시 고정 창 크기 코너가 에지로 변질됨",
    "cv2.cornerHarris, cv2.goodFeaturesToTrack, cv2.FastFeatureDetector"
  ],
  [
    "스케일/회전 불변 특징 · 기술자",
    "SIFT · ORB & Descriptor",
    "스케일·회전에 불변인 키포인트와 주변 그래디언트 벡터(SIFT 128-d float / ORB 256-bit binary)를 뽑아 다른 시점에서도 같은 지점을 찾는다.",
    "SIFT(DoG + 128-d HOG, L2 거리) vs ORB(FAST + rBRIEF 이진, Hamming 거리 XOR 초고속) 차이를 안다.",
    "엣지/실시간 SLAM·정합은 ORB(Hamming), 큰 스케일·회전·조명 변화가 있는 고정밀 정합은 SIFT를 사용한다.",
    "기판이 45° 회전·1.5× 확대돼도 SIFT는 같은 나사 구멍·실크 문자에서 유사한 128-d 벡터를 뿜지만, 텍스처 없는 흰 패널은 0개만 나옴을 안다.",
    "파노라마 스티칭, Feature 기반 얼라인, 고전 이미지 검색·중복 판별.",
    "FHD 2000pt 기준: ORB ~4~8ms(매칭 0.2ms), SIFT ~30~80ms(매칭 2~5ms).",
    "반복 패턴(메모리 셀·타일)에서 유사 기술자가 폭증해 오매칭 다발",
    "cv2.SIFT_create, cv2.ORB_create, cv2.DescriptorMatcher"
  ],
  [
    "이상치 제거 · 강건 기하 모델 추정",
    "Ratio Test · RANSAC / MAGSAC++",
    "Lowe Ratio Test(1등/2등 거리비 <0.75)로 모호 매칭을 1차 거르고, RANSAC/USAC_MAGSAC으로 이상치 속에서도 정확한 H/F 행렬을 뽑는다.",
    "최소제곱법(이상치 1개에 붕괴) vs RANSAC(무작위 샘플링·합의 집합 최대화)과 반복 횟수 공식을 안다.",
    "cv2.findHomography(..., method=cv2.USAC_MAGSAC)로 반복/오매칭 50%+ 환경에서도 안정적 정합을 확보한다.",
    "매칭선 100개 중 60개가 엉뚱하게 교차해도, 40개 인라이어가 평면 운동에 일관되면 MAGSAC++가 단번에 깔끔한 직사각형을 찾아냄을 안다.",
    "Feature 기반 얼라인먼트, 스티칭, SLAM 포즈 추정, 3D 정합 현업 1순위.",
    "수천 키포인트 매칭 + MAGSAC++ CPU 2~10ms(인라이어 비율 낮으면 반복수 증가).",
    "Ratio 없이 단순 Top-1 매칭만 넣어 오매칭률 80%+에서 RANSAC 실패",
    "cv2.BFMatcher, Lowe ratio 0.75, cv2.USAC_MAGSAC"
  ],
  [
    "특징점 기반 얼라인 (SIFT/ORB+RANSAC)",
    "Feature-based Alignment",
    "고정된 얼라인 키가 없는 PCB·인쇄물·조직 영상에서 다수의 자연 특징점 매칭과 MAGSAC++로 강건하게 정합 좌표를 복원한다.",
    "Align Key(설계 마크 의존) vs Feature Alignment(영상 전체 텍스처 활용, 가림/손상 시 분산 생존)의 장단점을 비교한다.",
    "ROI 마스크로 변하기 쉬운 가변 영역(시리얼 번호/조립부)을 제외하고 추출한 특징점을 Homography/Rigid로 정합한다.",
    "좌상단 마크가 지워지거나 가려져도 나머지 부품 실크·비아홀 특징점 200개가 합의를 이뤄 전체 보드가 제자리에 찰싹 달라붙음이 보인다.",
    "얼라인 키 없는 역설계/PCB/문서 정합, 멀티뷰 파노라마 및 비정형 패턴 보정.",
    "ORB+MAGSAC++ 5~15ms, SIFT+MAGSAC++ 25~80ms(GPU SIFT/CUDA 가속 시 5~10ms).",
    "반복 격자 패턴(메모리 어레이·핀)이 많은 영역에서 오매칭으로 좌표가 한 피치 밀림",
    "SIFT/ORB + USAC_MAGSAC, ROI mask, inlier ratio check"
  ],
  [
    "학습형 밀집 정합 · 조명 불변 매칭",
    "Learned Align (RoMa / DINOv3)",
    "LoFTR/LightGlue/RoMa/DINOv3 기반 특징 매칭으로 극심한 조명 반전·재질 변화·텍스처 부족 구간에서도 고전 SIFT보다 강력하게 정합한다.",
    "고전 SIFT/ORB(기울기 의존) vs 딥러닝 매처(문맥·전역 어텐션으로 무늬 적은 대칭/반사면 정합)의 차이를 안다.",
    "고전 얼라인이 실패하는 도메인 시프트/열화상-가시광 이종 정합(RGB↔IR)에만 선택적 폴백(Fallback)으로 결합한다.",
    "거울/유리판이나 낮/야간 조명 역전 영상에서 SIFT 매칭이 0개일 때도 RoMa/LightGlue는 굵직한 구조 모서리를 줄줄이 이어줌을 예상한다.",
    "이종 센서(RGB↔열화상/X-ray) 정합, 극한 도메인 변화 얼라인, 3D 재구성.",
    "RTX 4090 기준 15~60ms(엣지 실시간 100Hz 라인에는 아직 무거워 고전 정합 폴백용으로 적합).",
    "무거운 추론 지연·반복 패턴의 100% 신뢰 불가 및 실무 정밀도(서브픽셀) 재검증 필요",
    "LightGlue, LoFTR, RoMa, DINOv3 dense match"
  ]
]
```
