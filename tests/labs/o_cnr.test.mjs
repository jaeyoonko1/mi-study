import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults } from '../../web/src/contract.js';
import { register, forward } from '../../web/src/labs/o_cnr.js';

test('강의의 기본 명시야와 90% 도달 지름, 낮은 노출과 임계값 양 끝', () => {
  const lab = register({});
  const p = defaults(lab);
  const { m, cur } = forward(p);
  assert.equal(m.cnr.toFixed(2), '4.80');
  assert.equal(m.psf.toFixed(1), '359.4');
  assert.deepEqual(cur.find(([, rate]) => rate >= .9), [250, .95]);
  assert.deepEqual([180, 200, 220, 240, 250, 260, 270].map(d => cur[(d - 30) / 10][1]),
    [28, 110, 231, 347, 380, 389, 400].map(hits => hits / 400));
  assert.equal(forward({ ...p, expo: 1500 }).m.cnr.toFixed(2), '2.36');
  const strict = forward({ ...p, k: 8 });
  const loose = forward({ ...p, k: 3 });
  assert.ok(strict.m.pod < m.pod && m.pod < loose.m.pod);
  assert.ok(loose.cur.every(([, rate], i) => rate >= strict.cur[i][1]));
});
