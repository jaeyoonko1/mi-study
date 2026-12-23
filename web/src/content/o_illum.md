---
{"order":13,"id":"o_illum","ko":"반사·산란과 조명 배치(BF/DF·동축·링·저각)","st":2,"tier":"core","pre":["o_forward"],"rec":[]}
---

```json
[
  [
    "글로벌 셔터 · 스트로브 · 조명 설계",
    "Shutter · Strobe & Lighting",
    "이동체 정지 촬상(Global Shutter, 모션 블러 ≤0.5px 룰)과 결함 대비를 극대화하는 조명 기하(Brightfield/Darkfield/Coaxial/Backlight).",
    "Rolling vs Global Shutter, 모션 블러(v·t / IFOV), 4대 조명 기하가 각 결함(스크래치/이물/실루엣/반사면)에 만드는 대비 차이를 안다.",
    "컨베이어 속도 v와 IFOV로 최대 노출시간 t_max = 0.5·IFOV/v를 계산하고, 부족한 광량은 펄스 오버드라이브 스트로브로 보충한다.",
    "거울처럼 반짝이는 유리 스크래치는 밝은 동축조명에 묻히지만, 낮은 각도 Darkfield(암시야)를 때리면 검은 바탕 위 하얀 번개선으로 튀어오름이 바로 그려진다.",
    "SW 모델 난이도를 절반으로 줄이는 최고의 투자(조명 1개 개선 > 모델 10배 키우기).",
    "모션블러 0.5px 달성용 초단파 스트로브(5~50μs) 동기화 비용 외 런타임 추론 지연 0ms.",
    "Rolling Shutter로 고속 이동체 촬영해 사선 왜곡(jello) 유발 및 연속조명 발열로 색/광량 드리프트",
    "Global/Rolling Shutter, Darkfield, Coaxial, Backlight, Overdrive Strobe"
  ]
]
```
