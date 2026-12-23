---
{"order":54,"id":"n_cnn","ko":"CNN 분류와 전이학습","st":7,"tier":"core","pre":["l_regular"],"rec":[]}
---

```json
[
  [
    "잔차 연결 CNN 표준",
    "ResNet",
    "Skip Connection(F(x)+x)으로 기울기 소실·열화를 해결해 수백 층 딥러닝 시대를 연 현대 CV의 영원한 교과서.",
    "Residual Block이 왜 깊은 망 학습을 가능케 하며, Bottleneck(1×1-3×3-1×1)과 Global Avg Pool 역할을 안다.",
    "timm으로 사전학습 ResNet-34/50을 파인튜닝해 베이스라인 속도와 정확도 비교 기준선을 빠르게 확보한다.",
    "50층이 넘어가도 얕은 망보다 학습 오차가 올라가지 않으며, 224²에선 초고속이지만 장거리 전역 문맥엔 제한적임이 그려진다.",
    "모든 딥러닝 CV의 최소 베이스라인, 임베디드/CPU 경량 분류기 기초 이해.",
    "224² 기준 RTX 4090 <0.8ms(배치 시 수천 FPS), CPU 15~40ms.",
    "최신 모델 대비 대형 데이터/고해상도 스케일링 열세를 모른 채 주력으로 고집",
    "timm.create_model(\"resnet50\"), Residual Connection, BN folding"
  ],
  [
    "복합 스케일링 경량 CNN",
    "EfficientNet (V1/V2)",
    "깊이(d)·너비(w)·해상도(r)를 균형 있게 키우는 Compound Scaling과 Fused-MBConv로 파라미터 대비 높은 정확도를 달성.",
    "Depthwise Separable + SE 블록 + Compound Scaling 원리와 V2의 초기 Fused-MBConv(학습/GPU 가속)를 안다.",
    "FLOPs만 보지 말고 실제 디바이스 Latency(모바일/엣지 GPU)를 측정해 B0~S 크기를 고른다.",
    "파라미터 수는 ResNet보다 절반 이하인데도 실제 GPU에선 메모리 접근(Depthwise) 때문에 생각보다 덜 빠를 수 있음을 예측한다.",
    "모바일/임베디드 분류·경량 백본 이해 및 V1→V2 효율 개선 사례 학습.",
    "V2-S RTX ~1~2ms, Jetson 5~12ms; Depthwise 연산 특성상 대배치 메모리 바운드 주의.",
    "FLOPs가 낮다고 바로 빠를 거라 착각해 실제 지연 벤치마크를 생략",
    "timm efficientnetv2_rw_s, MBConv, Fused-MBConv, SE"
  ],
  [
    "현대화 순수 CNN 현업 1순위",
    "ConvNeXt (V1/V2)",
    "ViT 설계 원칙(7×7 Depthwise, LayerNorm, GELU, Inverted Bottleneck)과 자기지도학습(FCMAE+GRN)으로 부활시킨 최강 순수 CNN.",
    "ConvNeXt가 왜 여전히 소~중규모 현업 분류·임의 해상도(FCN 친화)에서 ViT를 이기거나 비기는지 설명한다.",
    "데이터가 적고 해상도가 다양한 산업 결함 패치 분류(Rule+AI Hybrid 2단계)에 Base/Small/Tiny를 1순위로 투입한다.",
    "Positional Embedding 보간 걱정 없이 224²로 학습해 512²로 그대로 추론해도 국소 패턴을 부드럽게 소화함이 그려진다.",
    "소~중규모 데이터 분류, 엣지 배포 친화적 백본, Rule+AI 2단계 패치 분류기 Go-to.",
    "ConvNeXt-T/S RTX FP16 0.6~1.8ms, Jetson Orin 3~10ms.",
    "초대형 멀티모달/제로샷 태스크엔 단독 CNN으로 확장 한계",
    "timm convnextv2_tiny/base, GRN, FCMAE, MIT license"
  ]
]
```
