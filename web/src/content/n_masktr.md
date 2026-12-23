---
{"order":63,"id":"n_masktr","ko":"Transformer 기반 분할","st":7,"tier":"AI","pre":["n_semseg","n_vit"],"rec":[]}
---

```json
[
  [
    "Masked Attention 통합 분할 표준",
    "Mask2Former",
    "Semantic·Instance·Panoptic을 단일 쿼리 마스크 분류 아키텍처로 통합하고 Masked Cross-Attention으로 수렴과 경계를 잡은 현업 통합 표준.",
    "픽셀별 분류 대신 \"N개의 마스크+클래스 쌍\"을 예측하고, 예측 마스크 내부만 어텐션(Masked Attention)해 소형 물체 성능을 올리는 원리를 안다.",
    "Swin-B/L 백본과 결합해 배경(Stuff)과 개별 물체(Thing)를 동시에 다뤄야 하는 자율주행·실내·의료 통합 분할에 투입한다.",
    "기존 픽셀 손실과 달리 Query가 객체 단위로 마스크를 쥐고 있어 물체 경계 찢어짐과 클래스 혼재가 확연히 줄어듦을 안다.",
    "Semantic+Instance 동시 요구(Panoptic) 통합 분할 현업 Go-to 1순위.",
    "1024² Swin-L RTX 20~40ms, Swin-T 10~18ms(VRAM 4~10GB).",
    "실시간 60fps 엣지 배포용으로는 무거움(RF-DETR-Seg/YOLO-seg 권장)",
    "Mask2Former, Masked Cross-Attention, Stuff vs Thing"
  ],
  [
    "단일 학습 멀티태스크 통합 분할",
    "OneFormer",
    "Task-conditioning 토큰을 넣어 한 번 학습한 단일 체크포인트로 Semantic/Instance/Panoptic 3태스크를 모두 추론한다.",
    "Mask2Former(태스크별 별도 학습 필요) vs OneFormer(텍스트 Task Token+대조학습으로 단일 모델 통합) 차이를 안다.",
    "유지보수해야 할 모델 체크포인트 수를 3개→1개로 줄여 MLOps 비용을 절감하고자 할 때 채택한다.",
    "동일 가중치인데도 프롬프트 토큰을 \"panoptic\"→\"semantic\"으로 바꾸면 출력 포맷이 즉시 전환됨을 안다.",
    "다중 분할 태스크가 동시 필요한 플랫폼/MLOps 단순화 추천.",
    "1024² RTX 20~45ms(Mask2Former와 유사, 학습 시간/메모리 효율 개선).",
    "단일 특화 모델 대비 극한의 엣지 경량화가 어렵고 텍스트 인코더 오버헤드 존재",
    "OneFormer, Task-conditioned Query, MIT"
  ]
]
```
