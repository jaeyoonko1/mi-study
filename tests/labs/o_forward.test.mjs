import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, checkLab } from '../../web/src/contract.js';
import { register, forward, photonSampler, kernel, adjacent } from '../../web/src/labs/o_forward.js';

const lab = register({});
const run = patch => forward({ ...defaults(lab), ...patch });
const sum = a => a.reduce((s, v) => s + v, 0);

test('정규화한 PSF와 픽셀 합은 총광자를 보존한다. 무잡음과 무번짐은 항등이다', () => {
  for (const sigma of [0, 100, 250]) {
    const r = run({ noise: 'off', sigma });
    for (const a of [r.optical, r.mean, r.shot]) {
      // 6144개 양수 누적의 반올림 오차 한계
      assert.ok(Math.abs(sum(a)/sum(r.light)-1) < r.light.length * Number.EPSILON);
    }
    assert.deepEqual(r.shot, r.mean);
    assert.equal(r.m.rms, 0);
    if (!sigma) {
      assert.deepEqual(r.optical, r.light);
      assert.deepEqual(r.processed, r.adc);
    }
  }
});

test('같은 시야에서 픽셀 한 변을 절반으로 하면 픽셀 수는 4배, 평균 광자는 1/4', () => {
  for (const [big, small] of [['200','100'], ['100','50']]) {
    // 첫 픽셀은 PSF를 끄면 배선의 빛이 섞이지 않는 균일 영역이다.
    const a = run({ pitch: big, sigma: 0 }), b = run({ pitch: small, sigma: 0 });
    assert.equal(b.mean.length, 4*a.mean.length);
    assert.equal(b.m.background, a.m.background/4);
    assert.equal(b.mean[0], b.m.background);
    assert.equal(a.mean[0], a.m.background);
  }
});

test('포아송 표본 평균과 분산은 이론값에서 각각 표준오차 5배 이내다', () => {
  const draw = photonSampler(7), n = 40000;
  assert.equal(draw(0), 0);
  for (const mu of [1, 80, 480]) {
    const values = Array.from({ length: n }, () => draw(mu));
    const mean = sum(values)/n;
    const variance = sum(values.map(x => (x-mean)**2))/(n-1);
    assert.ok(Math.abs(mean-mu) < 5*Math.sqrt(mu/n));
    // 포아송 4차 중심적률은 μ + 3μ²이다.
    assert.ok(Math.abs(variance-mu) < 5*Math.sqrt(mu/n + 2*mu**2/(n-1)));
  }
});

test('독립 잡음의 인접 상관과 처리 블러의 커널 내적, 포화와 과제 조건', async () => {
  await checkLab(lab, 'o_forward.js');
  assert.equal(adjacent([1]), 0);
  assert.equal(adjacent([.25,.5,.25]), 2/3);
  assert.ok(adjacent(kernel(2)) > adjacent(kernel(1)));
  const r = run({});
  assert.ok(r.m.rms > 0);
  // 독립 백색 잡음의 지연 1 표본상관 표준오차는 약 1/√N이다.
  assert.ok(Math.abs(r.before) < 5/Math.sqrt(128*96));
  assert.ok(r.after > r.before && r.after < 1);
  assert.equal(r.theory, adjacent(kernel(2)));
  assert.equal(run({ noise: 'off' }).after, null);
  assert.equal(run({ sigma: 0 }).before, run({ sigma: 0 }).after);
  assert.ok(run({ sigma: 0 }).m.contrast > r.m.contrast);
  const hot = run({ pitch: '200', flux: 12000 });
  assert.equal(Math.max(...hot.adc), 127);
  assert.ok(hot.m.clipped > .9);
  const passes = patch => { const v = run(patch); return lab.goal.ok(v.m, v.p); };
  for (const patch of [{}, { flux: 12000 }, { sigma: 0 }, { pitch: '200' }, { noise: 'off' }]) {
    assert.ok(!passes(patch));
  }
  assert.ok(lab.presets.some(([, patch]) => passes(patch)));
});
