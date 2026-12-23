---
{"order":62,"id":"n_instseg","ko":"개체 분할","st":7,"tier":"AI","pre":["n_det","n_semseg"],"rec":[]}
---

```json
[
  [
    "2-stage 개체 분할 고전 기준",
    "Mask R-CNN",
    "Faster R-CNN에 병렬 마스크 헤드와 RoIAlign(양자화 제거)을 더해 Instance Segmentation 대중화를 연 기념비적 모델.",
    "RoI Pooling(정수 반올림 → 마스크 어긋남)을 RoIAlign(쌍선형 보간)으로 고친 핵심 이유와 28×28 저해상도 마스크 출력을 안다.",
    "Detectron2/MMDetection 기존 레거시를 읽고 경계 해상도 한계(28×28 업샘플 블러)를 진단한다.",
    "큰 물체 마스크가 28×28 격자를 확대한 것처럼 외곽 모서리가 뭉툭해 보임을 즉시 예상한다.",
    "Instance 분할 구조와 RoIAlign 정밀도의 교과서 학습용.",
    "RTX 20~40ms(신규 실무는 YOLO-seg/RF-DETR-Seg 우선).",
    "큰 객체의 저해상도 마스크 계단 및 느린 2-stage NMS 병목",
    "torchvision maskrcnn_resnet50_fpn_v2, RoIAlign, 28×28 mask head"
  ],
  [
    "실시간·엣지 개체 분할 Go-to",
    "YOLO-seg (11 / 26)",
    "Prototype Mask(k=32) × 개체별 계수 선형 결합(YOLACT 계열)으로 검출과 거의 동일한 속도에 마스크까지 뽑아내는 엣지 표준.",
    "고정 k개 프로토타입 마스크 + 박스별 계수 곱 방식이라 객체 수가 많아도 마스크 생성 비용이 거의 안 느는 원리를 안다.",
    "실시간 컨베이어·로봇 픽앤플레이스·모바일에서 검출+윤곽+면적 동시 추출에 배포한다(AGPL 라이선스 확인).",
    "박스 안에 겹쳐 있는 인접 부품은 프로토타입 한계로 박스 가장자리 마스크가 살짝 새거나 뭉칠 수 있음을 바로 안다.",
    "엣지·모바일·초고속 실시간 Instance Segmentation 현업 1순위.",
    "640² RTX 1.5~4ms, Orin 5~18ms.",
    "초정밀 1px 마스크 계측(반도체 치수) 용도로 그대로 쓰다 1/4 해상도 프로토타입 한계에 봉착",
    "ultralytics yolo11/26-seg, Prototype masks (32ch), AGPL-3.0"
  ],
  [
    "고정밀 실시간 DETR 개체 분할",
    "RF-DETR-Seg",
    "DINOv2 기반 RF-DETR 검출기에 고효율 쿼리 마스크 헤드를 얹어 정밀도·속도·라이선스 3박자를 모두 잡은 차세대 개체 분할 표준.",
    "YOLO-seg(프로토타입·AGPL·엣지 초경량) vs RF-DETR-Seg(쿼리 어텐션·Apache 2.0·고정밀 경계/소량 데이터 강점) 차이를 안다.",
    "상용 폐쇄형 제품에서 겹침 많고 소량 라벨뿐인 복잡 개체의 정확한 마스크/면적을 실시간 추출한다.",
    "불규칙하게 엉킨 케이블/배터리/바이오 세포에서 YOLO-seg보다 경계 침범이 줄고 깔끔한 분리 마스크가 나옴을 예측한다.",
    "GPU 환경 상용 Instance Segmentation 정밀 Go-to 1순위.",
    "640² RTX 2~8ms(FP16/TensorRT 기준).",
    "초저전력 CPU 칩셋에선 YOLO-seg Nano보다 지연이 큼",
    "rfdetr-seg, DINOv2 query mask head, Apache 2.0"
  ]
]
```
