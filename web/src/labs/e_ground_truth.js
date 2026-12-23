const trials = 500;
const tp = 120, flagged = 150;

function allocation({ mode, budget, share }) {
  if (mode === 'random') return [{ name: '전체', N: 1000, misses: 40, n: budget }];
  const n = mode === 'only' ? 0 : budget;
  // Keep both strata represented and redistribute any excess at a census.
  const high = Math.min(200, Math.max(n - 800, Math.round(n * share / 100)));
  return [{ name: '고위험', N: 200, misses: 36, n: high },
    { name: '저위험', N: 800, misses: 4, n: n - high }];
}

export function review(p, seed = 7) {
  const groups = allocation(p);
  const truth = tp / (tp + 40);
  let state = seed >>> 0;
  function sample({ N, misses, n }) {
    if (n === N) return misses;
    let found = 0;
    for (let i = 0; i < n; i++) {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      if (state * (N-i) < (misses-found) * 4294967296) found++;
    }
    return found;
  }
  const estimates = [], bins = Array(41).fill(0);
  let sum = 0, square = 0;
  for (let i = 0; i < trials; i++) {
    let total = 0;
    for (const group of groups) {
      if (group.n) total += sample(group) * group.N / group.n;
    }
    const rate = tp / (tp + total);
    estimates.push(rate);
    bins[Math.floor(rate * 40)]++;
    sum += rate;
    square += (rate - truth) ** 2;
  }
  const reviews = flagged + groups.reduce((s, g) => s + g.n, 0);
  const mean = sum / trials;
  return { p, groups, estimates, bins, mean, m: {
    bias: Math.abs(mean - truth), truth, rmse: Math.sqrt(square / trials), reviews
  } };
}

function frame(canvas, height) {
  const w = canvas.clientWidth || 340, ratio = window.devicePixelRatio || 1;
  canvas.width = w * ratio;
  canvas.height = height * ratio;
  canvas.style.height = height + 'px';
  const ctx = canvas.getContext('2d'), css = getComputedStyle(document.documentElement);
  ctx.scale(ratio, ratio);
  ctx.font = '13px "Noto Sans KR",sans-serif';
  ctx.textBaseline = 'middle';
  return { ctx, w, color: name => css.getPropertyValue('--' + name).trim() };
}

function samplePlan(c, r) {
  const { ctx, w, color } = frame(c, 64 * (r.groups.length + 1));
  const rows = [{ name: '검출', n: flagged, N: flagged, misses: tp }, ...r.groups];
  rows.forEach(({ name, N, misses, n }, i) => {
    const y = i * 64;
    ctx.fillStyle = color('ink');
    ctx.textAlign = 'left';
    ctx.fillText(name + '   ' + n + ' / ' + N + '곳', 2, y + 12);
    ctx.textAlign = 'right';
    ctx.fillText(n ? '가중치 ' + (N/n).toFixed(2) + '배' : '리뷰 제외', w-2, y+12);
    ctx.fillStyle = color('fill');
    ctx.fillRect(2, y+26, w-4, 9);
    ctx.fillStyle = color(i ? 'acc' : 'ok');
    ctx.fillRect(2, y+26, (w-4)*n/N, 9);
    ctx.fillStyle = color('ink3');
    ctx.fillText('모집단 결함 ' + misses + '개', w-2, y+49);
  });
}

function histogram(c, r, base) {
  const { ctx, w, color } = frame(c, 238);
  const left = 35, step = (w-left-16)/41;
  const peak = Math.max(...r.bins, ...(base ? base.bins : []));
  const top = Math.ceil(peak / 10) * 10;
  const y = n => 201 - 155*n/top;
  const x = rate => left + rate * 40 * step;
  ctx.textAlign = 'right';
  for (const tick of [0, top/2, top]) {
    ctx.fillStyle = color('ink3');
    ctx.fillText(tick, left-6, y(tick));
    ctx.fillStyle = color('line');
    ctx.fillRect(left, y(tick), 41*step, 1);
  }
  ctx.textAlign = 'center';
  for (const i of [0, 10, 20, 30, 40]) {
    ctx.fillStyle = color('ink2');
    ctx.fillText(i*2.5 + '%', x(i/40), 220);
  }
  r.bins.forEach((n, i) => {
    ctx.fillStyle = color('acc');
    ctx.fillRect(left + step*i, y(n), step-1, 201-y(n));
    if (base && base.bins[i]) {
      ctx.strokeStyle = color('ink3');
      ctx.strokeRect(left + step*i, y(base.bins[i]), step-1, 201-y(base.bins[i]));
    }
  });
  for (const [value, key, dash] of [[r.mean, 'acc-t', []], [r.m.truth, 'warn', [4, 3]]]) {
    ctx.strokeStyle = color(key);
    ctx.lineWidth = 2;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(x(value), 29);
    ctx.lineTo(x(value), 201);
    ctx.stroke();
  }
  ctx.textAlign = 'left';
  ctx.fillStyle = color('acc-t');
  ctx.fillText('추정 Capture 평균 ' + (100*r.mean).toFixed(2) + '%', 2, 13);
  ctx.fillStyle = color('warn');
  ctx.textAlign = 'right';
  ctx.fillText('점선 · 참값 75%', w-2, 13);
}

export function register() {
  return {
    id: 'e_ground_truth', version: 1, level: '개념 실험', engine: ['browser'], slow: false,
    why: '검출 목록 밖에도 결함이 있습니다. 같은 리뷰 예산을 어디에 쓰면 추정이 덜 흔들릴까요?',
    goal: { t: '회당 리뷰 310곳 이하에서 Capture의 평균제곱근오차(RMSE) 4.5%p 이하',
      ok: m => m.reviews <= 310 && m.rmse <= .045 },
    groups: [{ t: '정답 수집', c: [
      { k: 'mode', ko: '리뷰 방식', seg: [['only', '검출만'], ['random', '무작위'], ['strata', '층화']], d: 'strata' },
      { k: 'budget', ko: '미검출 표본 수', min: 20, max: 1000, step: 20, d: 60, u: '곳' },
      { k: 'share', ko: '고위험 배분 · 층화만', min: 10, max: 90, step: 5, d: 20, u: '%' }
    ] }],
    presets: [['면적 비례', {}], ['검출 목록만', { mode: 'only' }], ['무작위 160곳', { mode: 'random', budget: 160 }],
      ['층화 160곳', { budget: 160, share: 60 }], ['전수 확인', { budget: 1000 }]],
    async run(p, seed, signal) { signal.throwIfAborted(); return review(p, seed); },
    views: [{ t: '한 번에 리뷰하는 곳', s: '막대는 각 집단에서 뽑은 비율', chart: 1, d: samplePlan }],
    charts: [{ t: '추정 Capture 분포 · 500회', s: '세로는 횟수(회) · 폭 2.5%p · 100% 별도 · 윤곽은 기준', d: histogram }],
    mets: [['bias', '평균과 참값의 차이', '%p', x => (x*100).toFixed(2), -1],
      ['truth', '참 Capture', '%', x => (x*100).toFixed(2), 1],
      ['rmse', 'RMSE', '%p', x => (x*100).toFixed(2), -1],
      ['reviews', '리뷰 수', '곳/회', x => x, -1]],
    code: p => `import numpy as np

mode, n, share = "${p.mode}", ${p.budget}, ${p.share}
high = min(200, max(n-800, n*share//100))
groups = {"only": [], "random": [(1000, 40, n)],
          "strata": [(200, 36, high), (800, 4, n-high)]}[mode]
state = 7

def draw(N, defects, size):
    global state
    if size == N:
        return defects
    hits = 0
    for i in range(size):
        state = (1664525*state + 1013904223) % 2**32
        hits += state*(N-i) < (defects-hits)*2**32
    return hits

rates = []
for _ in range(500):
    missed = sum(draw(N, d, k)*N/k for N, d, k in groups)
    rates.append(120/(120+missed))
truth = 120/(120+40)
rmse = np.sqrt(np.mean((np.array(rates)-truth)**2))
print(f"합성 데이터 · 추정 Capture 평균 {np.mean(rates):.2%}")
print(f"평균과 참값의 차이 {100*abs(np.mean(rates)-truth):.2f} %p")
print(f"참 Capture {truth:.2%}, RMSE {100*rmse:.2f} %p")
print(f"리뷰 수 {150+sum(g[2] for g in groups)} 곳/회")`,
    limits: [
      '검출 150곳을 모두 봅니다. 검출만 고르면 미검출 표본을 뽑지 않고 미검을 0으로 간주합니다. 이때 100%는 성능의 근거가 아닙니다.',
      '한 곳에 결함은 최대 한 개이며 리뷰에 오류가 없다고 봅니다. 미검출 집단 안에서 비복원 무작위로 뽑습니다. 층별 수를 넘으면 남은 예산을 다른 층에 씁니다.',
      '역확률 가중으로 미검 총수를 평균적으로 맞춰도 비율에는 편향이 남습니다. 고정 시드 500회 결과이며 참값은 합성 데이터에서만 압니다.',
      '평균과 참값의 차이는 절댓값입니다. 평균이 같아도 분포의 폭은 다를 수 있습니다. RMSE와 리뷰 수를 함께 보세요.'
    ]
  };
}
