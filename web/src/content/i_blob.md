---
{"order":24,"id":"i_blob","ko":"모폴로지·블랍·결함 병합","st":3,"tier":"core","pre":["i_thresh"],"rec":[]}
---

```json
[
  [
    "침식 · 팽창 · 열기/닫기 · 탑햇",
    "Morphology (Open/Close/TopHat)",
    "구조 요소(SE)로 이진/그레이 영상의 형태를 다듬는 연산. Opening(점 제거), Closing(구멍 메움), Top-Hat/Black-Hat(배경 위 미세 결함 강조).",
    "Erode/Dilate와 조합 연산(Open, Close, Gradient, Top-Hat = I−Open, Black-Hat = Close−I)의 직관적 효과를 안다.",
    "타원·십자·선형 커널 모양을 결함 방향에 맞추고, 큰 커널은 다운샘플링 또는 분리 커널로 최적화한다.",
    "가로로 뻗은 2px 스크래치에 세로 1×7 커널 Open을 걸면 감쪽같이 사라지고, 가로 7×1 커널은 스크래치만 살아남음이 보인다.",
    "이진화 노이즈 정리, 미세 이물·스크래치 강조(Top-Hat/Black-Hat), 마스크 경계 후처리.",
    "k=3~5 FHD CPU 0.5~2ms; 큰 원형 커널(k=31)은 CPU 수십 ms → 다운스케일/GPU 권장.",
    "과도한 Closing으로 인접 결함이 합쳐지거나 모서리가 뭉개짐",
    "cv2.morphologyEx, getStructuringElement, MORPH_TOPHAT"
  ],
  [
    "연결 성분 라벨링 · 블랍 특징 추출",
    "CCL & Blob Analysis (Grouping)",
    "이진 결함 마스크의 인접 픽셀을 4/8연결로 묶어(CCL) 객체(Blob) 단위로 승격하고 면적·바운딩박스·장단축·원형도·대비·에너지 등을 계산한다.",
    "픽셀 단위 판정(노이즈 취약) vs 객체 단위 Blob Grouping(면적/길이/충실도/원형도 필터)의 차이와 4/8-연결 차이를 안다.",
    "connectedComponentsWithStats와 contours/moments로 원형도(4πA/P²), 종횡비(Aspect), Solidity, 내부 최대/평균 명암차를 벡터화한다.",
    "흩어진 2px 잡점 5개와 한 줄로 뭉친 10px 스크래치는 픽셀 합은 같아도, CCL 면적/종횡비/페렛 길이에서 전혀 다른 객체로 단번에 갈라짐을 안다.",
    "모든 룰베이스 결함 검출의 필수 묶기 단계, 이물·스크래치·버 크기/형상 1차 분류.",
    "FHD CPU 2~10ms(Blob 수 수천 개 이상 폭주 시 메모리·정렬 시간 주의 → 최소 면적 사전 컷).",
    "이진화 임계값 붕괴로 화면 절반이 1개 거대 Blob으로 뭉쳐 후단 통계 폭주",
    "cv2.connectedComponentsWithStats, skimage regionprops, Circularity/Solidity"
  ],
  [
    "거리 기반 병합 · 끊긴 결함 군집화",
    "Proximity / DBSCAN Blob Merge",
    "희미해 중간이 끊긴 스크래치나 흩어진 오염 클러스터를 유클리드/방향성 거리(DBSCAN, Union-Find, 이방성 팽창)로 하나의 결함 그룹으로 병합한다.",
    "단순 Dilation 병합(형상 왜곡) vs 좌표 기반 Union-Find/DBSCAN(원본 픽셀·면적 보존 + 방향성/거리 정밀 제어) 차이를 안다.",
    "KD-Tree/Union-Find로 거리(d≤eps)와 방향 유사도를 동시에 묶고, 그룹 전체 Bounding Box·총면적·개수·밀도를 새 특징으로 만든다.",
    "10개의 작은 점(개별 기준 미만)이 반경 1mm 안에 촘촘히 몰려 있을 때 개별 컷이면 전부 통과(미검!)지만, DBSCAN 병합 후 \"군집 결함\"으로 정확히 잡아냄을 본다.",
    "끊긴 미세 크랙/스크래치 복원, 오염 군집(Cluster) 불량 판정, 멀티 스팟 불량 병합.",
    "Blob 100~2000개 KD-Tree/DBSCAN CPU <0.5~3ms(1만 개 초과 시 공간 해싱/격자 버킷 필수).",
    "eps 과대 설정으로 정상 인접 패턴이나 별개 결함이 한 덩어리로 합쳐져 과검 폭증",
    "scipy cKDTree, sklearn DBSCAN, Disjoint-Set(Union-Find), Anisotropic distance"
  ]
]
```
