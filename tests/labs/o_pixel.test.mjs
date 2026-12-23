import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, checkLab } from '../../web/src/contract.js';
import { register, quantize, expose } from '../../web/src/labs/o_pixel.js';

const lab = register({});
const run = patch => expose({ ...defaults(lab), ...patch });

test('한 코드 구간의 등간격 중점에서 오차 분산은 Δ²(1−1/N²)/12', () => {
  const n = 1024;
  for (const bits of [8, 10, 12, 16]) {
    const step = 2 ** (16-bits);
    const errors = Array.from({ length: n }, (_, i) => {
      const x = step * (10 + (i+.5)/n);
      return quantize(x, bits) - x;
    });
    const mean = errors.reduce((a,b) => a+b) / n;
    assert.equal(mean, -step/2);
    const variance = errors.reduce((a,b) => a + (b-mean)**2, 0) / n;
    assert.equal(variance, step**2 * (1-1/n**2) / 12);
    assert.ok(Math.abs(variance - step**2/12) <= step**2/(12*n**2));
  }
});

test('노출 한계는 감마와 표시창보다 먼저 적용하며 밝은 띠는 면적의 1/8이다', () => {
  assert.equal(run({}).m.sat, 0);
  assert.equal(run({ exposure: 140, gamma: 2, mode: 'window' }).m.sat, .125);
  const full = run({ exposure: 400, bits: 16 });
  assert.equal(full.m.sat, 1);
  assert.equal(full.m.delta, 0);
  assert.equal(quantize(65536, 16), 65535);
  assert.equal(quantize(-1, 8), 0);
});

test('0.25 LSB는 무잡음에서 사라지고 균일 디더 후 두 영역 평균에서 드러난다', () => {
  assert.equal(run({}).m.delta, 0);
  const r = run({ dither: 'on' });
  // 위 코드로 올라가는 확률은 배경 0.25, 결함 0.50이다.
  const se = Math.sqrt((.25*.75 + .5*.5) / (32*32));
  assert.ok(Math.abs(r.m.delta - .25) < 4*se);
  assert.ok(r.m.noise > 0);
  assert.deepEqual(run({ dither: 'on' }).out, r.out);
});

test('상위 바이트와 윈도잉, 감마 뒤 양자화, 과제와 예산', async () => {
  await checkLab(lab, 'o_pixel.js');
  const p = { bits: 16, mode: 'window' };
  assert.equal(run({ bits: 16 }).m.delta, 0);
  assert.equal(run(p).m.raw, 64);
  assert.equal(run(p).m.delta, 8);
  assert.equal(run({ ...p, gamma: 2 }).m.raw,
    Math.floor(Math.sqrt(16512*65536)) - Math.floor(Math.sqrt(16448*65536)));
  const passes = patch => { const r = run(patch); return lab.goal.ok(r.m, r.p); };
  assert.ok(!passes({}) && !passes(p) && !passes({ ...p, exposure: 150 }));
  // An accidental step across an 8-bit boundary exaggerates the signal.
  const jump = { exposure: 115, mode: 'window' };
  assert.equal(run(jump).m.delta, 32);
  assert.ok(!passes(jump));
  assert.ok(passes({ bits: 12, exposure: 125, mode: 'window' }));
  assert.ok(lab.presets.some(([, patch]) => passes(patch)));
});
