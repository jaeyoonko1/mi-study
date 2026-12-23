import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { checkLab, defaults, progress, runLab } from '../web/src/contract.js';
import { register, gradient, objective } from '../web/src/labs/l_basics.js';

const lab = register({ progress });
const html = await readFile(new URL('../prototype/index.html', import.meta.url), 'utf8');
const original = runInNewContext(
  html.slice(html.indexOf('function rng('), html.indexOf('function erf(')) +
  html.slice(html.indexOf('const LAB_LR='), html.indexOf('const LABS=')) + '\nLAB_LR'
);
const plain = obj => JSON.parse(JSON.stringify(obj));

test('시안 문구, 조절 값, 목표, 프리셋과 표시 형식을 유지한다', async () => {
  await checkLab(lab, 'web/src/labs/l_basics.js');
  for (const key of ['why', 'slow', 'level', 'groups', 'presets', 'goal', 'views', 'charts', 'mets', 'limits']) {
    assert.deepEqual(plain(lab[key]), plain(original[key]), key);
  }
  for (const [i, metric] of lab.mets.entries()) {
    assert.equal(metric[3](0.12345), original.mets[i][3](0.12345));
  }
});

test('BCE와 감쇠의 모든 가중치·편향 기울기가 중앙차분과 일치한다', () => {
  const data = [[0.2, -0.7, 1], [0.8, 0.1, 0], [-0.35, 0.5, 1]];
  const w = Float64Array.from({ length: 13 }, (_, i) => (i - 5) / 10);
  const wd = 0.025, h = 1e-5;
  const g = gradient(w, data, wd);
  assert.equal(g.length, w.length);
  for (let i = 0; i < w.length; i++) {
    const plus = w.slice(), minus = w.slice();
    plus[i] += h;
    minus[i] -= h;
    const numeric = (objective(plus, data, wd) - objective(minus, data, wd)) / (2 * h);
    assert.ok(Math.abs(g[i] - numeric) <= 1e-6, 'w[' + i + ']');
  }
});

for (const [i, [label, patch]] of [['기본값', {}], ...lab.presets].entries()) {
  test(label + ' 시안 계산과 에폭별 진행률', async () => {
    const p = { ...defaults(lab), ...patch };
    const fractions = [];
    const r = await runLab(lab, p, 7, new AbortController().signal, f => fractions.push(f));
    assert.equal(r.G, 72);
    assert.equal(r.map.length, r.G ** 2);
    for (const [rows, count, width] of [[r.va, 400, 3], [r.lt, p.ep + 1, 2], [r.lv, p.ep + 1, 2]]) {
      assert.equal(rows.length, count);
      assert.ok(rows.every(row => row.length === width && row.every(Number.isFinite)));
    }
    const ref = original.run(p, 7);
    for (const key of ['m', 'lv', 'lt', 'va', 'G']) assert.deepEqual(r[key], plain(ref[key]), key);
    assert.deepEqual(r.map.map(Math.fround), Array.from(ref.map));
    assert.equal(lab.goal.ok(r.m, p), [false, false, true, false, true][i]);
    assert.deepEqual(fractions, Array.from({ length: p.ep + 1 }, (_, j) => j / p.ep));
    assert.ok(lab.code(p).includes(String(10 ** p.lr)));
  });
}

test('에폭 중 취소 신호를 받으면 더 진행하지 않는다', async () => {
  const controller = new AbortController();
  const seen = [];
  const pending = runLab(lab, defaults(lab), 7, controller.signal, f => {
    seen.push(f);
    if (f > 0) controller.abort();
  });
  await assert.rejects(pending, { name: 'AbortError' });
  assert.deepEqual(seen, [0, 1 / 40]);
});
