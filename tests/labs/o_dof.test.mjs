import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, checkLab } from '../../web/src/contract.js';
import { register, focus } from '../../web/src/labs/o_dof.js';

const lab = register({});
const run = patch => focus({ ...defaults(lab), ...patch });

test('NA 두 배에서 회절 심도는 1/4, 횡분해 간격은 절반이다', () => {
  const a = run({ na: .25 }), b = run({ na: .5 });
  assert.equal(a.m.depth, 4*b.m.depth);
  assert.equal(a.m.rayleigh, 2*b.m.rayleigh);
  assert.equal(b.m.depth, 2.2);
  assert.equal(run({ na: .5, height: 2.5, z: 1.4 }).m.sharp, .5);
});

test('일반 렌즈의 단차 배율과 물체측 텔레센트릭의 한계', () => {
  const a = run({ height: 3 }), b = run({ height: 3, lens: 'tele' });
  assert.equal(a.m.scale, .03);
  assert.equal(b.m.scale, 0);
  assert.equal(a.m.sharp, b.m.sharp);
  assert.equal(run({ height: 0 }).m.scale, 0);
});

test('무늬가 사라지면 AF 실패, 두 면에서는 지표와 표본 간격에 따라 선택이 바뀐다', () => {
  const p = { na: .65, pitch: .5, height: 2.5 };
  for (const metric of ['lap', 'ten']) {
    const flat = run({ ...p, metric, contrast: 0 });
    assert.equal(flat.best, null);
    assert.ok(flat.samples.every(([, y]) => y === 0));
    assert.equal(lab.mets.find(([k]) => k === 'error')[3](flat.m.error), '실패');
  }
  assert.equal(run({ ...p, metric: 'ten' }).best, 0);
  assert.equal(run({ ...p, metric: 'lap' }).best, 2.5);
  assert.ok(run({ ...p, pitch: 1, metric: 'lap' }).m.error >= .5);
  assert.equal(run({ ...p, contrast: 20 }).m.peak*4, run({ ...p, contrast: 40 }).m.peak);
});

test('윗면 검사에는 배율·해상도·현재 초점과 AF 표본 예산이 모두 필요하다', async () => {
  await checkLab(lab, 'o_dof.js');
  const pass = patch => { const r = run(patch); return lab.goal.ok(r.m, r.p); };
  const p = { na: .65, pitch: .5, z: 2.5, metric: 'lap', lens: 'tele' };
  assert.ok(!pass({}) && pass(p) && lab.presets.some(([, patch]) => pass(patch)));
  for (const bad of [{ pitch: .25 }, { contrast: 0 }, { lens: 'normal' }, { z: 0 }, { na: .25 }])
    assert.ok(!pass({ ...p, ...bad }));
});
