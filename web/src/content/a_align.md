---
{"order":26,"id":"a_align","ko":"공간·주파수 영역 정합(얼라인 키·템플릿·형상·위상)","st":4,"tier":"core","pre":["a_warp","i_edge","i_freq"],"rec":[]}
---

```json
[
  [
    "정규화 상호상관 · 패치 탐색",
    "Template Matching (NCC)",
    "템플릿 패치를 영상 전체에 슬라이딩하며 SSD/NCC(TM_CCOEFF_NORMED)로 밝기 선형 변화에 강건한 최고 유사 위치를 찾는다.",
    "SSD(밝기 편차 취약) vs NCC(-1~1, 오프셋/게인 불변)의 차이와 회전·스케일 변화에 약하다는 한계를 안다.",
    "회전·배율이 고정된 피듀셜 마크 탐색에만 1차로 쓰고, 다중 피라미드 탐색으로 속도를 올린다.",
    "부품이 겨우 5°만 돌아가거나 5% 확대돼도 NCC 피크가 0.95→0.55로 수직 추락함을 바로 예상한다.",
    "단순 얼라인 키 탐색, ROI 재확인, UI/아이콘 자동화 검증.",
    "FHD에 128×128 템플릿: FFT 기반이면 CPU 5~25ms(직접 루프는 수백 ms).",
    "회전/배율 변동이나 부분 가림이 있는 부품에 고집하다 미검출 발생",
    "cv2.matchTemplate(cv2.TM_CCOEFF_NORMED)"
  ],
  [
    "얼라인 키 · 피듀셜 마크 탐색",
    "Align Key · Fiducial Mark",
    "십자(+), 원형, 동심원, L자 등 기구적으로 설계된 기준 마크(Fiducial)의 중심을 서브픽셀로 찾아 절대 기준 좌표계를 수립한다.",
    "마크 형상 설계 원칙(회전 대칭 원 vs 각도 판별 십자/비대칭 키, 고대비)과 반전/가림 시 실패 원인을 안다.",
    "대비·조명 안정 시 NCC/이진화 모멘트, 손상·저대비·회전 변화 시 Shape-based 모델로 피듀셜을 탐색한다.",
    "마크 표면이 1/3 긁혔을 때 단순 무게중심(Blob)은 중심이 수 px 쏠리지만, 기하학적 원 피팅/에지 방향 모델은 정중앙을 흔들림 없이 잡음이 보인다.",
    "PCB·웨이퍼·디스플레이 셀 좌표 고정, 모든 검사 ROI/마스크 자동 배치의 첫 관문.",
    "ROI 탐색(512²) CPU 1~3ms; 전체 영상 저배율 피라미드 탐색 시 3~8ms.",
    "마크 오염·산화·부분 식각으로 중심이 편향돼 전체 검사 ROI가 통째로 밀림",
    "Fiducial Mark, Crosshair, Concentric Circle, ROI Coords"
  ],
  [
    "형상 기반 얼라인 · 에지 방향 코사인",
    "Shape-based Alignment",
    "기울기 벡터(Normalized Gradient) 방향 코사인 유사도를 이미지 피라미드에서 탐색해 밝기 변화·부분 가림·회전·배율에 극도로 강한 정합 표준.",
    "단순 픽셀 NCC vs Shape-based(에지 방향 내적 평균, 밝기 반전/50% 가림 생존, Coarse-to-Fine 피라미드)의 차이를 안다.",
    "contrast/min_score/num_levels/angle_step을 튜닝해 고속(5~15ms)과 높은 재현율을 동시에 맞추며, 오픈소스 구현(Linemod 등)도 활용한다.",
    "부품 조명이 절반 어두워지고 표면 절반이 테이프로 가려져도 남아있는 윤곽 에지 방향이 일치해 점수 0.6+로 위치와 각도를 0.1° 이내로 집어냄이 그려진다.",
    "복잡 형상 부품 정렬, 픽앤플레이스, 반도체/모듈 정밀 얼라인 현업 1순위.",
    "피라미드 4~5단 + ±180° 기준 CPU 5~25ms(각도 범위 ±10° 제한 시 2~5ms로 단축).",
    "대칭 원형/사각 부품에 각도 모호성 발생 및 과도한 low contrast로 배경 노이즈가 모델로 학습됨",
    "Halcon find_shape_model, Cognex PatMax, cv2.linemod, Gradient Orientation Score"
  ],
  [
    "위상 상관 · ECC 미세 정합",
    "Phase Corr. · ECC Fine Align",
    "FFT 위상 스펙트럼 교차 전력(Phase Correlation, 전역 이동 강건)과 반복적 강도 최적화(ECC, 서브픽셀 아핀/호모그래피 정밀 수렴)의 2단 정합.",
    "Phase Corr(FFT 기반, 조명 변화 강건, translation 중심) vs ECC(강도 기반, 0.05px 미세 수렴, 초기 오차 작아야 함)를 구분한다.",
    "Coarse(Shape/Key/Phase Corr)로 ±2px 이내로 붙인 뒤, Golden Diff 직전에 ECC로 ±0.05~0.1px까지 미세 정렬해 가짜 에지 차영상(ghosting)을 없앤다.",
    "차영상에서 모든 선 양옆에 흑백 쌍둥이 테두리가 보이면 단 0.5px 미정렬 신호이며, ECC 5~10회 반복 후 그 잔상이 싹 사라짐을 예측한다.",
    "웨이퍼/디스플레이 Golden Diff 및 Die-to-Die 직전 필수 서브픽셀 정밀 정렬.",
    "Phase Corr(512²) 2~5ms, ECC(피라미드 5~15회) 3~15ms.",
    "초기 이동/회전이 큰 상태에 ECC를 바로 돌려 국소 최솟값에 발산",
    "cv2.phaseCorrelate, cv2.findTransformECC, Hanning window"
  ]
]
```
