---
{"order":70,"id":"p_hybrid","ko":"룰·AI·혼합 적용 판단","st":8,"tier":"core","pre":["p_takt"],"rec":[]}
---

```json
[
  [
    "자동 레시피 · 룰베이스+딥러닝 결합",
    "Auto-Recipe & Rule+AI Hybrid",
    "양품 N장 통계 기반 임계값 자동 초기화(Auto-Recipe)와, 룰베이스 고속 후보 추출(높은 Recall) + 경량 AI/DINO/이상탐지 정밀 분류(높은 Precision) 결합 표준.",
    "룰베이스 단독(해석·결정적·신규 도메인 빠름) vs 딥러닝 단독(복잡 질감 강점·설명/보증 어려움)의 상보적 결합 원리를 안다.",
    "룰베이스로 후보 패치(ROI 128~256²)를 잘라 ConvNeXt/RF-DETR/Dinomaly에 넘기는 2-Stage 캐스케이드를 구축하고, 판정 근거(Blob 수치+히트맵)를 동시에 저장한다.",
    "4K~16K 초대형 영상 전체를 딥러닝으로 돌리는 대신, 룰베이스가 의심 패치 10장만 크롭해 주면 추론 속도는 20× 빠르고 미세 1px 결함도 절대 놓치지 않음이 그려진다.",
    "반도체·디스플레이·2차전지 초고해상도 라인의 2026 현업 최강 하이브리드 구조.",
    "전체 고해상도 AI 추론 대비 GPU 필요량 1/10~1/20 절감(패치 크롭 1~5ms + 분류 1~5ms).",
    "1단계 룰의 Recall을 놓쳐 2단계 AI가 아예 결함을 보지 못하고 누락(Escape)되는 구조적 병목",
    "Rule Proposal + Patch Classifier/AD, Auto-Threshold Recipe, Dual Evidence Log"
  ]
]
```
