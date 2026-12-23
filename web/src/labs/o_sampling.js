function sinc(x) {
  if (x === 0) return 1;
  return Number.isInteger(x) ? 0 : Math.sin(Math.PI*x)/(Math.PI*x);
}

function fold(f, fs) {
  return f - Math.round(f/fs)*fs;
}

export function sample(p) {
  const n = 128, f = 1000/p.pitch, fs = 1000/p.px;
  const a = p.angle*Math.PI/180;
  const c = p.angle === 90 ? 0 : Math.cos(a), s = Math.sin(a);
  const x = f*c, y = f*s, side = Math.sqrt(p.fill/100)/fs;
  const fx = fold(x,fs), fy = fold(y,fs);
  const folded = Math.hypot(fx,fy);
  const aperture = sinc(x*side)*sinc(y*side);
  const transfer = aperture * Math.exp(-2*Math.PI**2*(p.blur/p.pitch)**2);
  const pixels = new Float64Array(n*n);
  // Evaluate the incident wave at the sample positions, independently of the folding prediction.
  for (let i = 0; i < pixels.length; i++) {
    const phase = (x*(i%n) + y*Math.floor(i/n))/fs;
    pixels[i] = .5 + .5*transfer*Math.cos(2*Math.PI*phase);
  }
  const curve = Array.from({ length: 401 }, (_, i) => {
    const u = i/200;
    return [u, Math.hypot(fold(u*c,fs), fold(u*s,fs))];
  });
  const count = Math.ceil(1200000/p.px);
  return { p, n, pixels, fx, fy, x, y, curve, count, m: {
    fold: folded, period: folded ? 1/folded : 0,
    margin: fs/2 - Math.max(x,y), contrast: Math.abs(transfer),
    field: 4096*p.px/1e6, mp: count**2/1e6
  } };
}

export function register({ paint, gray, plot }) {
  return {
    id: 'o_sampling', version: 1, level: '물리 근사', engine: ['browser'], slow: false,
    why: '배선보다 훨씬 넓은 줄무늬가 보입니다. 각도를 바꿔 원인을 찾고 필요한 화소 수를 계산하세요.',
    goal: { t: '피치 800 nm에서 두 축 모두 나이퀴스트 미만, 대비 전달 ≥ 70%, 채움률 ≥ 64%, 1.2 mm 정사각형 ≤ 12 MP',
      ok: (m,p) => p.pitch === 800 && m.margin > 0 && m.contrast >= .7 && p.fill >= 64 && m.mp <= 12 },
    groups: [
      { t: '웨이퍼 배선', c: [
        { k: 'pitch', ko: '패턴 피치', min: 500, max: 2000, step: 25, d: 800, u: 'nm' },
        { k: 'angle', ko: '회전각', min: 0, max: 90, step: 1, d: 0, u: '°' }
      ] },
      { t: '표본을 얻기 전', c: [
        { k: 'px', ko: '픽셀 크기 (IFOV)', min: 200, max: 1000, step: 25, d: 750, u: 'nm/px' },
        { k: 'blur', ko: '블러 표준편차', min: 0, max: 400, step: 10, d: 120, u: 'nm' },
        { k: 'fill', ko: '면적 채움률', min: 25, max: 100, step: 1, d: 100, u: '%' }
      ] }
    ],
    presets: [['가짜 줄무늬', {}], ['격자 일치', { px: 800, fill: 64 }],
      ['격자 회전', { px: 800, fill: 64, angle: 5 }],
      ['블러로 억제', { blur: 350 }], ['화소 예산 맞추기', { px: 375, blur: 40, fill: 64 }]],
    async run(p, seed, signal) { signal.throwIfAborted(); return sample(p); },
    views: [
      { t: '입력 확대', s: '한 변 16 px에 해당', smooth: 1, d(c,r) {
        paint(c, 256, 256, i => gray(127.5*(1+Math.cos(2*Math.PI*r.p.px/16000*
          (r.x*(i%256)+r.y*Math.floor(i/256))))));
      } },
      { t: '표본 영상', s: '128 × 128 px · 고정 명암', d(c,r) {
        paint(c, r.n, r.n, i => gray(255*r.pixels[i]));
      } }
    ],
    mets: [
      ['fold', '영상 주파수', '주기/µm', v => v.toFixed(3), 1],
      ['period', '영상 주기', 'µm', v => v ? v.toFixed(2) : '직류', -1],
      ['margin', '축별 최소 여유', '주기/µm', v => v.toFixed(3), 1],
      ['contrast', '대비 전달', '%', v => (100*v).toFixed(2), 1],
      ['field', '4096 px 시야', 'mm', v => v.toFixed(4), 1],
      ['mp', '1.2 mm 정사각형', 'MP', v => v.toFixed(3), -1]
    ],
    charts: [{ t: '영상 주파수 (주기/µm)', s: '점은 현재 피치 · 점선은 기준', d(c,r,base) {
      plot(c, { x: [0,2], y: [0,2], xt: [0,.5,1,1.5,2], yt: [0,.5,1,1.5,2],
        xl: '입력 주파수 (주기/µm)', dot: [1000/r.p.pitch, r.m.fold],
        s: [...(base ? [{ p: base.curve, c: '--ink3', dash: [5,4] }] : []),
          { p: r.curve, c: '--acc' }] });
    } }],
    code: p => `import numpy as np

pitch, px, angle = ${p.pitch}, ${p.px}, ${p.angle}  # nm, nm/px, °
blur, fill = ${p.blur}, ${p.fill}  # nm, %
a = np.deg2rad(angle)
f = 1000/pitch * np.array([0 if angle == 90 else np.cos(a), np.sin(a)])
fs = 1000/px
alias = f - np.floor(f/fs+.5)*fs
freq = np.linalg.norm(alias)
side = np.sqrt(fill/100)/fs
transfer = np.prod(np.sinc(f*side))*np.exp(-2*np.pi**2*(blur/pitch)**2)
y, x = np.indices((128,128))
img = .5 + .5*transfer*np.cos(2*np.pi*(f[0]*x+f[1]*y)/fs)
print(f"합성 데이터 · 영상 주파수 {freq:.3f} 주기/µm")
print("영상 주기", f"{1/freq:.2f} µm" if freq else "직류")
print(f"축별 최소 여유 {fs/2-max(f):.3f} 주기/µm")
print(f"대비 전달 {abs(transfer):.2%}")
print(f"4096 px 시야 {4096*px/1e6:.4f} mm")
print(f"1.2 mm 정사각형 {np.ceil(1200000/px)**2/1e6:.3f} MP")
if np.ptp(img) > 1e-12:
    power = abs(np.fft.fft2(img-img.mean()))
    peak = np.fft.fftfreq(128, 1/fs)[list(np.unravel_index(power.argmax(), power.shape))]
    print(f"FFT 최고점 {np.linalg.norm(peak):.3f} 주기/µm")`,
    limits: [
      '단색 정현파 하나를 정사각 격자로 찍습니다. 축별 최소 여유가 음수이면 접힙니다. 0에서는 위상에 따라 무늬가 사라질 수 있습니다.',
      '영상 주기는 접힌 경우 모아레 간격입니다. 직류나 대비 전달 0%에서는 줄이 보이지 않습니다. 주파수는 기하학적 예측입니다.',
      '가우스 블러와 정사각 수광부의 평균만 적용합니다. 대비 전달은 표본화 전 진폭비입니다. 채움률에 따른 광량과 잡음 변화는 제외합니다.',
      '시야와 화소 예산은 웨이퍼 기준입니다. 여백·겹침 없이 각 변의 필요 화소 수를 올림합니다. 1 MP는 100만 px입니다.'
    ]
  };
}
