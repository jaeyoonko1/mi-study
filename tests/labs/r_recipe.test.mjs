import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, checkLab } from '../../web/src/contract.js';
import { register, cdf, below, route } from '../../web/src/labs/r_recipe.js';

const lab = register({});
const run = patch => route({ ...defaults(lab), ...patch });
const pass = patch => { const r = run(patch); return lab.goal.ok(r.m, r.p); };
const solution = { rule: 'OR', low: 2, high: 3.5, budget: 500 };

// Python math.erfc(-i/10/sqrt(2))/2, i = 0…40. 모든 임계값과 두 집단의 중심 차이를 포함한다.
const phi = [
  .5, .539827837277029, .579259709439103, .6179114221889526, .6554217416103242,
  .691462461274013, .7257468822499265, .758036347776927, .7881446014166033, .8159398746532405,
  .8413447460685428, .8643339390536173, .8849303297782917, .9031995154143897, .9192433407662288,
  .9331927987311419, .9452007083004421, .955434537241457, .9640696808870742, .9712834401839981,
  .9772498680518209, .9821355794371835, .9860965524865014, .9892758899783242, .9918024640754038,
  .9937903346742238, .9953388119762813, .9965330261969594, .9974448696695721, .998134186699616,
  .9986501019683699, .9990323967867816, .9993128620620841, .9995165758576162, .9996630707343231,
  .9997673709209645, .9998408914098424, .9998922002665226, .9999276519560749, .9999519036559824,
  .9999683287581669
];
const F = i => i < 0 ? 1-phi[-i] : phi[i];
// 두 누적확률의 곱·차와 합산의 부동소수점 오차. 건수는 1만 배 환산한다.
const close = (a,b,scale=1) => assert.ok(Math.abs(a-b) <= 16*Number.EPSILON*scale, a+' vs '+b);

test('정규 누적확률 전 구간과 두 특징의 AND·OR 결합을 해석해로 검산한다', () => {
  for (let i=-40; i<=40; i++) close(cdf(i/10), F(i));
  for (let i=0; i<=40; i++) for (const defect of [true,false]) {
    const a = F(i-(defect ? 30 : 0)), b = F(i-(defect ? 20 : 0));
    close(below(i/10, defect, 'AND'), a+b-a*b);
    close(below(i/10, defect, 'OR'), a*b);
  }
});

test('임계값이 같으면 리뷰가 없고 예산 0이면 그레이존 전체가 자동 불합격이다', () => {
  for (const rule of ['OR','AND']) {
    const one = run({ rule, low: 2.5, high: 2.5 });
    assert.deepEqual([one.m.review, one.m.minutes, one.m.overflow], [0,0,0]);
    const zero = run({ rule, low: 2.5, high: 4, budget: 0 });
    assert.equal(zero.m.review, 0);
    assert.equal(zero.m.overflow, zero.gray);
    close(zero.m.fp, one.m.fp, 10000);
    close(zero.m.fn, one.m.fn, 10000);
  }
});

test('정상·결함별 라우팅, 최종 혼동 행렬과 비용은 프리셋과 전체 경계에서 보존된다', async () => {
  await checkLab(lab, 'r_recipe.js');
  const corners = [];
  for (const rule of ['AND','OR']) for (const low of [0,2.5]) for (const high of [2.5,4])
    for (const rate of [0,10]) for (const budget of [0,1000]) corners.push({rule,low,high,rate,budget});
  for (const patch of [{}, ...lab.presets.map(x => x[1]), ...corners]) {
    const { p, m, tp, tn, gray } = run(patch);
    // 독립 정규표에서 경계 아래의 확률을 구해 실제 라우팅까지 따로 계산한다.
    function probability(t, defect) {
      const a = F(t*10-(defect ? 30 : 0)), b = F(t*10-(defect ? 20 : 0));
      return p.rule === 'AND' ? a+b-a*b : a*b;
    }
    const normal = 10000-100*p.rate, bad = 100*p.rate;
    const goodPass = normal*probability(p.low,false);
    const missed = bad*probability(p.low,true);
    const normalGray = normal*probability(p.high,false)-goodPass;
    const totalGray = normalGray+bad*probability(p.high,true)-missed;
    const share = totalGray > p.budget ? p.budget/totalGray : 1;
    close(m.pass, goodPass+missed, 10000);
    close(m.fn, missed, 10000);
    close(gray, totalGray, 10000);
    close(m.fp, normal-goodPass-normalGray*share, 10000);
    close(m.pass+m.review+m.reject, 10000, 10000);
    close(tp+m.fn, 100*p.rate, 10000);
    close(tn+m.fp, 10000-100*p.rate, 10000);
    close(m.review, Math.min(gray,p.budget), 10000);
    close(m.overflow+m.review, gray, 10000);
    close(m.minutes, m.review*2/60, 1000);
    close(m.cost, 100*m.fn+10*m.fp+m.review, m.cost);
    assert.ok(Object.values(m).every(x => x>=0));
  }
});

test('한도 초과분은 같은 비율로 넘긴다. 낮은 경계는 미검, 높은 경계와 예산은 과검을 바꾼다', () => {
  const full = run(solution), limited = run({ ...solution, budget: 150 });
  const normalGray = 9900*(phi[35]**2-phi[20]**2);
  const defectGray = 100*(phi[5]*phi[15]-F(-10)*.5);
  close(full.m.fn, 100*F(-10)*.5, 100);
  close(full.m.fp, 9900*(1-phi[35]**2), 10000);
  close(full.m.review, normalGray+defectGray, 10000);
  close(limited.m.fp, full.m.fp+normalGray*(1-150/full.gray), 10000);
  assert.equal(limited.m.fn, full.m.fn);
  assert.ok(limited.m.fp > full.m.fp && limited.m.minutes < full.m.minutes);
  assert.ok(run({ ...solution, low: 1.9 }).m.fn < full.m.fn);
  assert.ok(run({ ...solution, high: 3.4 }).m.fp > full.m.fp);
  assert.ok(run({ ...solution, rate: 2 }).m.fn === 2*full.m.fn);
  assert.ok(pass(solution) && lab.presets.some(([,patch]) => pass(patch)));
  for (const p of [{}, { rule:'OR' }, { budget:1000 }, { low:0 }, { high:4 }]) assert.ok(!pass(p));
  for (const p of [{ rate:0 }, { low:1.9 }, { low:2.1 }, { high:4 }, { budget:550 }, { rule:'AND' }])
    assert.ok(!pass({ ...solution, ...p }));
});
