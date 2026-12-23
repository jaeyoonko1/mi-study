import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, checkLab } from '../../web/src/contract.js';
import { register, review } from '../../web/src/labs/e_ground_truth.js';

const lab = register({});
const run = patch => review({ ...defaults(lab), ...patch });

test('검출만 보면 매번 100%이고 전수 리뷰하면 항상 참값이다', () => {
  const only = run({ mode: 'only' });
  assert.equal(only.m.truth, .75);
  assert.equal(only.m.reviews, 150);
  assert.ok(only.estimates.every(v => v === 1));
  for (const mode of ['random', 'strata']) {
    const full = run({ mode, budget: 1000 });
    assert.equal(full.m.rmse, 0);
    assert.ok(full.estimates.every(v => v === .75));
  }
});

test('단순 무작위 역확률 가중은 미검 총수를 복원하며 큰 표본의 평균이 참값에 가깝다', () => {
  const r = run({ mode: 'random', budget: 500 });
  // 유한모집단 비복원 표본의 미검 총수 추정량. 반복 평균의 표준오차 4배 이내.
  const se = Math.sqrt(1000 ** 2 * .04 * .96 * (1000 - 500) / (999 * 500 * r.estimates.length));
  const missed = r.estimates.map(v => 120 / v - 120);
  assert.ok(Math.abs(missed.reduce((a, b) => a + b) / missed.length - 40) < 4 * se);
  // |120/(120+x) - .75| <= |x-40|/160, 평균 편향은 이차항 이하.
  const variance = se ** 2 * missed.length;
  assert.equal(r.m.bias, Math.abs(r.mean - .75));
  assert.ok(r.m.bias < 4 * se / 160 + variance / 160 ** 2);
  assert.ok(r.m.rmse < run({ mode: 'random', budget: 40 }).m.rmse);
});

test('같은 예산에서 고위험층 배분 효과와 과제 판정', async () => {
  await checkLab(lab, 'e_ground_truth.js');
  const strat = run({ mode: 'strata', budget: 160, share: 60 });
  assert.deepEqual(strat.groups.map(g => g.n), [96, 64]);
  assert.ok(strat.m.rmse < run({ mode: 'random', budget: 160 }).m.rmse);
  assert.ok(strat.m.rmse < run({ ...strat.p, share: 10 }).m.rmse);
  assert.ok(strat.m.rmse < run({ ...strat.p, share: 90 }).m.rmse);
  const passes = patch => { const r = run(patch); return lab.goal.ok(r.m, r.p); };
  assert.ok(!passes({}) && !passes({ budget: 1000 }) && !passes({ mode: 'strata' }));
  assert.ok(lab.presets.some(([, patch]) => passes(patch)));
});

test('층별 모집단 크기를 넘는 배분은 재분배하고 분포에 모든 회차를 보존한다', () => {
  for (const [share, counts] of [[10, [100, 800]], [90, [200, 700]]]) {
    const r = run({ mode: 'strata', budget: 900, share });
    assert.deepEqual(r.groups.map(g => g.n), counts);
    assert.equal(r.m.reviews, 1050);
    assert.equal(r.bins.reduce((a, b) => a+b), 500);
    assert.equal(r.bins[40], r.estimates.filter(v => v === 1).length);
  }
});
