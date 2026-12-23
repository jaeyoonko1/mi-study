---
{"order":4,"id":"e_capture","ko":"판정 단위·결함 매칭·Capture·Nuisance","st":1,"tier":"core","pre":["e_ground_truth"],"rec":[]}
---

```json
[
  [
    "판정 단위·결함 매칭·Capture·Nuisance",
    "",
    "Capture는 실제 결함 중 찾은 비율, Nuisance는 관심 없는 검출이다. 검출 결과를 정답과 어떻게 짝짓는지가 값을 바꾼다.",
    "Capture와 Nuisance rate의 분자와 분모를 각각 말한다.",
    "위치 허용 오차와 일대일 매칭 규칙을 정하고 쪼개진 검출과 합쳐진 검출을 처리한다.",
    "임계값을 낮추면 Capture가 오르다가 멈추고, 그때부터 Nuisance만 급히 늘어나는 곡선이 그려진다.",
    "Nuisance rate라는 말을 들으면 검출 건수 대비인지 웨이퍼당 건수인지 먼저 확인한다.",
    "검출 1,000건 중 과검이 90%면 100건을 보려고 리뷰를 열 배 한다고 셈한다.",
    "결함 하나가 다섯 조각으로 검출된 것을 정답 다섯 건으로 셈",
    "Recall, 매칭 허용 오차, FROC"
  ]
]
```
