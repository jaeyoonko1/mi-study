---
{"order":64,"id":"n_ssl","ko":"사전학습 특징과 유사 결함 검색","st":7,"tier":"AI","pre":["n_vit"],"rec":[]}
---

```json
[
  [
    "대조 학습 멀티모달 정렬 교과서",
    "CLIP",
    "4억 쌍 이미지-텍스트를 코사인 유사도 공간에 정렬시켜 제로샷 분류·검색·생성형 조건(SDXL/FLUX)의 공용 언어가 된 역사적 모델.",
    "Dual Encoder(Image/Text), InfoNCE 대조 학습, Cosine Similarity 공간, Bag-of-Words 약점(위치·개수 혼동)을 안다.",
    "OpenCLIP으로 다국어/최신 가중치를 활용해 벡터 DB 이미지 검색·중복 제거·데이터셋 큐레이션(클러스터링)을 구축한다.",
    "\"왼쪽 빨간 공, 오른쪽 파란 상자\"처럼 공간 관계나 개수(\"사과 3개\")가 핵심인 질의엔 CLIP 유사도가 헷갈림을 바로 안다.",
    "멀티모달 검색·생성형 가이드·Open-Vocab 모든 모델의 공통 출발점 학습 필수.",
    "224~336² RTX 1~3ms(텍스트 1회 임베딩 캐싱 후 벡터 내적 수 μs).",
    "미세 공간 구조·정밀 결함·개수 인식 요구 태스크에 단독 투입 실패",
    "OpenCLIP, InfoNCE, Cosine Similarity, FAISS/Qdrant"
  ],
  [
    "자기지도 밀집 시각 특징 현업 Go-to",
    "DINOv2",
    "라벨 0개로 자기증류 학습해 객체 부위 대응(Correspondence)·깊이·분할·검색 모든 밀집 시각 태스크에서 최강 안정성을 입증한 VFM.",
    "CLIP(의미·텍스트 정렬) vs DINOv2(순수 기하·구조·부위 대응 밀집 패치 특징)와 Register 토큰의 아티팩트 제거 효과를 안다.",
    "패치 특징 PCA 시각화, kNN 유사 불량 검색, RF-DETR/Dinomaly 백본, 적은 라벨(100장) 리니어 프로빙에 1순위 투입한다.",
    "개 2마리의 귀·코 패치 코사인 유사도가 견종이 달라도 정확히 서로 매칭되고, PCA 3차원으로 칠하면 배경/전경/부위가 색깔별로 깔끔히 나뉨이 그려진다.",
    "시각 검색·중복/이상 클러스터링·분할/검출/이상탐지 공통 엔진 현업 Go-to 1순위.",
    "518² DINOv2-B/L RTX 3~8ms(소형 S/14는 Orin 실시간 근접); Register 포함 버전 권장.",
    "텍스트 프롬프트 이해는 불가(SigLIP 2와 병행) 및 초고해상도 직접 입력 시 O(N²) 폭증",
    "facebookresearch/dinov2, ViT-L/14 w/ registers, Linear probe, Patch PCA"
  ],
  [
    "멀티모달 검색 · 다국어 정렬 Go-to",
    "SigLIP 2 · OpenCLIP",
    "Google SigLIP 2(Sigmoid 손실+캡션+자기증류+밀집 위치학습 결합)와 최신 OpenCLIP으로 텍스트↔이미지 검색/분류 정확도를 한 차원 끌어올렸다.",
    "CLIP(Softmax·영어 중심) vs SigLIP 2(Sigmoid·다국어·로컬라이제이션/밀집 특징까지 개선) 차이를 안다.",
    "사내 이미지 아카이브·RAG 멀티모달 검색·한국어 질의 검색·VLM 비전 인코더 기본 선택지로 투입한다.",
    "한글 문장이나 긴 세부 묘사로 100만 장 DB를 검색할 때 기존 CLIP보다 재현율이 체감될 만큼 뛰고, 배치 크기 제약도 적음이 그려진다.",
    "텍스트-이미지 검색·제로샷 분류·멀티모달 임베딩 파이프라인 현업 1순위.",
    "SO400M 384² RTX 2~4ms; 대량 DB 인덱싱은 배치 FP16 + Qdrant/FAISS HNSW.",
    "기하학적/픽셀 수준 부위 대응 및 미세 이상 검출은 여전히 DINOv2/v3가 우위",
    "SigLIP 2, OpenCLIP, HNSW Vector DB, Multi-lingual embedding"
  ],
  [
    "차세대 스케일링 고해상도 SSL 백본",
    "DINOv3",
    "대규모 스케일링과 Gram Anchoring으로 장시간 학습 시 밀집 패치 특징 붕괴를 막아 고해상도 분할·깊이·3D·검출(DEIMv2)에서 도약한 차세대 DINO.",
    "DINOv2의 장시간 스케일링 시 패치 특징 열화 현상과 Gram Anchoring의 해결 원리, 라이선스 조건 차이를 안다.",
    "고정밀 산업 표면 대응, 정합(learned_align), 3D 기하 복원, 오프라인 고정밀 검색 교사 모델로 적극 도입 검토한다.",
    "1024² 이상 초고해상도에서도 패치 특징이 노이즈처럼 흩어지지 않고 얇은 경계와 반복 패턴의 일관성이 유지됨이 그려진다.",
    "고해상도 밀집 특징·정합·DEIMv2 백본 차세대 추천 1순위(라이선스 확인 후 적용).",
    "L/H/7B 거대 모델은 무거워 엣지는 증류(S/B) 버전 사용; RTX L 5~12ms.",
    "상용 제품 투입 전 DINOv3 커스텀 라이선스 조건 반드시 확인",
    "DINOv3, Gram Anchoring, Dense SSL Features, 7B Teacher→Distill"
  ],
  [
    "CLIP+DINO+SAM 단일 통합 백본",
    "AM-RADIO (멀티-교사 증류)",
    "CLIP(언어)+DINOv2/v3(기하)+SAM(경계) 3개의 거대 인코더를 단일 백본 하나로 증류해 연산량을 1/3로 줄이려는 통합 연구.",
    "태스크마다 인코더 3개(VRAM 3×)를 띄우는 비용 문제와 Multi-Teacher Agglomeration 증류 개념을 안다.",
    "동일 영상으로 검색+검출+분할을 동시에 돌려야 하는 멀티태스크 서버에서 VRAM/Latency 절감 실험용으로 검토한다.",
    "각 단일 원본 모델의 극한 최고점보다는 약간 손해를 볼 수 있어(태스크 간 간섭) 목표 KPI 허용 오차 검증이 핵심임을 안다.",
    "통합 멀티모달 비전 서버 백본 연구 워치리스트.",
    "인코더 3종 병렬 실행 대비 약 2.5~3× VRAM/Latency 절감 잠재력.",
    "다운스트림 태스크별 미세 정확도 하락 및 호환성 검증 필수",
    "AM-RADIO, Multi-teacher distillation, Task-specific adapters"
  ],
  [
    "멀티모달·자기회귀 차세대 비전 인코더",
    "SigLIP 2 · AIMv2",
    "SigLIP 2(Google, 다국어·밀집·캡션 결합 Sigmoid 정렬)와 AIMv2(Apple, 멀티모달 자기회귀 사전학습)로 기존 CLIP/ImageNet 백본을 대체하는 차세대 인코더.",
    "Softmax 대조(CLIP) vs Sigmoid 쌍별 손실(SigLIP, 배치 크기 의존 완화) + AIMv2 자기회귀 이점을 구분한다.",
    "제로샷 분류·다국어 검색·VLM 비전 인코더·소량 라벨 리니어 프로브에 SigLIP 2를 즉시 활용한다.",
    "라벨 0장인 신규 카테고리 50개도 텍스트 프롬프트만으로 높은 Top-1 정확도로 즉시 갈라냄이 그려진다.",
    "클래스가 자주 추가되는 이커머스/콘텐츠 분류, 최신 VLM 백본 교체 추천 1순위.",
    "SO400M 기준 RTX FP16 2~4ms(소형 B/16은 ~1ms), 텍스트 인코더 분리 캐싱 가능.",
    "초미세 산업 불량(도메인 외 결함)은 제로샷 프롬프트만으로 구별 실패(파인튜닝 필요)",
    "transformers Siglip2Model, AIMv2, Zero-shot linear probe"
  ]
]
```
