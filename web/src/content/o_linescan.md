---
{"order":16,"id":"o_linescan","ko":"라인스캔·TDI·동기 오차","st":2,"tier":"광학","pre":["o_snr","o_sampling"],"rec":[]}
---

```json
[
  [
    "라인스캔 카메라 · 엔코더 동기 · 연속촬상",
    "Line Scan Camera & Sync",
    "1줄(예: 4k/8k/16k × 1~2 px) 센서가 고속 이동체와 엔코더 트리거로 동기화돼 이음새 없는 초대형 연속 이미지를 생성하는 카메라.",
    "Area Scan vs Line Scan 차이(무한 길이 연속 촬영, 원통 전개 가능, 균일 선조명 필수), 라인레이트(kHz)와 엔코더 분주비를 안다.",
    "정방 픽셀(Square Pixel)이 되도록 `LineRate = Speed / IFOV_y`를 엔코더 펄스에 맞추고, 프리즘 컬러(RGB 3-line) vs 바이리니어 차이를 관리한다.",
    "컨베이어 속도가 잠깐 10% 느려졌는데 엔코더 동기 없이 고정 트리거로 찍으면 원형 결함이 럭비공처럼 세로로 길쭉하게 찌그러져 보임이 즉각 그려진다.",
    "디스플레이 유리·필름·2차전지 전극·인쇄물·원통형 캔/배터리 등 고속·초대형 연속 검사 현업 1순위.",
    "16k × 100kHz × 1B = 1.6 GB/s(RGB면 4.8 GB/s) → CoaXPress(CXP-12)/100GigE & Frame Grabber IPU 필수.",
    "저가 조명 플리커(AC/PWM 리플)가 이미지 전체에 가로 횡선 노이즈로 줄줄이 찍힘",
    "LineRate(Hz), Encoder Trigger, Square Pixel, CXP-12, Spatial Correction (3-line RGB)"
  ],
  [
    "시간지연적분 라인스캔 · 극저조도 고속",
    "TDI Camera (Multi-Stage)",
    "라인스캔의 라인을 K단(32/64/128/256 stage) 쌓아 물체 이동 속도에 맞춰 전하를 넘기며 적분한다. 모션 블러 없이 광량·감도를 최대 K배(SNR √K배) 증폭.",
    "일반 Line Scan(1라인 노출) vs TDI(K단 누적 적분: 노광시간 제한 돌파, 양방향/Bi-directional 스캔)의 원리를 안다.",
    "스테이지 속도·엔코더 오차 허용치(1/K 미만), 렌즈 왜곡·회전 정렬 오차가 MTF를 깎는 문제를 관리하고 암시야/반도체 고속 검사에 적용한다.",
    "속도가 1%만 어긋나도 256단 적분 동안 전하가 2.5px 미끄러져 스캔 방향 MTF가 수직 추락(모션 블러)함이 바로 계산된다.",
    "반도체 웨이퍼·포토마스크·OLED/FPD 초고속 암시야/저반사 미세 결함 검사 핵심 장비.",
    "16k TDI 256-stage @ 300kHz = 약 4.8 GB/s → 멀티 CXP-12 + FPGA/IPU 파이프라인·고정밀 스테이지 필수.",
    "렌즈 배럴 왜곡/기구 틸트로 가장자리 전하 이동 속도가 어긋나 외곽만 세로로 번짐",
    "TDI Stages(32~256), Bidirectional, Charge Transfer Sync, Encoder Precision, CXP-12/CLHS"
  ]
]
```
