---
{"order":61,"id":"n_detr","ko":"End-to-End 검출(DETR 계열)","st":7,"tier":"AI","pre":["n_det","n_vit"],"rec":[]}
---

```json
[
  [
    "이분 매칭 Set Prediction 전환점",
    "DETR",
    "Anchor와 NMS를 완전히 없애고 Object Query + 헝가리안 이분 매칭(1:1 할당)으로 객체 집합을 직접 예측한 트랜스포머 검출기.",
    "Hungarian Matching, Object Query(100~300개), 왜 초기 DETR이 수렴이 느리고 작은 물체에 약했는지(단일 스케일) 안다.",
    "후속 Deformable DETR, DINO, RT-DETR, D-FINE, RF-DETR의 공통 핵심 언어로 활용한다.",
    "NMS가 없어 군중 겹침에서 중복 박스가 수학적으로 억제되지만, 쿼리 개수(300개)보다 많은 객체는 절대 뽑을 수 없음이 바로 그려진다.",
    "최신 실시간 NMS-free DETR 계보 이해를 위한 필수 이론 노드.",
    "원본 DETR 800² 수십 ms(실무는 반드시 RT-DETR/RF-DETR/D-FINE 사용).",
    "초기 500 에폭 수렴 문제 및 소형 결함 Query 누락(멀티스케일 필수)",
    "Object Queries, Hungarian Bipartite Matching, L1+GIoU Loss"
  ],
  [
    "실시간 COCO 60+ AP · GPU 최강 Go-to",
    "RF-DETR",
    "DINOv2 비전 파운데이션 백본과 가변 해상도/NMS-free 구조를 결합해 실시간 모델 최초로 COCO 60 AP를 돌파한 현업 GPU 1순위(ICLR 2026).",
    "RF-DETR이 소형 데이터 파인튜닝과 도메인 시프트에 강한 이유(강력한 DINOv2 사전학습 + Apache 2.0 상업 자유)를 안다.",
    "rfdetr 패키지로 Nano~Large 크기를 데이터 규모와 목표 Latency에 맞춰 고르고 TensorRT/ONNX로 배포한다.",
    "라벨 500장뿐인 커스텀 산업 데이터에서도 CNN 기반 YOLO 대비 미지의 조명/배경 변화에 훨씬 덜 무너짐이 예상된다.",
    "GPU/서버 환경 상용 제품 객체 검출(라이선스 클린 + 최고 정확도/속도 균형) 현업 1순위.",
    "640² RTX 4090 FP16 1.5~6ms(L40S/H100 더 빠름); 초저전력 CPU/MCU 엣지는 YOLO26/Nano가 유리.",
    "초저전력 CPU 엣지(라즈베리파이/모바일)에선 ViT 백본이 CNN보다 무거울 수 있음",
    "rfdetr, DINOv2 backbone, Apache 2.0, NMS-free"
  ],
  [
    "Apache 2.0 실시간 트랜스포머 대안",
    "D-FINE · RT-DETR",
    "RT-DETR(하이브리드 인코더 실시간 DETR)과 D-FINE(Fine-grained Distribution Refinement로 박스 정밀도 극대화).",
    "기존 회귀 손실(L1/GIoU) vs D-FINE의 확률 분포 미세 보정(FDR+GO-LSD)이 박스 경계를 날카롭게 만드는 이유를 안다.",
    "AGPL 부담 없는 상용 제품(YOLO 라이선스 회피)이면서 RF-DETR보다 가벼운 CNN 하이브리드 백본이 필요할 때 최적이다.",
    "겹침이 심한 작은 박스 경계 떨림이 줄고, TensorRT FP16 변환이 깔끔하게 끝나 실무 배포가 편안함이 그려진다.",
    "상용 폐쇄형 제품·엣지 GPU의 라이선스 클린 실시간 검출기 추천.",
    "640² RTX 1.5~5ms, Jetson Orin 6~18ms.",
    "아주 작은 결함(≤4px)에서는 640² 입력 대신 타일링(SAHI) 또는 고해상도 입력 필수",
    "D-FINE, RT-DETRv2, FDR, GO-LSD, Apache 2.0"
  ],
  [
    "2025~2026 최전선 고정밀/적응 검출",
    "DEIMv2 · Co-DETR · EW-DETR",
    "DEIMv2(DINOv3 백본+밀집 할당 실시간 DETR), Co-DETR(보조 다중 헤드로 COCO 최상위권 정확도), EW-DETR(CVPR 2026, 변화 환경 적응).",
    "Co-DETR(학습만 무겁고 추론은 무거움, 오프라인 교사 모델), DEIMv2(DINOv3 특징 결합), EW-DETR(환경 변화 적응) 역할을 구분한다.",
    "오프라인 자동 라벨링 Teacher(Co-DETR)로 데이터를 정제해 학생 모델(RF-DETR/YOLO26)에 증류하는 워크플로를 설계한다.",
    "벤치마크 mAP는 +1~2점 높지만 메모리·TensorRT 호환·추론 시간 2~5배 패널티를 바로 계산한다.",
    "벤치마크 최상위 오프라인 교사 모델, 차세대 2026 실시간 DETR 검증 리스트.",
    "Co-DETR RTX 30~80ms+(대용량 VRAM); DEIMv2/EW-DETR은 실제 엣지 TensorRT 호환 검증 필요.",
    "신규 논문 코드의 배포 안정성·양자화(INT8) 오차 및 추론 속도 미검증",
    "DEIMv2 (DINOv3), Co-DETR, EW-DETR (CVPR 2026), Distillation"
  ]
]
```
