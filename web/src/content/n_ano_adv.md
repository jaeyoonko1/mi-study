---
{"order":65,"id":"n_ano_adv","ko":"Teacher-Student·복원·제로샷 이상탐지","st":7,"tier":"AI","pre":["n_ano_feat"],"rec":[]}
---

```json
[
  [
    "초고속 ms급 실시간 이상 탐지 Go-to",
    "EfficientAD",
    "초경량 Student-Teacher 특징 증류(구조적 결함)와 Autoencoder(논리적 결함: 부품 누락/위치 오류)를 합쳐 ms 이하로 구동한다.",
    "PatchCore(kNN 무거움) vs EfficientAD(단일 피드포워드·초고속 + 구조/논리 결함 동시 커버)의 차이를 안다.",
    "초당 수십~수백 프레임 고속 라인(Edges/Jetson)에서 PatchCore의 느린 kNN을 대체하는 현업 1순위.",
    "회로 패턴 미세 스크래치(PDN)와 칩이 통째로 빠진 논리적 결함(AE)을 각기 다른 분기가 동시에 잡아냄이 그려진다.",
    "초고속 인라인·엣지 제조 비지도 이상 탐지 현업 절대 1순위.",
    "256² RTX 0.8~2ms, Jetson Orin 3~6ms(VRAM 극소).",
    "일부 구현/가중치(ImageNette 외부 데이터 등) 라이선스 체크 및 고해상도 소형 결함 타일링 필요",
    "anomalib EfficientAd, PDN Student-Teacher, Autoencoder logical branch"
  ],
  [
    "순수 DINO 멀티클래스 통합 SOTA",
    "Dinomaly",
    "기존 \"클래스당 모델 1개\"의 한계를 깨고, 순수 DINO 트랜스포머+단순 드롭아웃/선형 어텐션 복원으로 멀티클래스 통합 이상 탐지 SOTA를 달성.",
    "One-class-one-model 유지보수 지옥 vs Multi-class UAD(단일 모델이 수십 품목 정상 분포를 과일반화 없이 분리 복원) 차이를 안다.",
    "품종이 수시로 바뀌는 다품종 소량 생산 라인에서 모델 30개를 1개로 통합해 MLOps를 극단적으로 줄인다.",
    "일반 AE는 불량까지 똑똑하게 복원(Identity Mapping)해버리지만, Dinomaly는 Noisy Bottleneck+느슨한 복원으로 이상 부위만 확연히 뭉개져 차오차가 솟음이 그려진다.",
    "다품종 통합 이상 탐지·차세대 MVTec/VisA/Real-IAD SOTA 추천 1순위.",
    "392~518² DINO-B/L RTX 4~15ms(엣지 배포 시 Distill 또는 S 백본 고려).",
    "다품종 통합 시 극단적으로 미세한 1px 단일 도메인 결함은 전용 타일링/고해상도 병행 필요",
    "Dinomaly (CVPR 2025), Multi-class UAD, DINOv2/v3, Linear Attention"
  ],
  [
    "제로샷 · 퓨샷 이상 탐지",
    "AnomalyCLIP / WinCLIP",
    "정상 사진이 0장(Zero-shot)이거나 1~5장뿐일 때 객체 무관 프롬프트(\"정상 표면\" vs \"스크래치/손상\") 정렬로 이상 히트맵을 뽑는다.",
    "Object-specific(정상 사진 수백 장 필요) vs Object-agnostic 프롬프트 학습(다른 품목 결함 패턴을 제로샷 전이)의 원리를 안다.",
    "신규 제품 양산 첫날 정상 데이터가 아직 없을 때(Cold-Start) 1차 필터 및 자동 라벨링 보조로 투입한다.",
    "큰 찍힘/이물/크랙은 바로 빨갛게 찍히지만, 해당 공정만의 미세 논리적 오류(잘못된 부품 번호·미세 단차)는 놓침이 예상된다.",
    "Cold-start 신규 라인, 정상 사진 부족·초기 PoC 검증용 추천.",
    "RTX 5~20ms(텍스트 임베딩 사전 캐시 후 이미지 인코더만 실행).",
    "도메인 특이 미묘한 공정 규격 불량을 정상으로 통과시킬 위험 높음",
    "WinCLIP, AnomalyCLIP, Zero-shot/Few-shot AD, Prompt Tuning"
  ],
  [
    "확산 모델 복원 기반 이상 탐지",
    "Diffusion Recon. AD",
    "입력에 노이즈를 씌운 뒤 정상 분포로 학습된 확산 모델로 복원해 원본과 차이 나는 이상 부위를 시각적으로 지우고 비교한다.",
    "AE 복원(흐릿한 평균 이미지 → 정상 텍스처 오탐) vs Diffusion 복원(정상 질감을 선명하게 다시 생성 → 의미 있는 결함만 강조) 차이를 안다.",
    "오프라인 정밀 불량 분석이나 정상 텍스처가 극도로 복잡한 의류/자연물/의료 병리 영상 연구에 검토한다.",
    "결함뿐 아니라 정상 미세 무늬 위치도 살짝 다르게 재창조(hallucination)돼 차영상이 자잘하게 튀는 한계를 바로 안다.",
    "고난도 비정형/복잡 텍스처 이상 탐지 연구 워치리스트.",
    "다중 디노이징 스텝 때문에 RTX 100ms~1s+ → 인라인 고속 검사 불가.",
    "복원 지연 및 정상 무늬 환각으로 인한 가짜 차영상 오탐",
    "DDAD, AnomalyDiffusion, Noise-denoise residual"
  ]
]
```
