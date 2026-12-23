import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { progress } from '../web/src/contract.js';
import { createExecutor } from '../web/src/engine/browser.js';
import { startWorker } from '../web/src/engine/worker.js';
import { createPython } from '../web/src/engine/python.js';

const lab = {
  id: 'demo', version: 1, engine: ['browser', 'python'],
  groups: [{ c: [{ k: 'x', min: 0, max: 10, step: 1, d: 2 }] }], mets: [['y']],
  async run(p, seed, signal) {
    assert.ok(Object.isFrozen(p));
    progress(signal, 0.5);
    return { p, m: { y: p.x + seed } };
  }
};
const labs = new Map([[lab.id, lab]]);
const params = { x: 2 };
const result = { p: params, m: { y: 9 } };
const req = { job: crypto.randomUUID(), id: 'demo', version: 1, params, seed: 7 };
const source = '/* 실험 */';
const base64 = Buffer.from(source).toString('base64');

function replace(t, name, value) {
  const before = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  t.after(() => {
    if (before) Object.defineProperty(globalThis, name, before);
    else delete globalThis[name];
  });
}

function harness(t, client = null) {
  const workers = [], blobs = [], revoked = [], fallback = [], fractions = [];
  t.mock.method(URL, 'createObjectURL', blob => 'blob:' + blobs.push(blob));
  t.mock.method(URL, 'revokeObjectURL', url => revoked.push(url));
  replace(t, 'Worker', class {
    sent = [];
    terminated = 0;
    constructor(url) { this.url = url; workers.push(this); }
    postMessage(data) { this.sent.push(structuredClone(data)); }
    terminate() { this.terminated++; }
    receive(data) { this.onmessage({ data }); }
    ready() { this.receive({ type: 'ready' }); return this.sent[0]; }
  });
  const execute = createExecutor(labs, base64, client, reason => fallback.push(reason));
  const controller = new AbortController();
  const run = (p = params) => execute(client ? 'python' : 'browser', 'demo', p, 7,
    controller.signal, x => fractions.push(x));
  return { run, controller, workers, blobs, revoked, fallback, fractions };
}

test('Worker 진입점은 ready 이후 검증·진행·결과 또는 오류를 전송', async t => {
  const messages = [];
  const scope = { postMessage: msg => messages.push(msg) };
  replace(t, 'self', scope);
  startWorker(labs);
  assert.deepEqual(messages, [{ type: 'ready' }]);
  await scope.onmessage({ data: req });
  assert.deepEqual(messages.slice(1, 4), [0, 0.5, 1].map(fraction => ({ job: req.job, type: 'progress', fraction })));
  assert.deepEqual(messages[4], { job: req.job, type: 'result', result });
  await scope.onmessage({ data: { ...req, seed: -1 } });
  assert.equal(messages[5].type, 'error');
  assert.equal(messages[5].job, req.job);
  assert.match(messages[5].message, /seed/);
});

test('UTF-8 Blob, ready 한 번, 조건 스냅샷, 타 작업 무시, 성공 후 Worker 재사용', async t => {
  const h = harness(t);
  const p = { ...params };
  const pending = h.run(p);
  p.x = 9;
  const [worker] = h.workers;
  assert.equal(await h.blobs[0].text(), source);
  assert.equal(h.blobs[0].type, 'text/javascript');
  assert.deepEqual(worker.sent, []);
  const { job } = worker.ready();
  worker.ready();
  assert.deepEqual(worker.sent, [{ ...req, job }]);
  assert.deepEqual(h.revoked, [worker.url]);
  worker.receive({ job: 'other', type: 'error', message: 'ignore' });
  worker.receive({ job, type: 'progress', fraction: 0.4 });
  worker.receive({ job, type: 'result', result });
  assert.deepEqual(await pending, result);
  assert.deepEqual(h.fractions, [0.4]);
  assert.equal(worker.terminated, 0);
  const again = h.run({ x: 4 });
  assert.equal(h.workers.length, 1);
  const next = worker.sent[1];
  assert.notEqual(next.job, job);
  worker.receive({ job, type: 'result', result });
  worker.receive({ job: next.job, type: 'result', result: { p: next.params, m: { y: 11 } } });
  assert.equal((await again).m.y, 11);
  assert.deepEqual(h.revoked, [worker.url]);
});

test('ready 전후 취소 및 늦은 성공·오류·진행 무시, 미리 취소 시 생성하지 않음', async t => {
  const h = harness(t);
  const [a, b] = [h.run(), h.run()];
  const { job } = h.workers[1].ready();
  const late = h.workers[1].onmessage;
  h.controller.abort('changed');
  for (const promise of [a, b, h.run()]) await assert.rejects(promise, { name: 'AbortError' });
  late({ data: { job, type: 'result', result } });
  late({ data: { job, type: 'error', message: 'late' } });
  late({ data: { job, type: 'progress', fraction: 1 } });
  assert.deepEqual(h.fractions, []);
  assert.deepEqual(h.workers.map(w => w.terminated), [1, 1]);
  assert.deepEqual(h.revoked.sort(), ['blob:1', 'blob:2']);
});

test('입력·결과 오류, 역행, Worker 로드 및 메시지 실패 시 자원 정리', async t => {
  const h = harness(t);
  await assert.rejects(h.run({ x: -1 }), /params.x/);
  assert.equal(h.workers.length, 0);
  for (const type of ['result', 'error', 'progress', 'onerror', 'onmessageerror']) {
    const pending = h.run();
    const w = h.workers.at(-1);
    if (type.startsWith('on')) w[type]({ preventDefault() {} });
    else {
      const { job } = w.ready();
      if (type === 'progress') w.receive({ job, type, fraction: 0.8 });
      w.receive({ job, type, ...({
        result: { result: { ...result, p: { x: 3 } } }, error: { message: 'failed' }, progress: { fraction: 0.1 }
      })[type] });
    }
    await assert.rejects(pending);
    assert.equal(w.terminated, 1);
  }
  assert.equal(h.revoked.length, 5);
  replace(t, 'Worker', class { constructor() { throw new Error('blocked'); } });
  await assert.rejects(h.run(), /blocked/);
  assert.equal(h.revoked.length, 6);
});

test('Python 단절 시 새 job과 원래 입력으로 한 번만 전환, 이전 진행률 역행 방지', async t => {
  let original, late;
  const h = harness(t, { async run(request, signal, emit) {
    original = request;
    late = emit;
    emit({ job: request.job, type: 'progress', fraction: 0.6 });
    throw new TypeError('disconnected');
  } });
  const p = { ...params };
  const pending = h.run(p);
  p.x = 4;
  await setImmediate();
  assert.equal(h.fallback.length, 1);
  const w = h.workers[0];
  const { job } = w.ready();
  assert.notEqual(job, original.job);
  assert.deepEqual(w.sent[0], { ...req, job });
  late({ job: original.job, type: 'progress', fraction: 1 });
  for (const fraction of [0, 0.5, 1]) w.receive({ job, type: 'progress', fraction });
  w.receive({ job, type: 'result', result });
  assert.deepEqual(await pending, result);
  assert.deepEqual(h.fractions, [0.6, 1]);
});

test('Python의 정상 결과, 잘못된 메시지와 계산 오류는 브라우저 재시도 없음', { timeout: 3000 }, async t => {
  let message;
  const h = harness(t, { async run({ job }, signal, emit) {
    emit({ job: 'old', type: 'error', message: 'ignore' });
    emit({ job, ...message });
  } });
  message = { type: 'result', result };
  assert.deepEqual(await h.run(), result);
  message = { type: 'error', message: '계산 실패' };
  await assert.rejects(h.run(), /계산 실패/);
  message = { type: 'progress', fraction: 2 };
  await assert.rejects(h.run(), /fraction/);
  message = { job: undefined, type: 'result', result };
  await assert.rejects(h.run(), /job/);
  assert.equal(h.fallback.length + h.workers.length, 0);
});

test('Python 전송이 늦게 끝나도 취소 즉시 종료하고 후속 메시지를 무시', async t => {
  const transport = Promise.withResolvers();
  let late;
  const h = harness(t, { run({ job }, signal, emit) {
    late = () => emit({ job, type: 'progress', fraction: 1 });
    return transport.promise;
  } });
  const pending = h.run();
  h.controller.abort('changed');
  const outcome = await Promise.race([pending.catch(e => e.name), setImmediate('waiting')]);
  late();
  transport.resolve();
  assert.equal(outcome, 'AbortError');
  assert.deepEqual(h.fractions, []);
  assert.equal(h.fallback.length + h.workers.length, 0);
});

function python(t, handler) {
  replace(t, 'location', new URL('http://127.0.0.1:8931/'));
  replace(t, 'fetch', handler);
  return createPython('test-token');
}

test('file, 다른 출처, 토큰 없음은 요청 금지', t => {
  replace(t, 'fetch', () => assert.fail('unexpected request'));
  for (const url of ['file:///dist/index.html', 'https://example.org/', 'http://localhost:8931/']) {
    replace(t, 'location', new URL(url));
    assert.equal(createPython('test-token'), null);
  }
  replace(t, 'location', new URL('http://127.0.0.1:8931/'));
  assert.equal(createPython(''), null);
  replace(t, 'location', new URL('http://127.0.0.1:9123/'));
  assert.ok(createPython('test-token'));
});

test('동일 출처 POST, Caps 및 UTF-8 다중 청크 NDJSON, 마지막 줄 개행 없음', async t => {
  const caps = { labs: ['demo'], torch: false, device: null };
  const messages = [{ job: req.job, type: 'progress', fraction: 0.4 },
    { job: req.job, type: 'error', message: '실험 실패' }];
  const client = python(t, async (path, options) => {
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    const headers = new Headers(options.headers);
    assert.equal(headers.get('Authorization'), 'Bearer test-token');
    assert.equal(headers.get('Content-Type'), 'application/json');
    assert.ok(!path.includes('test-token'));
    if (path === '/api/capabilities') {
      assert.deepEqual(JSON.parse(options.body), {});
      return Response.json(caps);
    }
    assert.equal(path, '/api/run');
    assert.deepEqual(JSON.parse(options.body), req);
    const bytes = new TextEncoder().encode(messages.map(x => JSON.stringify(x)).join('\r\n'));
    return new Response(new ReadableStream({ start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    } }));
  });
  assert.deepEqual(await client.capabilities(), caps);
  const got = [];
  await client.run(req, new AbortController().signal, m => got.push(m));
  assert.deepEqual(got, messages);
});

test('Python 사용자 취소는 별도 POST와 스트림 중단, 재시도 없음', async t => {
  const calls = [];
  const client = python(t, async (path, options) => {
    calls.push({ path, signal: options.signal, body: JSON.parse(options.body) });
    if (path === '/api/cancel') return new Response(null, { status: 204 });
    return new Promise((resolve, reject) => options.signal.addEventListener('abort', () => reject(options.signal.reason)));
  });
  const h = harness(t, client);
  const pending = h.run();
  h.controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.deepEqual(calls.map(c => c.path), ['/api/run', '/api/cancel']);
  assert.deepEqual(calls[1].body, { job: calls[0].body.job });
  assert.equal(calls[0].signal.aborted, true);
  assert.equal(calls[1].signal.aborted, false);
  assert.equal(h.fallback.length + h.workers.length, 0);
});

test('응답 중단·시간 초과는 전환하고 인증 거부와 잘못된 Caps는 거부', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let mode = 'auth';
  const client = python(t, async (path, { signal }) => {
    if (path === '/api/capabilities') return Response.json({ labs: 'bad' });
    if (path === '/api/cancel') return new Response(null, { status: 204 });
    if (mode === 'auth') return new Response('secret', { status: 401 });
    if (mode === 'eof') return new Response('');
    return new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
  });
  const h = harness(t, client);
  await assert.rejects(client.capabilities());
  await assert.rejects(h.run(), /401/);
  assert.equal(h.fallback.length, 0);
  for (mode of ['eof', 'timeout']) {
    const pending = h.run();
    if (mode === 'timeout') t.mock.timers.tick(120000);
    await setImmediate();
    const w = h.workers.at(-1);
    if (!w.sent.length) w.ready();
    const { job } = w.sent.at(-1);
    w.receive({ job, type: 'result', result });
    assert.deepEqual(await pending, result);
  }
  assert.equal(h.fallback.length, 2);
});
