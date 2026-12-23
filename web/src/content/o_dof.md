---
{"order":10,"id":"o_dof","ko":"심도·텔레센트릭·오토포커스","st":2,"tier":"core","pre":["o_mtf"],"rec":[]}
---

```json
[
  [
    "실전 심도 · 허용착란원 · 텔레센트릭",
    "DoF · CoC & Telecentric",
    "허용 착란원(CoC = 1~2px) 기준의 실용 피사계 심도(DoF)와 높이 단차(ΔZ) 시 원근 배율 오차를 없애는 Telecentric 렌즈 전환 기준.",
    "DoF와 CoC(센서 px 기준), ΔZ/WD 원근 스케일 오차(일반 렌즈) vs 양측/물체측 Telecentric의 배율 불변성을 안다.",
    "기판 휨·단차 ±ΔZ를 허용 CoC 및 치수 정밀도(μm)와 대조해 일반 렌즈 vs Telecentric vs 고속 AF(WDI)를 결정한다.",
    "높이가 2mm 들뜬 핀을 WD=200mm 일반 렌즈로 찍으면 치수가 1% 부풀지만, Telecentric 렌즈를 쓰면 DoF 내 어디에 있어도 크기가 똑같이 찍힘이 그려진다.",
    "정밀 치수 계측(Telecentric 필수), 웨이퍼/PCB 단차 허용 범위 산정, Z축 오토포커스 필요성 판정.",
    "Telecentric 렌즈는 일반 대비 크고 무겁고 고가(특히 대면적 FOV), 추론 지연은 0ms.",
    "Telecentric 없이 단차 있는 부품을 계측해 높이 오차가 그대로 폭 오차로 전이",
    "CoC ≈ 1~2·px, DoF ≈ 2·F·CoC/m², ΔM/M ≈ ΔZ/WD, Object/Bi-telecentric"
  ],
  [
    "오토포커스 · 대비/위상차/액체렌즈/스택",
    "Autofocus (CDAF/PDAF/Laser)",
    "Z축 거리 변동/웨이퍼 휨에 대응해 초점을 능동 유지하는 기술. 수동형 영상 기반(CDAF/PDAF)과 능동형(Laser/ToF/Confocal), 구동부(VCM/Piezo/Liquid Lens).",
    "CDAF(Laplacian/Tenengrad 최대점 탐색, 방향 몰라 헌팅 발생) vs PDAF(위상차로 방향+거리 즉각 산출) vs Focus Stacking(EDOF) 차이를 안다.",
    "정적/반복 검사엔 CDAF 2단(Coarse→Fine), 실시간 높이 변화엔 능동형(Laser/WDI) 또는 고속 액체렌즈(Liquid Lens, 수 ms 응답)를 택한다.",
    "CDAF는 초점을 지나쳐봐야 피크를 알아 \"앞뒤로 왔다 갔다(hunting)\"하며 수백 ms를 태우지만, PDAF/Laser는 단번에 방향을 알고 직진함이 바로 그려진다.",
    "다단 PCB·패키징·바이오 슬라이드·자율주행/모바일 AF 및 Focus Stacking 전초점 합성.",
    "CDAF 50~500ms(스테이지 이동 지배), Liquid Lens 자체 정착 2~10ms, Active Laser AF <1ms(루프 1~5kHz).",
    "무늬 없는 평면(유리/메탈)에서 CDAF 지표가 노이즈만 쫓아 초점이 바닥/천장으로 탈주",
    "Tenengrad/Laplacian Var, CDAF, PDAF, Voice Coil/Piezo, Electrotunable Liquid Lens"
  ],
  [
    "WDI 고속 레이저/패턴 오토포커스 센서",
    "WDI Sensor (ATF / PFA-LN)",
    "WDI Wise Device의 고속 능동 오토포커스·서피스 트래킹 센서(ATF6/6.5, PFA-LN/DT 등). 반도체·FPD·바이오 현미경의 얕은 DoF(μm급)를 실시간 추종한다.",
    "영상 AF(느리고 저대비 취약) vs WDI 센서(동축 레이저/멀티 세그먼트 패턴 반사로 표면 높이 오차를 ±1/4~1/3 DoF 이내로 kHz 출력) 차이를 안다.",
    "대물렌즈 광학 경로에 편광/다이크로익 빔스플리터로 결합하고, 다층 기판(유리 앞면 vs 뒷면 패턴) Surface Recognition 모드와 광학 오프셋(OOA)을 캘리브레이션한다.",
    "고속 스캔 스테이지 위 휘어진 웨이퍼를 지나갈 때 수 μm만 어긋나도 블러되는 20×~50× 대물렌즈에서, PFA-LN/ATF가 1.7~6.5kHz 피드백으로 Z축을 실시간 고정해 전 영역 칼초점이 유지됨이 그려진다.",
    "반도체/FPD/OLED AOI·리뷰 현미경, 투명 다층 필름/유리 패턴 면 선택 고속 트래킹.",
    "샘플링 최대 1.7~5kHz(SWIFT 모드 6.5kHz), 정적 반복정밀도 ±1/4 DoF; 실제 추종 성능은 Z스테이지 응답/기구 공진에 좌우됨.",
    "다층 반사(투명 보호층·패턴 밀도 급변)에서 엉뚱한 면을 Lock-on하거나, 레이저 파장(450/660/785/850nm)이 시료에 흡수/투과돼 신호 손실",
    "WDI ATF4/6/6.5, PFA-LN, PFA-DT, OOA, SWIFT Mode, Multi-Surface Recognition, GigE/RS-422"
  ]
]
```
