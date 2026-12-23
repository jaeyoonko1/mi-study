---
{"order":23,"id":"i_thresh","ko":"임계값과 배경 추정","st":3,"tier":"core","pre":["i_tone","i_filter"],"rec":[]}
---

```json
[
  [
    "전역·적응형 이진화 원리",
    "Threshold · Otsu · Sauvola",
    "그레이스케일 영상을 전경/배경 0·1로 분리하며, Otsu(클래스 간 분산 최대화)와 Sauvola(문서 국소 평균/표준편차)가 대표 자동 임계법이다.",
    "전역 임계값(쌍봉 히스토그램 가정)과 Sauvola/Niblack(불균일 조명 문서용)의 차이를 이해한다.",
    "Otsu가 실패하는 단봉·소면적 결함 분포를 판별하고, 스캔 문서는 Sauvola, 균일 조명 실루엣은 Otsu를 선택한다.",
    "종이에 구겨진 그림자가 져 있을 때 전역 Otsu는 한쪽을 통째로 까맣게 먹어 버리고 Sauvola는 글자만 선명히 남김이 그려진다.",
    "문서 OCR 전처리, 실루엣 마스크 생성, 룰베이스 검사(Layer M) 진입 기초.",
    "Otsu 히스토그램 스캔 FHD <0.5ms; Sauvola(적분 영상) CPU 1.5~3.5ms.",
    "불균일 조명에 전역 Otsu 강행 또는 빈 배경에서 노이즈가 전부 전경으로 증폭",
    "cv2.threshold(THRESH_OTSU), skimage threshold_sauvola"
  ],
  [
    "전역 · 이중 · 히스테리시스 임계값",
    "Global · Dual & Hysteresis Thresh",
    "단일/이중 범위(inRange, low~high)와 강한 씨앗 임계값으로 시작해 약한 연결 픽셀까지 넓히는 Hysteresis 이진화(미세 꼬리 보존).",
    "단일(I>T), 범위(T1<I<T2), Hysteresis(High seed + Low grow)가 각각 어떤 결함 형태에 맞는지 안다.",
    "균일 조명·고대비 이물/실루엣에는 단일/이중 임계값, 약하게 이어지는 미세 스크래치·크랙 꼬리 추적에는 Hysteresis를 적용한다.",
    "임계값 1개만 쓰면 스크래치가 뚝뚝 끊겨 면적이 작게 잡히지만, High(결함 핵심)→Low(확장) Hysteresis는 전체 길이를 매끈하게 이어냄을 안다.",
    "조명이 완벽히 제어된 백라이트/암시야 1차 검출, 룰베이스 검사 기본 블록.",
    "FHD CPU <0.5ms(IPU/FPGA 인라인 수 μs).",
    "조명 밝기 5% 드리프트만으로 임계값 경계 전경/배경 면적이 통째로 뒤집힘",
    "cv2.threshold, cv2.inRange, Hysteresis (Seed+Reconstruct)"
  ],
  [
    "국소/동적 임계값 (I − Blur(I))",
    "Adaptive & Dyn Threshold",
    "Halcon dyn_threshold 원형. 원본에서 큰 커널로 추정한 배경(Mean/Gaussian)을 뺀 국소 대비 맵에서 Offset(±Δ) 이상 튀는 결함을 잡는다.",
    "Global Threshold vs Adaptive/Dyn Threshold(`I − Mean_k(I) > offset` 또는 `dark/light/not_equal`)의 차이와 커널 크기 k(결함 최대폭의 2~4배) 법칙을 안다.",
    "조명 불균일·표면 완만 음영·기판 그라데이션 위 미세 얼룩/이물은 모두 k·offset 2파라미터 동적 임계값으로 1차 분리한다.",
    "k를 결함 폭보다 작게 잡으면 결함 한가운데가 배경에 흡수돼 도넛 모양 링만 남고, k를 적당히 크게 잡으면 완만한 그림자는 싹 사라지고 미세 점만 깔끔히 뜸을 안다.",
    "불균일 조명 표면 검사, 스크래치·이물·Mura 검출의 현업 절대 1순위 룰베이스 알고리즘.",
    "FHD CPU 1.5~5ms(큰 k는 다운샘플 배경 추정으로 <2ms 단축), GPU <0.3ms.",
    "패턴이 급격히 변하는 정상 에지 양옆에 거짓 띠(halo)가 검출됨(에지 마스크/Don’t-care 영역 필요)",
    "cv2.adaptiveThreshold, I - GaussianBlur(I), Halcon dyn_threshold"
  ],
  [
    "배경 차분 · 동적 전경 추출",
    "Background Subtraction (MOG2)",
    "고정 카메라에서 픽셀별 가우시안 혼합 모델(MOG2)이나 KNN으로 배경 분포를 학습해 움직이는 객체·이물만 분리한다.",
    "단순 프레임 차분(내부 구멍) vs MOG2(그림자 분리·천천히 변하는 조명 적응)의 차이를 안다.",
    "고정 CCTV/컨베이어 침입 감시에서 딥러닝 전처리 트리거(움직임 있을 때만 GPU 호출)로 전력과 비용을 크게 아낀다.",
    "흔들리는 나뭇가지나 조명 잔물결은 varThreshold가 낮으면 흰 노이즈로 끓어오르며, 멈춰 선 물체는 서서히 배경으로 흡수됨을 안다.",
    "CCTV 경량 이벤트 트리거, 교통량 계수, 정적 배경 이물/작업자 감지.",
    "FHD CPU 2~6ms(딥러닝 상시 가동 대비 GPU 전력 90%+ 절감 가능).",
    "카메라 진동·자동 노출 변동·멈춘 물체 소실 미대응",
    "cv2.createBackgroundSubtractorMOG2, KNN, detectShadows"
  ]
]
```
