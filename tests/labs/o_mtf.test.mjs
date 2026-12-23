import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, defaults } from '../../web/src/contract.js';
import { register, diffraction, system, image, measure } from '../../web/src/labs/o_mtf.js';

const lab = register({});
const p = defaults(lab);
const run = patch => image({ ...p, ...patch });
const close = (a,b) => assert.ok(Math.abs(a-b) < 1e-12, `${a} ≠ ${b}`);

test('비간섭 원형 동공의 직류, 반차단, 차단과 대역 밖', () => {
  assert.equal(diffraction(0), 1);
  close(diffraction(.5), 2/3 - Math.sqrt(3)/(2*Math.PI));
  assert.equal(diffraction(1), 0);
  assert.equal(diffraction(1.5), 0);
  assert.equal(system(0, p), 1);
  assert.equal(system(2000*p.na/p.wl, p), 0);
  const low = run({ na: .2, wl: 700, pitch: 500 });
  assert.equal(low.m.contrast, 0);
  assert.ok(low.lines.every(v => v === .5));
});

test('NA, 파장, 픽셀 적분과 샘플링 한계가 선 대비와 시야에 미치는 영향', () => {
  const a = run({ na: .8, wl: 450, px: 200 });
  assert.ok(a.m.contrast > run({ ...a.p, na: .6 }).m.contrast);
  assert.ok(a.m.contrast > run({ ...a.p, wl: 550 }).m.contrast);
  const coarse = run({ ...a.p, px: 400 });
  assert.ok(a.m.contrast > coarse.m.contrast);
  assert.equal(coarse.m.field, 2*a.m.field);
  close(a.m.nyquist, 2.5);
  // 가로 방향 4 px/주기인 정현파에서 최대·최소가 실제 표본에 걸린다.
  const hi = Math.max(...a.lines), lo = Math.min(...a.lines);
  close((hi-lo)/(hi+lo), a.m.contrast);
  close(a.m.contrast, .8*diffraction(1.25/a.m.cutoff)*Math.sin(Math.PI/4)/(Math.PI/4));
});

test('경사 에지의 8개 위상을 재배열한 SFR과 MTF50을 같은 방향 해석해와 비교한다', () => {
  for (const na of [.2, .55, .9]) for (const wl of [400, 700]) for (const px of [100, 250, 500]) {
    const r = run({ na, wl, px });
    const measured = measure(r.edge, px);
    assert.equal(measured.f50, r.m.edge50);
    close(system(r.m.f50, r.p, true), .5);
    for (const [f,v] of measured.points) close(v, system(f, r.p, true));
    // 선형 보간 전의 두 측정 주파수가 해석해를 감싸야 한다.
    const j = measured.points.findIndex(([,v]) => v <= .5);
    const lo = measured.points[j-1][0], hi = measured.points[j][0];
    assert.ok(lo <= r.m.f50 && r.m.f50 <= hi);
    assert.ok(Math.abs(r.m.f50-r.m.edge50) < (hi-lo)/2);
  }
});

test('고정 피치에서 작은 픽셀은 시야, 큰 픽셀은 주기당 표본 수가 부족하다', async () => {
  await checkLab(lab, 'o_mtf.js');
  const passes = patch => { const r = run(patch); return lab.goal.ok(r.m, r.p); };
  assert.ok(!passes({}) && !passes({ na: .9 }) && !passes({ px: 100 }) && !passes({ px: 500 }));
  assert.ok(lab.presets.some(([, patch]) => passes(patch)));
});
