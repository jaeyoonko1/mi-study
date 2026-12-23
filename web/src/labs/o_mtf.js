const width = 128, height = 64, phases = 8;
const cos = 8 / Math.sqrt(65), sin = 1 / Math.sqrt(65);

function sinc(x) {
  return x === 0 ? 1 : Math.sin(Math.PI*x)/(Math.PI*x);
}

export function diffraction(nu) {
  return nu >= 1 ? 0 : 2/Math.PI * (Math.acos(nu) - nu*Math.sqrt(1-nu**2));
}

function transfer(f, p, slanted) {
  const t = f*p.px/1000;
  const aperture = slanted ? sinc(t*cos)*sinc(t*sin) : sinc(t);
  return aperture * diffraction(f/(2000*p.na/p.wl));
}

export function system(f, p, slanted = false) {
  return Math.abs(transfer(f, p, slanted));
}

function halfContrast(p, cutoff) {
  let low = 0, high = Math.min(cutoff, 1000/(cos*p.px));
  for (let i = 0; i < 48; i++) {
    const f = (low+high)/2;
    if (system(f,p,true) > .5) low = f;
    else high = f;
  }
  return (low+high)/2;
}

// A periodic 0/1 bar target has only odd harmonics. Retain the signed
// transfer through the pixel zeros. Adjacent half-periods are complements.
function edgeImage(p, cutoff) {
  const n = width*phases, period = 2*width*cos*p.px/1000;
  const strip = new Float64Array(n).fill(.5);
  for (let k = 1; k/period < cutoff; k += 2) {
    const gain = 2/(Math.PI*k)*transfer(k/period, p, true);
    for (let i = 0; i < n; i++) {
      strip[i] += gain*Math.sin(Math.PI*k*((i+.5)/n-.5));
    }
  }
  const edge = new Float64Array(width*height);
  for (let i = 0; i < edge.length; i++) {
    const j = i%width*phases + Math.floor(i/width) - 24;
    edge[i] = j < 0 || j >= n ? 1-strip[(j+n)%n] : strip[j];
  }
  return edge;
}

export function measure(edge, px) {
  const n = width*phases, esf = new Float64Array(n);
  for (let j = 0; j < n; j++) esf[j] = edge[(24+j%phases)*width + Math.floor(j/phases)];
  const lsf = esf.map((v,i) => (i+1 < n ? esf[i+1] : 1-esf[0]) - v);
  const period = 2*width*cos*px/1000;
  const points = [];
  // The other half contributes the same amount at odd bins. Unit edge
  // contrast cancels the factor two. Undo the forward difference response.
  for (let k = 1; k < n; k += 2) {
    let re = 0, im = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.PI*k*i/n;
      re += lsf[i]*Math.cos(a);
      im -= lsf[i]*Math.sin(a);
    }
    const f = k/period, v = Math.hypot(re,im)/sinc(k/(2*n));
    points.push([f,v]);
    if (v <= .5) {
      const [prev, u] = points.at(-2);
      return { points, f50: prev + (f-prev)*(u-.5)/(u-v) };
    }
  }
  throw new RangeError('경사 에지에서 대비 50% 교차점을 찾지 못했습니다.');
}

export function image(p) {
  const cutoff = 2000*p.na/p.wl, nyquist = 500/p.px;
  const edge = edgeImage(p, cutoff), measured = measure(edge,p.px);
  const f = 1000/p.pitch, gain = .8*transfer(f,p,false);
  const lines = Float64Array.from({ length: width }, (_,x) =>
    .5*(1+gain*Math.cos(2*Math.PI*x*p.px/p.pitch)));
  const curve = Array.from({ length: 201 }, (_,i) => {
    const u = i/40;
    return [u, diffraction(u/cutoff), Math.abs(sinc(u*p.px/1000)), system(u,p)];
  });
  return { p, lines, edge, curve, measured: measured.points, m: {
    contrast: Math.abs(gain), samples: p.pitch/p.px, field: 4096*p.px/1e6,
    cutoff, nyquist, atNyquist: system(nyquist,p), f50: halfContrast(p,cutoff), edge50: measured.f50
  } };
}

const three = v => v.toFixed(3);
const percent = v => (100*v).toFixed(2);
export function register({ paint, gray, plot }) {
  return {
    id: 'o_mtf', version: 1, level: '물리 근사', engine: ['browser'], slow: false,
    why: '대비가 사라진 배선에서 렌즈와 픽셀의 영향을 나누고, 경사 에지로 선명도를 확인하세요.',
    goal: { t: '피치 800 nm에서 선 대비 ≥ 38%, 주기당 ≥ 3 px, 4096 px 시야 ≥ 0.8 mm',
      ok: (m,p) => p.pitch === 800 && m.contrast >= .38 && m.samples >= 3 && m.field >= .8 },
    groups: [
      { t: '원형 동공 · 정초점', c: [
        { k: 'na', ko: '개구수 NA', min: .2, max: .9, step: .01, d: .45 },
        { k: 'wl', ko: '파장', min: 400, max: 700, step: 10, d: 550, u: 'nm' }
      ] },
      { t: '웨이퍼 기준', c: [
        { k: 'px', ko: '픽셀 크기', min: 100, max: 500, step: 10, d: 350, u: 'nm/px' },
        { k: 'pitch', ko: '선 패턴 피치', min: 500, max: 2000, step: 10, d: 800, u: 'nm' }
      ] }
    ],
    presets: [['기본 렌즈', {}], ['회절 차단', { na: .25, wl: 650 }],
      ['표본 부족', { na: .85, wl: 400, px: 500 }],
      ['시야와 대비', { na: .8, wl: 450, px: 200 }]],
    async run(p, seed, signal) { signal.throwIfAborted(); return image(p); },
    views: [
      { t: '정현파 선 패턴', s: '위 입력 · 아래 촬영', d(c,r) {
        paint(c, width, height, i => gray(255*(i < width*height/2 ?
          .5+.4*Math.cos(2*Math.PI*(i%width)*r.p.px/r.p.pitch) : r.lines[i%width])));
      } },
      { t: '경사 에지', s: '8행마다 1 px 이동', d(c,r) {
        paint(c, width, height, i => gray(255*r.edge[i]));
      } }
    ],
    mets: [
      ['contrast', '선 대비', '%', percent, 1], ['samples', '주기당 표본', 'px', v => v.toFixed(2), 1],
      ['field', '4096 px 시야', 'mm', v => v.toFixed(4), 1],
      ['cutoff', '광학 차단', '주기/µm', three, 1], ['nyquist', '나이퀴스트', '주기/µm', three, 1],
      ['atNyquist', '한계에서 MTF', '%', percent, 1],
      ['f50', '경사 방향 MTF50', '주기/µm', three, 1], ['edge50', '에지 측정 MTF50', '주기/µm', three, 1]
    ],
    charts: [{ t: '가로 방향 MTF', s: '점은 선 주파수 · 회색 점선은 기준', d(c,r,base) {
      const series = (data, index) => data.curve.map(row => [row[0], row[index]]);
      plot(c, { x: [0,5], y: [0,1], xt: [0,1,2,3,4,5], yt: [0,.25,.5,.75,1],
        xl: '공간 주파수 (주기/µm)', dot: [1000/r.p.pitch, r.m.contrast/.8],
        s: [...(base ? [{ p: series(base,3), c: '--ink3', dash: [4,4] }] : []),
          { p: series(r,1), c: '--warn', dash: [7,3], n: '광학', at: .16 },
          { p: series(r,2), c: '--ok', dash: [2,3], n: '픽셀', at: .65, dy: -7 },
          { p: series(r,3), c: '--acc', w: 2.6, n: '시스템', at: .32, dy: -10 }
        ] });
    } }],
    code: p => `import numpy as np
from scipy.optimize import brentq

na, wl, px, pitch = ${p.na}, ${p.wl}, ${p.px}, ${p.pitch}  # 길이는 nm
fc, ny = 2000*na/wl, 500/px
c, s = 8/np.sqrt(65), 1/np.sqrt(65)

def transfer(f, tilt=False):
    nu = np.minimum(f/fc, 1)
    lens = 2/np.pi*(np.arccos(nu)-nu*np.sqrt(1-nu**2))
    t = f*px/1000
    return lens*(np.sinc(t*c)*np.sinc(t*s) if tilt else np.sinc(t))

f50 = brentq(lambda f: transfer(f, True)-.5, 0, min(fc, 2*ny/c))
period = 256*c*px/1000
k = np.arange(1, period*fc, 2)
y, x = np.indices((8,128))
phase = ((x+(y+.5)/8)/128-.5)*np.pi
edge = .5 + np.sin(phase[..., None]*k) @ (2*transfer(k/period, True)/(np.pi*k))
esf = edge.T.ravel()
lsf = np.diff(np.r_[esf, 1-esf, esf[0]])
j = np.arange(1, len(esf), 2)
mtf = abs(np.fft.rfft(lsf)[j]) / (2*np.sinc(j/len(lsf)))
i = np.flatnonzero(mtf <= .5)[0]
edge50 = np.interp(.5, mtf[[i,i-1]], j[[i,i-1]]/period)
print(f"합성 데이터 · 선 대비 {.8*abs(transfer(1000/pitch)):.2%}")
print(f"주기당 표본 {pitch/px:.2f} px, 4096 px 시야 {4096*px/1e6:.4f} mm")
print(f"광학 차단 {fc:.3f} 주기/µm, 나이퀴스트 {ny:.3f} 주기/µm")
print(f"한계에서 MTF {abs(transfer(ny)):.2%}")
print(f"경사 방향 MTF50 {f50:.3f} 주기/µm")
print(f"에지 측정 MTF50 {edge50:.3f} 주기/µm")`,
    limits: [
      '비간섭 단색광, 무수차 원형 동공, 정초점, 선형 응답과 빈틈없는 정사각 픽셀을 가정합니다. 잡음과 주변부 차이는 없습니다.',
      '선 대비는 입력 대비 80%에 표본화 전 시스템 MTF를 곱한 값입니다. 위쪽 입력도 같은 격자에 표시합니다. 주기당 2 px 이하에서는 위상과 접힘에 주의하세요.',
      '경사 에지는 256 px 주기의 흑백 표적입니다. 기울기와 양 끝 밝기를 알고 8개 위상을 합칩니다. 차분 보정 뒤 홀수 주파수 사이를 선형 보간합니다. ISO 적합성 시험은 아닙니다.'
    ]
  };
}
