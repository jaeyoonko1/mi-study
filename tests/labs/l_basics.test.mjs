import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, progress, runLab } from '../../web/src/contract.js';
import { register } from '../../web/src/labs/l_basics.js';

test('판정 임계값 양 끝에서 검증 손실은 같고 Capture는 감소한다', async () => {
  const lab = register({ progress });
  const run = t => runLab(lab, { ...defaults(lab), t }, 7, new AbortController().signal, () => {});
  const low = await run(.05), high = await run(.95);
  assert.equal(low.m.vl, high.m.vl);
  assert.ok(low.m.cap > high.m.cap);
});
