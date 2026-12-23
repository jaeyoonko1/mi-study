---
{"order":44,"id":"r_recipe","ko":"레시피 설계·다중 조건·그레이존 리뷰","st":5,"tier":"core","pre":["r_reference","r_stats","e_ci","o_cnr"],"rec":[]}
---

```json
[
  [
    "다중 조건 판정 · 그레이존(애매 구간) 분기",
    "Multi-Rule & Gray-Zone Routing",
    "면적·대비·종횡비·위치·통계 점수를 결합한 복합 룰(AND/OR/Scoring)로 확실한 양품(OK)과 확실한 불량(NG)을 가르고 애매한 Gray-Zone만 AI/리뷰어로 넘긴다.",
    "과검(False Reject) vs 미검(Escape) 트레이드오프, ROC/PR 곡선에서 2-threshold(OK/Gray/NG) 3분기 운영 전략을 안다.",
    "룰베이스 1차로 90~98%의 명백한 OK를 고속 통과시키고 2~10%의 애매 후보 패치만 딥러닝(VFM/분류기)으로 정밀 재심사한다.",
    "100% 룰로 잡으려 억지 조건을 50개 덧붙이면 신제품/로트 바뀔 때마다 룰이 충돌하지만, Gray-Zone 분기는 미검 위험과 리뷰 비용을 함께 조정함을 안다.",
    "양산 AOI 수율·오탐 최적화, 룰베이스 + AI 하이브리드 아키텍처 핵심 제어기.",
    "판정 트리 자체 <0.05ms; Gray-Zone 비율을 제어해 고비용 GPU 트래픽을 90%+ 절감.",
    "룰 임계값 수십 개가 서로 얽혀 한 불량을 막자니 다른 영역 과검이 터지는 스파게티 레시피",
    "Decision Table, Gray-Zone 3-way routing, Escape vs Overkill KPI"
  ]
]
```
