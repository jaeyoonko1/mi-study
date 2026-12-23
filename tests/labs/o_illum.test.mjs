import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, checkLab } from '../../web/src/contract.js';
import { register, illuminate } from '../../web/src/labs/o_illum.js';

const lab = register({});
const run = patch => illuminate({ ...defaults(lab), ...patch });

test('공기 중 경계각은 asin(NA)이며 경계까지 명시야다', () => {
  for (const na of [.1, .5, .8]) {
    const edge = Math.asin(na)*180/Math.PI;
    assert.equal(run({ na, angle: edge }).m.edge, edge);
    assert.equal(run({ na, angle: edge }).m.bf, 1);
    assert.equal(run({ na, angle: edge + .001 }).m.bf, 0);
  }
  assert.equal(run({ na: .5, angle: 30 }).m.bf, 1);
});

test('매끈한 암시야는 배경이 0이고 흡수 얼룩은 신호가 없다', () => {
  const p = { angle: 60, rough: 0 };
  const r = run(p);
  assert.equal(r.m.bg, 0);
  assert.ok(r.m.defect > 0);
  assert.equal(r.m.contrast, 1);
  assert.equal(run({ ...p, kind: 'stain' }).m.delta, 0);
  assert.ok(run({ ...p, rough: 10 }).m.contrast < 1);
  assert.ok(run({ angle: 0, kind: 'stain' }).m.contrast < 0);
  assert.notEqual(run({ ...p, kind: 'particle' }).m.delta, r.m.delta);
});

test('반 픽셀 이송 시간과 삼각형 신호의 노출 평균', () => {
  const p = { speed: 250, time: 2, angle: 55, na: .5 };
  const a = run(p), b = run({ ...p, time: 4 });
  assert.equal(a.m.tmax, 2);
  assert.equal(a.m.blur, .5);
  assert.equal(a.retained, .875);
  assert.equal(b.m.bg, 2*a.m.bg);
  assert.ok(b.m.contrast < a.m.contrast);
  assert.equal(run({ ...p, speed: 500 }).m.tmax, 1);
  assert.equal(run({ ...p, speed: 1000, time: 10 }).retained, .1);
});

test('스크래치 신호와 대비를 확보해도 이송이 너무 느리거나 번지면 실패한다', async () => {
  await checkLab(lab, 'o_illum.js');
  const pass = patch => { const r = run(patch); return lab.goal.ok(r.m, r.p); };
  const p = { speed: 250, time: 2, angle: 55, na: .5 };
  assert.ok(!pass({}) && pass(p) && lab.presets.some(([, patch]) => pass(patch)));
  for (const bad of [{ speed: 100 }, { time: 3 }, { time: .5 }, { angle: 0 }, { rough: 20 }])
    assert.ok(!pass({ ...p, ...bad }));
});
