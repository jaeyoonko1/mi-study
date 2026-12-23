import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import {
  controls, defaults, labSchema, validateLab, validateParams, createRegistry,
  validateResult, validateRequest, validateMessage, checkLab, progress, runLab
} from '../web/src/contract.js';

const file = 'web/src/labs/demo.js';
const job = '6bffa889-507c-4e9f-b4cc-badffd1e2e69';
const params = { mode: 'A', offset: -0.2 };
const request = { job, id: 'demo', version: 1, params, seed: 7 };
const result = p => ({ p, m: { score: p.offset + 1 } });

function fixture() {
  return {
    id: 'demo', version: 1, level: '물리 근사', engine: ['browser', 'python'],
    why: '조건을 비교한다.', slow: false,
    groups: [{ t: '조건', c: [
      { k: 'mode', ko: '모드', d: 'A', seg: [['A', '가'], ['B', '나']] },
      { k: 'offset', ko: '보정', d: -0.2, min: -0.3, max: 0.5, step: 0.1, u: 'DN' }
    ] }],
    presets: [['초기', {}], ['보정', { offset: 0.3 }]],
    goal: { t: '1 이상', ok: m => m.score >= 1 },
    async run(p, seed, signal) {
      progress(signal, 0.5);
      return result(p);
    },
    views: [{ t: '결과', d() {} }], charts: [],
    mets: [['score', '점수', '', x => x.toFixed(1), 1]],
    code: p => 'print(' + p.offset + ')', limits: ['합성 데이터']
  };
}

test('시안 세 실험의 제어·프리셋과 빈 charts를 다른 realm에서도 읽는다', async () => {
  const html = await readFile(new URL('../prototype/index.html', import.meta.url), 'utf8');
  const labs = runInNewContext(html.slice(html.indexOf('const LAB_CNR='), html.indexOf('const LABS=')) +
    '\n[LAB_CNR, LAB_D2D, LAB_LR]');
  for (const lab of labs) {
    validateLab({ slow: false, ...lab, version: 1, engine: ['browser', 'python'] }, lab.id + '.js');
    for (const [, patch] of lab.presets) validateParams(lab, { ...defaults(lab), ...patch });
  }
  assert.equal(defaults(labs[2]).lr, -2.5);
  assert.equal(defaults(labs[2]).bs, 5);
});

test('제어 순서와 원시 기본값을 보존하고 전송할 범위에는 함수가 없다', () => {
  const lab = fixture();
  assert.deepEqual(controls(lab).map(c => c.k), ['mode', 'offset']);
  assert.deepEqual(defaults(lab), params);
  const schema = labSchema(lab);
  assert.deepEqual(JSON.parse(JSON.stringify(schema)), {
    id: 'demo', version: 1, engine: ['browser', 'python'],
    controls: [{ k: 'mode', seg: ['A', 'B'] }, { k: 'offset', min: -0.3, max: 0.5, step: 0.1 }]
  });
});

test('등록부는 노드 순서를 따르며 파일명 불일치·미등록 노드·중복을 거부한다', () => {
  const nodes = [{ id: 'other' }, { id: 'plain' }, { id: 'demo' }];
  const one = { file, register: fixture };
  const two = { file: 'other.js', register: api => ({ ...fixture(), id: 'other', run: api.run }) };
  const api = { run: fixture().run };
  const labs = createRegistry([one, two], api, nodes);
  assert.deepEqual([...labs.keys()], ['other', 'demo']);
  assert.equal(labs.get('other').run, api.run);
  assert.throws(() => createRegistry([{ ...one, file: 'x.js' }], api, nodes), /x\.js.*id/);
  assert.throws(() => createRegistry([one], api, []), /demo\.js.*id/);
  assert.throws(() => createRegistry([one, one], api, nodes), /demo\.js.*id/);
});

test('모든 필수 필드 누락에 파일과 경로를 붙인다', () => {
  for (const key of Object.keys(fixture())) {
    const lab = fixture();
    delete lab[key];
    assert.throws(() => validateLab(lab, file), e => e.message.includes(file + ' ' + key));
  }
});

test('잘못된 중첩 값은 해당 항목에서 빌드를 막는다', () => {
  for (const [path, mutate] of [
    ['version', l => l.version = 0],
    ['level', l => l.level = '임의'],
    ['engine[1]', l => l.engine[1] = 'browser'],
    ['engine[0]', l => l.engine[0] = 'remote'],
    ['slow', l => l.slow = 1],
    ['groups[0].c[1].k', l => l.groups[0].c[1].k = 'mode'],
    ['groups[0].c[1].step', l => l.groups[0].c[1].step = 0],
    ['groups[0].c[1].max', l => l.groups[0].c[1].max = Infinity],
    ['groups[0].c[1].d', l => l.groups[0].c[1].d = -0.15],
    ['groups[0].c[1]', l => Object.assign(l.groups[0].c[1], { log: 1, pow: 1 })],
    ['groups[0].c[0].seg[1]', l => l.groups[0].c[0].seg[1][0] = 'A'],
    ['groups[0].c[0].d', l => l.groups[0].c[0].d = 'X'],
    ['presets[1][1].extra', l => l.presets[1][1].extra = 0],
    ['presets[1][1].offset', l => l.presets[1][1].offset = 0.55],
    ['goal.ok', l => l.goal.ok = false],
    ['views[0].d', l => l.views[0].d = 1],
    ['charts[0].t', l => l.charts.push({ t: '', d() {} })],
    ['mets[0][4]', l => l.mets[0][4] = 0],
    ['limits[0]', l => l.limits[0] = '   '],
    ['run', l => l.run = 'run']
  ]) {
    const lab = fixture();
    mutate(lab);
    assert.throws(() => validateLab(lab, file), e => e.message.includes(file + ' ' + path), path);
  }
});

test('완전한 입력만 허용하며 부동소수 격자 오차는 수용한다', () => {
  const lab = fixture();
  for (const offset of [-0.3, 0.1 + 0.2, 0.5]) validateParams(lab, { mode: 'B', offset });
  for (const p of [null, [], { mode: 'A' }, { ...params, extra: 1 }, { ...params, mode: 'X' },
    ...[NaN, Infinity, '0', false, 0.51, -0.31, 0.001].map(offset => ({ ...params, offset }))]) {
    assert.throws(() => validateParams(lab, p), /params/);
  }
});

test('빌드 검사는 기본과 각 프리셋을 기본값에 독립 적용하고 반환형까지 검사한다', async () => {
  const lab = fixture();
  lab.presets.push(['모드', { mode: 'B' }]);
  const seen = [];
  const run = lab.run;
  lab.run = (...args) => { seen.push(args[0]); return run(...args); };
  await checkLab(lab, file);
  assert.deepEqual(seen, [params, params, { mode: 'A', offset: 0.3 }, { mode: 'B', offset: -0.2 }]);
  for (const [path, mutate] of [
    ['run', l => l.run = p => result(p)],
    ['result.m.score', l => l.run = async p => ({ p, m: { score: NaN } })],
    ['code', l => l.code = p => p.offset > 0 ? 42 : 'print(1)'],
    ['goal.ok', l => l.goal.ok = () => 1],
    ['mets[0][3]', l => l.mets[0][3] = () => undefined]
  ]) {
    const bad = fixture();
    mutate(bad);
    await assert.rejects(checkLab(bad, file), e => e.message.includes(file) && e.message.includes(path), path);
  }
});

test('요청과 메시지는 같은 job·실험·입력·버전에만 유효하다', () => {
  const lab = fixture();
  validateRequest(lab, request);
  for (const patch of [{ job: '' }, { id: 'other' }, { version: 2 }, { seed: -1 }, { seed: 2 ** 32 },
    { seed: 0.5 }, { params: {} }, { path: 'unknown' }]) {
    assert.throws(() => validateRequest(lab, { ...request, ...patch }));
  }
  const done = { job, type: 'result', result: result(params) };
  for (const msg of [done, { job, type: 'progress', fraction: 0 }, { job, type: 'error', message: '실패' }]) {
    validateMessage(lab, request, msg);
  }
  for (const msg of [{ ...done, job: 'old' }, { job, type: 'other' }, { job, type: 'error', message: '' },
    { job, type: 'progress', fraction: 1.1 }, { ...done, result: result({ ...params, offset: 0 }) }]) {
    assert.throws(() => validateMessage(lab, request, msg));
  }
});

test('지표 누락, 잘린 영상, 잘못된 곡선과 비유한 출력을 거부한다', () => {
  const lab = fixture();
  for (const patch of [{ m: {} }, { W: 2, H: 1, raw: [1], dif: [0, 0], cur: [] },
    { W: 1, H: 1, A: [1], Bb: [1], D: [0], cls: [3] },
    { G: 2, map: [0.2], va: [], lt: [], lv: [] }, { cur: [[1, NaN]] }]) {
    assert.throws(() => validateResult(lab, params, { ...result(params), ...patch }), /result/);
  }
});

test('48개 지름과 현재 POD가 일치해야 하고 영상 필드 일부만 오면 거부한다', () => {
  const lab = fixture();
  lab.groups[0].c.push({ k: 'size', ko: '지름', d: 100, min: 30, max: 500, step: 10 });
  lab.mets = [['pod', '검출률', '%', String, 1]];
  const p = { ...params, size: 100 };
  const cur = Array.from({ length: 48 }, (_, i) => [30 + 10 * i, i < 7 ? 0 : 0.9]);
  const r = { p, m: { pod: 0.9 }, W: 1, H: 1, raw: [42], dif: [-1], cur };
  validateResult(lab, p, r);
  assert.throws(() => validateResult(lab, p, { ...r, m: { pod: 0.8 } }), /result.m.pod/);
  assert.throws(() => validateResult(lab, p, { ...r, cur: cur.slice(1) }), /result.cur/);
  assert.throws(() => validateResult(lab, p, { p, m: r.m, dif: [-1] }), /result.W/);
  cur[47][0] = 499;
  assert.throws(() => validateResult(lab, p, r), /result.cur\[47\]/);
});

test('끝나지 않은 Promise 대기 중에도 취소하면 즉시 거부하고 늦은 진행은 무시한다', { timeout: 1000 }, async () => {
  const controller = new AbortController();
  const lab = fixture();
  const seen = [];
  lab.run = () => new Promise(() => {});
  const pending = runLab(lab, params, 7, controller.signal, value => seen.push(value));
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.throws(() => progress(controller.signal, 1), { name: 'AbortError' });
  assert.deepEqual(seen, [0]);
});

test('동시 실행 진행률을 격리하고 역행·범위 초과·취소를 전파한다', async () => {
  const a = new AbortController(), b = new AbortController();
  const left = [], right = [];
  const lab = fixture();
  lab.run = async (p, seed, signal) => {
    await Promise.resolve();
    progress(signal, seed / 10);
    return result(p);
  };
  await Promise.all([runLab(lab, params, 2, a.signal, n => left.push(n)),
    runLab(lab, params, 7, b.signal, n => right.push(n))]);
  assert.deepEqual(left, [0, 0.2, 1]);
  assert.deepEqual(right, [0, 0.7, 1]);
  for (const n of [NaN, -1, 1.1, 0.1]) {
    lab.run = async (p, seed, signal) => { progress(signal, 0.5); progress(signal, n); return result(p); };
    await assert.rejects(runLab(lab, params, 7, a.signal, () => {}), /progress/);
  }
  const pending = runLab(fixture(), params, 7, a.signal, () => {});
  a.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  await assert.rejects(runLab(fixture(), params, 7, a.signal, () => {}), { name: 'AbortError' });
});
