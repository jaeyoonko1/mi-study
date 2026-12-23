import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults } from '../../web/src/contract.js';
import { register, diePair } from '../../web/src/labs/r_reference.js';

test('정렬한 무잡음 다이와 최대 어긋남의 차영상 잔차, 임계값 방향', () => {
  const p = { ...defaults(register({})), dx: 0, dy: 0, br: 0, ns: 0 };
  const aligned = diePair(p);
  assert.equal(aligned.m.fp, 0);
  const shifted = diePair({ ...p, dx: 1.5, th: 5 });
  assert.ok(shifted.m.rms > aligned.m.rms);
  assert.ok(shifted.D.filter(x => Math.abs(x) > 5).length >
    shifted.D.filter(x => Math.abs(x) > 90).length);
});
