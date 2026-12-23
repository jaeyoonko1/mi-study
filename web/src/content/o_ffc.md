---
{"order":12,"id":"o_ffc","ko":"평탄화 보정과 남는 노이즈","st":2,"tier":"core","pre":["o_snr"],"rec":[]}
---

```json
[
  [
    "평탄화 보정 · 고정패턴 노이즈 제거",
    "Flat-Field (PRNU / DSNU)",
    "화소별 암전류 편차(DSNU, Dark Offset)와 감도 편차(PRNU, 조명 비균일성 포함)를 `(I − D) / (F − D) × Target`으로 보정한다.",
    "Dark frame(조명 OFF 오프셋) vs Bright/Flat frame(균일 타깃 게인 보정) 차이와 라인스캔에서 필수인 이유를 안다.",
    "라인스캔/TDI/고감도 검사 시작 전 주기적으로 캘리브레이션하고 가능하면 카메라 내부/IPU/FPGA에서 실시간 보정한다.",
    "라인스캔 카메라에 PRNU 보정이 빠져 있으면 모든 프레임에 수직으로 그어진 미세 줄무늬(stripe)가 배경부터 결함까지 관통해 보임이 즉시 그려진다.",
    "라인스캔/TDI 수직 줄무늬 제거, 조명 비균일(비네팅) 평탄화, 미세 얼룩(Mura) 검사 필수 전처리.",
    "IPU/FPGA/카메라 내장 FFC는 추가 CPU 지연 0ms; SW CPU 보정은 FHD 기준 1~3ms.",
    "타깃의 먼지가 Flat frame에 같이 찍혀 검사 영상 전체에 가짜 줄 결함을 영구 각인",
    "DSNU, PRNU, FFC = (I - Dark) / (Flat - Dark) * mean, DSNU/PRNU calibration"
  ]
]
```
