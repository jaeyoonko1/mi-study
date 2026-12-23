---
{"order":31,"id":"a_deform","ko":"비강체 정합·변위장","st":4,"tier":"계측","pre":["a_align"],"rec":[]}
---

```json
[
  [
    "국소 메시 워핑 · 비강체 정합",
    "Deformable / Local Mesh Align",
    "열팽창·휘어짐·연성 기판(FPCB/필름)처럼 단일 전역 변환으로 안 맞는 대상에 격자(Mesh/TPS/B-Spline) 또는 국소 ROI별 독립 정합을 적용한다.",
    "전역 변환(Rigid/Affine) vs 비강체 국소 보정(Local patch shift 보간/Thin-Plate Spline)의 차이와 과적합 위험을 안다.",
    "전역 정렬 후 8×8~16×16 셀별 Phase Corr./ECC 잔차 벡터를 구해 부드럽게 정규화한 변위장으로 워핑한다.",
    "전체 길이가 200mm인 FPCB 중앙부가 열로 S자 0.1mm 휘어 있을 때 전역 정합은 양끝은 맞고 중앙만 차영상이 불타오르지만, 국소 메시 워핑은 전 영역을 깔끔하게 맞춘다.",
    "대면적 연성 기판(FPCB), 필름 인쇄물, 의료 장기/병리 조직 슬라이드 정합.",
    "셀별 변위 탐색 + remap FHD CPU 10~40ms(GPU <3ms).",
    "변위장 정규화 부족으로 결함 자체가 워핑에 의해 정상으로 눌러져 지워짐",
    "Thin-Plate Spline (TPS), Local Grid ECC, B-spline FFD"
  ],
  [
    "광학 흐름 · 밀집/희소 움직임 벡터",
    "Optical Flow (LK · Farneback · RAFT)",
    "연속 프레임 간 픽셀의 겉보기 이동 (u,v) 추정. 희소 추적(Lucas-Kanade), 밀집 고전(Farneback), 딥러닝(RAFT/SEA-RAFT).",
    "밝기 불변 가정(I(x,y,t)=I(x+u,y+v,t+1)), 조리개 문제(Aperture Problem), 희소 vs 밀집 차이를 이해한다.",
    "특징점 몇 개 실시간 추적은 LK 피라미드, 프레임 보간·속도장/큰 변위는 RAFT 계열을 사용한다.",
    "조명이 깜빡이거나 흰 차가 20px 이상 점프하면 고전 LK는 놓치기 쉽지만 멀티스케일 피라미드/RAFT는 큰 이동도 매끄럽게 잡음을 안다.",
    "비디오 트래킹/안정화, 프레임 보간, 라인 속도 검증, 생성형 영상 모션 제어.",
    "LK FHD ~1~3ms(CPU), Farneback 15~40ms(CPU), RAFT(RTX) 10~25ms.",
    "모션 블러/가려짐/조명 플리커를 실제 객체 이동으로 오추정",
    "cv2.calcOpticalFlowPyrLK, calcOpticalFlowFarneback, RAFT"
  ]
]
```
