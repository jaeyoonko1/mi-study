function rng(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function gauss(random) {
  return Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
}

function candidates(count, seed) {
  const random = rng(seed);
  return Array.from({ length: count }, () => {
    const positive = random() < 0.4, angle = random() * Math.PI;
    const x = Math.cos(angle) * 0.9, y = Math.sin(angle) * 0.9;
    return [
      (positive ? x - 0.45 : 0.45 - x) + 0.2 * gauss(random),
      (positive ? y - 0.3 : 0.25 - y) + 0.2 * gauss(random),
      positive ? 1 : 0
    ];
  });
}

// Parameters are packed as input pairs, hidden biases, output weights, output bias.
function predict(w, z, x, y) {
  const h = z.length;
  let logit = w[4 * h];
  for (let j = 0; j < h; j++) {
    z[j] = Math.tanh(w[2 * j] * x + w[2 * j + 1] * y + w[2 * h + j]);
    logit += w[3 * h + j] * z[j];
  }
  return 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, logit))));
}

export function objective(w, data, wd = 0) {
  const z = new Float64Array((w.length - 1) / 4);
  let loss = 0;
  for (const [x, y, label] of data) {
    const q = Math.min(1 - 1e-7, Math.max(1e-7, predict(w, z, x, y)));
    loss -= label ? Math.log(q) : Math.log(1 - q);
  }
  return loss / data.length + wd / 2 * w.reduce((s, a) => s + a * a, 0);
}

export function gradient(w, data, wd) {
  const h = (w.length - 1) / 4, z = new Float64Array(h);
  const g = new Float64Array(w.length);
  for (const [x, y, label] of data) {
    const d = predict(w, z, x, y) - label;
    g[4 * h] += d;
    for (let j = 0; j < h; j++) {
      g[3 * h + j] += d * z[j];
      const k = d * w[3 * h + j] * (1 - z[j] * z[j]);
      g[2 * j] += k * x;
      g[2 * j + 1] += k * y;
      g[2 * h + j] += k;
    }
  }
  for (let i = 0; i < g.length; i++) g[i] = g[i] / data.length + wd * w[i];
  return g;
}

function fit(p, seed, signal, progress) {
  signal.throwIfAborted();
  const tr = candidates(p.n, 101), va = candidates(400, 202);
  const random = rng(seed), h = p.hid, w = new Float64Array(4 * h + 1);
  for (let i = 0; i < 4 * h; i++) w[i] = gauss(random) * (i < 2 * h ? 1 : 0.5);
  const m = new Float64Array(w.length), v = new Float64Array(w.length);
  const lr = 10 ** p.lr, bs = 2 ** p.bs, order = tr.slice();
  const lt = [[0, objective(w, tr)]], lv = [[0, objective(w, va)]];
  let step = 0;
  for (let epoch = 1; epoch <= p.ep; epoch++) {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    for (let s = 0; s < order.length; s += bs) {
      signal.throwIfAborted();
      const g = gradient(w, order.slice(s, s + bs), p.wd);
      step++;
      for (let i = 0; i < w.length; i++) {
        if (p.opt === 'adam') {
          m[i] = 0.9 * m[i] + 0.1 * g[i];
          v[i] = 0.999 * v[i] + 0.001 * g[i] * g[i];
          w[i] -= lr * (m[i] / (1 - 0.9 ** step)) / (Math.sqrt(v[i] / (1 - 0.999 ** step)) + 1e-8);
        } else {
          w[i] -= lr * g[i];
        }
      }
    }
    lt.push([epoch, objective(w, tr)]);
    lv.push([epoch, objective(w, va)]);
    progress(signal, epoch / p.ep);
  }
  signal.throwIfAborted();
  const z = new Float64Array(h);
  let tp = 0, positives = 0, fp = 0;
  for (const [x, y, label] of va) {
    const detected = predict(w, z, x, y) >= p.t;
    positives += label;
    if (detected && label) tp++;
    else if (detected) fp++;
  }
  const G = 72, map = [];
  for (let y = 0; y < G; y++) {
    for (let x = 0; x < G; x++) {
      map.push(predict(w, z, (x / G - 0.5) * 3.6, (0.5 - y / G) * 3.2));
    }
  }
  const vl = lv.at(-1)[1];
  return {
    p, G, map, va, lt, lv,
    m: { vl, cap: tp / positives, nui: fp / Math.max(1, tp + fp), gap: vl - lt.at(-1)[1] }
  };
}

function drawMap(canvas, r, paint) {
  const width = 480, height = 330;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d'), layer = document.createElement('canvas');
  paint(layer, r.G, r.G, i => {
    const q = r.map[i], a = q >= r.p.t ? 0.35 + 0.5 * (q - r.p.t) : 0;
    return [24 + a * 40, 26 + a * 90, 32 + a * 220];
  });
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(layer, 0, 0, width, height);
  for (const [x, y, label] of r.va) {
    ctx.fillStyle = label ? '#7fb0ff' : '#a5a8b2';
    ctx.beginPath();
    ctx.arc((x / 3.6 + 0.5) * width, (0.5 - y / 3.2) * height, label ? 3.4 : 2.6, 0, 7);
    ctx.fill();
  }
}

function drawLoss(canvas, r, base, plot) {
  const mx = Math.max(1, Math.min(2.5, Math.max(...r.lv.map(q => q[1]))));
  const end = Math.max(r.p.ep, base ? base.p.ep : 0);
  plot(canvas, {
    h: Math.max(230, canvas.clientWidth * 0.66), x: [0, end], y: [0, mx],
    xt: [0, end / 2 | 0, end], yt: [0, +(mx / 2).toFixed(1), +mx.toFixed(1)], xl: '에폭',
    s: [
      ...(base ? [{ p: base.lv, c: '--ink3', w: 1.6, n: '기준', at: 0.9 }] : []),
      { p: r.lt, c: '--acc', dash: [4, 4], w: 1.6 },
      { p: r.lv, c: '--acc', w: 2.4 }
    ]
  });
}

function code(p) {
  return `import torch
from torch import nn
from mi_lab.data import nuisance_candidates
from mi_lab.train import initialize, batches, probabilities

device = "cuda" if torch.cuda.is_available() else "cpu"
train, valid = nuisance_candidates(n_train=${p.n}, split="wafer")
train = torch.as_tensor(train, dtype=torch.float64, device=device)
valid = torch.as_tensor(valid, dtype=torch.float64, device=device)
model = nn.Sequential(nn.Linear(2, ${p.hid}), nn.Tanh(), nn.Linear(${p.hid}, 1))
model.to(device=device, dtype=torch.float64)
random = initialize(model, seed=7)
optim = torch.optim.${p.opt === 'adam' ? 'Adam' : 'SGD'}(model.parameters(), lr=${10 ** p.lr}, weight_decay=${p.wd})
order = list(range(len(train)))

for epoch in range(${p.ep}):
    for batch in batches(train, order, random, batch_size=${2 ** p.bs}):
        x, y = batch[:, :2], batch[:, 2]
        optim.zero_grad()
        loss = nn.functional.binary_cross_entropy_with_logits(model(x).squeeze(1), y)
        loss.backward()
        optim.step()

with torch.no_grad():
    pred = probabilities(model, valid[:, :2]) >= ${p.t}
    actual = valid[:, 2].bool()
    tp = (pred & actual).sum().item()
    print("합성 데이터 기준", device, "Capture", tp / actual.sum().item(),
          "검출 중 과검 비율", (pred & ~actual).sum().item() / max(1, pred.sum().item()))`;
}

export function register(api) {
  return {
    id: 'l_basics', version: 1, engine: ['browser', 'python'], level: '개념 실험', slow: true,
    why: '작은 신경망이 결함과 과검을 나누는 과정을 이 브라우저에서 실제로 학습합니다. 학습률과 배치 크기가 손실을 어떻게 바꾸는지 보세요.',
    goal: { t: '검증 손실 0.30 이하이고 Capture 90% 이상', ok: m => m.vl <= 0.30 && m.cap >= 0.9 },
    groups: [
      { t: '학습', c: [
        { k: 'opt', ko: '옵티마이저', seg: [['sgd', 'SGD'], ['adam', 'Adam']], d: 'sgd' },
        { k: 'lr', ko: '학습률', min: -4, max: 1.5, step: 0.1, u: '', d: -2.5, log: 1 },
        { k: 'bs', ko: '배치 크기', min: 3, max: 7, step: 1, u: '', d: 5, pow: 1 },
        { k: 'ep', ko: '에폭', min: 5, max: 120, step: 5, u: '회', d: 40 }
      ] },
      { t: '모델·데이터', c: [
        { k: 'hid', ko: '은닉 노드', min: 2, max: 32, step: 2, u: '개', d: 12 },
        { k: 'wd', ko: '가중치 감쇠', min: 0, max: 0.05, step: 0.005, u: '', d: 0 },
        { k: 'n', ko: '학습 결함 후보', min: 40, max: 600, step: 20, u: '개', d: 300 }
      ] },
      { t: '운영', c: [
        { k: 't', ko: '판정 임계값', min: 0.05, max: 0.95, step: 0.05, u: '', d: 0.5 }
      ] }
    ],
    presets: [
      ['너무 작은 학습률', {}], ['적당한 학습률', { lr: -0.2, ep: 60 }],
      ['너무 큰 학습률', { lr: 1.3, bs: 3 }], ['Adam', { opt: 'adam', lr: -1.8 }]
    ],
    async run(p, seed, signal) { return fit(p, seed, signal, api.progress); },
    mets: [
      ['vl', '검증 손실', '', v => v.toFixed(3), -1],
      ['cap', 'Capture', '%', v => (v * 100).toFixed(1), 1],
      ['nui', '검출 중 과검 비율', '%', v => (v * 100).toFixed(1), -1],
      ['gap', '검증−학습 손실', '', v => v.toFixed(3), -1]
    ],
    views: [
      { t: '모델이 나눈 영역', s: '파랑 결함 · 회색 과검', smooth: 1, d: (c, r) => drawMap(c, r, api.paint) },
      { t: '손실 곡선', s: '실선 검증 · 점선 학습', chart: 1, d: (c, r, b) => drawLoss(c, r, b, api.plot) }
    ],
    charts: [],
    code,
    limits: [
      '특징 2개로 만든 합성 데이터입니다. 실제 결함 영상의 성능을 뜻하지 않습니다.',
      '한 번의 시드 결과입니다. 학습 조건을 비교할 때는 시드를 바꿔 여러 번 확인하세요.',
      '임계값도 검증 데이터로 골랐으므로 최종 성능은 따로 떼어 둔 시험 데이터로 확인해야 합니다.'
    ]
  };
}
