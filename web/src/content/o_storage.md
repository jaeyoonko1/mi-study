---
{"order":18,"id":"o_storage","ko":"검사 영상 저장·무손실 압축·JPEG 손실","st":2,"tier":"양산","pre":["o_pixel"],"rec":[]}
---

```json
[
  [
    "무손실 압축 · RLE · 허프만 · rANS",
    "Entropy Coding (Huffman/ANS)",
    "섀넌 엔트로피 하한에 근접하게 빈번한 심볼에 짧은 비트를 할당하는 무손실 부호화(RLE, Huffman, Arithmetic, rANS/zstd).",
    "엔트로피(H), 고정 vs 가변 길이 코드, rANS가 허프만과 산술코딩의 속도·압축률 장점을 합친 원리를 안다.",
    "마스크(희소 0/1) 저장은 RLE/COCO RLE, 로그/데이터셋은 zstd, 최신 코덱 엔트로피 단(CABAC/rANS) 병목을 이해한다.",
    "배경이 98%인 세그멘테이션 마스크를 raw로 저장하면 수 MB지만 RLE로 묶으면 수백 바이트로 줄어듦을 바로 계산한다.",
    "대규모 CV 데이터셋 저장·전송, 코덱 디코딩 병목 이해, COCO/LVIS 어노테이션 포맷.",
    "Huffman/rANS CPU 200~800 MB/s; CABAC는 순차 의존성 때문에 병렬 디코딩이 어렵다.",
    "엔트로피 코딩만으로 연속 사진 노이즈까지 크게 줄일 수 있다고 오해",
    "pycocotools RLE, zstd, zlib, rANS/CABAC"
  ],
  [
    "무손실 이미지 포맷 · 필터링+LZ77",
    "PNG · WebP Lossless",
    "PNG(행 예측 필터+DEFLATE)와 WebP Lossless(색변환+LZ77+엔트로피)로 비트 완벽(bit-exact) 보존이 필요한 데이터를 저장한다.",
    "PNG 필터(Sub/Up/Paeth)가 공간 상관성을 제거하는 원리와 WebP Lossless가 PNG 대비 평균 20~30% 작은 이유를 안다.",
    "세그멘테이션 마스크·UI 캡처·무손실 검사 원본은 PNG(압축레벨 1~3으로 CPU 절감) 또는 WebP/QOI를 사용한다.",
    "라벨 ID(0,1,2,3) 마스크를 손실 압축하면 경계에 존재하지 않는 클래스 ID가 생기는 참사를 바로 막는다.",
    "정답 마스크·의료·머신비전 양품 레퍼런스·알파 채널 투명 자산 저장.",
    "PNG level=9 인코딩은 level=1 대비 5~10× 느리면서 용량 이득은 5% 내외.",
    "대규모 학습 데이터에 level=9 PNG를 써서 CPU 데이터로더 I/O 병목 유발",
    "cv2.IMWRITE_PNG_COMPRESSION, QOI, WebP lossless"
  ],
  [
    "이산코사인변환 · 양자화 · 블록 아티팩트",
    "JPEG · 8×8 DCT & Quant",
    "YCbCr 변환 → 8×8 블록 DCT 주파수 분해 → 시각 가중 양자화 → Zigzag+Huffman으로 압축하는 대표 정지영상 코덱.",
    "고주파 계수 양자화가 왜 용량을 급감시키며, 저화질에서 8×8 블록(Blocking)과 링잉(Ringing)을 만드는지 설명한다.",
    "품질 계수(Q=80~95)와 libjpeg-turbo/nvJPEG를 조합하고, 딥러닝 학습 시 JPEG 압축 노이즈 증강을 적절히 넣는다.",
    "Q=30 이미지에서 글자 주변 얼룩(mosquito)과 평탄한 하늘의 8×8 격자가 보이며 고주파 에지 검출이 지저분해짐이 그려진다.",
    "범용 사진 저장, 학습 데이터 로딩 병목 해소(libjpeg-turbo / nvJPEG GPU 디코딩).",
    "libjpeg-turbo 12MP 디코딩 ~15~30ms; GPU nvJPEG 배치 시 ms 단위 처리.",
    "라벨 마스크나 미세 결함 원본을 JPEG로 저장해 재압축 세대 손실 유발",
    "libjpeg-turbo, cv2.IMWRITE_JPEG_QUALITY, nvJPEG"
  ]
]
```
