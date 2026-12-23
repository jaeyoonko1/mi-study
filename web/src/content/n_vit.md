---
{"order":59,"id":"n_vit","ko":"Transformer와 다중 스케일 특징","st":7,"tier":"AI","pre":["n_cnn"],"rec":[]}
---

```json
[
  [
    "패치 토큰 · 전역 셀프어텐션",
    "ViT (Vision Transformer)",
    "이미지를 16×16 패치 토큰으로 잘라 순수 Transformer 인코더에 통과시킨 패러다임 전환점.",
    "Patch Embedding, [CLS] 토큰, Positional Encoding, CNN(국소 귀납 편향) vs ViT(전역 어텐션·대데이터 필요) 차이를 안다.",
    "소규모 데이터셋은 반드시 DINOv2/SigLIP/ImageNet-21k 등 사전학습 가중치 + 적절한 정규화/DropPath로 파인튜닝한다.",
    "해상도를 224→448로 2배 올리면 패치 토큰 N이 196→784로 4배 늘고, Self-Attention 행렬은 16배로 폭발함이 바로 암산된다.",
    "모든 최신 VFM(DINOv2/v3, SigLIP, SAM, DiT)을 이해하기 위한 절대 필수 관문.",
    "ViT-B/16 224² RTX ~1ms; 512² 이상 고해상도면 FlashAttention 없인 급격히 무거워짐.",
    "소량 데이터에서 scratch로 학습해 CNN보다 성능이 처참히 떨어짐",
    "timm vit_base_patch16_224, Attention O(N²), PosEmbed interpolation"
  ],
  [
    "계층 윈도우 어텐션 표준 백본",
    "Swin Transformer (V1/V2)",
    "국소 윈도우 어텐션과 Shifted Window로 연산량을 해상도에 선형(O(N))으로 낮추고 FPN 친화 4단 계층 특징을 내는 검출·분할 표준 백본.",
    "전역 ViT(O(N²)) vs Swin 계층(4×/8×/16×/32× 다운샘플 + Window Shift)의 장점을 이해한다.",
    "Mask2Former·Co-DETR·고해상도 분류/의료 백본에 Swin-T/B/L을 기본 연결한다.",
    "1024² 영상에서도 7×7 또는 12×12 윈도우 안만 연산하므로 ViT처럼 메모리가 터지지 않음이 바로 계산된다.",
    "고해상도 검출/분할 계층 백본, 데이터가 충분한 분류 태스크 현업 Go-to.",
    "Swin-T 224² RTX ~1ms; 윈도우 경계 패딩과 Shift 연산 때문에 ConvNeXt보단 살짝 느릴 수 있음.",
    "입력 크기가 window_size 배수가 아니면 패딩 오버헤드 및 TensorRT 호환 번거로움",
    "timm swin_base_patch4_window7_224, Shifted Window, Log-CPB (V2)"
  ]
]
```
