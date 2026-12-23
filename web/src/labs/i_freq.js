const n = 64, tau = 2 * Math.PI;
const cos = Array.from({ length: n }, (_, k) => Math.cos(tau*k/n));
const sin = Array.from({ length: n }, (_, k) => Math.sin(tau*k/n));

// In-place radix-2 butterflies along each row and column.
export function fft2(real, imaginary = new Float64Array(n*n), inverse = false) {
  const re = real.slice(), im = imaginary.slice();
  for (const stride of [1, n]) for (let line = 0; line < n; line++) {
    const start = line * n / stride;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      while (j & bit) { j ^= bit; bit >>= 1; }
      j ^= bit;
      if (i >= j) continue;
      const a = start + i*stride, b = start + j*stride;
      [re[a], re[b]] = [re[b], re[a]];
      [im[a], im[b]] = [im[b], im[a]];
    }
    for (let size = 2; size <= n; size *= 2) {
      for (let i = 0; i < n; i += size) for (let j = 0; j < size/2; j++) {
        const a = start + (i+j)*stride, b = a + size/2*stride, k = j*n/size;
        const c = cos[k], s = inverse ? sin[k] : -sin[k];
        const x = c*re[b] - s*im[b], y = s*re[b] + c*im[b];
        re[b] = re[a]-x; im[b] = im[a]-y;
        re[a] += x; im[a] += y;
      }
    }
  }
  if (inverse) for (let i = 0; i < n*n; i++) { re[i] /= n*n; im[i] /= n*n; }
  return { re, im };
}

export function notch(p) {
  const fx = n*Math.cos(p.angle*tau/360)/p.pitch, fy = n*Math.sin(p.angle*tau/360)/p.pitch;
  const pattern = new Float64Array(n*n), defect = pattern.slice(), raw = pattern.slice();
  const distance = new Float64Array(n*n).fill(n);
  let original = 0;
  const wrap = d => Math.min(Math.abs(d), n-Math.abs(d));
  for (let i = 0; i < n*n; i++) {
    const x = i%n, y = Math.floor(i/n), phase = tau*(fx*x+fy*y)/n;
    const w = p.window === 'hann' ? (1-cos[x])*(1-cos[y])/4 : 1;
    const stripe = 42*Math.sin(phase) + 18*Math.sin(2*phase) + 10*Math.sin(3*phase);
    const value = p.kind === 'spot' ? 65*+((x-32)**2+(y-32)**2 <= 4)
      : 65*+(Math.abs(x-32) <= 1 && Math.abs(y-32) <= 12);
    raw[i] = stripe + value;
    original += value*value;
    pattern[i] = w*stripe;
    defect[i] = w*value;
    for (let h = 1; h <= p.count; h++) for (const sign of [-1, 1]) {
      const dx = wrap(x-sign*Math.round(h*fx)), dy = wrap(y-sign*Math.round(h*fy));
      distance[i] = Math.min(distance[i], dx*dx+dy*dy);
    }
  }
  const a = fft2(pattern), b = fft2(defect), spectrum = pattern.slice();
  const totals = Array.from({ length: 7 }, () => [0, 0]);
  let power = 0;
  for (let i = 0; i < n*n; i++) {
    const pa = a.re[i]**2+a.im[i]**2, pb = b.re[i]**2+b.im[i]**2;
    power += pa;
    for (let r = 0; r <= 6; r++) if (distance[i] > r*r) {
      totals[r][0] += pa;
      totals[r][1] += pb;
    }
    a.re[i] += b.re[i]; a.im[i] += b.im[i];
    spectrum[i] = Math.log1p(Math.hypot(a.re[i], a.im[i]));
    if (distance[i] <= p.radius**2) a.re[i] = a.im[i] = 0;
  }
  const filtered = fft2(a.re, a.im, true).re;
  const curve = totals.map(([pa, pb], r) => [r, 100*pa/power, 100*pb/(original*n*n)]);
  const [, residual, retained] = curve[p.radius];
  return { p, raw, distance, spectrum, filtered, curve, m: { residual, retained } };
}

export function register({ paint, gray, plot }) {
  return {
    id: 'i_freq', version: 1, engine: ['browser'], level: '개념 실험', slow: false,
    why: '배선 피크를 넓게 지우면 같은 주파수를 쓰는 결함도 약해집니다. 두 에너지를 따로 추적하세요.',
    goal: { t: '기본 무늬·점 결함에서 패턴 잔차 ≤ 0.1%, 결함 잔존 ≥ 90%',
      ok: (m,p) => p.pitch === 7.5 && p.angle === 20 && p.kind === 'spot' && m.residual <= .1 && m.retained >= 90 },
    groups: [{ t: '배선과 결함', c: [
      { k: 'pitch', ko: '피치', min: 7, max: 16, step: .5, d: 7.5, u: 'px' },
      { k: 'angle', ko: '줄무늬 법선각', min: 0, max: 90, step: 5, d: 20, u: '°' },
      { k: 'kind', ko: '결함 종류', seg: [['spot','점'],['line','긁힘']], d: 'spot' }
    ] }, { t: '스펙트럼 처리', c: [
      { k: 'window', ko: '창 함수', seg: [['rect','직사각'],['hann','한(Hann)']], d: 'rect' },
      { k: 'count', ko: '노치 쌍 수', min: 0, max: 3, step: 1, d: 1, u: '쌍' },
      { k: 'radius', ko: '노치 반지름', min: 0, max: 6, step: 1, d: 0, u: '빈' }
    ] }],
    presets: [['기본 무늬',{}], ['정수 주기',{ pitch: 8, angle: 0, count: 3 }],
      ['누설 억제',{ window: 'hann', count: 3, radius: 2 }], ['넓은 노치',{ window: 'hann', count: 3, radius: 6, kind: 'line' }]],
    async run(p, seed, signal) { signal.throwIfAborted(); return notch(p); },
    views: [
      { t: '원본', s: '회색 중심 0 DN', d(c,r) { paint(c,n,n,i => gray(128+r.raw[i])); } },
      { t: '로그 진폭', s: '중앙 DC · 주황은 노치', d(c,r) {
        paint(c,n,n,i => {
          const j = i ^ (32*n+32);
          return r.distance[j] <= r.p.radius**2 ? [255,126,45] : gray(22*r.spectrum[j]);
        });
      } },
      { t: '역변환 영상', s: '원본과 같은 표시 범위', d(c,r) { paint(c,n,n,i => gray(128+r.filtered[i])); } }
    ],
    charts: [{ t: '반지름별 에너지', s: '파랑은 결함 잔존 · 주황은 패턴 잔차 · 점선은 기준', d(c,r,base) {
      const lines = (v,dash) => [1,2].map(k => ({ p: v.curve.map(row => [row[0],row[k]]), c: k === 1 ? '--warn' : '--acc', dash }));
      plot(c,{ x:[0,6], y:[0,100], xt:[0,1,2,3,4,5,6], yt:[0,25,50,75,100], yf:v=>v+'%',
        xl:'노치 반지름 (빈)', s:[...(base ? lines(base,[4,4]) : []), ...lines(r,[])], dot:[r.p.radius,r.m.retained] });
    } }],
    mets: [['residual','패턴 잔차','%',v=>v.toFixed(3),-1],['retained','결함 잔존','%',v=>v.toFixed(2),1]],
    code: p => `import numpy as np

n, pitch, angle = 64, ${p.pitch}, np.deg2rad(${p.angle})
y, x = np.indices((n,n))
fx, fy = n*np.cos(angle)/pitch, n*np.sin(angle)/pitch
t = 2*np.pi*(fx*x+fy*y)/n
pattern = 42*np.sin(t)+18*np.sin(2*t)+10*np.sin(3*t)
spot = (x-32)**2+(y-32)**2 <= 4
line = (abs(x-32)<=1) & (abs(y-32)<=12)
defect = 65.0 * ${p.kind}
w = np.hanning(n+1)[:-1]
window = ${p.window === 'hann' ? 'np.outer(w,w)' : '1'}
a, b = [np.fft.fft2(window*z) for z in (pattern,defect)]
keep = np.ones_like(spot)
for h in range(1, ${p.count}+1):
    for sign in (-1,1):
        dx = (x-sign*np.floor(h*fx+.5)+32)%64-32
        dy = (y-sign*np.floor(h*fy+.5)+32)%64-32
        keep &= dx**2+dy**2 > ${p.radius}**2
filtered = np.fft.ifft2((a+b)*keep).real
energy = lambda z: np.sum(abs(z)**2)
print(f"합성 데이터 · 패턴 잔차 {100*energy(a*keep)/energy(a):.3f} %")
print(f"결함 잔존 {100*energy(b*keep)/(n*n*energy(defect)):.2f} %")`,
    limits: [
      '합성 데이터는 64 × 64 px입니다. 피치와 법선각을 안다고 가정하고 기본파부터 3차까지 가장 가까운 빈 쌍을 차례로 막습니다.',
      '패턴 잔차는 창을 씌운 패턴 에너지 대비, 결함 잔존은 창을 씌우기 전 결함 에너지 대비입니다. 실제 혼합 영상에서는 두 정답 성분을 따로 알 수 없습니다.',
      '한 창은 경계의 신호도 줄입니다. 중앙 결함만 시험하며 창을 되돌리지 않습니다. 원형 노치 경계에서 잔물결이 생길 수 있습니다.'
    ]
  };
}
