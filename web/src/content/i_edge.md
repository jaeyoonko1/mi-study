---
{"order":21,"id":"i_edge","ko":"에지·미분·샤프닝","st":3,"tier":"core","pre":["i_filter"],"rec":[]}
---

```json
[
  [
    "소벨 · 샤르 · 에지 강도 & 방향",
    "Sobel · Scharr & Gradient",
    "스무딩([1,2,1])×미분([-1,0,1]) 분리 필터로 Gx/Gy, 에지 크기 √(Gx²+Gy²), 방향 atan2(Gy,Gx)를 구하는 에지 검출의 기준점.",
    "Gx/Gy 커널, 크기(magnitude)와 방향(orientation), Scharr(3×3 회전 등방성 강화)가 소벨보다 정확한 이유를 안다.",
    "CV_32F/CV_16S로 음수 기울기 보존 후 크기·방향 맵을 만들고, 노이즈 민감 환경은 사전 Gaussian(σ=1~1.5)과 묶는다.",
    "휘도 단차 100인 수직 경계에서 3×3 Sobel(계수 합 4)을 걸면 중심 픽셀 반응은 약 400 근처(정규화 전), 수평 에지는 0에 가깝고, 미세 질감 영역은 5~20으로 깔림이 바로 그려진다.",
    "기하 계측(Caliper), Shape-based Alignment(방향 코사인), 텍스트/바코드 영역 탐지, 초점 측정(Focus Metric).",
    "FHD 8코어 CPU 0.8~2.5ms(Jetson 0.4ms, RTX <0.1ms); L1(|Gx|+|Gy|) 근사로 sqrt 생략 가능.",
    "uint8 출력 사용해 음수 에지 전부 0으로 클리핑(반쪽 에지만 검출)",
    "cv2.Sobel, cv2.Scharr, cv2.magnitude, cv2.phase"
  ],
  [
    "2차 미분 · 블랍 검출 · 초점 측정",
    "Laplacian · LoG & DoG",
    "2차 미분 등방성 연산자로 에지의 영교차(Zero-crossing)와 원형 블랍(LoG/DoG)을 검출하며, 분산(Laplacian Var)으로 초점 흐림을 잰다.",
    "1차(Sobel: 방향성 극값) vs 2차(Laplacian: 무방향, 노이즈 2배 민감)와 DoG가 LoG의 고속 근사인 이유를 안다.",
    "카메라 초점 평가(var(Laplacian)), SIFT 스케일 공간 극값 탐지, 얇은 선/점 결함 강조에 적용한다.",
    "이미지가 초점 나가 흐려질수록 2차 미분 분산값이 수백→수십→한 자릿수로 급락함이 바로 예상된다.",
    "자동 초점(CDAF) 포커스 지표, 블랍 검출, SIFT 특징점 탐색, 샤프니스 QC.",
    "FHD CPU 0.8~3ms; 멀티스케일 DoG 피라미드는 전체 해상도의 ~1.33× 메모리로 해결.",
    "사전 블러 없이 Laplacian을 걸어 센서 노이즈에 반응이 완전히 묻힘",
    "cv2.Laplacian, cv2.Laplacian().var(), DoG pyramid"
  ],
  [
    "캐니 에지 · NMS · 히스테리시스",
    "Canny Edge Detector",
    "Gaussian → Sobel 기울기/방향 → 비최대 억제(NMS, 1px 얇게) → 이중 임계값(Hysteresis)으로 끊긴 약한 에지를 연결하는 표준 에지 파이프.",
    "4단계(스무딩·기울기·NMS·이중 임계값)의 역할과 low/high threshold 비율(보통 1:2~1:3) 감각을 안다.",
    "Otsu/중앙값 기반 자동 임계값(0.66m~1.33m)으로 조명 변화에 강인한 윤곽 추출 후 Hough/Contour로 잇는다.",
    "low를 너무 내리면 직물/노이즈에 지렁이 선이 도배되고, high를 너무 올리면 물체 외곽선이 점선으로 끊김이 즉각 보인다.",
    "고전 외곽선 추출, 기하 도형/직선 검출(Hough) 전처리, ControlNet Canny 조건맵 생성.",
    "FHD CPU 1.5~4ms(Hysteresis 재귀/큐 탐색이 에지 밀도에 따라 편차 발생).",
    "고정 임계값(50,150)을 하드코딩해 조명·배치 변경 시 에지 붕괴",
    "cv2.Canny(img, t1, t2, L2gradient=True)"
  ],
  [
    "언샤프 마스크 · 디테일 강조",
    "Unsharp Mask & High-Boost",
    "원본에서 저역통과(블러)를 빼서 고주파 디테일을 추출한 뒤 다시 더하는 `I + α·(I − Blur(I))` 선명화 필터.",
    "α(강도), σ(반경), threshold(평탄면 노이즈 보호 문턱값) 3파라미터가 시각적으로 무엇을 바꾸는지 안다.",
    "과도한 할로 없이 σ=0.8~2.0, α=0.5~1.5로 문서/미세 결함/업스케일 결과의 지각 선명도를 끌어올린다.",
    "큰 σ(5px)와 큰 α(2.0)를 쓰면 윤곽선 양옆에 두꺼운 흰/검은 띠(halo)가 번져 인위적으로 보임을 안다.",
    "저대비 텍스트/웨이퍼 패턴 강조, 카메라 ISP 샤프닝, 압축/업스케일 후처리.",
    "FHD CPU 0.8~2ms(Gaussian 1회 + addWeighted).",
    "노이즈가 많은 저조도 영상에 threshold 없이 걸어 노이즈 폭증",
    "cv2.addWeighted(img, 1+a, blur, -a, 0)"
  ]
]
```
