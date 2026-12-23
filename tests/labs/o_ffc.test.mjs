import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, checkLab } from '../../web/src/contract.js';
import { register, correct } from '../../web/src/labs/o_ffc.js';

const lab = register({});
const run = patch => correct({ ...defaults(lab), ...patch });

test('다크와 플랫이 정확하면 PRNU·DSNU·비네팅이 있어도 1000 DN으로 돌아온다', () => {
  for (const sensor of ['line', 'area']) {
    const r = run({ sensor, noise: 0 });
    assert.ok(Math.max(...r.raw) - Math.min(...r.raw) > 100);
    assert.ok(r.fixed.every(v => Math.abs(v - 1000) < 4*Number.EPSILON*1000));
    assert.equal(r.m.rms, 0);
    const repeats = r.raw.every((v,i) => v === r.raw[i%r.w]);
    assert.equal(repeats, sensor === 'line');
  }
});

test('같은 다크를 두 번 쓰는 분수식의 일차 분산과 1/M 법칙', () => {
  const p = { prnu: 0, dsnu: 0, vignette: 0, sensor: 'area' };
  for (const M of [1, 4, 16, 64]) {
    const r = run({ ...p, dark: M, flat: M });
    const variance = 64 + (36 + 4)/M;
    assert.equal(r.variance, variance);
    // 정규 표본의 2차 모멘트 표준오차 4배. 분모 잡음은 4000 DN의 0.3% 미만이다.
    const observed = r.fixed.reduce((s, v) => s+(v-1000)**2, 0)/r.fixed.length;
    assert.ok(Math.abs(observed-variance) < 4*variance*Math.sqrt(2/r.fixed.length));
  }
  assert.equal(run({ ...p, dark: 9, flat: 4 }).variance, 69);
  assert.ok(run({ vignette: 50 }).m.rms > run({ vignette: 0 }).m.rms);
});

test('플랫에만 낀 먼지는 밝은 가짜 줄이 되며 평균으로 사라지지 않는다', () => {
  for (const flat of [1, 64]) {
    const r = run({ noise: 0, dust: 20, flat });
    assert.equal(r.m.bias, 250);
    for (let i = r.w/2; i < r.fixed.length; i += r.w)
      assert.ok(Math.abs(r.fixed[i]-1250) < 4*Number.EPSILON*1250);
  }
});

test('보정 16장 안에서 같은 배분보다 다크에 더 쓰면 잔차가 줄어든다', async () => {
  await checkLab(lab, 'o_ffc.js');
  const pass = patch => { const r = run(patch); return lab.goal.ok(r.m, r.p); };
  const p = { dark: 12, flat: 4 };
  assert.ok(!pass({}) && pass(p) && lab.presets.some(([, patch]) => pass(patch)));
  for (const bad of [{ dark: 8, flat: 8 }, { dark: 13 }, { dust: 5 }, { noise: 0 }])
    assert.ok(!pass({ ...p, ...bad }));
});
