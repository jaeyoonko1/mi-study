import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync,
  rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';

const read = path => readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
const original = read('prototype/index.html');
const raw = JSON.parse(original.match(/const RAW=(\[[\s\S]*?\n\]);/)[1]);
const ids = raw.map(row => row[0]);

test('75개 Markdown을 순서대로 복원한 7열과 주제 147개가 새 시안과 일치한다', () => {
  const dir = 'web/src/content';
  assert.ok(existsSync(dir), dir);
  const rows = [];
  for (const name of readdirSync(dir).filter(name => name.endsWith('.md'))) {
    const match = read(join(dir, name)).match(/^---\n(.+)\n---\n\n\x60{3}json\n([\s\S]+?)\n\x60{3}(?:\n|$)/);
    assert.ok(match, name);
    const { order, id, ko, st, tier, pre, rec, ...extra } = JSON.parse(match[1]);
    assert.deepEqual(extra, {});
    assert.equal(name, id + '.md');
    assert.ok(Number.isInteger(order) && order >= 0 && order < 75 && !rows[order]);
    const src = JSON.parse(match[2]);
    assert.ok(src.every(topic => topic.length === 10 && topic.every(v => typeof v === 'string')));
    rows[order] = [id, ko, st, tier, pre, rec, src];
  }
  assert.equal(rows.length, 75);
  assert.equal(rows.flatMap(row => row[6]).length, 147);
  assert.deepEqual(rows, raw);
});

test('과정 칩, 배치 순서와 기본 선택은 각각 시안의 정의를 따른다', () => {
  const course = {};
  for (const key of ['LAYERS', 'STAGES', 'LV', 'EX', 'TR']) {
    const line = original.split('\n').find(line => line.startsWith('const ' + key + '='));
    course[key] = structuredClone(runInNewContext(line + '\n' + key));
  }
  course.TIERS = ['core', '광학', '계측', '내부 결함', '디스플레이', 'AI', '양산'];
  course.defaultTracks = ['광학', '계측', '내부 결함'];
  assert.deepEqual(JSON.parse(read('web/src/course.json')), course);
});

test('화면 틀에 실제 노드나 실험 id를 직접 쓰지 않는다', t => {
  const dir = 'web/src/shell';
  if (!existsSync(dir)) return t.skip('화면 모듈 미생성');
  for (const file of readdirSync(dir).filter(name => /\.(js|html|css)$/.test(name))) {
    assert.doesNotMatch(read(join(dir, file)), new RegExp('\\b(' + ids.join('|') + ')\\b'), file);
  }
});

const template = '<!DOCTYPE html><html><head><meta charset="utf-8">\n<!--CSP-->\n' +
  '<meta name="mi-token" content="">\n<!--STYLE--></head><body>검사&nbsp;실습<!--SCHEMA--><!--APP--></body></html>';
const fakeCode = "print('측정')\nexport const fake = 42;\nimport { missing } from './fake.js';\n# import('x')";
function labSource(id) {
  return [
    '/*\nexport function invisible() {}\n*/',
    'const code = \x60' + fakeCode + '\x60;',
    'export function register(api) {',
    '  return {',
    '    id: "' + id + '", version: 1, level: "개념 실험", engine: ["browser"],',
    '    why: "조건", slow: false, limits: ["합성"],',
    '    groups: [{ t: "축", c: [{ k: "x", ko: "값", min: 0, max: 2, step: 1, d: 0 }] }],',
    '    presets: [["보정", { x: 2 }]], goal: { t: "목표", ok: m => m.y > 0 },',
    '    async run(p, seed, signal) { api.progress(signal, 0.5); return { p, m: { y: p.x } }; },',
    '    views: [{ t: "결과", d: api.paint }], charts: [],',
    '    mets: [["y", "값", "µm", x => x, 1]], code: () => code',
    '  };',
    '}'
  ].join('\n');
}

function fixture(t) {
  mkdirSync('.tmp/A', { recursive: true });
  const root = mkdtempSync('.tmp/A/build-');
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const path = file => join(root, file);
  const put = (file, source) => writeFileSync(path('web/src/' + file), source);
  for (const name of ['build.mjs', 'lectures.mjs', 'subset.py', 'src/contract.js', 'src/course.json',
    'src/content', 'src/practice', 'fonts/NotoSansKR-OFL.txt']) {
    cpSync('web/' + name, path('web/' + name), { recursive: true });
  }
  cpSync('prototype/index.html', path('prototype/index.html'));
  for (const dir of ['labs', 'shell', 'engine']) mkdirSync(path('web/src/' + dir));
  put('shell/index.html', template);
  put('shell/style.css', 'body{font-family:"Noto Sans KR"}');
  put('shell/draw.js', ['paint', 'gray', 'plot'].map(k => 'export function ' + k + '() {}').join('\n'));
  for (const name of ['legacy', 'shell/state', 'shell/levels', 'shell/concept', 'shell/home',
    'shell/runs', 'shell/guide', 'shell/images', 'engine/python', 'engine/browser', 'shell/bench']) {
    put(name + '.js', 'const local = 1;\nexport const label = "한글";');
  }
  put('shell/app.js', "// comment\nimport { label } from './home.js';\r\n" +
    'export function startApp(ctx) { globalThis.page = { ...ctx, label }; }');
  put('engine/worker.js', 'export function startWorker(labs) { globalThis.worker = labs; }');
  put('labs/' + ids[0] + '.js', labSource(ids[0]));
  const build = () => spawnSync(process.execPath, ['web/build.mjs'], { cwd: root, encoding: 'utf8' });
  return { path, put, build, output: path('dist/index.html') };
}

function python(root, code, input) {
  const result = spawnSync('py', ['-3.12', '-B', '-X', 'utf8', '-c', code],
    { cwd: root, input, encoding: 'utf8', maxBuffer: 8 << 20 });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  return result.stdout;
}

test('독립 빌드가 자동 등록·페이지·Worker·스키마·CSP·실제 글꼴을 한 파일에 담는다', t => {
  const { path, put, build, output } = fixture(t);
  // 사전순과 RAW순이 다른 노드를 새 실험으로 추가한다.
  put('labs/' + ids[2] + '.js', labSource(ids[2]));
  const result = build();
  assert.equal(result.status, 0, result.stderr);
  for (const name of ['Inter', 'JetBrains Mono']) assert.match(result.stdout, new RegExp(name + '.*시스템'));
  assert.deepEqual(readdirSync(path('dist')), ['index.html']);
  const html = readFileSync(output, 'utf8');
  assert.doesNotMatch(html, /\r|claude:search|fonts\.google|preconnect|<!--(CSP|STYLE|APP|SCHEMA)-->/);
  assert.match(html, /<meta name="mi-token" content="">/);
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const hash = createHash('sha256').update(script).digest('base64');
  const csp = "default-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'; " +
    "script-src 'sha256-" + hash + "'; worker-src blob:; style-src 'unsafe-inline'; " +
    "font-src data:; img-src blob: data:; connect-src 'none'";
  assert.ok(html.includes('<meta http-equiv="Content-Security-Policy" content="' + csp + '">'));
  const schema = JSON.parse(html.match(/<script type="application\/json" id="mi-schema">(.*?)<\/script>/)[1]);
  assert.deepEqual(schema.map(s => s.id), [ids[0], ids[2]]);
  assert.deepEqual(schema[0].controls, [{ k: 'x', min: 0, max: 2, step: 1 }]);
  const context = {};
  runInNewContext(script, context);
  const { nodes, course, labs, workerBase64, label } = context.page;
  const count = nodes.filter(n => n.lecture).length;
  const practices = nodes.filter(n => n.practice);
  assert.ok(result.stdout.includes('강의 ' + count + '/75 · 실험 2 · 코드 실습 ' + practices.length +
    ' · 미검증 ' + practices.filter(n => !n.practice.output).length));
  assert.ok(nodes.find(n => n.id === 'e_split').practice.output.includes('웨이퍼'));
  assert.match(nodes.find(n => n.id === 'o_cnr').lecture.html, /중심 CNR/);
  assert.equal(label, '한글');
  assert.deepEqual(structuredClone(nodes).map(n => [n.id, n.ko, n.st, n.tier, n.pre, n.rec, n.src]), raw);
  assert.deepEqual(structuredClone(course), JSON.parse(read('web/src/course.json')));
  const worker = Buffer.from(workerBase64, 'base64').toString('utf8');
  assert.ok(!worker.includes(raw[0][1]));
  runInNewContext(worker, context);
  for (const map of [labs, context.worker]) {
    assert.deepEqual([...map.keys()], [ids[0], ids[2]]);
    assert.equal(map.get(ids[0]).code({}), fakeCode);
  }
  const notice = read('web/fonts/NotoSansKR-OFL.txt');
  assert.match(notice, /Adobe.*Reserved Font Name/);
  assert.match(notice, /SIL OPEN FONT LICENSE Version 1.1[\s\S]+OTHER DEALINGS IN THE FONT SOFTWARE\./);
  assert.ok(html.includes(notice.trim()));
  const data = html.match(/data:font\/woff2;base64,([a-zA-Z0-9+/=]+)/)[1];
  python(path('.'), String.raw`
from fontTools.ttLib import TTFont
from io import BytesIO
from pathlib import Path
import base64, sys
font = TTFont(BytesIO(base64.b64decode(sys.stdin.read())))
source = TTFont(r'C:\Windows\Fonts\NotoSansKR-VF.ttf')
cmap = font.getBestCmap()
assert font.flavor == 'woff2' and 'fvar' in font
assert set(cmap) < set(source.getBestCmap())
assert set(map(ord, '검사측정µσ×−±≥≤²0123456789\u00a0')) <= set(cmap)
text = ''.join(p.read_text(encoding='utf8') for p in Path('web/src/content').glob('*.md'))
assert (set(map(ord, text)) & set(source.getBestCmap())) <= set(cmap)
assert source['name'].getDebugName(0) in open('web/fonts/NotoSansKR-OFL.txt', encoding='utf8').read()
# 이미 만든 작은 서브셋으로 선택 글꼴의 파일 탐색과 내장을 시험한다.
for family in ['Inter', 'JetBrains Mono']:
    for rec in font['name'].names:
        if rec.nameID in (1, 16):
            rec.string = family.encode(rec.getEncoding())
    font.flavor = None
    font.save('web/fonts/' + family.replace(' ', '') + '-Variable.ttf')
`, data);
  const withFonts = build();
  assert.equal(withFonts.status, 0, withFonts.stderr);
  assert.doesNotMatch(withFonts.stdout, /시스템/);
  assert.equal(read(output).match(/data:font\/woff2;base64,/g).length, 3);
  for (const family of ['Inter', 'JetBrainsMono']) {
    assert.match(read(path('web/fonts/' + family + '-OFL.txt')), /Adobe[\s\S]+SIL OPEN FONT LICENSE/);
  }
});

test('실험·모듈·템플릿 오류는 파일과 문제 위치를 밝히고 직전 HTML을 보존한다', t => {
  const { path, put, build, output } = fixture(t);
  mkdirSync(path('dist'));
  writeFileSync(output, 'previous');
  const file = 'labs/' + ids[0] + '.js';
  const lab = labSource(ids[0]);
  function reject(name, source, error) {
    put(name, source);
    const result = build();
    assert.notEqual(result.status, 0, name);
    assert.ok(result.stderr.includes('web/src/' + name), result.stderr);
    assert.match(result.stderr, error);
    assert.equal(read(output), 'previous');
  }
  const content = 'content/o_cnr.md';
  const original = read('web/src/' + content);
  reject(content, original.replace('## 실습 안내', ''), /실습 안내/);
  reject(content, original.replace(/viewBox="[^"]+"/, 'viewBox="0 0 421 300"'), /svg.*viewBox.*420/);
  reject(content, original.replace(/font-size="[^"]+"/, 'font-size="13"'), /svg.*font-size.*14/);
  reject(content, original.replace('"order":14', '"order": 14'), /RAW/);
  reject(content, original.replace('광자 때문', '빛 때문'), /RAW/);
  put(content, original);
  reject(file, lab.replace('version: 1,', ''), /version/);
  reject(file, lab.replace('step:', 'stepp:'), /groups\[0\]\.c\[0\]\.stepp/);
  reject(file, lab.replace('d: 0', 'd: 9'), /groups\[0\]\.c\[0\]\.d/);
  reject(file, lab.replace('y: p.x', 'y: p.x ? NaN : 0'), /presets\[0\].*result\.m\.y/);
  reject(file, "import { progress } from '../contract.js';\n" + lab, /import/);
  put(file, lab);
  reject('shell/home.js', "import { wrong } from './levels.js';", /wrong/);
  reject('shell/home.js', "import { label } from './app.js';", /app\.js/);
  reject('shell/home.js', "export const label = () => import('./app.js');", /import/);
  reject('shell/home.js', "export default 'oops';", /export/);
  reject('shell/home.js', "export const label = '</ScRiPt>';", /<\/script/i);
  put('shell/home.js', "export const label = 'ok';");
  reject('shell/draw.js', 'export function paint() {}\nexport function gray() {}', /plot/);
  put('shell/draw.js', 'export function paint() {}\nexport function gray() {}\nexport function plot() {}');
  reject('shell/index.html', template + '<!--APP-->', /APP/);
});

test('기존 노드에 다른 모양의 실험 파일 하나만 넣어 실제 Worker로 실행한다', { timeout: 60000 }, async t => {
  const { put, build, output } = fixture(t);
  put('labs/o_forward.js', read('tests/fixtures/o_forward.js'));
  put('engine/worker.js', read('web/src/engine/worker.js'));
  const result = build();
  assert.equal(result.status, 0, result.stderr);
  const context = {};
  runInNewContext(read(output).match(/<script>([\s\S]*?)<\/script>/)[1], context);
  const { labs, workerBase64 } = context.page;
  assert.ok(labs.has('o_forward'));
  const { Worker } = await import('node:worker_threads');
  const worker = new Worker(`const { parentPort } = require('node:worker_threads');
    globalThis.self = { postMessage: data => parentPort.postMessage(data) };
    parentPort.on('message', data => self.onmessage({ data }));
    ${Buffer.from(workerBase64, 'base64').toString()}`, { eval: true });
  t.after(() => worker.terminate());
  const job = crypto.randomUUID();
  const message = await new Promise((resolve, reject) => {
    worker.on('error', reject);
    worker.on('message', msg => {
      if (msg.type === 'ready') worker.postMessage({ id: 'o_forward', version: 1, params: { x: -3 }, seed: 7, job });
      else if (msg.type !== 'progress') resolve(msg);
    });
  });
  assert.deepEqual(message, { job, type: 'result', result: { p: { x: -3 }, m: { distance: 3 },
    W: true, H: 'horizontal', D: { path: [0, -3], seed: 7 }, raw: 'origin', map: ['west', 'east'] } });
});
