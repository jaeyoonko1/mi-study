---
{"order":25,"id":"a_warp","ko":"기하 변환·보간·캘리브레이션","st":4,"tier":"core","pre":["o_sampling"],"rec":[]}
---

```json
[
  [
    "보간 · 리사이즈 · 안티에일리어싱",
    "Resampling · Bilinear/Lanczos",
    "격자 사이 픽셀을 추정하는 Nearest/Bilinear/Bicubic/Area/Lanczos 보간법과 다운샘플 시 안티에일리어싱 필수 원칙.",
    "업샘플(Bicubic/Lanczos 유리)과 축소(INTER_AREA 평균 필터 필수)에서 각 커널의 링잉·블러 차이를 설명한다.",
    "마스크 리사이즈는 INTER_NEAREST, 고배율 축소는 INTER_AREA, 모델 입력 통일은 PIL/OpenCV 보간 일치를 유지한다.",
    "가는 줄무늬(PCB 배선)를 저역통과 없이 Bilinear로 1/4 축소하면 거대한 가짜 물결(모아레)이 생기는 장면이 즉시 그려진다.",
    "모든 딥러닝 전처리 리사이즈, 이미지 피라미드, 기하 워핑, 세그멘테이션 업샘플.",
    "FHD→640: Nearest 0.2ms, Linear/Area 0.6ms, Lanczos 2~4ms.",
    "OpenCV vs PIL 리사이즈 구현 차이로 인한 학습/배포 mAP 미세 하락",
    "cv2.resize(INTER_AREA/CUBIC/NEAREST), PIL antialias"
  ],
  [
    "아핀 · 호모그래피 · 기하 워핑",
    "Affine · Perspective & Homography",
    "2D 평면 간 변환. Rigid(3DoF) → Similarity(4DoF) → Affine(6DoF, 평행 보존) → Homography(8DoF, 4점 대응 평면 원근 보정).",
    "각 변환이 보존하는 불변량(길이/각도/평행/직선)과 최소 대응점 개수(2/2/3/4쌍)를 명확히 구분한다.",
    "cv2.warpAffine/warpPerspective로 문서 펴기(Bird-Eye View), 검사 ROI 정규화, 얼라인 좌표 보정을 구현한다.",
    "책상을 비스듬히 찍었을 때 사다리꼴 종이를 직사각형으로 펴면 4개 모서리 대응 Homography로 원근 왜곡이 완벽히 펴지지만 3D 높이 물체는 기울어짐을 안다.",
    "문서 스캔 펴기, PCB/웨이퍼 평면 정합, 자율주행 Bird-Eye View, 얼굴 랜드마크 정렬.",
    "FHD remap/warp CPU 0.8~3ms, GPU <0.1ms; 4×4 대신 3×3/2×3 행렬 역변환을 사용.",
    "평면이 아닌 3D 깊이가 큰 장면에 단일 Homography를 강제해 시차 왜곡 유발",
    "cv2.getAffineTransform, cv2.findHomography, cv2.warpPerspective"
  ],
  [
    "내부/외부 파라미터 · 렌즈 왜곡 보정",
    "Camera Matrix & Distortion",
    "핀홀 모델 K(fx,fy,cx,cy), 포즈 [R|t], 방사 왜곡(k1,k2,k3)·접선 왜곡(p1,p2)을 체커보드/ChArUco로 정밀 추정하고 왜곡을 펴는 표준.",
    "재투영 오차(Reprojection Error <0.3~0.5px 목표), 내부(K)/외부([R|t]) 파라미터, Barrel vs Pincushion 왜곡을 안다.",
    "cv2.calibrateCamera로 한 번 구한 undistort map을 initUndistortRectifyMap으로 캐시해 매 프레임 cv2.remap으로 고속 보정한다.",
    "광각(어안) 렌즈 가장자리 직선이 바깥으로 배불뚝 휘어져 있을 때, k1 음수 보정으로 직선이 자 대고 그은 듯 펴짐을 예측한다.",
    "정밀 치수 계측(mm/px), 스테레오/3D 복원, AR/로봇 핸드-아이 캘리브레이션.",
    "initUndistortRectifyMap 사전 계산 후 cv2.remap FHD CPU 0.8~2.5ms(매 프레임 undistort 호출 금지).",
    "왜곡 보정 후 픽셀 스케일/광축 중심 변경을 반영하지 않아 치수 오차 발생",
    "cv2.calibrateCamera, ChArUco, cv2.remap, reprojection error"
  ]
]
```
