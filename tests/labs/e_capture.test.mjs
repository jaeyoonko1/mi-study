import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, checkLab } from '../../web/src/contract.js';
import { register, match, capture } from '../../web/src/labs/e_capture.js';

const lab = register({});
const run = patch => capture({ ...defaults(lab), ...patch });
const split = [[0, 0, 95], [2, 0, 90], [0, 2, 85], [-2, 0, 80], [0, -2, 75]];
const score = patch => match([[0, 0]], split, { ...defaults(lab), tol: 2, ...patch });

test('다섯 조각은 정답 한 개다. 대응 검출과 과검은 규칙에 따라 바뀐다', () => {
  for (const [patch, count, fp] of [[{}, 5, 4], [{ rule: 'many' }, 5, 0], [{ merge: 2 }, 1, 0]]) {
    const r = score(patch);
    assert.deepEqual([r.hits, r.kept.length, r.fp], [1, count, fp]);
  }
});

test('경계 포함, 허용 오차 0과 무한대, 동점과 거리 동률은 입력 순서', () => {
  assert.equal(score({ tol: 0, rule: 'many' }).fp, 4);
  const p = { ...defaults(lab), tol: 0 };
  const points = [[1, 0, 80], [0, 0, 80], [7, 0, 90]];
  assert.equal(match([[2, 0]], points, p).hits, 0);
  const r = match([[0, 0], [2, 0]], points, { ...p, tol: Infinity });
  assert.deepEqual(r.kept.map(d => d.target), [1, 0, -1]);
  assert.deepEqual(match([[0, 0], [2, 0]], points, { ...p, tol: 1 }).kept.map(d => d.target), [-1, 0, -1]);
  assert.equal(score({ threshold: 95 }).kept.length, 1);
});

test('FROC는 각 임계값의 두 장 합계에서 계산하며 과도한 병합은 이웃 결함을 잃는다', async () => {
  await checkLab(lab, 'e_capture.js');
  const initial = run({}).m;
  assert.equal(lab.mets.find(([key]) => key === 'nuisance')[3](initial.nuisance), '56.25');
  assert.ok(run({ rule: 'many' }).m.fp < initial.fp);
  assert.ok(run({ merge: 2 }).m.count < initial.count);
  assert.ok(run({ tol: 3 }).m.capture > initial.capture);
  assert.ok(run({ threshold: 90 }).m.capture < initial.capture);
  const r = run({ tol: 3, merge: 2, threshold: 60 });
  assert.deepEqual([r.m.capture, r.m.nuisance, r.m.perWafer], [.9, .1, .5]);
  assert.deepEqual(r.curve[0], [0, 0]);
  assert.ok(r.curve.some(([x, y]) => x === r.m.perWafer && y === r.m.capture));
  assert.ok(r.curve.every(([x, y], i) => !i || (x >= r.curve[i-1][0] && y >= r.curve[i-1][1])));
  assert.ok(run({ ...r.p, merge: 8 }).m.capture < r.m.capture);
  assert.ok(run({ ...r.p, threshold: 20 }).m.perWafer > r.m.perWafer);
  const passes = patch => { const v = run(patch); return lab.goal.ok(v.m, v.p); };
  for (const patch of [{}, { tol: 8 }, { merge: 8 }, { rule: 'many' }, { threshold: 0 }]) assert.ok(!passes(patch));
  assert.ok(lab.presets.some(([, patch]) => passes(patch)));
});
