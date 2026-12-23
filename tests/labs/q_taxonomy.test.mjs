import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, checkLab } from '../../web/src/contract.js';
import { register, agreement, classify, intensity } from '../../web/src/labs/q_taxonomy.js';

const lab = register({});
const run = patch => classify({ ...defaults(lab), ...patch });

test('합성 영상에서 연결·단선·공극의 경계와 독립 입자·대각선 긁힘을 구별한다', () => {
  const bright = (kind, x, y) => intensity(kind, x, y) > 128;
  const row = (kind, left, right) => Array.from({ length: right-left+1 },
    (_, i) => bright(kind, left+i, 32));
  assert.ok(row('bridge', 15, 48).every(Boolean));
  assert.ok(!row('normal', 15, 48).every(Boolean));
  assert.ok(row('open', 39, 57).every(pixel => !pixel));
  assert.deepEqual([40, 48, 56].map(x => bright('void', x, 30)), [true, false, true]);
  assert.deepEqual([24, 32, 40].map(x => bright('particle', x, 29)), [false, true, false]);
  for (const x of [15, 48, 81]) {
    assert.ok(!bright('scratch', x, Math.round(.53*x + 7)));
    assert.ok(bright('normal', x, Math.round(.53*x + 7)));
  }
});

test('여섯 범주의 완전 일치와 독립인 교차표', () => {
  const table = Array.from({ length: 6 }, (_, i) => Array.from({ length: 6 }, (_, j) => +(i === j)));
  assert.equal(agreement(table).kappa, 1);
  // 각 행을 같은 열 비율로 구성하면 두 라벨은 독립이다.
  const independent = table.map((_, i) => table.map((_, j) => (i + 1) * (j + 1)));
  assert.equal(agreement(independent).kappa, 0);
});

test('일치율 90%라도 정상 90%와 균등 표본의 카파는 다르다', () => {
  const skew = run({ pool: 'normal' }), even = run({ pool: 'even' });
  assert.equal(skew.matrix[0][0], 90);
  assert.equal(skew.m.observed, .9);
  assert.equal(even.m.observed, .9);
  assert.equal(skew.m.kappa, 0);
  assert.ok(Math.abs(even.m.kappa - .88) < 1e-15);
});

test('표본별 답은 한 건씩 행에서 열로 이동하며 여섯 영상의 기준과 대조된다', async () => {
  await checkLab(lab, 'q_taxonomy.js');
  const start = run({});
  assert.ok(!lab.goal.ok(start.m, start.p));
  const solved = run({ A: 'bridge', B: 'particle', C: 'normal', D: 'void', E: 'open', F: 'scratch' });
  assert.equal(solved.m.kappa, 1);
  assert.ok(lab.goal.ok(solved.m, solved.p));
  for (const key of 'ABCDEF') {
    const changed = run({ ...solved.p, [key]: key === 'C' ? 'particle' : 'normal' });
    assert.equal(changed.m.observed, 5 / 6);
    assert.ok(!lab.goal.ok(changed.m, changed.p));
  }
  assert.ok(lab.presets.some(([, patch]) => lab.goal.ok(run(patch).m, run(patch).p)));
});
