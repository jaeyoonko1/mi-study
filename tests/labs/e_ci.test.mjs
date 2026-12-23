import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, checkLab } from '../../web/src/contract.js';
import { register, upper, required, estimate } from '../../web/src/labs/e_ci.js';

const lab = register({});
const run = patch => estimate({ ...defaults(lab), ...patch }).m;

test('0/300의 단측 95% 해석해와 0.1% 목표의 최소 정수', () => {
  const u = upper(300, 0, .95);
  assert.ok(Math.abs(u - (1 - .05 ** (1/300))) < Number.EPSILON);
  assert.equal((100*u).toFixed(5), '0.99361');
  assert.equal(required(0, .95, .001), 2995);
  assert.ok(upper(2994, 0, .95) > .001 && upper(2995, 0, .95) <= .001);
});

test('미검 1건은 이항 꼬리식으로 검산하고 전부 미검인 경계와 단조성을 확인한다', () => {
  const u = upper(300, 1, .95);
  assert.ok(Math.abs((1-u)**300 + 300*u*(1-u)**299 - .05) < 1e-14);
  assert.equal(upper(10, 10, .99), 1);
  assert.ok(u > upper(300, 0, .95) && u < upper(300, 1, .99) && u > upper(301, 1, .95));
  for (const k of [1, 5, 10]) {
    const n = required(k, .99, .0001);
    assert.ok(upper(n-1, k, .99) > .0001 && upper(n, k, .99) <= .0001);
  }
});

test('독립, 완전 상관, 마지막 불완전 군집의 분산과 표본·웨이퍼 예산', async () => {
  await checkLab(lab, 'e_ci.js');
  assert.equal(run({ rho: 0 }).effective, 300);
  assert.equal(run({ size: 1 }).effective, 300);
  assert.equal(run({ size: 10, rho: 1 }).effective, 30);
  assert.equal(run({ n: 11, size: 5, rho: 1 }).effective.toFixed(8), (121/51).toFixed(8));
  assert.ok(run({ size: 10 }).effective < run({ size: 5 }).effective);
  assert.ok(run({ target: .05 }).need > run({ target: .1 }).need);
  const passes = patch => lab.goal.ok(run(patch), { ...defaults(lab), ...patch });
  for (const patch of [{}, { n: 6000 }, { n: 4200 }, { n: 4200, size: 1 }, { n: 4200, size: 5, misses: 1 }]) {
    assert.ok(!passes(patch));
  }
  assert.ok(lab.presets.some(([, patch]) => passes(patch)));
});
