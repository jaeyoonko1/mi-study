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

const W = 132, H = 92;
const defects = [[35, 24, 2.2, -70], [82, 60, 1.7, 58], [112, 33, 1.4, -52]];

// Combine the 13 PSF taps with the four subpixel samples on each axis.
// The resulting offsets are -1.875, -1.625, ..., +1.875 px.
function kernel() {
  const weights = new Float64Array(16);
  let sum = 0;
  for (let j = -6; j <= 6; j++) {
    const w = Math.exp(-j * j / 8);
    sum += w;
    for (let k = 0; k < 4; k++) weights[j + 6 + k] += w;
  }
  return weights.map(w => w / (4 * sum));
}

const weights = kernel();
const mod = (v, n) => (v % n + n) % n;
const edge = (v, w) => 1 / (1 + Math.exp(3.2 * (Math.abs(v) - w)));

function integrate(p, reference, report) {
  const cd = reference ? p.cd : 0;
  const width = 4 * (W - 1) + 16;
  const row = new Float64Array(width);
  const rows = new Float64Array(16 * W);
  const image = new Float64Array(W * H);
  const lines = new Float64Array(width), holeX = new Float64Array(width);
  for (let i = 0; i < width; i++) {
    const x = i / 4 - 1.875 + (reference ? p.dx : 0);
    lines[i] = edge(mod(x, 14) - 7, 3 + cd / 2);
    holeX[i] = mod(x, 28) - 14;
  }
  // Keep only the 16 horizontally integrated rows needed by the current pixel row.
  for (let y = 0; y < H; y++) {
    for (let j = y === 0 ? 0 : 12; j < 16; j++) {
      const sy = y + j / 4 - 1.875;
      const gy = mod(sy + (reference ? p.dy : 0), 23) - 11.5;
      for (let i = 0; i < width; i++) {
        const hole = edge(Math.sqrt(holeX[i] ** 2 + gy * gy), 3.4 + cd / 2);
        const value = 58 + 92 * lines[i] + 60 * hole * (1 - 0.4 * lines[i]);
        row[i] = reference ? value * (1 + p.br / 100) : value;
      }
      if (!reference) {
        for (const [cx, cy, s, h] of defects) {
          if (Math.abs(sy - cy) > 4 * s) continue;
          for (let i = Math.ceil((cx - 4 * s + 1.875) * 4); i <= (cx + 4 * s + 1.875) * 4; i++) {
            const rho2 = (i / 4 - 1.875 - cx) ** 2 + (sy - cy) ** 2;
            if (rho2 <= 16 * s * s) row[i] += h * Math.exp(-rho2 / (2 * s * s));
          }
        }
      }
      const start = ((4 * y + j) % 16) * W;
      for (let x = 0; x < W; x++) {
        let sum = 0;
        for (let i = 0; i < 16; i++) sum += weights[i] * row[4 * x + i];
        rows[start + x] = sum;
      }
    }
    for (let j = 0; j < 16; j++) {
      const start = ((4 * y + j) % 16) * W;
      for (let x = 0; x < W; x++) image[y * W + x] += weights[j] * rows[start + x];
    }
    if ((y + 1) % 8 === 0) report?.((reference ? 0.4 : 0) + 0.4 * (y + 1) / H);
  }
  return image;
}

export function classify(D, th, ar) {
  const seen = new Uint8Array(W * H), components = [];
  for (let i = 0; i < D.length; i++) {
    if (seen[i] || Math.abs(D[i]) <= th) continue;
    const pixels = [i];
    seen[i] = 1;
    let sx = 0, sy = 0;
    for (let j = 0; j < pixels.length; j++) {
      const x = pixels[j] % W, y = Math.floor(pixels[j] / W);
      sx += x;
      sy += y;
      for (let v = Math.max(0, y - 1); v <= Math.min(H - 1, y + 1); v++) {
        for (let u = Math.max(0, x - 1); u <= Math.min(W - 1, x + 1); u++) {
          const k = v * W + u;
          if (!seen[k] && Math.abs(D[k]) > th) {
            seen[k] = 1;
            pixels.push(k);
          }
        }
      }
    }
    if (pixels.length >= ar) components.push({ pixels, x: sx / pixels.length, y: sy / pixels.length });
  }
  const used = new Set();
  for (const [cx, cy] of defects) {
    let best, distance = 25;
    for (const c of components) {
      const d = (c.x - cx) ** 2 + (c.y - cy) ** 2;
      if (d < distance && !used.has(c)) {
        best = c;
        distance = d;
      }
    }
    if (best) used.add(best);
  }
  const cls = new Array(D.length).fill(0);
  for (const c of components) {
    for (const i of c.pixels) cls[i] = used.has(c) ? 1 : 2;
  }
  return { cls, tp: used.size, fp: components.length - used.size };
}

export function diePair(p, seed = 7, { read_noise_e = 6, noise = true, report } = {}) {
  const test = integrate(p, false, report), ref = integrate(p, true, report);
  const n = noise ? p.ns : 0;
  const K = n === 0 ? 0.1 : 2 * n * n / (100 + Math.sqrt(10000 + 4 * read_noise_e ** 2 * n * n));
  const sample = sensor(seed, read_noise_e, n > 0);
  const capture = value => adc(sample(Math.max(0, value) / K), K, 8);
  const A = [], Bb = [], D = [];
  let ss = 0;
  for (let i = 0; i < W * H; i++) {
    A.push(capture(test[i]));
    Bb.push(capture(ref[i]));
    D.push(A[i] - Bb[i]);
    ss += D[i] ** 2;
    if ((i + 1) % (W * 8) === 0) report?.(0.8 + 0.15 * (i + 1) / (W * H));
  }
  const { cls, tp, fp } = classify(D, p.th, p.ar);
  report?.(1);
  return { W, H, A, Bb, D, cls, p, m: { tp, fp, rms: Math.sqrt(ss / D.length) } };
}

function histogram(r) {
  const counts = new Array(60).fill(0);
  for (const v of r.D) counts[Math.min(59, Math.floor(Math.abs(v) / 2))]++;
  return counts.map((n, i) => [i * 2, Math.log10(n + 1)]);
}

export function register({ progress, paint, gray, plot }) {
  return {
    version: 1, engine: ['browser', 'python'], slow: false,
    id:'r_reference',level:'물리 근사',why:'옆 다이와 빼서 다른 곳을 찾는 검사입니다. 정합이 조금만 어긋나도 패턴 가장자리가 가짜 결함으로 나타납니다.',
    goal:{t:'실제 결함 3개를 모두 찾고 과검은 3개 이하로',ok:m=>m.tp===3&&m.fp<=3},
    groups:[{t:'정합',c:[
      {k:'dx',ko:'X 어긋남',min:-1.5,max:1.5,step:.05,u:'px',d:.6},
      {k:'dy',ko:'Y 어긋남',min:-1.5,max:1.5,step:.05,u:'px',d:.2}
    ]},
    {t:'공정·촬상 변동',c:[
      {k:'cd',ko:'선폭 변화',min:-1,max:1,step:.05,u:'px',d:0},
      {k:'br',ko:'밝기 차이',min:-20,max:20,step:1,u:'%',d:4},
      {k:'ns',ko:'영상 노이즈',min:0,max:12,step:.5,u:'DN',d:3}
    ]},
    {t:'판정',c:[
      {k:'th',ko:'차이 임계값',min:5,max:90,step:1,u:'DN',d:24},
      {k:'ar',ko:'최소 면적',min:1,max:20,step:1,u:'px',d:3}
    ]}],
    presets:[['정합 어긋남',{}],['정합 보정 후',{dx:.05,dy:0,br:0}],['선폭이 변한 다이',{dx:0,dy:0,br:0,cd:1}]],
    async run(p, seed, signal) {
      signal.throwIfAborted();
      return diePair(p, seed, { report: v => progress(signal, v) });
    },
    mets:[['tp','찾은 실제 결함','/ 3개',v=>v,1],
      ['fp','과검','개',v=>v,-1],
      ['rms','차영상 잔차','DN',v=>v.toFixed(1),-1]],
    views: [
      { t: '검사 다이', d(c, r) { paint(c, r.W, r.H, i => gray(r.A[i])); } },
      { t: '기준 다이', d(c, r) { paint(c, r.W, r.H, i => gray(r.Bb[i])); } },
      { t: '차영상 판정', s: '파랑 실제 · 빨강 과검', d(c, r) {
        paint(c, r.W, r.H, i => r.cls[i] === 1 ? [92, 150, 255]
          : r.cls[i] === 2 ? [255, 92, 72] : gray(80 + r.D[i] * 0.8));
      } }
    ],
    charts: [{ t: '차이 값 분포', s: '세로선이 임계값', d(c, r, base) {
      plot(c, {
        x: [0, 120], y: [0, 4], xt: [0, 30, 60, 90, 120], yt: [0, 2, 4],
        yf: v => v ? (10 ** v).toLocaleString() : '0', xl: '|차이| (DN)',
        s: [
          ...(base ? [{ p: histogram(base), c: '--ink3', dash: [5, 4] }] : []),
          { p: histogram(r), c: '--acc' },
          { p: [[r.p.th, 0], [r.p.th, 4]], c: '--bad', w: 1.5 }
        ]
      });
    } }],
    code: p => `import cv2, numpy as np
from mi_lab.samples import die_pair, classify

test, ref = die_pair(shift=(${p.dx}, ${p.dy}), cd_delta=${p.cd},
                     brightness=${p.br / 100}, noise_dn=${p.ns}, seed=7)
diff = test.astype(np.float64) - ref.astype(np.float64)

mask = (np.abs(diff) > ${p.th}).astype(np.uint8)
n, label, stats, center = cv2.connectedComponentsWithStats(mask, connectivity=8)
defects = [i for i in range(1, n)
           if stats[i, cv2.CC_STAT_AREA] >= ${p.ar}]
cls, tp, fp = classify(diff, th=${p.th}, ar=${p.ar})
print(f"합성 데이터 · 찾은 실제 결함 (TP) {tp}, 과검 (FP) {fp}, 차영상 잔차 (RMS) {np.sqrt(np.mean(diff**2)):.2f} DN")`,
    limits:['회전, 배율, 국소 왜곡은 넣지 않고 평행이동만 다룹니다.',
      '기준 다이에는 결함이 없다고 가정합니다. 실제로는 세 다이를 비교해 어느 쪽 결함인지 가립니다.',
      '과검 개수는 이 작은 영상에만 해당하며 웨이퍼 전체 과검률이 아닙니다.']
  };
}
