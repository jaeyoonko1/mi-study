const labels = [
  ['normal', '정상'], ['particle', '입자'], ['scratch', '긁힘'],
  ['bridge', '연결'], ['open', '단선'], ['void', '공극']
];
const tiles = ['A', 'B', 'C', 'D', 'E', 'F'];
const reference = [3, 1, 0, 5, 4, 2];

export function agreement(matrix) {
  const sum = row => row.reduce((a, b) => a + b, 0);
  const rows = matrix.map(sum);
  const cols = rows.map((_, j) => sum(matrix.map(row => row[j])));
  const n = sum(rows), same = sum(matrix.map((row, i) => row[i]));
  const products = sum(rows.map((v, i) => v * cols[i]));
  // The reference always contains all six classes, so products < n².
  return { observed: same / n, chance: products / (n*n),
    kappa: (same*n - products) / (n*n - products) };
}

export function classify(p) {
  const matrix = labels.map(() => labels.map(() => 0));
  const answers = tiles.map(key => labels.findIndex(([value]) => p[key] === value));
  reference.forEach((row, i) => matrix[row][answers[i]]++);
  // Historical pairs stay fixed when the six live answers change.
  if (p.pool === 'normal') {
    matrix.forEach((row, i) => { row[0] += i ? 1 : 89; });
  } else if (p.pool === 'even') {
    matrix.forEach((row, i) => { row[i] += 9; });
    matrix[3][3]--;
    matrix[3][4]++;
  }
  return { p, matrix, answers, m: agreement(matrix) };
}

// Synthetic top views in pixel coordinates. Metal is bright and gaps are dark.
export function intensity(kind, x, y) {
  const track = Math.min(...[15, 48, 81].map(cx => Math.abs(x - cx)));
  let value = track <= 9 ? 178 : 44;
  if (track === 9) value = 219;
  if (kind === 'bridge' && x >= 20 && x <= 43 && Math.abs(y - 32) <= 5) value = 181;
  if (kind === 'open' && Math.abs(x - 48) <= 9 && Math.abs(y - 31) <= 6) value = 44;
  if (kind === 'void' && Math.hypot(x - 48, y - 30) < 6) value = 36;
  if (kind === 'particle') {
    const radius = Math.hypot(x - 32, y - 29);
    if (radius < 7) value = 248 - radius * 6;
    else if (radius < 9) value = 20;
  }
  if (kind === 'scratch' && x > 6 && x < 89) {
    const d = y - .53 * x - 7;
    if (Math.abs(d) < 1.8) value = 15;
    else if (d >= 1.8 && d < 3.2) value = 227;
  }
  return value;
}

function surface(canvas, height) {
  const width = canvas.clientWidth || 340, ratio = window.devicePixelRatio || 1;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  canvas.style.height = height + 'px';
  const ctx = canvas.getContext('2d'), css = getComputedStyle(document.documentElement);
  ctx.scale(ratio, ratio);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '13px "Noto Sans KR",sans-serif';
  return { ctx, width, color: name => css.getPropertyValue('--' + name).trim() };
}

function gallery(canvas, r, paint, gray) {
  const w = canvas.clientWidth || 340;
  const tw = Math.min((w - 16) / 3, 208), th = tw * 64 / 96;
  const { ctx, color } = surface(canvas, 2 * (th + 36));
  const tile = document.createElement('canvas');
  tiles.forEach((name, i) => {
    const x = w/2 + (i%3 - 1) * (tw + 8) - tw/2, y = Math.floor(i/3) * (th + 36);
    const kind = labels[reference[i]][0];
    paint(tile, 96, 64, j => {
      const grain = (Math.imul(j + 7001 * i, 2654435761) >>> 28) - 8;
      return gray(intensity(kind, j%96, Math.floor(j/96)) + grain);
    });
    ctx.drawImage(tile, x, y, tw, th);
    ctx.fillStyle = color('ink');
    ctx.fillText(name + '  ·  ' + labels[r.answers[i]][1], x + tw/2, y + th + 15);
  });
}

function confusion(canvas, r) {
  const size = Math.min(46, ((canvas.clientWidth || 340) - 46) / 6);
  const { ctx, width, color } = surface(canvas, 32 + size * 6);
  const left = (width - size*6 + 42) / 2;
  const max = Math.max(...r.matrix.flat());
  labels.forEach(([, text], i) => {
    ctx.fillStyle = color('ink2');
    ctx.fillText(text, left + (i+.5)*size, 13, size-1);
    ctx.fillText(text, left - 23, 30 + (i+.5)*size);
    r.matrix[i].forEach((count, j) => {
      const x = left + j*size, y = 30 + i*size;
      ctx.fillStyle = color('fill');
      ctx.fillRect(x, y, size-2, size-2);
      if (count) {
        ctx.globalAlpha = .12 + .2 * Math.sqrt(count/max);
        ctx.fillStyle = color(i === j ? 'acc' : 'bad');
        ctx.fillRect(x, y, size-2, size-2);
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = color(count ? 'ink' : 'ink3');
      ctx.fillText(count, x + size/2 - 1, y + size/2 - 1);
    });
  });
}

export function register({ paint, gray }) {
  const percent = x => (100*x).toFixed(1);
  return {
    id: 'q_taxonomy', version: 1, level: '개념 실험', engine: ['browser'], slow: false,
    why: '배선이 이어졌는지 끊겼는지 먼저 보세요. 두 사람이 같은 말을 써도 경계를 다르게 그을 수 있습니다.',
    goal: { t: '직접 6장으로 정상과 다섯 결함을 구별해 카파 1 만들기',
      ok: (m, p) => p.pool === 'direct' && m.kappa === 1 },
    groups: [
      { t: '비교할 표본', c: [{ k: 'pool', ko: '직접 판정 포함', d: 'direct',
        seg: [['direct', '직접 6장'], ['even', '균등 60장'], ['normal', '정상 90%']] }] },
      { t: '내 라벨 · A부터 F까지', c: tiles.map(k => ({ k, ko: '표본 ' + k, seg: labels, d: 'normal' })) }
    ],
    presets: [['처음부터', {}], ['균등 · 일치 90%', { pool: 'even' }], ['정상 90% · 일치 90%', { pool: 'normal' }],
      ['기준과 대조', Object.fromEntries(tiles.map((t, i) => [t, labels[reference[i]][0]]))]],
    async run(p, seed, signal) { signal.throwIfAborted(); return classify(p); },
    views: [{ t: '합성 배선 영상', s: '각 96 × 64 px · 아래 글자는 내 라벨', chart: 1,
      d(c, r) { gallery(c, r, paint, gray); } }],
    charts: [{ t: '두 라벨러의 혼동 행렬', s: '행은 기준 A · 열은 나 B · 단위는 장', d: confusion }],
    mets: [['observed', '일치율', '%', percent, 1], ['chance', '우연 일치율', '%', percent, -1],
      ['kappa', 'Cohen 카파', '', v => v.toFixed(3), 1]],
    code: p => `import numpy as np

# 정상, 입자, 긁힘, 연결, 단선, 공극 순서
a = np.array([${reference.join(', ')}])
b = np.array([${classify(p).answers.join(', ')}])
pool = "${p.pool}"
m = np.zeros((6, 6), dtype=int)
np.add.at(m, (a, b), 1)
if pool == "normal":
    m[:, 0] += [89, 1, 1, 1, 1, 1]
elif pool == "even":
    m += 9 * np.eye(6, dtype=int)
    m[3, 3] -= 1
    m[3, 4] += 1
n = m.sum()
po = np.trace(m) / n
pe = (m.sum(axis=0) @ m.sum(axis=1)) / n**2
print("합성 데이터 · 행은 기준, 열은 내 라벨 (장)")
print(m)
print(f"일치율 {po:.1%}, 우연 일치율 {pe:.1%}")
print(f"Cohen 카파 {(po-pe)/(1-pe):.3f}")`,
    limits: [
      '입자는 파티클, 긁힘은 스크래치, 연결은 브리지, 단선은 오픈, 공극은 보이드입니다. 한 장에 한 종류만 넣었습니다.',
      '균등은 기존 54장, 정상 90%는 기존 94장을 더합니다. 기존 판정은 고정되고 화면의 여섯 답만 바뀝니다.',
      '카파는 두 사람이 각자의 라벨 비율대로 독립 선택할 때의 일치를 뺍니다. 우연 일치율이 100%이면 정의할 수 없습니다.',
      '기준은 합성 도형의 이름입니다. 실제 공정 원인이나 전기적 단락을 이 그림으로 확정할 수 없습니다.'
    ]
  };
}
