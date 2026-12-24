import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { mountBench } from '../web/src/shell/bench.js';

function bench(t, slow = false) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const elements = new Map();
  function find(key) {
    const classes = new Set();
    if (!elements.has(key)) elements.set(key, {
      textContent: '', style: { setProperty() {} }, classList: {
        toggle(name, on) { if (on) classes.add(name); else classes.delete(name); },
        remove(name) { classes.delete(name); },
        contains(name) { return classes.has(name); }
      },
      dataset: { k: 'x' }, setAttribute() {}, querySelector: find
    });
    return elements.get(key);
  }
  const root = { style: {}, querySelector: find, querySelectorAll: key =>
    key === 'input[type=range]' ? [find('input')] : [] };
  const jobs = [], shown = [];
  const lab = {
    id: 'demo', engine: ['browser'], slow, presets: [], limits: [], goal: { ok: () => true },
    groups: [{ c: [{ k: 'x', min: 0, max: 100, step: 1, d: 0 }] }],
    mets: [['y', '값', '', String, 1]], views: [{ d: (_, r) => shown.push(r.p.x) }], charts: []
  };
  const ctx = { state: { params: {}, runs: [] }, session: { engine: 'browser' },
    toast() {}, save() {}, sidebar() {},
    execute(engine, id, p, seed, signal, progress) {
      const { promise, resolve, reject } = Promise.withResolvers();
      jobs.push({ signal, progress, x: p.x, finish: () => resolve({ p, m: { y: p.x } }), reject });
      return promise;
    }
  };
  const screen = mountBench(root, ctx, lab, lab);
  t.after(screen.dispose);
  const input = x => {
    find('input').value = x;
    find('input').oninput();
    t.mock.timers.tick(0);
  };
  return { screen, ctx, jobs, shown, input, find };
}

test('짧은 계산은 순서대로 그리고 최신 값만 대기하며 최종 결과만 저장·고정한다', async t => {
  const { screen, ctx, jobs, shown, input, find } = bench(t);
  jobs[0].finish();
  await Promise.resolve();
  input(1);
  input(2);
  input(3);
  assert.equal(find('[data-m="y"]').textContent, '0');
  assert.equal(jobs.length, 2);
  assert.equal(jobs[1].signal.aborted, false);
  jobs[1].finish();
  await Promise.resolve();
  assert.deepEqual(shown, [0, 1]);
  assert.deepEqual(jobs.map(j => j.x), [0, 1, 3]);
  screen.redraw();
  screen.saveRun();
  screen.pin();
  assert.equal(find('#sv').disabled, true);
  assert.equal(find('#pin').disabled, true);
  assert.equal(ctx.state.runs.length, 0);
  assert.ok(!ctx.session.base);
  jobs[2].finish();
  await Promise.resolve();
  screen.saveRun();
  screen.pin();
  assert.equal(ctx.state.runs[0].p.x, 3);
  assert.equal(ctx.session.base.p.x, 3);
});

test('150 ms를 넘긴 계산만 진행 표시하고 새 입력이 있으면 취소한다', async t => {
  const { jobs, shown, input, find } = bench(t);
  const status = find('#goal .st');
  jobs[0].progress(0.5);
  t.mock.timers.tick(150);
  assert.doesNotMatch(status.textContent, /계산 중/);
  t.mock.timers.tick(1);
  assert.match(status.textContent, /계산 중 50%/);
  input(1);
  assert.ok(jobs[0].signal.aborted);
  input(2);
  t.mock.timers.tick(151);
  assert.ok(jobs[1].signal.aborted);
  jobs[2].finish();
  jobs[1].finish();
  jobs[0].reject(new Error('늦은 실패'));
  await Promise.resolve();
  assert.deepEqual(shown, [2]);
  assert.equal(status.textContent, '달성');
});

test('느린 실험은 110 ms 대기하고 탭 이탈 뒤에는 그리지 않는다', async t => {
  const { screen, jobs, shown, input } = bench(t, true);
  input(1);
  input(2);
  assert.ok(jobs[0].signal.aborted);
  t.mock.timers.tick(109);
  assert.equal(jobs.length, 1);
  t.mock.timers.tick(1);
  assert.equal(jobs[1].x, 2);
  screen.dispose();
  jobs[1].finish();
  await Promise.resolve();
  assert.deepEqual(shown, []);
});

test('안내 명령·코드·키워드는 같은 고정폭 글꼴을 쓰고 새 기본 포트와 변경 방법을 안내한다', () => {
  const css = readFileSync('web/src/shell/style.css', 'utf8');
  assert.ok(css.includes('.kw,code,pre{font-family:"JetBrains Mono",Consolas,"Noto Sans KR",monospace}'));
  const source = readFileSync('web/src/shell/guide.js', 'utf8');
  assert.ok(source.includes('http://127.0.0.1:8931/'));
  assert.ok(source.includes('--port'));
});

test('다음 계산의 진행·실패에는 이전 성공 색이 남지 않고 마지막 영상과 지표는 보존된다', async t => {
  const { jobs, input, find, screen, shown } = bench(t);
  jobs[0].finish();
  await Promise.resolve();
  const goal = find('#goal');
  assert.ok(goal.classList.contains('ok'));
  input(1);
  jobs[1].reject(new Error('실패'));
  await Promise.resolve();
  screen.redraw();
  assert.equal(find('#goal .st').textContent, '계산 실패');
  assert.equal(goal.classList.contains('ok'), false);
  assert.equal(find('[data-m="y"]').textContent, '0');
  assert.deepEqual(shown, [0, 0]);
  assert.ok(find('#sv').disabled && find('#pin').disabled);
  input(2);
  jobs[2].finish();
  await Promise.resolve();
  assert.ok(goal.classList.contains('ok'));
  input(3);
  t.mock.timers.tick(151);
  assert.equal(goal.classList.contains('ok'), false);
});
