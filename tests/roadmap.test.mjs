import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { runInNewContext } from 'node:vm';
import { level, path, next, average, bar, mountLevel } from '../web/src/shell/levels.js';
import { mountConcept } from '../web/src/shell/concept.js';

// Inspect the pure calculations without extending the shell's public API.
const home = new URL('../web/src/shell/home.js?roadmap-test', import.meta.url).href;
const hook = registerHooks({
  load(url, context, load) {
    const result = load(url, context);
    if (url !== home) return result;
    return { ...result, source: result.source + '\nexport { layout, link, edges, roadmap };' };
  }
});
const { layout, link, edges, roadmap, mountHome } = await import(home).finally(() => hook.deregister());

const html = await readFile(new URL('../prototype/index.html', import.meta.url), 'utf8');
const part = (start, end) => html.slice(html.indexOf(start), html.indexOf(end, html.indexOf(start)));
const ref = runInNewContext([
  part('const STAGES=', '/* 실습 매니페스트'),
  part('const LAYERS=', '\n{'),
  part('const esc=', 'const I='),
  'const S={levels:{}}, LABS={};',
  part('const lv=', 'const save='),
  part('const bar=', 'function setLv'),
  part('const EX=', 'const defs='),
  part('function read(n)', 'function bindTp'),
  '({N, S, topic, layout, link, read})'
].join('\n'));
const nodes = structuredClone(ref.N).map((n, order) => ({ ...n, order }));
const byId = new Map(nodes.map(n => [n.id, n]));
const course = JSON.parse(await readFile(new URL('../web/src/course.json', import.meta.url), 'utf8'));

function context() {
  return {
    nodes, byId, course, topics: new Map(), labs: new Map(),
    state: { tracks: [...course.defaultTracks], levels: {}, view: 'map', lines: false, last: nodes[0].id }
  };
}

test('5층 10영역 75개 카드의 좌표·그룹·높이와 양방향 곡선이 시안과 같다', () => {
  const g = layout(nodes, course);
  assert.deepEqual([g.bands.length, g.doms.length, Object.keys(g.pos).length], [5, 10, 75]);
  assert.deepEqual(g, structuredClone(ref.layout(ref.N)));
  for (const n of nodes) {
    for (const id of n.pre) {
      const a = g.pos[id], b = g.pos[n.id];
      assert.equal(link(a, b), ref.link(a, b));
      assert.equal(link(b, a), ref.link(b, a));
    }
  }
});

test('과정 밖 재귀 선행은 포함하고 rec는 제외한다. 추천은 원래 순서와 30·70 경계를 따른다', () => {
  const list = [
    { id: 'goal', tier: '선택', pre: ['middle', 'core'], rec: ['extra'] },
    { id: 'core', tier: 'core', pre: [] },
    { id: 'middle', tier: '밖', pre: ['first'] },
    { id: 'first', tier: '밖', pre: [] },
    { id: 'extra', tier: '밖', pre: [] }
  ];
  const state = { tracks: [], levels: {} };
  assert.deepEqual(path(list, state), new Set(['core']));
  state.tracks.push('선택');
  assert.deepEqual(path(list, state), new Set(['goal', 'middle', 'first', 'core']));
  assert.equal(next(list, state), list[1]);
  state.levels.core = 70;
  assert.equal(next(list, state), list[3]);
  state.levels.first = 30;
  assert.equal(next(list, state), list[2]);
  state.levels.middle = 30;
  assert.equal(next(list, state), list[0]);
  state.levels.goal = 30;
  assert.equal(next(list, state), list[0]);
  state.levels.goal = 70;
  assert.equal(next(list, state), list[2]);
  state.levels.middle = 100;
  state.levels.first = 70;
  assert.equal(next(list, state), null);
  assert.equal(average(list.slice(0, 4), state), 78);
  assert.equal(average([], state), 0);
});

test('선택한 카드의 선행·후속 선과 내 과정 전체 연결을 구분한다', () => {
  const ctx = context(), g = layout(nodes, course);
  const selected = nodes.find(n => n.pre.length && nodes.some(m => m.pre.includes(n.id)));
  ctx.state.last = selected.id;
  const mine = path(nodes, ctx.state);
  const svg = edges(ctx, g, mine);
  assert.equal(svg.match(/class="trunk"/g).length, 15);
  assert.doesNotMatch(svg, /class="all"/);
  for (const id of selected.pre) {
    assert.ok(svg.includes(`class="pre" d="${ref.link(g.pos[id], g.pos[selected.id])}"`));
  }
  for (const n of nodes.filter(n => n.pre.includes(selected.id))) {
    assert.ok(svg.includes(`class="nxt" d="${ref.link(g.pos[selected.id], g.pos[n.id])}"`));
  }
  ctx.state.lines = true;
  const all = nodes.filter(n => mine.has(n.id)).flatMap(n => n.pre.map(id => ref.link(g.pos[id], g.pos[n.id])));
  assert.deepEqual([...edges(ctx, g, mine).matchAll(/class="all" d="([^"]+)"/g)].map(m => m[1]), all);
});

test('지도는 과정 밖을 흐리게 표시하고 단계표와 개수·평균은 내 과정만 센다', () => {
  const ctx = context(), g = layout(nodes, course);
  const mine = path(nodes, ctx.state);
  const active = nodes.filter(n => mine.has(n.id));
  const outside = nodes.find(n => !mine.has(n.id));
  ctx.state.levels = { [active[0].id]: 30, [active[1].id]: 70, [outside.id]: 100 };
  const map = roadmap(ctx, g, mine);
  assert.equal(map.match(/class="card /g).length, 75);
  assert.equal(map.match(/ off" data-n=/g).length, 75 - mine.size);
  assert.deepEqual([...map.matchAll(/점 <b>(\d+)<\/b>/g)].map(m => +m[1]), [mine.size - 2, 1, 1, 0]);
  const means = course.STAGES.map((_, st) => average(active.filter(n => n.st === st), ctx.state));
  assert.deepEqual([...map.matchAll(/평균 (\d+)점/g)].map(m => +m[1]), means);
  ctx.state.view = 'table';
  const table = roadmap(ctx, g, mine);
  assert.deepEqual([...table.matchAll(/<tr data-n="([^"]+)" tabindex="0"/g)].map(m => m[1]),
    active.sort((a, b) => a.st - b.st).map(n => n.id));
  assert.ok(!table.includes(`data-n="${outside.id}"`));
});

test('단계 저장과 되돌리기는 각각 즉시 저장·갱신하고 같은 점수는 무시한다', () => {
  const ctx = context(), root = {}, n = nodes[0], calls = [];
  let undo;
  ctx.save = () => calls.push(['save', level(ctx.state, n.id)]);
  ctx.refresh = () => calls.push(['refresh', level(ctx.state, n.id)]);
  ctx.toast = (text, label, action) => { calls.push([text, label]); undo = action; };
  mountLevel(root, ctx, n);
  const click = lv => root.onclick({ target: { closest: () => ({ dataset: { lv } }) } });
  click('0');
  assert.deepEqual(calls, []);
  click('70');
  assert.equal(bar(ctx.state, n.id).match(/class="on"/g).length, 2);
  undo();
  assert.deepEqual(ctx.state.levels, {});
  assert.deepEqual(calls, [
    ['save', 70], ['refresh', 70], ['70점 · 실무에 써먹는다', '되돌리기'], ['save', 0], ['refresh', 0]
  ]);
});

test('147개 주제의 네 점수별 본문·단계·관계·실험 안내가 시안과 일치한다', () => {
  const ctx = context();
  let count = 0;
  for (const n of nodes) {
    for (let i = 0; i < n.src.length; i++) {
      count++;
      ctx.topics.set(n.id, i);
      ref.topic[n.id] = i;
      for (const [value] of course.LV) {
        ctx.state.levels[n.id] = ref.S.levels[n.id] = value;
        const root = {};
        const screen = mountConcept(root, ctx, n, 'page');
        // The prototype inserts raw node names in links, including the ampersand in Gauge R&R.
        const normalize = markup => markup.replaceAll('&#38;', '&');
        assert.equal(normalize(root.innerHTML), normalize(ref.read(n)), n.id + '/' + i + '/' + value);
        screen.dispose();
      }
    }
  }
  assert.equal(count, 147);
});

test('상세에서 주제를 바꾸면 페이지도 같은 주제와 체화 예시를 표시한다', () => {
  const ctx = context(), n = nodes.find(n => n.src.length > 1);
  const panel = {}, page = {};
  const screen = mountConcept(panel, ctx, n, 'panel');
  panel.onclick({ target: { closest: () => ({ dataset: { tp: '1' } }) } });
  assert.equal(ctx.topics.get(n.id), 1);
  ctx.labs.set(n.id, {});
  mountConcept(page, ctx, n, 'page');
  assert.ok(page.innerHTML.includes(panel.innerHTML.split('<h3 class="ih">')[0]));
  assert.doesNotMatch(page.innerHTML, /이 노드의 실험은 아직 없습니다/);
  assert.doesNotMatch(panel.innerHTML, /data-go=/);
  screen.dispose();
  assert.equal(panel.onclick, null);
});

test('노드를 열었다가 로드맵으로 돌아오면 시안처럼 확대 배율이 유지된다', () => {
  const ctx = { ...context(), session: {} };
  const el = () => ({
    clientWidth: 800, clientHeight: 600, dataset: {}, style: {}, classList: { contains: () => false, add() {}, remove() {} },
    addEventListener(type, fn) { this[type] = fn; },
    querySelectorAll: () => [],
    querySelector(key) { return this[key] ??= el(); }
  });
  const root = el();
  const screen = mountHome(root, ctx);
  root['.road']['#zp'].click();
  const scaled = root['.road']['#world'].style.transform;
  screen.dispose();
  const returned = el();
  const again = mountHome(returned, ctx);
  assert.equal(returned['.road']['#world'].style.transform, scaled);
  again.dispose();
});
