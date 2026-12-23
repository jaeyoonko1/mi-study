import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, checkLab } from '../../web/src/contract.js';
import { register, wafer } from '../../web/src/labs/q_problem.js';

const lab = register({});
const run = patch => wafer({ ...defaults(lab), ...patch });

test('독립 검출의 양 끝과 실제 지도 판정', () => {
  for (const p of [0, 1]) {
    const { m, cells } = run({ p });
    assert.deepEqual([m.defect, m.die, m.wafer], [p, p, p]);
    assert.ok(cells.every(c => c.hits === p * c.k));
  }
});

test('결함 40개를 10곳에 4개씩 놓은 해석해와 몰림의 영향', () => {
  const spread = run({ p: .5, cluster: 0 });
  const dense = run({ p: .5, cluster: 75 });
  assert.equal(spread.m.die, .5);
  assert.equal(dense.cells.filter(c => c.k === 4).length, 10);
  assert.equal(dense.m.die, 1 - .5 ** 4);
  assert.equal(dense.m.wafer, 1 - .5 ** 40);
  assert.equal(dense.m.defect, spread.m.defect);
  assert.equal(run({ p: .5, cluster: 100 }).m.die, dense.m.wafer);
  const uneven = run({ defects: 5, cluster: 60, p: .5 });
  assert.equal(uneven.m.die, (.75 + .875) / 2);
});

test('포아송 과검과 후보별 리뷰 시간, 다이 수의 비용', () => {
  const clean = run({ perDie: 0, perWafer: 0 });
  assert.deepEqual([clean.m.fp, clean.m.falseDie, clean.m.falseWafer], [0, 0, 0]);
  assert.ok(clean.cells.every(c => c.fp === 0));
  const { m } = run({ perDie: .1, perWafer: 2, p: .6 });
  assert.equal(m.fp, 12);
  assert.equal(m.falseDie, -Math.expm1(-.12));
  assert.equal(m.falseWafer, -Math.expm1(-12));
  assert.equal(m.minutes, 3);
  assert.ok(run({ dies: 200, perDie: .1, perWafer: 2 }).m.fp > m.fp);
});

test('다이보다 결함이 많아도 지도의 결함 수를 보존하고 검출 확률만 바꾸면 과검은 고정된다', () => {
  const p = { dies: 50, defects: 120, cluster: 35 };
  const low = run({ ...p, p: .2 }), high = run({ ...p, p: .8 });
  assert.equal(low.cells.length, p.dies);
  assert.equal(low.cells.reduce((n, c) => n+c.k, 0), p.defects);
  assert.ok(low.cells.every((cell, i) => cell.k === high.cells[i].k &&
    cell.fp === high.cells[i].fp && cell.hits <= high.cells[i].hits));
  assert.ok(low.m.minutes < high.m.minutes);
});

test('판정 단위 과제는 한 조절만 바꾸면 예산이나 검출률을 넘지 못한다', async () => {
  await checkLab(lab, 'q_problem.js');
  const passes = patch => { const r = run(patch); return lab.goal.ok(r.m, r.p); };
  assert.ok(!passes({}) && !passes({ p: 1 }) && !passes({ cluster: 100 }));
  assert.ok(passes({ p: .9, perDie: 0, perWafer: 0 }));
  assert.ok(!passes({ p: .89, perDie: 0, perWafer: 0 }));
  assert.ok(lab.presets.some(([, patch]) => passes(patch)));
});
