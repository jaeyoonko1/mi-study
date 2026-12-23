---
{"order":27,"id":"m_subpixel","ko":"서브픽셀 에지·캘리퍼·도형 피팅","st":4,"tier":"core","pre":["a_warp","i_edge"],"rec":[]}
---

```json
[
  [
    "서브픽셀 에지 · 1D 캘리퍼 계측",
    "Sub-pixel Edge & Caliper",
    "에지 법선 방향 1D 프로파일(Projection)을 추출하고 1차 미분 포물선/가우시안 피팅이나 Zernike 모멘트로 0.05~0.1px 정밀도로 경계 위치를 찾는다.",
    "정수 픽셀(계단 오차 ±0.5px) vs 서브픽셀 보간(평균화로 노이즈 √N 감소 + 1/10~1/20 px 반복 정밀도) 차이를 안다.",
    "측정 게이지(Rake/Caliper) 폭을 15~50px 잡아 평균 프로파일을 만들고, 이상치 에지는 RANSAC으로 배제해 직선/간격을 잰다.",
    "IFOV가 10μm/px여도 노이즈가 적고 프로파일 폭을 30px 잡으면 ±0.5~1μm 반복 정밀도가 나오고, 0.5px 블러가 오히려 보간 정밀도에 유리함이 그려진다.",
    "배선 선폭(CD), 핀 간격, 홀 직경, 절단면 엣지 위치 등 정밀 치수 계측 현업 1순위.",
    "캘리퍼 100개 동시 실행 CPU <1~2ms(초고속 인라인 계측 표준).",
    "에지 극성(흑→백 vs 백→흑) 미지정으로 인접 패턴을 오검출하거나 과포화로 기울기 소실",
    "1D Projection Profile, Parabolic/Gaussian Fit, Zernike Moment, Caliper/Rake"
  ],
  [
    "직선/원/타원 피팅 · GD&T 계측",
    "Geometric Fitting & Gauge",
    "추출된 서브픽셀 에지 점군에 RANSAC/Huber 최소제곱으로 직선·원·타원을 피팅해 각도·직각도·진원도(GD&T)를 산출한다.",
    "일반 최소제곱(이상치 버르장머리 취약) vs Huber/Tukey IRLS 및 RANSAC 피팅의 차이와 잔차(RMS) 해석을 안다.",
    "점군 잔차(std/max)와 인라이어 비율을 함께 출력해 버(burr)나 이물이 묻은 가장자리도 본래 치수로 안정 측정한다.",
    "원의 20% 구간에 버(돌기)가 튀어나와 있을 때 단순 fitCircle은 중심을 버 쪽으로 끌어가지만 RANSAC/Huber는 본래 원호에 완벽히 밀착함을 본다.",
    "정밀 기계/반도체 GD&T(평행도·진원도·동심도) 자동 계측 및 합격 판정.",
    "점 100~1000개 피팅 CPU <0.2ms.",
    "피팅 잔차 검증 없이 값만 통과시켜 엉뚱한 에지 3개로 그려진 거대한 원을 측정값으로 신뢰",
    "cv2.fitLine(DIST_HUBER), fitEllipse, Pratt/Taubin Circle Fit"
  ],
  [
    "허프 변환 · 직선/원 기하 검출",
    "Hough Line & Circle",
    "에지 점들을 파라미터 공간(ρ, θ 또는 x,y,r)에 투표(Voting)해 일부가 가려지거나 끊긴 직선/원도 강건하게 찾는다.",
    "Hough 공간 투표 원리, 확률적 HoughLinesP(고속), HoughCircles의 minDist/param1/param2 감각을 안다.",
    "Canny 에지와 묶어 문서/웨이퍼 외곽 기울기 보정 및 홀/핀 원형 계측에 쓴다.",
    "에지 40%가 스티커로 가려진 원이라도 남아있는 호의 법선이 한 중심에 모여 투표 피크가 선명히 솟음은 안다.",
    "도로 차선(고전), 반도체/PCB 직선 기울기, 원형 홀/렌즈 센터 검출.",
    "HoughLinesP FHD 2~10ms; HoughCircles는 r 범위가 넓으면 CPU 수십 ms → ROI/축소 필수.",
    "고해상도 에지 과밀 영상에 그대로 넣어 투표 메모리·시간 폭증 및 오검출 다발",
    "cv2.HoughLinesP, cv2.HoughCircles"
  ]
]
```
