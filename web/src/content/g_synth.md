---
{"order":53,"id":"g_synth","ko":"합성 결함·도메인 갭·원본 단위 분할","st":7,"tier":"core","pre":["o_cnr","e_split"],"rec":[]}
---

```json
[
  [
    "알파 블렌딩 · 포터-더프 합성",
    "Alpha Blending & Compositing",
    "전경/배경과 불투명도 마스크 α를 결합하는 C = α·F + (1−α)·B 및 Premultiplied Alpha 합성 표준.",
    "Straight vs Premultiplied Alpha 차이와 경계 후광(halo)이 생기는 원인을 안다.",
    "세그멘테이션/인페인팅 결과를 원본 위에 부드럽게 얹기 위해 페더링(Gaussian alpha)과 Poisson Blending을 선택한다.",
    "α가 반투명인 머리카락 경계에 Straight alpha를 잘못 보간하면 검은 테두리(fringe)가 도드라짐을 즉시 본다.",
    "배경 합성, 디버그 마스크 오버레이, 인페인팅·얼굴 교체(FaceFusion) 경계 융합.",
    "FHD CPU 0.3~1ms, GPU <0.05ms. Poisson SeamlessClone은 수십 ms로 훨씬 무겁다.",
    "sRGB 감마 미보정 합성 및 배경색 번짐(color spill)",
    "cv2.addWeighted, cv2.seamlessClone, Premultiplied Alpha"
  ]
]
```
