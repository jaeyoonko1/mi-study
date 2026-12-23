---
{"order":35,"id":"m_tri","ko":"삼각측량·스테레오·구조광","st":4,"tier":"계측","pre":["a_warp"],"rec":[]}
---

```json
[
  [
    "에피폴라 기하 · 스테레오 깊이 · 삼각측량",
    "Epipolar · Stereo & Triangulation",
    "두 시점 카메라의 시차(Disparity)로 3D 깊이 Z = f·B / d를 계산하며, Epipolar 평행화(Rectification)로 탐색을 1D 수평선으로 축소한다.",
    "Essential/Fundamental 행렬, Baseline(B)이 길수록 원거리 정밀도가 오르되 가려짐(Occlusion)이 느는 원리를 안다.",
    "stereoRectify 후 SGBM/RAFT-Stereo로 깊이맵을 생성하고, 근/원거리 허용 오차 Z²에 비례함을 설계에 반영한다.",
    "1m에선 1px 시차가 mm 단위지만 10m에선 수십 cm 오차로 폭증(ΔZ ∝ Z²)하고 질감 없는 흰 벽엔 깊이 구멍이 뚫림을 안다.",
    "로봇 빈피킹, 자율주행 스테레오, 3D 높이/단차 검사, 멀티뷰 캘리브레이션.",
    "OpenCV SGBM FHD CPU 수십~150ms, 딥러닝 스테레오(GPU) 15~60ms.",
    "무늬 없는 반사체/금속에서 스테레오 매칭 붕괴(패턴 투사 구조광 필요)",
    "cv2.stereoRectify, cv2.StereoSGBM_create, F/E matrix"
  ]
]
```
