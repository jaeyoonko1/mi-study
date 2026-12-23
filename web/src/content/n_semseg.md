---
{"order":56,"id":"n_semseg","ko":"의미 분할(U-Net 계열)","st":7,"tier":"core","pre":["n_cnn"],"rec":[]}
---

```json
[
  [
    "완전 합성곱 픽셀 분류 시초",
    "FCN",
    "FC 층을 1×1 Conv로 바꿔 임의 해상도 픽셀별 밀집 예측을 처음 연 의미 분할의 시초.",
    "분류기(1D 벡터)→FCN(2D 히트맵), Transposed Conv 업샘플링, Skip 결합으로 해상도를 복원하는 원리를 안다.",
    "커스텀 분할 네트워크 출력층 및 업샘플 시 체커보드 아티팩트 원인을 설명한다.",
    "Strided Transposed Conv를 잘못 쓰면 출력 마스크에 미세 바둑판 격자(checkerboard) 무늬가 박힘을 바로 본다.",
    "모든 픽셀 단위 예측(분할·깊이·복원·이상맵) 구조의 출발점 이해.",
    "기초 학습용(현업은 SegFormer/nnU-Net/Mask2Former 사용).",
    "고해상도 복원 성능이 거칠고 미세 경계가 뭉개짐",
    "1×1 Conv, Transposed Conv, Skip Connection, Checkerboard artifact"
  ],
  [
    "대칭 인코더-디코더 · Skip 연결",
    "U-Net",
    "U자형 대칭 인코더/디코더와 고해상도 Skip Connection으로 소량 데이터에서도 날카로운 경계를 복원하는 명작.",
    "Encoder(문맥 압축) + Decoder(공간 복원) + Concat Skip(저수준 경계 주입)이 왜 미세 분할에 압도적인지 안다.",
    "Dice+BCE(불균일 소면적 결함) 손실과 조합해 2D/3D 산업/의료 분할 베이스라인을 즉석 구축한다.",
    "결함 면적이 0.1%뿐이면 Cross-Entropy는 전부 배경 찍어도 99.9% 정확도가 나오지만, Dice Loss는 소면적 경계를 제대로 붙잡음이 그려진다.",
    "모든 확산 모델(UNet/DiT)과 의료/산업 분할(nnU-Net)의 근간.",
    "512² RTX 1~4ms(경량 인코더 조합 시 Jetson 5~15ms).",
    "대형 전역 문맥(멀리 떨어진 부품 간 관계) 이해 부족",
    "U-Net, Dice Loss, Focal/Tversky Loss, Skip Concat"
  ],
  [
    "Atrous Conv · ASPP 멀티스케일",
    "DeepLabV3+",
    "해상도를 줄이지 않고 수용영역만 키우는 Atrous(Dilated) Conv와 다양한 팽창률 병렬 ASPP 모듈의 정석.",
    "Dilated Conv(r=6,12,18), Gridding 현상, ASPP 다중 스케일 문맥 집계를 이해한다.",
    "고전/경량 CNN 기반 실외 도로/위성/공장 의미 분할 레거시 모델 유지보수 및 비교에 활용한다.",
    "큰 r만 듬성듬성 쓰면 체스판처럼 픽셀을 건너뛰어 얇은 전선·균열이 빠짐을 예상한다.",
    "수용영역 확장 이론(Dilated Conv) 학습 및 경량 의미 분할 비교군.",
    "512² RTX 3~8ms(MobileNetV3 백본이면 엣지 실시간).",
    "큰 팽창률로 인한 Gridding 아티팩트 및 엣지 트랜스포머 대비 전역 추론 열세",
    "DeepLabV3+, ASPP, Dilated/Atrous Conv, Output Stride"
  ],
  [
    "현업 의미 분할 양대 Go-to 표준",
    "SegFormer · nnU-Net",
    "일반 도메인 경량·정확 표준 SegFormer(MiT+초경량 MLP 디코더)와, 의료 2D/3D CT/MRI 부동의 표준 nnU-Net(전처리·하이퍼파라미터 자동 구성).",
    "SegFormer(PosEmbed 없이 임의 해상도 OK + 가벼운 All-MLP) vs nnU-Net(데이터셋 지문 기반 자동 아키텍처/증강/패치) 차이를 안다.",
    "실외/산업 일반 의미 분할은 SegFormer-B0~B5, 의료 CT/MRI/병리 3D는 다른 논문보다 nnU-Net을 먼저 돌려 기준선을 세운다.",
    "데이터셋 해상도가 바뀔 때 일반 ViT는 터지지만 SegFormer는 3×3 Depthwise Conv가 위치정보를 흡수해 매끄럽게 확장됨을 안다.",
    "일반·산업 의미 분할(SegFormer) 및 의료 영상 분할(nnU-Net) 현업 절대 1순위.",
    "SegFormer-B0/B2 RTX 2~8ms; nnU-Net 3D 패치 추론은 수 초(오프라인/의료 진단용).",
    "nnU-Net의 3D 슬라이딩 추론을 실시간 라인에 넣거나 SegFormer를 비정형 3D 볼륨에 적용",
    "transformers Segformer, nnunetv2, All-MLP Decoder, Self-configuring pipeline"
  ]
]
```
