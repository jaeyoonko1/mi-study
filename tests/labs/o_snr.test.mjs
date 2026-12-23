import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, checkLab } from '../../web/src/contract.js';
import { register, exposure, snr } from '../../web/src/labs/o_snr.js';
import { adc, sensor } from '../../web/src/labs/o_cnr.js';

const lab = register({});
const run = patch => exposure({ ...defaults(lab), ...patch });
const display = (result, key) => lab.mets.find(([k]) => k === key)[3](result.m[key]);

test('샷 잡음만 남기면 √N이고 한 장의 이상 상한은 √FWC다', () => {
  assert.equal(snr(0, 0, 1), 0);
  for (const n of [1, 100, 40000]) {
    assert.equal(snr(n, 0, 1), Math.sqrt(n));
    assert.equal(run({ full: n }).m.ceiling, Math.sqrt(n));
  }
});

test('포화 전 디지털 증폭은 출력만 키우고 독립 평균은 √K배다', () => {
  const a = run({ analog: 8 }), b = run({ analog: 8, digital: 4 });
  assert.equal(display(a, 'ratio'), '13.57');
  assert.equal(a.m.ratio, b.m.ratio);
  assert.equal(a.m.output * 4, b.m.output);
  assert.equal(run({ analog: 8, frames: 16 }).m.ratio, 4*a.m.ratio);
  assert.ok(run({ analog: 8, dark: 500 }).m.ratio < a.m.ratio);
  assert.ok(run({ analog: 8, qe: 80 }).m.ratio > a.m.ratio);
});

test('SNR과 무광 DR은 각각 반 칸부터 유효하며 포화는 별도로 표시한다', () => {
  for (const patch of [{}, { analog: 2 }, { digital: 8 }, { analog: 2, frames: 4 }]) {
    const r = run(patch);
    assert.equal(display(r, 'ratio'), '근사 밖');
    assert.equal(display(r, 'dr'), '근사 밖');
    assert.ok(Object.values(r.m).every(Number.isFinite));
    assert.equal(lab.goal.ok(r.m, r.p), false);
  }
  const threshold = { full: 51000, analog: 10, dark: 0, read: 0, photons: 200 };
  // 한 칸 20 e⁻, 신호 100 e⁻에서 샷 잡음이 정확히 반 칸이다.
  assert.equal(display(run(threshold), 'ratio'), '8.66');
  assert.equal(display(run({ ...threshold, photons: 190 }), 'ratio'), '근사 밖');
  assert.equal(display(run({ ...threshold, read: 9.5 }), 'dr'), '근사 밖');
  assert.ok(run({ ...threshold, read: 10 }).m.dr > 0);
  assert.equal(display(run({ analog: 8, frames: 4 }), 'dr'), '근사 밖');
  assert.equal(display(run({ full: 60000, digital: 8, photons: 15000 }), 'ratio'), '포화');
});

test('SNR 곡선과 현재 점은 유효한 비포화 구간에만 있다', () => {
  let chart;
  const draw = register({ plot: (_, options) => { chart = options; } }).charts[0].d;
  const coarse = run({}), empty = run({ full: 60000, digital: 8 });
  draw(null, coarse, null);
  assert.equal(chart.dot, null);
  assert.ok(coarse.curve.length > 1);
  for (const [x, y] of coarse.curve) {
    const n = 10**x * .5;
    assert.ok(Math.sqrt(n + .1 + 9) >= 20000/255/2 && n + .1 < 20000 && y > 0);
  }
  assert.deepEqual(empty.curve, []);
  draw(null, empty, empty);
  assert.ok(Number.isFinite(chart.y[1]) && chart.y[1] > 0);
  const valid = run({ analog: 8 });
  draw(null, valid, empty);
  assert.deepEqual(chart.dot, [Math.log10(400), valid.m.ratio]);
});

test('포아송 광전자와 정규 읽기 잡음을 ADC로 반올림한 SNR과 근사식의 차이는 3% 이내다', () => {
  for (const patch of [{ analog: 3 }, { analog: 8 }, { bits: 16 }, { photons: 4000, read: 6 }]) {
    const { p, m } = run(patch);
    const sample = sensor(713, p.read), count = 150000;
    const gain = (2**p.bits - 1)*p.analog/p.full, dark = p.dark*.01;
    let sum = 0, squares = 0;
    for (let i = 0; i < count; i++) {
      const charge = sample(p.photons*p.qe/100 + dark);
      const output = adc(charge, gain, p.bits)/gain - dark;
      sum += output;
      squares += output**2;
    }
    const mean = sum/count, measured = mean/Math.sqrt(squares/count - mean**2);
    assert.ok(Math.abs(m.ratio/measured - 1) <= .03, `${JSON.stringify(patch)}: ${m.ratio} vs ${measured}`);
  }
});

test('ADC 입력 환산 잡음과 아날로그 게인의 이득, 포화 여유', () => {
  const a = run({}), b = run({ analog: 8 });
  assert.equal(a.m.quant, 8*b.m.quant);
  assert.ok(b.m.ratio > run({ analog: 3 }).m.ratio);
  assert.equal(b.m.range, a.m.range/8);
  const fine = run({ bits: 16 });
  // SNR 개선의 상한은 양자화 분산을 전부 없앤 경우다.
  const ideal = snr(200, 9 + .1, 1);
  assert.ok(fine.m.quant < .1 && fine.m.ratio <= ideal);
  assert.ok(run({ bits: 16, analog: 8 }).m.ratio <= ideal);
  assert.ok(ideal/fine.m.ratio - 1 < .1**2/(2*209.1));
  assert.equal(display(fine, 'ratio'), '13.83');
  assert.equal(display(run({ bits: 16, analog: 8 }), 'ratio'), '13.83');
  assert.ok(fine.m.dr > run({ bits: 16, analog: 8 }).m.dr);
  const saturated = run({ photons: 10000, analog: 8 });
  assert.ok(saturated.clipped);
  assert.equal(lab.mets[0][3](saturated.m.ratio), '포화');
  assert.equal(run({ photons: 10000, digital: 8 }).m.output, 255);
});

test('정해진 광량에서 평균 예산과 입력 범위를 동시에 지킨다', async () => {
  await checkLab(lab, 'o_snr.js');
  const pass = patch => { const r = run(patch); return lab.goal.ok(r.m, r.p); };
  assert.ok(!pass({}) && !pass({ frames: 16 }) && !pass({ analog: 8 }));
  assert.ok(pass({ frames: 4, analog: 8 }) && !pass({ frames: 4, analog: 16 }));
  assert.ok(lab.presets.some(([, patch]) => pass(patch)));
});
