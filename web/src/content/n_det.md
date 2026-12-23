---
{"order":60,"id":"n_det","ko":"객체 검출 기본(2-stage·YOLO)","st":7,"tier":"AI","pre":["n_cnn"],"rec":[]}
---

```json
[
  [
    "Two-stage · Anchor · RPN 교과서",
    "Faster R-CNN",
    "RPN으로 후보 박스(Proposal)를 뽑고 RoIAlign으로 2단계 정밀 분류·회귀하는 고전 Two-stage의 정점.",
    "1-stage vs 2-stage 구조, Anchor Box, RPN, RoI Pooling→Align(양자화 오차 해결), NMS의 전체 흐름을 안다.",
    "실무 신규 도입보다는 기존 레거시 해석, 소형 다밀집 결함 2단계 구조 원리 학습에 활용한다.",
    "Anchor 크기를 32/64/128로 박아둔 구조 탓에 2px 미만 초소형·극단 종횡비 물체에선 매칭 자체가 굶주림을 예측한다.",
    "객체 검출의 근간(Mask R-CNN, NMS, IoU, FPN) 이해를 위한 필수 학습 노드.",
    "RTX 15~30ms(고속 실시간 라인에는 사실상 은퇴).",
    "고전 앵커 튜닝 복잡성 및 NMS 병목으로 최신 RF-DETR/YOLO에 전방위 열세",
    "torchvision fasterrcnn_resnet50_fpn_v2, RPN, RoIAlign, NMS"
  ],
  [
    "1-stage 실시간 그리드 검출 진화",
    "YOLO Classic (v1~v8)",
    "이미지를 한 번만 통과시켜 박스+클래스를 동시 예측하는 1-stage 혁신(YOLOv1→v3 FPN→v5/v8 Anchor-free DFL/TAL).",
    "Grid 예측, Anchor-based→Anchor-free, CIoU/DFL 손실, Task-Aligned Assigner, NMS 후처리 병목을 이해한다.",
    "YOLO 계열 전체의 설정(imgsz, conf, iou, mosaic aug)과 배포(ONNX/TensorRT INT8) 흐름을 익힌다.",
    "밀집 군중에서 NMS IoU=0.45면 겹친 두 객체 중 하나가 사라지고, 0.75면 중복 박스가 쌍둥이로 뜸을 바로 안다.",
    "실시간 검출기 생태계, 학습 파이프라인 및 Ultralytics 라이선스 체계 학습.",
    "640² RTX 1~5ms(단, 객체 수천 개일 때 CPU NMS 후처리가 추론 시간을 추월 가능).",
    "Ultralytics AGPL-3.0 라이선스(상용 폐쇄 제품 배포 시 엔터프라이즈 라이선스 필수) 주의",
    "YOLOv5/v8, Anchor-free, CIoU, DFL, Mosaic"
  ],
  [
    "엣지·모바일·NMS-free 절대 강자",
    "YOLO11 / YOLO26",
    "울트라라이틱스 계열의 정점. YOLO11(안정 생태계)에 이어 YOLO26(End-to-End NMS-free, DFL 제거, 소형 객체 개선, 엣지 CPU 속도↑)으로 진화.",
    "YOLO11(전통 NMS) vs YOLO26(NMS-free 추론·단순 ONNX/INT8 내보내기·경량 엣지 최적화) 차이를 안다.",
    "Jetson·모바일·CPU 엣지 실시간 검출 및 탐지+분할+포즈+OBB 통합 배포 시 가장 먼저 꺼낸다.",
    "임베디드 칩 NPU에 올릴 때 DFL/NMS 커스텀 오퍼레이터 에러가 사라져 INT8 양자화 속도가 확 살아남이 그려진다.",
    "엣지/모바일/드론/산업 PC 실시간 객체 검출 및 생태계(변환·툴링) 1순위.",
    "640² Orin 3~15ms, RTX 1~3ms, CPU 15~80ms(Nano/Small).",
    "AGPL-3.0 라이선스 주의(상업 폐쇄 소프트웨어 탑재 시 라이선스 구매 또는 RF-DETR/D-FINE 대체)",
    "ultralytics YOLO11/YOLO26, End-to-End NMS-free, ONNX/TensorRT INT8"
  ],
  [
    "어텐션 중심 실시간 YOLO",
    "YOLOv12 (Area Attention)",
    "기존 CNN 중심 YOLO 설계에 Area Attention(지역 분할 셀프어텐션)과 R-ELAN을 결합해 정확도를 끌어올린 모델.",
    "전역 Attention(O(N²)) 대비 Area Attention이 영역 4등분으로 속도와 문맥을 동시에 잡는 구조를 안다.",
    "FlashAttention 지원 최신 GPU 환경에서 소규모 데이터·복잡 배경 객체 정확도 개선 대안으로 벤치마크한다.",
    "CNN만 쓰던 YOLO에서 가려진 물체나 멀리 있는 문맥 연결이 강해지지만 구형 GPU/CPU에선 어텐션 오버헤드가 큼을 안다.",
    "최신 GPU 기반 YOLO 생태계 고정 팀의 정확도 업그레이드 대안.",
    "최신 RTX/H100(FlashAttention)에선 고속, CPU/구형 엣지에선 YOLO11/26보다 느림.",
    "구형 GPU·CPU·모바일 배포 시 속도 저하 및 AGPL-3.0 라이선스 체크 필수",
    "YOLOv12, Area Attention, R-ELAN, FlashAttention"
  ]
]
```
