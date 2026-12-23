// Lab modules are self-contained in both the page and the classic Worker.
export function adc(e, K, bits) {
  return Math.min(2 ** bits - 1, Math.max(0, Math.floor(K * e + 0.5)));
}

function randomStream(seed) {
  let a = seed >>> 0;
  return () => {
    a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

const logFactorial = [0];
for (let i = 1; i <= 64; i++) logFactorial.push(logFactorial[i - 1] + Math.log(i));

function logFact(k) {
  if (k <= 64) return logFactorial[k];
  return (k + 0.5) * Math.log(k) - k + 0.5 * Math.log(2 * Math.PI)
    + 1 / (12 * k) - 1 / (360 * k ** 3) + 1 / (1260 * k ** 5);
}

function poisson(mu, random) {
  if (mu < 10) {
    const limit = Math.exp(-mu);
    let n = 0;
    for (let product = random(); product > limit; product *= random()) n++;
    return n;
  }
  // Hörmann PTRS avoids a loop proportional to the exposure.
  const b = 0.931 + 2.53 * Math.sqrt(mu);
  const a = -0.059 + 0.02483 * b;
  const invAlpha = 1.1239 + 1.1328 / (b - 3.4);
  const vr = 0.9277 - 3.6224 / (b - 2);
  for (;;) {
    const u = random() - 0.5, v = random(), us = 0.5 - Math.abs(u);
    if (us === 0) continue;
    const k = Math.floor((2 * a / us + b) * u + mu + 0.43);
    if (us >= 0.07 && v <= vr) return k;
    if (k < 0 || (us < 0.013 && v > us)) continue;
    if (Math.log(v * invAlpha / (a / (us * us) + b)) <= -mu + k * Math.log(mu) - logFact(k)) return k;
  }
}

export function sensor(seed, read_noise_e = 6, noise = true) {
  if (!noise) return mu => mu;
  const random = randomStream(seed);
  return mu => poisson(mu, random) + read_noise_e * Math.sqrt(-2 * Math.log(1 - random()))
    * Math.cos(2 * Math.PI * random());
}

const W = 96, H = 60, K = 0.12, BITS = 12;

function erf(x) {
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t
    - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return x < 0 ? -y : y;
}

function illumination(p, d) {
  const sigma = 0.21 * p.wl / p.na;
  const scale = Math.SQRT2 * Math.sqrt(sigma * sigma + d * d / 16);
  const f = x => 0.5 * (erf((x + p.px / 2) / scale) - erf((x - p.px / 2) / scale));
  const dark = p.mode === 'DF';
  const b = dark ? 0.004 : 0.6;
  const contrast = dark ? Math.min(1, (1.5 * d / p.wl) ** 4) : -0.27;
  const area = Math.PI * d * d / (4 * p.px * p.px);
  const mean = (x, y) => p.expo * Math.max(0, b + contrast * Math.min(1, area * f(x) * f(y)));
  return { sigma, background: b * p.expo, mean };
}

function sigmaDN(background, read, noise) {
  return K * Math.sqrt((noise ? background + read * read : 0) + 1 / (12 * K * K));
}

export function pod(p, d, seed = 7, { read_noise_e = 6, noise = true } = {}) {
  const { mean, background } = illumination(p, d);
  const sd = sigmaDN(background, read_noise_e, noise);
  const offset = randomStream(seed ^ (2 * d));
  const sample = sensor(seed ^ (2 * d + 1), read_noise_e, noise);
  let hits = 0;
  for (let i = 0; i < 400; i++) {
    const x = noise ? offset() : (i % 20 + 0.5) / 20;
    const y = noise ? offset() : (Math.floor(i / 20) + 0.5) / 20;
    const mu = mean((x - 0.5) * p.px, (y - 0.5) * p.px);
    if (Math.abs((adc(sample(mu), K, BITS) - K * background) / sd) > p.k) hits++;
  }
  return hits / 400;
}

export function forward(p, seed = 7, options = {}) {
  const { read_noise_e = 6, noise = true, report } = options;
  const { sigma, background, mean } = illumination(p, p.size);
  const sd = sigmaDN(background, read_noise_e, noise);
  const sample = sensor(seed, read_noise_e, noise);
  const raw = new Array(W * H), dif = new Array(W * H);
  let fp = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = x - 48, dy = y - 30, i = y * W + x;
      const mu = Math.abs(dx) <= 13 && Math.abs(dy) <= 13 ? mean(dx * p.px, dy * p.px) : background;
      raw[i] = adc(sample(mu), K, BITS);
      dif[i] = (raw[i] - K * background) / sd;
      if ((Math.abs(dx) > 4 || Math.abs(dy) > 4) && Math.abs(dif[i]) > p.k
        && Math.abs((adc(mu, K, BITS) - K * background) / sd) <= p.k) fp++;
    }
    if ((y + 1) % 6 === 0) report?.((y + 1) / H * 0.25);
  }
  const cur = [];
  for (let d = 30; d <= 500; d += 10) {
    cur.push([d, pod(p, d, seed, options)]);
    report?.(0.25 + 0.75 * cur.length / 48);
  }
  const clip = mu => Math.min(4095, Math.max(0, K * mu));
  const cnr = Math.abs(clip(mean(0, 0)) - clip(background)) / sd;
  return { W, H, raw, dif, cur, p, m: { cnr, pod: cur[(p.size - 30) / 10][1], psf: 2.355 * sigma, fp } };
}

function camera(c, r, paint, gray) {
  const display = i => Math.min(4095, r.raw[i] * r.p.gain);
  if (r.p.mode === 'DF') {
    let lo = 4095, hi = 0;
    for (let i = 0; i < r.raw.length; i++) {
      lo = Math.min(lo, display(i));
      hi = Math.max(hi, display(i));
    }
    paint(c, r.W, r.H, i => gray((display(i) - lo) / (hi - lo || 1) * 235 + 8));
  } else {
    paint(c, r.W, r.H, i => gray(display(i) / 1215 * 255));
  }
}

export function register({ progress, paint, gray, plot }) {
  return {
    version: 1, engine: ['browser', 'python'], slow: false, openLabel: '검출 한계 실험 열기',
    id:'o_cnr',level:'개념 실험',why:'조명과 광학계를 바꾸면 같은 결함이 보이기도 하고 사라지기도 합니다. 결함이 물리적으로 보이는지 먼저 확인하세요.',
    goal:{t:'100 nm 이하 결함을 검출률 90% 이상으로 잡기',ok:(m,p)=>p.size<=100&&m.pod>=.9},
    groups:[{t:'조명·광학',c:[
      {k:'mode',ko:'조명',seg:[['BF','명시야'],['DF','암시야']],d:'BF'},
      {k:'wl',ko:'파장',min:193,max:650,step:1,u:'nm',d:436},
      {k:'na',ko:'NA',min:.1,max:.95,step:.01,d:.6}]},
    {t:'카메라',c:[
      {k:'px',ko:'웨이퍼 기준 픽셀',min:40,max:600,step:10,u:'nm',d:160},
      {k:'expo',ko:'픽셀당 노출',min:200,max:30000,step:100,u:'e⁻',d:6000},
      {k:'gain',ko:'디지털 게인',min:1,max:8,step:.5,u:'×',d:1}]},
    {t:'결함·판정',c:[
      {k:'size',ko:'결함 지름',min:30,max:500,step:10,u:'nm',d:200},
      {k:'k',ko:'임계값',min:3,max:8,step:.1,u:'σ',d:5}
    ]}],
    presets:[['기본 명시야',{}],['단파장 암시야',{mode:'DF',wl:266,na:.7,px:120,size:100}],['광자 부족 + 게인',{expo:1500,gain:4}]],
    async run(p, seed, signal) {
      signal.throwIfAborted();
      return forward(p, seed, { report: v => progress(signal, v) });
    },
    mets:[['cnr','중심 CNR','',v=>v.toFixed(1),1],
      ['pod','검출률 (POD)','%',v=>(v*100).toFixed(0),1],
      ['psf','광학 번짐 (FWHM)','nm',v=>v.toFixed(0),-1],
      ['fp','이 시야의 과검','px',v=>v,-1]],
    views: [
      { t: '카메라 영상', s: '암시야는 대비 자동 조정', d(c, r) { camera(c, r, paint, gray); } },
      { t: '판정 결과', s: '임계값을 넘은 픽셀', d(c, r) {
        const ctx = paint(c, r.W, r.H, i => {
          const z = r.dif[i];
          return Math.abs(z) > r.p.k ? [255, 92, 72] : gray(70 + z * 14);
        });
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 0.6;
        ctx.strokeRect(41, 23, 15, 15);
      } }
    ],
    charts: [{ t: '결함 크기별 검출률', s: '점이 현재 결함', d(c, r, base) {
      plot(c, {
        x: [30, 500], y: [0, 1], xt: [100, 200, 300, 400, 500], yt: [0, 0.5, 0.9, 1],
        yf: v => v * 100 + '%', xl: '결함 지름 (nm)',
        s: [
          ...(base ? [{ p: base.cur, c: '--ink3', dash: [5, 4], n: '기준', at: 0.35, dy: 14 }] : []),
          { p: r.cur, c: '--acc', w: 2.4 }
        ],
        dot: [r.p.size, r.m.pod]
      });
    } }],
    code: p => `import numpy as np
from mi_lab.optics import forward, pod

img = forward(
    mode="${p.mode}", wavelength_nm=${p.wl}, na=${p.na},
    pixel_nm=${p.px}, exposure_e=${p.expo}, digital_gain=${p.gain},
    defect_nm=${p.size}, read_noise_e=6, seed=7,
)
background = img.background_e
sigma = np.sqrt(background + 6**2 + 1 / (12 * 0.12**2))
detected = np.abs((img.raw - 0.12 * background) / (0.12 * sigma)) > ${p.k}

rate, ci = pod(img.config, size_nm=${p.size}, trials=400, k=${p.k})
center, bg = np.clip(0.12 * np.array([img.mean_e[30, 48], background]), 0, 4095)
print(f"합성 데이터 · 중심 CNR {abs(center - bg) / img.config.sigma_dn:.1f}")
print(f"검출률 (POD) {rate:.2%}, 95% CI {ci[0]:.2%} ~ {ci[1]:.2%}")`,
    limits:['반사율과 산란 세기는 설명용 값입니다. 실제 막질과 결함 재료에서는 결과가 달라집니다.',
      '디지털 게인은 신호와 노이즈를 함께 키우므로 CNR을 바꾸지 않습니다. 센서의 아날로그 게인은 다르게 동작할 수 있습니다.',
      '배경 패턴, 스페클, 정합 오차가 없는 이상적인 웨이퍼입니다. 이 결과로 장비 사양을 정할 수 없습니다.']
  };
}
