// The map is one draw. The metrics average over repeated inspections of this layout.
function stream(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function layout(dies, cluster, seed) {
  const random = stream(seed), cells = [];
  const radius = Math.ceil(Math.sqrt(dies));
  for (let y = -radius; y <= radius; y++) {
    for (let x = -radius; x <= radius; x++) {
      cells.push({ x, y, r2: x*x + y*y, order: random(), k: 0, hits: 0, fp: 0 });
    }
  }
  cells.sort((a, b) => a.r2 - b.r2 || a.order - b.order);
  cells.length = dies;
  const edge = cells[dies - 1].r2;
  const rank = c => (100 - cluster) * c.order + cluster * c.r2 / edge;
  return cells.sort((a, b) => rank(a) - rank(b));
}

export function wafer(p, seed = 7) {
  const { dies, defects, cluster, perDie, perWafer } = p;
  const cells = layout(dies, cluster, seed);
  const affected = Math.max(1, Math.round(Math.min(dies, defects) * (100 - cluster) / 100));
  const fp = perDie * dies + perWafer;
  const limit = Math.exp(-fp / dies);
  const detect = stream(seed ^ 0x51ca), noise = stream(seed ^ 0xbc41);
  for (let i = 0; i < defects; i++) {
    const cell = cells[i % affected];
    cell.k++;
    if (detect() < p.p) cell.hits++;
  }
  for (const cell of cells) {
    // Poisson count on one die, including its share of wafer-wide nuisance.
    for (let product = noise(); product > limit; product *= noise()) cell.fp++;
  }
  // Round-robin placement gives only k and k+1. Avoid accumulating rounding
  // error at the 90% goal when every die has one defect.
  const k = Math.floor(defects / affected), extra = defects % affected;
  const capture = n => n === 1 ? p.p : 1 - (1 - p.p) ** n;
  const die = capture(k) + extra / affected * (capture(k+1) - capture(k));
  return { p, cells, affected, m: {
    defect: p.p, die, wafer: capture(defects),
    fp, falseDie: -Math.expm1(-fp / dies), falseWafer: -Math.expm1(-fp),
    minutes: (defects * p.p + fp) * 5 / 60
  } };
}

function drawMap(canvas, { cells, affected, p }) {
  const w = canvas.clientWidth || 340, ratio = window.devicePixelRatio || 1;
  const side = Math.min(w, 350), stacked = w < 510;
  const h = side + (stacked ? 86 : 0);
  canvas.width = w * ratio;
  canvas.height = h * ratio;
  canvas.style.height = h + 'px';
  const ctx = canvas.getContext('2d'), css = getComputedStyle(document.documentElement);
  const color = key => css.getPropertyValue('--' + key).trim();
  ctx.scale(ratio, ratio);
  const cx = stacked ? w / 2 : (w - 170) / 2, cy = side / 2;
  const pitch = (side - 12) / (2 * Math.sqrt(Math.max(...cells.map(c => c.r2))) + 1.5);
  ctx.beginPath();
  ctx.arc(cx, cy, side / 2 - 2, 0, 2 * Math.PI);
  ctx.fillStyle = color('fill');
  ctx.fill();
  ctx.strokeStyle = color('line2');
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let hits = 0, found = 0, fp = 0;
  for (const c of cells) {
    const x = cx + c.x * pitch, y = cy + c.y * pitch;
    hits += c.hits;
    found += +(c.hits > 0);
    fp += c.fp;
    ctx.fillStyle = color(c.hits ? 'acc' : c.k ? 'bad' : 'die');
    ctx.fillRect(x - pitch/2 + 1, y - pitch/2 + 1, pitch - 2, pitch - 2);
    if (c.k) {
      ctx.font = '600 ' + Math.min(15, pitch * .55) + 'px Inter,sans-serif';
      ctx.fillStyle = color('acc-ink');
      ctx.fillText(c.k, x, y, pitch - 4);
    }
    if (c.fp) {
      ctx.fillStyle = color('warn');
      ctx.beginPath();
      ctx.arc(x + pitch * .33, y - pitch * .33, Math.min(4, pitch * .16), 0, 7);
      ctx.fill();
    }
  }
  ctx.textAlign = 'left';
  ctx.font = '13px "Noto Sans KR",sans-serif';
  const lines = [
    ['acc', '검출 다이 ' + found + '/' + affected + '개'],
    ['bad', '놓친 다이 ' + (affected - found) + '개'],
    ['warn', '과검 후보 ' + fp + '건'],
    ['ink', '검출 결함 ' + hits + '/' + p.defects + '개']
  ];
  lines.forEach(([key, text], i) => {
    const x = stacked ? 4 + (i % 2) * w / 2 : cx + side / 2 + 8;
    const y = stacked ? side + 22 + Math.floor(i / 2) * 32 : cy - 54 + 36 * i;
    ctx.fillStyle = color(key);
    ctx.fillRect(x, y - 4, 8, 8);
    ctx.fillStyle = color('ink');
    ctx.fillText(text, x + 14, y, (stacked ? w/2 : 158) - 20);
  });
}

const percent = v => (v * 100).toFixed(2);
export function register({ plot }) {
  return {
    id: 'q_problem', version: 1, engine: ['browser'], slow: false, level: '개념 실험',
    why: '한 다이에서 여러 결함을 찾아도 불량 다이는 한 개입니다. 판정 단위와 리뷰 비용을 함께 정하세요.',
    goal: { t: '100다이·결함 40개에서 결함 Capture ≥ 60%, 다이 Capture ≥ 90%, 평균 리뷰 ≤ 3분/장',
      ok: (m, p) => p.dies === 100 && p.defects === 40 && m.defect >= .6 && m.die >= .9 && m.minutes <= 3 },
    groups: [
      { t: '웨이퍼 한 장', c: [
        { k: 'dies', ko: '다이 수', min: 50, max: 250, step: 10, d: 100, u: '개' },
        { k: 'defects', ko: '결함 수', min: 1, max: 120, step: 1, d: 40, u: '개' },
        { k: 'cluster', ko: '몰림 정도', min: 0, max: 100, step: 5, d: 0, u: '%' }
      ] },
      { t: '검출과 과검', c: [
        { k: 'p', ko: '결함별 검출 확률', min: 0, max: 1, step: .01, d: .5 },
        { k: 'perDie', ko: '다이당 과검', min: 0, max: .5, step: .01, d: .1, u: '건/다이' },
        { k: 'perWafer', ko: '웨이퍼당 추가 과검', min: 0, max: 200, step: 1, d: 10, u: '건/장' }
      ] }
    ],
    presets: [['흩어진 결함', {}], ['한 다이에 집중', { cluster: 100 }],
      ['리뷰 3분', { cluster: 75, p: .6, perWafer: 2 }]],
    async run(p, seed, signal) { signal.throwIfAborted(); return wafer(p, seed); },
    views: [{ t: '웨이퍼 한 장의 판정', s: '숫자는 실제 결함 수 · 점은 과검이 있는 다이', chart: 1, d: drawMap }],
    mets: [
      ['defect', '결함 Capture', '%', percent, 1], ['die', '다이 Capture', '%', percent, 1],
      ['wafer', '웨이퍼 Capture', '%', percent, 1], ['fp', '평균 과검 후보', '건/장', v => v.toFixed(1), -1],
      ['falseDie', '정상 다이 과검률', '%', percent, -1], ['falseWafer', '정상 웨이퍼 과검률', '%', percent, -1],
      ['minutes', '평균 리뷰 시간', '분/장', v => v.toFixed(2), -1]
    ],
    charts: [{ t: '한 다이에 결함이 늘면', s: '반복 검사 기대값 · 점은 가장 많은 결함이 든 다이', d(c, r, base) {
      const k = Math.max(...r.cells.map(cell => cell.k)), end = Math.max(10, k);
      const curve = p => Array.from({ length: end }, (_, i) => [i+1, 1 - (1 - p) ** (i+1)]);
      const line = curve(r.p.p);
      plot(c, { x: [1, end], y: [0, 1], xt: [1, Math.ceil(end/2), end], yt: [0, .5, .9, 1],
        xl: '다이당 결함 수 (개)', yf: v => v*100 + '%', dot: line[k-1],
        s: [...(base ? [{ p: curve(base.p.p), c: '--ink3', dash: [4, 4] }] : []), { p: line, c: '--acc' }] });
    } }],
    code: p => `import numpy as np

N, K, p = ${p.dies}, ${p.defects}, ${p.p}
cluster = ${p.cluster}  # %
D = max(1, int(min(N, K) * (100 - cluster) / 100 + 0.5))
k = np.bincount(np.arange(K) % D)
f = N * ${p.perDie} + ${p.perWafer}
print("합성 데이터 · 반복 검사 기대값")
print(f"결함 Capture {p:.2%}")
print(f"다이 Capture {np.mean(1 - (1-p)**k):.2%}")
print(f"웨이퍼 Capture {1 - (1-p)**K:.2%}")
print(f"평균 과검 후보 {f:.1f} 건/장")
print(f"정상 다이 과검률 {-np.expm1(-f/N):.2%}")
print(f"정상 웨이퍼 과검률 {-np.expm1(-f):.2%}")
print(f"평균 리뷰 시간 {(K*p+f)*5/60:.2f} 분/장")`,
    limits: [
      '지도는 한 번의 합성 판정입니다. 지표는 같은 배치에서 독립 검출을 반복할 때의 기대값입니다. 100%로 반올림될 수 있습니다.',
      '결함은 선택된 다이에 고르게 나눕니다. 하나라도 실제 결함을 찾으면 그 다이와 웨이퍼를 검출한 것으로 셉니다.',
      '두 과검 원인은 독립 포아송 과정이며 모든 다이에 균일합니다. 정상 단위의 과검률은 결함이 없는 경우의 확률입니다.',
      '모든 후보를 건당 5초씩 순서대로 봅니다. 이동 시간과 중복 병합은 제외합니다. 검출 확률과 과검은 별도로 설정합니다.'
    ]
  };
}
