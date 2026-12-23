---
{"order":17,"id":"o_ipu","ko":"영상처리장치 파이프라인(ISP·DMA)","st":2,"tier":"양산","pre":["o_pixel"],"rec":[]}
---

```json
[
  [
    "영상처리장치 · 하드웨어 파이프라인·DMA",
    "IPU · ISP & FPGA Frame Grabber",
    "CPU/GPU에 도달하기 전 대용량 원시 영상을 확정 지연(deterministic)으로 처리하는 전용 장치. ISP/IPU(Intel/SoC 이미지 유닛) 및 산업용 FPGA Frame Grabber(vs 학습/추론용 Graphcore IPU·NPU 구분).",
    "IPU/ISP(전처리·Demosaic·FFC·Bayer·리사이즈 전용 HW), FPGA Frame Grabber(CXP-12 직결 인라인 연산), GPU/NPU(텐서 추론) 역할 분담을 안다.",
    "초고속 라인스캔/TDI의 FFC·이진화·ROI 크롭·압축·결함 트리거를 IPU/FPGA 라인버퍼에서 소화하고, 결함 후보 패치만 GPUDirect RDMA로 GPU에 넘긴다.",
    "10GB/s 원본을 CPU 메모리로 다 복사하면 PCIe와 캐시가 질식하지만, IPU/FPGA에서 정상 99%를 버리고 결함 1% 패치만 GPU로 쏘면 PC 1대로도 라인 4개를 동시 처리함이 바로 그려진다.",
    "초고속 반도체/배터리 멀티카메라 실시간 파이프라인, 모바일/차량용 저전력 ISP+IPU 시스템 설계.",
    "FPGA 온칩BRAM 라인버퍼 지연 수 μs~1ms(지터 거의 0); PCIe Gen4/5 · GPUDirect DMA 대역폭이 시스템 상한 결정.",
    "알고리즘 로직 변경 시 FPGA 합성/타이밍 클로저에 수 시간~며칠이 소요돼 빈번히 바뀌는 딥러닝 후처리에는 부적합",
    "IPU(Image Processing Unit), CoaXPress CXP-12, FPGA Frame Grabber(eVision/VisualApplets), GPUDirect RDMA"
  ],
  [
    "화이트밸런스 · 디모자이크 · ISP",
    "White Balance & Camera ISP",
    "베이어(RGGB) RAW에서 컬러 영상을 만드는 파이프라인(BLC → Demosaic → AWB → CCM → Denoise → Tone Mapping).",
    "RAW와 JPEG의 차이, Gray-World / White-Patch 화이트밸런스, Demosaic 컬러 모아레 원리를 안다.",
    "조명 색온도 변화가 큰 현장에선 고정 WB/CCM 캘리브레이션과 AWB OFF를 통해 색 검사 일관성을 지킨다.",
    "LED 색온도가 3000K→6500K로 바뀔 때 Auto WB가 켜져 있으면 기준 흰색과 제품 색 판정이 들쑥날쑥함을 바로 예측한다.",
    "산업 카메라 색 재현, 스마트폰 야간/HDR ISP, IPU 하드웨어 파이프라인 설계 기초.",
    "하드웨어 ISP/IPU 내장 시 CPU 부하 0ms; SW RAW Demosaic FHD 1~5ms.",
    "모델 학습 후 카메라 펌웨어 ISP 설정 변경으로 추론 성능 급락",
    "cv2.cvtColor(BAYER_BG2BGR), Gray-World, ColorChecker CCM"
  ]
]
```
