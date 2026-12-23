---
{"order":67,"id":"g_gen","ko":"생성 모델 합성 결함과 복원 환각","st":7,"tier":"AI","pre":["g_synth","l_regular"],"rec":[]}
---

```json
[
  [
    "오토인코더 · 적대생성 · 잠재공간 압축",
    "VAE · GAN & Latent Space",
    "VAE(연속 확률 분포 압축, 모든 Latent Diffusion의 8×~16× 압축기)와 GAN(Generator vs Discriminator, 1-step 고속 생성·인물 교체 기반).",
    "GAN의 모드 붕괴/불안정 vs VAE의 흐릿함(KL+L2)과, 현대 모델이 픽셀 대신 8× 압축 Latent에서 도는 이유(연산 64× 절감)를 안다.",
    "AutoencoderKL(8ch/16ch/32ch) 재구성 손실이 미세 글자/눈동자 깨짐의 주범임을 진단할 수 있다.",
    "1024² 이미지에 8× VAE를 쓰면 128×128×16 잠재 텐서가 되며, 너무 작은 글자는 VAE 복원 단계에서 이미 녹아내림을 바로 본다.",
    "모든 생성형 이미지/영상/압축 모델의 공통 뿌리(필수 이론).",
    "1024² VAE 디코드 RTX 4090 ~30~80ms(타일링 시 더 느림).",
    "VAE 압축 한계 때문에 아무리 DiT가 좋아도 극소 텍스트·모공이 뭉개짐",
    "AutoencoderKL, 16-ch VAE (FLUX), Discriminator, Perceptual/LPIPS"
  ],
  [
    "확산 모델 · 플로우 매칭 · 트랜스포머",
    "DDPM · Flow Matching & DiT",
    "노이즈 제거 과정(DDPM/DDIM)에서 직선 궤적 속도장(Flow Matching / Rectified Flow)과 UNet→DiT(Diffusion Transformer)로 진화한 현대 생성 엔진.",
    "노이즈 예측(ε) vs 속도장 예측(v, 직선 경로라 적은 스텝 OK), CFG(Classifier-Free Guidance), UNet vs DiT 스케일링 차이를 안다.",
    "CFG 1.0~7.0, Step 수(20~30 vs 증류 4~8 step), Scheduler(Euler/DPM++)에 따른 화질-다양성-속도 트레이드오프를 튜닝한다.",
    "CFG를 너무 올리면 색이 타버리고(과포화/딱딱함), 너무 내리면 프롬프트를 무시하며 뭉개짐을 즉시 본다.",
    "FLUX.2, SD3.5, Wan 2.2, Kling, Veo 등 2026 전 생성 모델의 공통 핵심 원리.",
    "스텝 수에 정확히 선형 비례(28 step → 4 step 증류 = 7배 가속).",
    "스텝 수만 늘려도 해결 안 되는 CFG 과포화·텍스트 인코더 오정렬",
    "Flow Matching, Rectified Flow, DiT, CFG, DDIM/Euler/DPM++"
  ],
  [
    "구조 조건 제어 · 구도/윤곽 고정",
    "ControlNet · Depth/Canny/Pose",
    "Canny 에지·Depth·Normal·OpenPose·Segmentation 마스크를 주입해 구도와 기하를 픽셀 단위로 고정한 채 스타일/재질을 생성한다.",
    "프롬프트만으로 제어 불가한 기하/포즈 문제를 Zero-conv 병렬 분기로 해결하며, conditioning_scale과 start/end step 감각을 안다.",
    "Canny(윤곽)+Depth(입체)+Pose(동작) 다중 제어로 제품/건축/결함 시뮬레이션 이미지를 일관되게 찍어낸다.",
    "scale=1.0 끝까지 걸면 딱딱하게 원본 윤곽에 갇혀 부자연스럽고, 0.6~0.8로 70% 스텝만 걸면 구조는 지키면서 조명/질감이 살아남을 안다.",
    "제품 목업·건축 시각화·합성 불량 위치 지정 데이터 생성 필수 제어기.",
    "단일 ControlNet 추가 시 추론 시간 약 +20~40%, VRAM +1~3GB.",
    "과도한 scale로 엣지 그림자/질감 왜곡 및 조건 해상도 불일치",
    "ControlNet, Canny/Depth/OpenPose, Union ControlNet, conditioning_scale"
  ],
  [
    "소량 미세조정 · 스타일/레퍼런스 주입",
    "LoRA · IP-Adapter · Kontext",
    "가중치 전체 대신 저랭크 행렬(ΔW=A·B, 수십 MB)만 학습하는 LoRA와 학습 없이 참조 이미지 스타일/피사체를 꽂는 IP-Adapter.",
    "LoRA(특정 제품/캐릭터/화풍 수십 장 학습, rank/alpha 조절) vs IP-Adapter(0-shot 이미지 프롬프트 주입) 차이를 안다.",
    "사내 제품/브랜드 룩앤필 10~30장으로 LoRA를 10~30분 학습해 일관된 카탈로그·합성 결함 이미지를 대량 생산한다.",
    "LoRA weight=1.5로 과적용하면 학습 이미지 배경과 노이즈가 그대로 튀어나오고, 0.6~0.8이면 자연스럽게 새 장면에 녹아듦을 안다.",
    "특정 화풍·제품·캐릭터 고정 및 산업용 희귀 결함 합성 데이터 생성 Go-to.",
    "LoRA 파일 20~200MB, 추론 병합 시 추가 지연 0ms; 학습 RTX 4090 10~40분.",
    "과적합(배경 고정·프롬프트 무시) 및 베이스 모델 버전 불일치로 작동 불가",
    "PEFT LoRA (rank 16~64), IP-Adapter, Trigger token, Flux Kontext"
  ],
  [
    "부분 수정 · 객체 제거 · 배경 확장",
    "Inpainting · Outpainting & Erase",
    "SAM 마스크 내부만 주변 조명/원근에 맞춰 지우거나(Erase), 새 객체로 교체(Inpaint), 캔버스 바깥을 자연스럽게 확장(Outpaint).",
    "마스크 블러(페더링) 반경, denoising strength(0.4 보존 vs 1.0 완전 교체), Fill 모델(FLUX Fill)의 경계 이음새 방지 원리를 안다.",
    "SAM 3로 결함/전경 마스크를 자동 따고 FLUX Fill/Inpaint로 제품 배경 교체나 합성 스크래치 삽입(Data Aug)을 수행한다.",
    "페더링 없이 칼날 같은 0/1 마스크로 인페인팅하면 밝기 경계에 네모난 패치 자국이 남음을 즉시 본다.",
    "제품 사진 보정, 합성 불량 데이터 증강, 이커머스 배경 교체 현업 1순위.",
    "기본 생성과 동일(FLUX Fill ~6~15s, 경량 SDXL Fill ~2~4s).",
    "객체 제거인데 프롬프트가 빈 공간을 유도하지 못해 엉뚱한 새 물체가 생성됨",
    "FLUX.1/2 Fill, LaMa (초고속 지우개 <0.1s), SAM 3 mask feather"
  ],
  [
    "초해상도 · 블라인드 복원 · 환각 주의",
    "Super-Res & Restoration (Real-ESRGAN)",
    "저해상도·블러·압축 열화 이미지를 Real-ESRGAN/SwinIR(고속) 또는 확산 기반 복원(SUPIR/DiffBIR, 디테일 극강)으로 키운다.",
    "GAN/Transformer SR(원본 충실도↑, 빠름) vs Diffusion SR(모공/텍스처 재창조↑, 느리고 환각 위험)의 결정적 차이를 안다.",
    "웹/크리에이티브 업스케일은 Real-ESRGAN·SUPIR, 단 정량 검사·의료·포렌식은 절대 환각 복원을 금지(원본 보존)한다.",
    "저화질 번호판·PCB 글자를 Diffusion SR에 넣으면 \"읽히긴 하지만 가짜 숫자\"를 confident하게 그려 넣는 치명적 위험을 바로 떠올린다.",
    "콘텐츠 화질 개선·생성형 결과 4K 업스케일링 현업 1순위.",
    "Real-ESRGAN 4× RTX 0.05~0.3s; SUPIR/Diffusion SR 5~20s.",
    "검사/증거/의료 원본에 생성형 SR을 돌려 가짜 결함 또는 가짜 정상 생성",
    "Real-ESRGAN, SwinIR, SUPIR, DiffBIR, PSNR vs LPIPS"
  ],
  [
    "생성 품질 평가 · 지각 지표 · 출처 인증",
    "Gen Eval · Watermark (C2PA / SynthID)",
    "FID/KID(분포), CLIPScore(프롬프트 정합), VLM 심판(GenEval), 인간 선호도(Elo)와 위변조 방지 워터마크(C2PA 메타·SynthID 픽셀 삽입).",
    "PSNR/SSIM(단순 픽셀 오차) vs LPIPS/FID/CLIPScore 차이, C2PA(암호 서명 메타, 잘림 가능) vs SynthID(픽셀 비가시 신호, 압축 생존)를 안다.",
    "생성형 모델 교체나 합성 데이터 검증 시 지표 1개만 보지 않고 다양성+충실도+다운스트림 인식 모델 mAP 향상으로 검증한다.",
    "JPEG 재압축·크롭을 거쳐도 SynthID 같은 주파수 워터마크는 남지만 EXIF/C2PA는 스크린샷 한 번에 날아감을 안다.",
    "생성 파이프라인 품질 보증 및 AI 생성물 표시 법규/컴플라이언스 필수.",
    "배치 평가 오프라인 수 초~수 분; 워터마크 삽입/검출 <10ms.",
    "FID만 좋아도 실제 결함 분포 다양성(모드 붕괴)이나 실무 판별 유용성이 떨어질 수 있음",
    "FID, LPIPS, CLIPScore, GenEval, C2PA Content Credentials, SynthID"
  ]
]
```
