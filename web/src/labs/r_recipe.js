// Φ(x) − 1/2 = φ(x) Σ x^(2j+1)/(2j+1)!!. Here |x| ≤ 4.
// The terms have the same sign. After j=64 the remaining ratio is < 16/131.
export function cdf(x) {
  let term = x, sum = x;
  for (let j=1; j<=64; j++) {
    term *= x*x/(2*j+1);
    sum += term;
  }
  return .5 + Math.exp(-x*x/2)*sum/Math.sqrt(2*Math.PI);
}

export function below(t, defect, rule) {
  const a = t-(defect ? 3 : 0), b = t-(defect ? 2 : 0);
  return rule === 'OR' ? cdf(a)*cdf(b) : 1-cdf(-a)*cdf(-b);
}

export function route(p) {
  function split(defect, n) {
    const low = below(p.low, defect, p.rule), high = below(p.high, defect, p.rule);
    return { pass: n*low, gray: n*(high-low), reject: n*(1-high) };
  }
  const bad = split(true, 100*p.rate), good = split(false, 10000-100*p.rate);
  const gray = bad.gray+good.gray, review = Math.min(gray,p.budget);
  // Long-run rates per 10,000 sites. The same review fraction applies to both classes.
  const fraction = gray ? review/gray : 0;
  for (const row of [bad,good]) {
    row.review = row.gray*fraction;
    row.reject += row.gray*(1-fraction);
  }
  const fn = bad.pass, fp = good.reject;
  return { p, gray, bad, good, tp: bad.review+bad.reject, tn: good.pass+good.review,
    m: { fn, fp, pass: bad.pass+good.pass, review, reject: bad.reject+good.reject,
      overflow: gray-review, minutes: review*2/60, cost: 100*fn+10*fp+review } };
}

function frame(canvas, height) {
  const w = canvas.clientWidth || 340, ratio = window.devicePixelRatio || 1;
  canvas.width = w*ratio;
  canvas.height = height*ratio;
  canvas.style.height = height+'px';
  const ctx = canvas.getContext('2d'), css = getComputedStyle(document.documentElement);
  ctx.scale(ratio,ratio);
  ctx.font = '13px "Noto Sans KR",sans-serif';
  ctx.textBaseline = 'middle';
  return { ctx, w, color: key => css.getPropertyValue('--'+key).trim() };
}

function regions(canvas, { p }) {
  const { ctx, w, color } = frame(canvas, 305);
  const left = Math.max(30,(w-360)/2), width = w-2*left;
  const X = v => left+(v+1)*width/6, Y = v => 238-(v+1)*34;
  ctx.fillStyle = color('ink');
  ctx.fillText('면적 점수',left,13);
  ctx.textAlign = 'right';
  ctx.fillText(p.rule+'  ·  '+p.low+' / '+p.high,w-left,13);
  const or = p.rule==='OR';
  ctx.globalAlpha = .20;
  ctx.fillStyle = color(or ? 'bad' : 'ok');
  ctx.fillRect(left,34,width,204);
  // Replace nested squares, so each zone has the same opacity in both themes.
  for (const [t,key] of or ? [[p.high,'warn'],[p.low,'ok']] : [[p.low,'warn'],[p.high,'bad']]) {
    const x = or ? left : X(t), y = or ? Y(t) : 34;
    const dx = or ? X(t)-left : X(5)-x, dy = or ? 238-y : Y(t)-34;
    ctx.clearRect(x,y,dx,dy);
    ctx.fillStyle = color(key);
    ctx.fillRect(x,y,dx,dy);
  }
  ctx.globalAlpha = 1;
  for (const t of [p.low,p.high]) {
    ctx.strokeStyle = color('ink2');
    ctx.beginPath();
    ctx.moveTo(X(or ? -1 : 5),Y(t));
    ctx.lineTo(X(t),Y(t));
    ctx.lineTo(X(t),Y(or ? -1 : 5));
    ctx.stroke();
  }
  for (let tick=-1; tick<=5; tick++) {
    ctx.fillStyle = color('ink2');
    ctx.textAlign = 'right';
    ctx.fillText(tick,left-7,Y(tick));
    ctx.textAlign = 'center';
    ctx.fillText(tick,X(tick),252);
  }
  ctx.fillStyle = color('ink');
  ctx.fillText('대비 점수',w/2,272);
  for (const [a,b,label] of [[0,0,'정상'],[3,2,'결함']]) {
    ctx.beginPath();
    ctx.arc(X(a),Y(b),4,0,2*Math.PI);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillText(label,X(a)+8,Y(b)-10);
  }
  for (const [i,key,label] of [[0,'ok','합격'],[1,'warn','리뷰 후보'],[2,'bad','불합격']]) {
    const x = w*(i+.5)/3;
    ctx.fillStyle = color(key);
    ctx.fillRect(x-34,290,9,9);
    ctx.fillStyle = color('ink');
    ctx.fillText(label,x-20,295);
  }
}

function counts(canvas, r) {
  const { ctx,w,color } = frame(canvas, 164);
  const rows = [['자동 합격','pass'],['리뷰','review'],['자동 불합격','reject']];
  for (const [i,title] of ['경로','정상','결함'].entries()) {
    ctx.textAlign = i ? 'right' : 'left';
    ctx.fillStyle = color('ink2');
    ctx.fillText(title,[3,w*.65,w-3][i],12);
  }
  rows.forEach(([title,key],i) => {
    const y = 44+32*i;
    ctx.fillStyle = color('line');
    ctx.fillRect(2,y-16,w-4,1);
    ctx.textAlign = 'left';
    ctx.fillStyle = color('ink');
    ctx.fillText(title,3,y);
    ctx.textAlign = 'right';
    ctx.fillStyle = color(i===2 ? 'bad' : 'ink');
    ctx.fillText(r.good[key].toFixed(2),w*.65,y);
    ctx.fillStyle = color(i===0 ? 'bad' : 'ink');
    ctx.fillText(r.bad[key].toFixed(2),w-3,y);
  });
  ctx.textAlign = 'left';
  ctx.fillStyle = color('warn');
  ctx.fillText('후보 '+r.gray.toFixed(2)+'건 중 '+r.m.overflow.toFixed(2)+'건 초과',3,146,w-6);
}

const fmt = v => v.toFixed(2);
export function register() {
  return {
    id: 'r_recipe', version: 1, level: '개념 실험', engine: ['browser'], slow: false,
    why: '리뷰 대상을 늘리면 예산이 먼저 찰 수 있습니다. 만 건당 미검과 과검을 함께 낮춰 보세요.',
    goal: { t: '결함률 1% · 예산 ≤500건 · 미검 ≤8건 · 과검 ≤5건',
      ok: (m,p) => p.rate===1 && p.budget<=500 && m.fn<=8 && m.fp<=5 },
    groups: [{ t: '두 특징의 판정', c: [
      { k: 'rule', ko: '결합 조건', seg: [['AND','AND'],['OR','OR']], d: 'AND' },
      { k: 'low', ko: '낮은 임계값', min: 0, max: 2.5, step: .1, d: 1, u: '점' },
      { k: 'high', ko: '높은 임계값', min: 2.5, max: 4, step: .1, d: 3, u: '점' }
    ] }, { t: '검사 1만 건당', c: [
      { k: 'budget', ko: '리뷰 예산', min: 0, max: 1000, step: 50, d: 200, u: '건' },
      { k: 'rate', ko: '결함률', min: 0, max: 10, step: .1, d: 1, u: '%' }
    ] }],
    presets: [['두 특징 모두', {}], ['리뷰 없음', { low: 2.5, high: 2.5 }],
      ['예산 부족', { rule: 'OR', low: 2, high: 3.5, budget: 150 }],
      ['두 경계 조정', { rule: 'OR', low: 2, high: 3.5, budget: 500 }]],
    async run(p, seed, signal) { signal.throwIfAborted(); return route(p); },
    mets: [['fn','미검','건',fmt,-1], ['fp','과검','건',fmt,-1], ['pass','자동 합격','건',fmt,1],
      ['review','리뷰','건',fmt,-1], ['reject','자동 불합격','건',fmt,-1],
      ['overflow','예산 초과 후보','건',fmt,-1], ['minutes','리뷰 시간','분',fmt,-1], ['cost','총비용','점',fmt,-1]],
    views: [{ t: '예산 적용 전 판정 영역', s: '축 단위는 점 · 두 점은 집단별 평균', chart: 1, d: regions }],
    charts: [{ t: '예산 적용 후 · 1만 건당', s: '장기 평균(건) · 미검과 과검을 강조', d: counts }],
    code: p => `from math import erfc, sqrt

rule, low, high = "${p.rule}", ${p.low}, ${p.high}
budget, rate = ${p.budget}, ${p.rate}
def phi(x):
    return erfc(-x/sqrt(2))/2

def split(n, a, b):
    def below(t):
        if rule == "OR":
            return phi(t-a)*phi(t-b)
        return 1-phi(a-t)*phi(b-t)
    lo, hi = below(low), below(high)
    return n*lo, n*(hi-lo), n*(1-hi)

fn, dg, dn = split(100*rate, 3, 2)
ok, ng, nn = split(10000-100*rate, 0, 0)
gray = dg+ng
review = min(budget, gray)
extra = gray-review
fp = nn + (ng*extra/gray if gray else 0)
print("합성 데이터 · 1만 건당 장기 평균")
print(f"자동 합격 {ok+fn:.2f}건, 리뷰 {review:.2f}건, 자동 불합격 {dn+nn+extra:.2f}건")
print(f"미검 {fn:.2f}건, 과검 {fp:.2f}건, 예산 초과 후보 {extra:.2f}건")
print(f"리뷰 시간 {review*2/60:.2f}분, 총비용 {100*fn+10*fp+review:.2f}점")`,
    limits: [
      '합성 데이터입니다. 각 집단 안에서 대비와 면적 점수는 독립 정규분포입니다. 평균은 정상 (0, 0)점, 결함 (3, 2)점이고 각 표준편차는 1점입니다.',
      '장기 평균 유입량을 1만 건당으로 환산합니다. 한 묶음의 정수 건수나 순간 대기열을 예측하지 않습니다. 그림 밖의 꼬리도 계산합니다.',
      '낮은 임계값 이상, 높은 임계값 미만이 리뷰 후보입니다. 예산만큼 무작위로 뽑고 초과분은 자동 불합격으로 보냅니다. 리뷰는 정확하다고 둡니다.',
      '리뷰 1건에 2초와 비용 1점, 미검 100점, 과검 10점을 가정합니다. 표시값은 소수 둘째 자리로 반올림하며 판정은 반올림 전 값으로 합니다.'
    ]
  };
}
