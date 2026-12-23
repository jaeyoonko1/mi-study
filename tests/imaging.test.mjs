import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { defaults, progress, runLab, validateLab } from '../web/src/contract.js';
import * as optics from '../web/src/labs/o_cnr.js';
import * as samples from '../web/src/labs/r_reference.js';

const cnr = optics.register({ progress });
const die = samples.register({ progress });
const p = defaults(cnr);
const aligned = { ...defaults(die), dx: 0, dy: 0, cd: 0, br: 0 };

test('시안의 제어, 프리셋, 목표, 지표, 영상과 차트 문구 유지', async () => {
  const html = await readFile(new URL('../prototype/index.html', import.meta.url), 'utf8');
  const originals = runInNewContext(html.slice(html.indexOf('const LAB_CNR='), html.indexOf('const LABS=')) +
    '\n[LAB_CNR, LAB_D2D]');
  for (const [i, lab] of [cnr, die].entries()) {
    validateLab(lab, lab.id + '.js');
    for (const key of ['level', 'why', 'groups', 'presets', 'goal', 'mets', 'views', 'charts', 'limits']) {
      assert.deepEqual(JSON.parse(JSON.stringify(lab[key])), JSON.parse(JSON.stringify(originals[i][key])));
    }
  }
});

test('8/12 bit ADC는 반 DN부터 올림하고 양쪽에서 포화한다', () => {
  for (const [sensor, bits] of [[optics, 12], [samples, 8]]) {
    assert.deepEqual([-10, 0.99, 1, 3, 1e5].map(e => sensor.adc(e, 0.5, bits)),
      [0, 0, 1, 2, 2 ** bits - 1]);
  }
});

test('무잡음은 시드, 판독 RMS와 무관하고 결함 꼬리를 과검으로 세지 않는다', () => {
  const wide = { ...p, px: 40, size: 500 };
  const result = optics.forward(wide, 1, { noise: false });
  assert.equal(result.m.fp, 0);
  assert.ok(Math.abs(result.dif[30 * 96 + 53]) > wide.k);
  assert.equal(result.raw[0], 432);
  assert.equal(result.cur.length, 48);
  for (const [i, [d, rate]] of result.cur.entries()) {
    assert.equal(d, 30 + 10 * i);
    assert.equal(rate, Math.round(rate * 400) / 400);
  }
  assert.equal(result.m.pod, result.cur.at(-1)[1]);
  for (const seed of [7, 99]) {
    assert.deepEqual(optics.forward(wide, seed, { noise: false, read_noise_e: 0 }), result);
  }
});

test('무잡음 POD는 픽셀 내 20×20 셀 중심을 각각 한 번 판정한다', () => {
  const q = { ...p, px: 600, expo: 1500, size: 200 };
  const result = optics.forward(q, 7, { noise: false });
  const rates = result.cur.map(point => point[1]);
  assert.deepEqual([rates[10], rates[12], rates[17]], [44 / 400, 200 / 400, 388 / 400]);
  for (const v of rates) assert.equal(v, Math.round(v * 100) / 100); // 4방향 대칭
});

test('양자화 전 평탄부 전자수의 평균과 분산이 샷·판독 노이즈 모델에 맞는다', () => {
  for (const module of [optics, samples]) {
    for (const mu of [2, 100, 3600]) {
      const sample = module.sensor(7);
      const n = 100000, variance = mu + 6 ** 2;
      let sum = 0, squares = 0;
      for (let i = 0; i < n; i++) {
        const delta = sample(mu) - mu;
        sum += delta;
        squares += delta * delta;
      }
      assert.ok(Math.abs(sum / n) <= 5 * Math.sqrt(variance / n));
      assert.ok(Math.abs(squares / n - (sum / n) ** 2 - variance) <= 0.05 * variance);
    }
  }
});

test('8연결 성분의 면적과 거리 경계, 동률의 행 우선 판정', () => {
  const D = new Array(132 * 92).fill(0);
  D[24 * 132 + 33] = D[24 * 132 + 37] = -25;
  D[24 * 132 + 35] = 24;
  D[60 * 132 + 82] = D[61 * 132 + 83] = 25;
  D[33 * 132 + 117] = 25;
  const { cls, tp, fp } = samples.classify(D, 24, 1);
  assert.deepEqual([tp, fp], [2, 2]);
  assert.deepEqual([33, 35, 37].map(x => cls[24 * 132 + x]), [1, 0, 2]);
  assert.equal(cls[33 * 132 + 117], 2);
  const filtered = samples.classify(D, 24, 2);
  assert.deepEqual([filtered.tp, filtered.fp], [1, 0]);
});

test('BF/DF 노출 증가와 ADC 뒤 디지털 게인 불변성', () => {
  for (const mode of ['BF', 'DF']) {
    let last = 0;
    for (const expo of [200, 1500, 6000, 12000]) {
      const result = optics.forward({ ...p, mode, expo }, 7);
      assert.ok(result.m.cnr > last);
      last = result.m.cnr;
    }
    const base = optics.forward({ ...p, mode }, 7);
    for (const gain of [4, 8]) {
      const updated = { ...p, mode, gain };
      assert.deepEqual(optics.forward(updated, 7), { ...base, p: updated });
    }
  }
});

test('다이 무잡음에서는 결함 지지 영역 밖의 모든 차이가 정확히 0이다', () => {
  const params = { ...aligned, ns: 0 };
  const result = samples.diePair(params, 1);
  assert.equal(result.m.fp, 0);
  assert.equal(result.m.tp, 3);
  assert.equal(result.D.length, 132 * 92);
  const centers = [[35, 24, 2.2], [82, 60, 1.7], [112, 33, 1.4]];
  result.D.forEach((v, i) => {
    if (centers.every(([x, y, s]) =>
      Math.hypot(i % 132 - x, Math.floor(i / 132) - y) > 4 * s + Math.SQRT2 * 1.875)) {
      assert.equal(v, 0);
    }
  });
  for (const seed of [1, 7, 99]) {
    assert.deepEqual(samples.diePair(params, seed), result);
    assert.deepEqual(samples.diePair(aligned, seed, { noise: false }), { ...result, p: aligned });
  }
});

for (const lab of [cnr, die]) {
  test(lab.id + ' 기본·프리셋 판정, 진행률과 취소', async () => {
    const metrics = [];
    for (const [i, patch] of [{}, ...lab.presets.map(pair => pair[1])].entries()) {
      const params = { ...defaults(lab), ...patch };
      const steps = [];
      const r = await runLab(lab, params, 7, new AbortController().signal, v => steps.push(v));
      assert.equal(lab.goal.ok(r.m, r.p), i === 2);
      assert.ok(steps.length > 3 && steps[0] === 0 && steps.at(-1) === 1);
      if (lab === cnr) {
        assert.deepEqual([r.W, r.H], [96, 60]);
        for (const a of [r.raw, r.dif]) assert.equal(a.length, r.W * r.H);
        assert.equal(r.cur.length, 48);
        r.cur.forEach((point, j) => {
          assert.equal(point.length, 2);
          assert.equal(point[0], 30 + 10 * j);
          assert.ok(point[1] >= 0 && point[1] <= 1);
          assert.equal(point[1], Math.round(point[1] * 400) / 400);
        });
        assert.ok(Math.abs(r.m.cnr - [4.80, 4.80, 11.33, 2.36][i]) < 0.015);
        assert.equal(r.m.pod, r.cur[(params.size - 30) / 10][1]);
        assert.ok(r.raw.every(v => Number.isInteger(v) && v >= 0 && v <= 4095));
      } else {
        assert.deepEqual([r.W, r.H], [132, 92]);
        for (const a of [r.A, r.Bb, r.D, r.cls]) assert.equal(a.length, r.W * r.H);
        assert.ok(r.cls.every(v => [0, 1, 2].includes(v)));
        assert.ok(r.D.every((v, j) => v === r.A[j] - r.Bb[j]));
        assert.equal(r.m.fp > 3, i !== 2);
      }
      metrics.push(r.m);
    }
    if (lab === die) assert.ok(metrics[2].rms < Math.min(metrics[0].rms, metrics[3].rms));
    else assert.ok(metrics[0].pod > metrics[3].pod && metrics[0].pod < 0.5);
    const ac = new AbortController();
    await assert.rejects(runLab(lab, defaults(lab), 7, ac.signal, v => {
      if (v > 0 && v < 1) ac.abort();
    }), { name: 'AbortError' });
  });
}
