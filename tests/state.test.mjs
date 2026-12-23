import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { defaults } from '../web/src/contract.js';
import { isSampleRun } from '../web/src/legacy.js';
import { openState } from '../web/src/shell/state.js';
import { addRun, formatControl, mountRuns } from '../web/src/shell/runs.js';
import { mountImages } from '../web/src/shell/images.js';
import { mountLevel } from '../web/src/shell/levels.js';

const key = 'mi-lab-v1';
const course = { TR: ['광학', '계측', '내부 결함', 'AI'], defaultTracks: ['광학', '계측', '내부 결함'] };

function prototype(name) {
  const html = readFileSync(new URL('../prototype/' + name, import.meta.url), 'utf8');
  const source = html.slice(html.indexOf('function rng('), html.indexOf('const LABS='));
  const samples = ['const defs=', 'const mk=', 'function sampleRuns'].map(prefix =>
    html.split('\n').find(line => line.startsWith(prefix)));
  return runInNewContext([source, ...samples, '({labs:[LAB_CNR,LAB_D2D,LAB_LR],runs:sampleRuns()})'].join('\n'));
}

const current = prototype('index.html');
const labs = new Map(current.labs.map(lab => [lab.id, lab]));
const nodes = [...labs.keys()].map(id => ({ id, ko: id }));
const [lab, other] = labs.values();
const run = structuredClone(current.runs[0]);

function storage(t, initial, fail = '') {
  const raw = typeof initial === 'string' ? initial : JSON.stringify(initial);
  const data = new Map(raw == null ? [] : [[key, raw]]);
  const warnings = [];
  const open = () => openState(nodes, labs, course, message => warnings.push(message));
  const copies = kind => [...data].filter(([k]) => k.startsWith(key + ':' + kind + ':')).map(([, v]) => v);
  const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      if (fail === 'access') throw new DOMException('blocked', 'SecurityError');
      return {
        getItem(k) {
          if (fail === 'read') throw new Error('blocked');
          return fail === 'verify' && k !== key ? null : data.get(k) ?? null;
        },
        setItem(k, v) {
          if (fail === (k === key ? 'write' : 'backup')) throw new DOMException('full', 'QuotaExceededError');
          data.set(k, v);
        }
      };
    }
  });
  t.after(() => {
    if (before) Object.defineProperty(globalThis, 'localStorage', before);
    else delete globalThis.localStorage;
  });
  return { open, warnings, raw, copies, data };
}

test('신규 상태, 단계 변경과 되돌리기, 선택·화면 설정 저장 및 0 생략', t => {
  const { open, data } = storage(t);
  const { state, save } = open();
  assert.deepEqual(state, { version: 1, levels: {}, tracks: course.defaultTracks, view: 'map',
    lines: false, last: null, params: {}, runs: [], theme: null });
  Object.assign(state, { tracks: ['AI'], view: 'table', lines: true, last: lab.id, theme: 'dark' });
  state.levels[lab.id] = 100;
  assert.equal(save(), true);
  assert.deepEqual(open().state, state);
  state.levels[lab.id] = 0;
  assert.equal(save(), true);
  assert.deepEqual(JSON.parse(data.get(key)).levels, {});
  assert.deepEqual(open().state.levels, {});
});

test('단계 버튼과 되돌리기가 즉시 같은 저장소에 반영된다', t => {
  const { open } = storage(t);
  const root = {};
  let undo;
  mountLevel(root, { ...open(), course: { LV: [[0, '미시작', ''], [30, '인지', '설명']] },
    refresh() {}, toast(text, label, action) { undo = action; } }, nodes[0]);
  root.onclick({ target: { closest: () => ({ dataset: { lv: '30' } }) } });
  assert.deepEqual(open().state.levels, { [lab.id]: 30 });
  undo();
  assert.deepEqual(open().state.levels, {});
});

test('done 뒤 명시적 0 우선, 이전 조건 복구 및 runs:null 정규화', t => {
  const { open, copies } = storage(t, { done: [lab.id, other.id], levels: { [lab.id]: 0 },
    params: { [lab.id]: { ...run.p } }, runs: null, tracks: [] });
  const state = open().state;
  assert.deepEqual(state.levels, { [other.id]: 70 });
  assert.deepEqual(state.params, { [lab.id]: run.p });
  assert.deepEqual(state.tracks, []);
  assert.deepEqual(state.runs, []);
  assert.deepEqual(open().state, state);
  assert.equal(copies('backup').length, 0);
});

test('양쪽 시안의 전체 조건과 seed 7 지표만 sample 상태에서 한 번 분리', t => {
  const candidates = structuredClone([...prototype('index-v1.html').runs, ...current.runs]);
  for (const r of candidates) assert.equal(isSampleRun(r), true);
  candidates[0].m.cnr += 5e-10;
  const user = { ...run, id: 'user', m: { ...run.m, cnr: run.m.cnr + 2e-9 } };
  const changed = { ...run, id: 'changed', p: { ...run.p, gain: 2 } };
  assert.equal(isSampleRun({ ...run, p: { ...run.p, extra: 1 } }), false);
  const { open, copies } = storage(t, { sample: true, levels: { [lab.id]: 100 },
    done: [other.id], runs: [...candidates, user, changed] });
  for (let i = 0; i < 2; i++) {
    const state = open().state;
    assert.deepEqual(state.levels, {});
    assert.deepEqual(state.runs, [user, changed]);
  }
  assert.deepEqual(copies('sample').map(s => JSON.parse(s)), [candidates]);
});

test('사용자가 저장한 동일 조건·지표는 유지', t => {
  const { open } = storage(t, { sample: false, runs: [run] });
  assert.deepEqual(open().state.runs, [run]);
});

for (const initial of ['{broken', 'null', { version: 2, levels: { [lab.id]: 70 } }]) {
  test('손상 또는 미지원 버전 원문 보존 ' + JSON.stringify(initial), t => {
    const { open, copies, raw } = storage(t, initial);
    assert.deepEqual(open().state.levels, {});
    assert.equal(open().state.version, 1);
    assert.deepEqual(copies('backup'), [raw]);
  });
}

test('부분 오류는 원문 백업 후 유효 항목만 유지', t => {
  const { open, copies, raw } = storage(t, { levels: { [lab.id]: 30, [other.id]: 80, fake: 70 },
    tracks: ['AI', 'bad'], last: 'bad', params: { [lab.id]: run.p, [other.id]: { dx: 999 } },
    runs: [run, null, { ...run, id: 'bad', m: {} }, { ...run, id: 'wrong', p: {} },
      { ...run, id: 'broken-time', at: { toString: 1 } }] });
  const state = open().state;
  assert.deepEqual(state.levels, { [lab.id]: 30 });
  assert.deepEqual(state.tracks, ['AI']);
  assert.equal(state.last, null);
  assert.deepEqual(state.params, { [lab.id]: run.p });
  assert.deepEqual(state.runs, [run]);
  assert.deepEqual(open().state, state);
  assert.deepEqual(copies('backup'), [raw]);
});

for (const fail of ['access', 'read', 'backup', 'verify', 'write']) {
  test('저장 실패 시 원본 보존과 메모리 모드 ' + fail, t => {
    const { open, raw, data, warnings } = storage(t, '{bad', fail);
    const { state, save } = open();
    state.theme = 'light';
    assert.equal(save(), false);
    assert.equal(data.get(key), raw);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /저장/);
  });
}

test('기록은 결과 복사본을 저장하고 재열기·삭제·되돌리기 중 새 기록을 보존', t => {
  const { open } = storage(t);
  const actions = [];
  let undo;
  const ctx = { ...open(), labs, nodes, byId: new Map(nodes.map(n => [n.id, n])), session: { tab: 'code' },
    go: id => actions.push(id), sidebar: () => actions.push('side'), refresh: () => actions.push('refresh'),
    toast: (msg, label, fn) => { undo = fn; } };
  const root = { querySelectorAll: selector => selector === '[data-r]' ? [reopen] : [remove] };
  const reopen = { dataset: {} }, remove = { dataset: {} };
  mountRuns(root, ctx).dispose();
  assert.ok(root.innerHTML.includes('data-go="' + lab.id + '"'));
  const result = { p: defaults(lab), m: { ...run.m }, raw: [1] };
  const saved = addRun(ctx, lab, result);
  assert.equal(actions[0], 'side');
  assert.notEqual(saved.p, result.p);
  assert.notEqual(saved.m, result.m);
  assert.deepEqual(open().state.runs, [saved]);
  assert.equal('raw' in saved, false);
  reopen.dataset.r = remove.dataset.d = saved.id;
  const screen = mountRuns(root, ctx);
  reopen.onclick();
  assert.equal(ctx.session.tab, 'lab');
  assert.deepEqual(open().state.params[lab.id], saved.p);
  assert.notEqual(ctx.state.params[lab.id], saved.p);
  assert.equal(actions.at(-1), lab.id);
  remove.onclick();
  assert.deepEqual(open().state.runs, []);
  screen.dispose();
  const later = addRun(ctx, lab, result);
  undo();
  assert.deepEqual(open().state.runs, [later, saved]);
  assert.equal(formatControl({ log: 1 }, -2.5), '0.0032');
  assert.equal(formatControl({ pow: 1, u: '개' }, 5), '32 개');
  assert.equal(formatControl({ seg: [['x', '선택']] }, 'x'), '선택');
});

test('선택·드롭 시 이름을 읽지 않고 입력을 비우며 화면 폐기 때 URL을 반환', t => {
  const urls = [], revoked = [], messages = [];
  t.mock.method(URL, 'createObjectURL', blob => {
    assert.equal('name' in blob, false);
    urls.push('blob:' + urls.length);
    return urls.at(-1);
  });
  t.mock.method(URL, 'revokeObjectURL', url => revoked.push(url));
  const doc = { createElement: tag => ({ tag, append(...children) { this.children = children; } }) };
  const image = new Blob(['x'], { type: 'image/png' });
  Object.defineProperty(image, 'name', { get() { throw new Error('filename read'); } });
  const file = { files: [image], value: 'private.jpg' };
  const drop = { classList: { add() {}, remove() {} } };
  const th = { replaceChildren(...children) { this.children = children; } };
  const root = { ownerDocument: doc, querySelector: s => ({ '#file': file, '#drop': drop, '#th': th })[s] };
  const ctx = { toast: s => messages.push(s) };
  const screen = mountImages(root, ctx);
  file.onchange({ target: file });
  assert.equal(file.value, '');
  drop.ondrop({ preventDefault() {}, dataTransfer: { files: [image, new Blob()] } });
  assert.equal(th.children.length, 2);
  th.children.forEach(({ children: [img, caption] }, i) => {
    assert.equal(img.alt, caption.textContent);
    assert.match(img.alt, new RegExp(String(i + 1) + '$'));
  });
  assert.doesNotMatch(JSON.stringify([root.innerHTML, th, messages]), /private/);
  screen.dispose();
  assert.deepEqual(revoked, urls);
  const again = mountImages(root, ctx);
  assert.equal(th.children.length, 2);
  again.dispose();
  assert.deepEqual(revoked, urls);
});
