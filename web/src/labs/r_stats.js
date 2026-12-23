export function sample(n, seed) {
  let state = seed >>> 0;
  const random = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 2**32;
  };
  return Array.from({ length: n }, () =>
    Math.sqrt(-2*Math.log(1-random())) * Math.cos(2*Math.PI*random()));
}

function median(a) {
  const sorted = a.toSorted((x,y) => x-y);
  return (sorted[Math.floor((a.length-1)/2)] + sorted[Math.floor(a.length/2)])/2;
}

export function summarize(values) {
  const mean = values.reduce((s,x) => s+x, 0)/values.length;
  const sd = Math.sqrt(values.reduce((s,x) => s+(x-mean)**2, 0)/(values.length-1));
  const center = median(values);
  const mad = median(values.map(x => Math.abs(x-center)));
  return { mean, sd, median: center, mad, scale: 1.4826*mad };
}

export function inspect(p, seed = 7) {
  const noise = sample(p.n, seed), count = p.n*p.rate/100;
  const shifted = d => noise.map((x,i) => 100 + x + (i<count ? d : 0));
  const values = shifted(p.shift), a = summarize(values);
  const m = {};
  for (const [key,c,s] of [['z', a.mean, a.sd], ['mad', a.median, a.scale]]) {
    const flagged = values.map(x => Math.abs(x-c) > p.k*s);
    m[key+'Miss'] = flagged.slice(0,count).filter(v => !v).length;
    m[key+'FP'] = flagged.slice(count).filter(Boolean).length;
  }
  // Follow the same die, including its noise, while shifting the entire contaminated group.
  const curve = Array.from({ length: 41 }, (_,i) => {
    const x = shifted(i/2), b = summarize(x);
    return [i/2, Math.abs(x[0]-b.mean)/b.sd, Math.abs(x[0]-b.median)/b.scale];
  });
  return { p, values, count, a, curve, m };
}

function bands(canvas, { values, count, a, p }) {
  const w = canvas.clientWidth || 340, ratio = window.devicePixelRatio || 1;
  canvas.width = w*ratio;
  canvas.height = 280*ratio;
  canvas.style.height = '280px';
  const ctx = canvas.getContext('2d'), css = getComputedStyle(document.documentElement);
  const color = key => css.getPropertyValue('--'+key).trim();
  ctx.scale(ratio,ratio);
  ctx.font = '13px "Noto Sans KR",sans-serif';
  ctx.textBaseline = 'middle';
  const lo = Math.floor(Math.min(...values, a.mean-p.k*a.sd, a.median-p.k*a.scale));
  const hi = Math.ceil(Math.max(...values, a.mean+p.k*a.sd, a.median+p.k*a.scale));
  const X = v => 20+(w-40)*(v-lo)/(hi-lo);
  function row(top, name, c, s, label) {
    ctx.fillStyle = color('ink');
    ctx.fillText(name+' '+c.toFixed(2)+'  ·  '+label+' '+s.toFixed(2)+' DN', 3, top+12, w-6);
    ctx.fillStyle = color('acc-soft');
    ctx.fillRect(X(c-p.k*s), top+29, X(c+p.k*s)-X(c-p.k*s), 78);
    ctx.fillStyle = color('acc-t');
    for (const v of [c-p.k*s,c,c+p.k*s]) ctx.fillRect(X(v), top+29, v===c ? 2 : 1, 78);
    values.forEach((v,i) => {
      const x = X(v), y = top+35+66*i/(p.n-1);
      ctx.fillStyle = color(i<count ? 'warn' : 'ink2');
      ctx.beginPath();
      if (i<count) ctx.rect(x-3,y-3,6,6);
      else ctx.arc(x,y,2.5,0,2*Math.PI);
      ctx.fill();
      if (Math.abs(v-c)>p.k*s) {
        ctx.strokeStyle = color('bad');
        ctx.beginPath();
        ctx.arc(x,y,5,0,2*Math.PI);
        ctx.stroke();
      }
    });
  }
  row(0, '평균', a.mean, a.sd, '표준편차');
  row(120, '중앙값', a.median, a.scale, 'MAD '+a.mad.toFixed(2)+'  ·  보정 MAD');
  ctx.fillStyle = color('ink2');
  ctx.textAlign = 'center';
  for (const v of [lo,(lo+hi)/2,hi]) ctx.fillText(v,X(v),245);
  ctx.fillText('밝기 (DN)  ·  오염 '+count+'/'+p.n+'개',w/2,268);
}

export function register({ plot }) {
  return {
    id: 'r_stats', version: 1, level: '개념 실험', engine: ['browser'], slow: false,
    why: '이상값도 자기 판정의 기준에 들어갑니다. 같은 다이에서 두 방법의 허용 폭을 비교하세요.',
    goal: { t: '오염 10%·+5 DN에서 MAD로 4개 이상 검출, 미검·과검 0개',
      ok: (m,p) => p.rate===10 && p.shift===5 && p.n>=40 && m.madMiss===0 && m.madFP===0 },
    groups: [{ t: '이웃 다이', c: [
      { k: 'n', ko: '표본 수', min: 10, max: 100, step: 10, d: 10, u: '개' },
      { k: 'rate', ko: '오염 비율', min: 0, max: 60, step: 10, d: 10, u: '%' },
      { k: 'shift', ko: '이상값 크기', min: 0, max: 20, step: .5, d: 5, u: 'DN' }
    ] }, { t: '양쪽 꼬리 판정', c: [
      { k: 'k', ko: '임계 배수', min: 1, max: 5, step: .1, d: 5, u: '배' }
    ] }],
    presets: [['다이 10개', {}], ['큰 결함도 가려짐', { shift: 20, k: 3 }],
      ['40개 비교', { n: 40, k: 3 }], ['절반 오염', { n: 40, k: 3, rate: 50, shift: 15 }]],
    async run(p, seed, signal) { signal.throwIfAborted(); return inspect(p, seed); },
    mets: [['zMiss','평균 기준 미검','개',v=>v,-1], ['madMiss','MAD 기준 미검','개',v=>v,-1],
      ['zFP','평균 기준 과검','개',v=>v,-1], ['madFP','MAD 기준 과검','개',v=>v,-1]],
    views: [{ t: '같은 다이의 허용 띠', s: '위부터 다이 순서 · ■ 오염 · ● 정상 · 테두리는 검출', chart: 1, d: bands }],
    charts: [{ t: '첫 다이의 절대 점수', s: '실선 MAD · 파선 평균 · 가로선 임계 배수', d(c,r,base) {
      const line = (data,j) => data.curve.map(row => [row[0],row[j]]);
      const top = Math.ceil(Math.max(r.p.k,...r.curve.flatMap(v=>v.slice(1)),
        ...(base ? base.curve.map(v=>v[2]) : [])))+1;
      plot(c, { x: [0,20], y: [0,top], xt: [0,5,10,15,20], yt: [0,top/2,top],
        xl: '이상값 크기 (DN)', dot: [r.p.shift, r.curve[r.p.shift*2][2]],
        s: [...(base ? [{ p: line(base,2), c: '--ink3', dash: [2,4], n: '기준 MAD' }] : []),
          { p: line(r,1), c: '--ink', dash: [6,4] }, { p: line(r,2), c: '--acc' },
          { p: [[0,r.p.k],[20,r.p.k]], c: '--bad', w: 1.5 }] });
    } }],
    code: p => `import numpy as np
from math import sqrt, log, cos, pi

n, rate, shift, k = ${p.n}, ${p.rate}, ${p.shift}, ${p.k}
state = 7
def uniform():
    global state
    state = (1664525*state + 1013904223) % 2**32
    return state/2**32

bad = np.arange(n) < n*rate//100
noise = [sqrt(-2*log(1-uniform()))*cos(2*pi*uniform()) for _ in range(n)]
x = 100 + np.array(noise) + shift*bad
center = np.median(x)
scale = 1.4826*np.median(np.abs(x-center))
print("합성 데이터 · 오염", bad.sum(), "개")
print(f"MAD {np.median(np.abs(x-center)):.2f} DN")
for name, c, s in [("평균", x.mean(), x.std(ddof=1)), ("MAD", center, scale)]:
    hit = np.abs(x-c) > k*s
    print(f"{name} 중심 {c:.2f} DN, 척도 {s:.2f} DN")
    print(name, "기준 미검", (bad & ~hit).sum(), "개")
    print(name, "기준 과검", (~bad & hit).sum(), "개")`,
    limits: [
      '합성 데이터입니다. 평균 100 DN, 표준편차 1 DN의 정규 잡음 표본을 고정하고 앞쪽 다이에 같은 양을 더합니다. 0 DN에서도 지정한 오염 표시는 유지합니다.',
      '자기 자신을 포함합니다. 표준편차의 분모는 n−1입니다. 두 방법 모두 중심에서 척도의 k배를 넘어야 검출합니다.',
      '보정 MAD는 1.4826 × MAD입니다. 정규 모집단에 맞춘 척도이며 작은 표본이나 오염된 집단에서 정상 σ를 보장하지 않습니다. 연속값만 사용합니다.',
      '가로축을 바꿔도 오염이 0%면 첫 다이는 정상입니다. 이 한 표본의 미검·과검 수로 양산 확률을 정할 수 없습니다.'
    ]
  };
}
