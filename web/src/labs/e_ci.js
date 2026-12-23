// Sum the lower binomial tail in log space. The controls restrict k to 0…10.
function logTail(n, k, p) {
  if (n === k) return 0;
  const logQ = Math.log1p(-p);
  let term = n*logQ, sum = term;
  for (let i = 1; i <= k; i++) {
    term += Math.log((n-i+1)/i) + Math.log(p) - logQ;
    sum = Math.max(sum, term) + Math.log1p(Math.exp(-Math.abs(sum-term)));
  }
  return sum;
}

export function upper(n, k, confidence) {
  if (k === n) return 1;
  const alpha = Math.log1p(-confidence);
  if (!k) return -Math.expm1(alpha/n);
  let lo = 0, hi = 1;
  for (let i = 0; i < 56; i++) {
    const mid = (lo+hi)/2;
    if (logTail(n, k, mid) > alpha) lo = mid;
    else hi = mid;
  }
  return hi;
}

export function required(k, confidence, target) {
  const alpha = Math.log1p(-confidence);
  let lo = k, hi = k+1;
  while (logTail(hi, k, target) > alpha) hi *= 2;
  while (hi-lo > 1) {
    const mid = Math.floor((lo+hi)/2);
    if (logTail(mid, k, target) > alpha) lo = mid;
    else hi = mid;
  }
  return hi;
}

export function estimate(p) {
  const { n, misses, size, rho } = p, confidence = p.confidence/100;
  const rest = n % size;
  const pairs = (n-rest)*(size-1) + rest*(rest-1);
  const design = 1 + rho*pairs/n;
  const effective = n/design, need = required(misses, confidence, p.target/100);
  return { p, design, rest, m: { rate: misses/n, upper: upper(n, misses, confidence),
    need, effective, wafers: Math.ceil(n/size), deficit: Math.max(0, need-effective) } };
}

function sampleBars(c, { p, m, design, rest }) {
  const w = c.clientWidth || 340, ratio = window.devicePixelRatio || 1;
  c.width = w*ratio; c.height = 204*ratio; c.style.height = '204px';
  const ctx = c.getContext('2d'), css = getComputedStyle(document.documentElement);
  const color = k => css.getPropertyValue('--'+k).trim();
  ctx.scale(ratio,ratio);
  ctx.font = '13px "Noto Sans KR",sans-serif';
  ctx.textBaseline = 'middle';
  const cap = Math.max(p.n,m.need);
  const rows = [['실제 표본',p.n,'ink2'],['유효 표본 추정',m.effective,'acc'],['독립 표본 필요량',m.need,'warn']];
  rows.forEach(([title,n,key],i) => {
    const y = 12+i*46;
    ctx.fillStyle = color('ink');
    ctx.fillText(title,2,y);
    ctx.textAlign = 'right';
    ctx.fillText(n.toLocaleString('ko-KR',{ maximumFractionDigits: 1 })+'건',w-2,y);
    ctx.textAlign = 'left';
    ctx.fillStyle = color('fill'); ctx.fillRect(2,y+13,w-4,9);
    ctx.fillStyle = color(key); ctx.fillRect(2,y+13,(w-4)*n/cap,9);
  });
  ctx.fillStyle = color('ink2');
  ctx.fillText(`${m.wafers}장 · 마지막 장 ${rest || p.size}건 · 분산 ${design.toFixed(2)}배`,2,154,w-4);
  ctx.fillStyle = color('acc-t');
  ctx.fillText(!p.misses && p.confidence === 95
    ? `0건 · 95% 근사   3/n = ${(300/p.n).toFixed(5)}%`
    : '3/n 근사는 미검 0건·신뢰수준 95%에서만 비교',2,186,w-4);
}

export function register({ plot }) {
  return {
    id: 'e_ci', version: 1, level: '개념 실험', engine: ['browser'], slow: false,
    why: '한 웨이퍼에서 표본을 더 모으면 장수는 줄지만 같은 장의 결함끼리 닮을수록 정보가 줄어듭니다.',
    goal: { t: '미검 0건·95%·목표 0.1%·상관 0.1에서 4,200건과 850장 이내로 유효 표본 필요량 채우기',
      ok: (m,p) => !p.misses && p.confidence === 95 && p.target === .1 && p.rho === .1 &&
        p.n <= 4200 && m.wafers <= 850 && m.effective >= m.need },
    groups: [{ t: '독립 결함 시험', c: [
      { k: 'n', ko: '표본 수', min: 10, max: 6000, step: 1, u: '건', d: 300 },
      { k: 'misses', ko: '미검 수', min: 0, max: 10, step: 1, u: '건', d: 0 },
      { k: 'confidence', ko: '단측 신뢰수준', min: 90, max: 99, step: 1, u: '%', d: 95 },
      { k: 'target', ko: '목표 미검률', min: .01, max: 2, step: .01, u: '%', d: .1 }
    ] }, { t: '군집 표본 계획', c: [
      { k: 'size', ko: '웨이퍼당 결함 수', min: 1, max: 50, step: 1, u: '건/장', d: 10 },
      { k: 'rho', ko: '군집 내 상관', min: 0, max: 1, step: .01, d: .1 }
    ] }],
    presets: [['0 / 300',{}],['1 / 300',{ misses: 1 }],['독립 2,995건',{ n: 2995, size: 1 }],
      ['한 장에 10건',{ n: 4200 }],['장수와 정보량 균형',{ n: 4200, size: 5 }]],
    async run(p, seed, signal) { signal.throwIfAborted(); return estimate(p); },
    views: [{ t: '표본 수 비교', s: '군집 보정은 계획용 근사', chart: 1, d: sampleBars }],
    mets: [['upper','단측 상한 · 독립','%',v => (100*v).toFixed(5),-1],
      ['rate','관측 미검률','%',v => (100*v).toFixed(5),-1],
      ['need','필요 표본 · 독립','건',v => v,-1],
      ['effective','유효 표본 추정','건',v => v.toFixed(1),1],
      ['wafers','필요 웨이퍼','장',v => v,-1],
      ['deficit','유효 표본 부족분','건',v => v.toFixed(1),-1]],
    charts: [{ t: '독립 상한 (%)', s: '미검 수 고정 · 점은 현재값 · 파선은 목표', d(c,r,base) {
      const { n, target } = r.p;
      const start = Math.max(10,Math.floor(n/2)), end = Math.ceil(n*1.5);
      const curve = p => Array.from({ length: 51 }, (_,i) => {
        const x = Math.round(start + (end-start)*i/50);
        return [x,upper(x,p.misses,p.confidence/100)];
      });
      const line = curve(r.p), ref = base && curve(base.p);
      const top = Math.max(line[0][1],target/100,ref?.[0][1] ?? 0);
      plot(c, { x: [start,end], y: [0,top], xt: n < 20 ? [start,end] : [start,n,end],
        yt: [0,top/2,top], yf: v => +(100*v).toPrecision(2), xl: '독립 결함 표본 수 (건)',
        dot: [n,r.m.upper], s: [
          ...(ref ? [{ p: ref, c: '--ink3', dash: [2,3] }] : []),
          { p: [[start,target/100],[end,target/100]], c: '--warn', dash: [7,4] },
          { p: line, c: '--acc' }
        ] });
    } }],
    code: p => `from math import ceil
from scipy.stats import beta, binom

n, k = ${p.n}, ${p.misses}
confidence, target = ${p.confidence}/100, ${p.target}/100
size, rho = ${p.size}, ${p.rho}
upper = beta.ppf(confidence, k+1, n-k) if k < n else 1
lo, hi = k, k+1
while binom.cdf(k, hi, target) > 1-confidence:
    hi *= 2
while hi-lo > 1:
    mid = (lo+hi)//2
    if binom.cdf(k, mid, target) > 1-confidence:
        lo = mid
    else:
        hi = mid
r = n % size
pairs = (n-r)*(size-1) + r*(r-1)
eff = n/(1+rho*pairs/n)
print(f"합성 데이터 · 단측 상한 · 독립 {upper:.5%}, 관측 미검률 {k/n:.5%}")
if k == 0 and confidence == .95:
    print(f"3/n 근사 {3/n:.5%}")
print(f"필요 표본 · 독립 {hi}건, 유효 표본 추정 {eff:.1f}건")
print(f"필요 웨이퍼 {ceil(n/size)}장, 유효 표본 부족분 {max(0,hi-eff):.1f}건")`,
    limits: [
      '단측 Clopper–Pearson 상한은 미검 확률이 같은 독립 이항 시험용입니다. 필요 표본은 미검 수를 현재 값으로 고정한 최소 총수입니다.',
      '3/n은 미검 0건, 단측 95%, 큰 표본에서만 쓰는 근사입니다. 과제와 필요량은 반올림 전 값으로 계산합니다.',
      '장 사이 독립, 장 안의 모든 쌍에 같은 상관을 가정합니다. 유효 표본은 분산을 맞춘 계획값입니다. 군집 자료의 정확 신뢰상한을 보증하지 않습니다.'
    ]
  };
}
