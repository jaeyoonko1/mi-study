import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Script } from 'node:vm';
import { lecture } from './lectures.mjs';

const root = join(import.meta.dirname, '..');
const src = join(root, 'web/src');
const pages = process.argv.includes('--pages');
const overrides = pages ? { 'shell/guide.js': 'pages/guide.js', 'engine/python.js': 'pages/python.js' } : {};
const read = file => readFileSync(join(src, file), 'utf8').replace(/\r\n?/g, '\n');
const json = value => JSON.stringify(value).replaceAll('<', '\\u003c');
const list = (dir, ext) => readdirSync(join(src, dir)).filter(f => f.endsWith(ext)).sort();

function requireField(ok, path, reason) {
  if (!ok) throw new Error('web/src/' + path + ': ' + reason);
}

function readNodes(course) {
  const prototype = readFileSync(join(root, 'prototype/index.html'), 'utf8').replaceAll('\r\n', '\n');
  const raw = JSON.parse(prototype.match(/const RAW=(\[[\s\S]*?\n\]);/)[1]);
  const nodes = list('content', '.md').map(name => {
    const file = 'content/' + name;
    const match = read(file).match(/^---\n(.+)\n---\n\n\x60{3}json\n([\s\S]+?)\n\x60{3}(?:\n|$)([\s\S]*)$/);
    requireField(match, file, '앞머리와 JSON 본문 필요');
    let meta, topics;
    try {
      meta = JSON.parse(match[1]);
      topics = JSON.parse(match[2]);
    } catch (cause) {
      throw new Error('web/src/' + file + ': ' + cause.message, { cause });
    }
    requireField(meta?.id + '.md' === name && typeof meta.id === 'string', file, 'id와 파일명 불일치');
    requireField(typeof meta.ko === 'string' && meta.ko.trim(), file, 'ko 필요');
    requireField(Number.isInteger(meta.st) && course.STAGES[meta.st], file, '잘못된 st');
    requireField(course.TIERS.includes(meta.tier), file, '잘못된 tier');
    requireField(Array.isArray(topics) && topics.length, file, '주제 배열 필요');
    topics.forEach((row, i) => requireField(Array.isArray(row) && row.length === 10 &&
      row.every(v => typeof v === 'string'), file + ' src[' + i + ']', '문자열 10개 필요'));
    const order = meta.order;
    const [id, ko, st, tier, pre, rec, original] = raw[order] ?? [];
    requireField(match[1] === JSON.stringify({ order, id, ko, st, tier, pre, rec }) &&
      match[2] === JSON.stringify(original, null, 2), file, '시안 RAW와 앞머리 또는 JSON 불일치');
    try {
      return { ...meta, src: topics, lecture: lecture(match[3], topics) };
    } catch (cause) {
      throw new Error('web/src/' + file + ': ' + cause.message, { cause });
    }
  }).sort((a, b) => a.order - b.order);
  const ids = new Set(nodes.map(n => n.id));
  requireField(ids.size === 75 && nodes.length === 75, 'content', '노드 75개 필요');
  nodes.forEach(({ id, order, pre, rec }, i) => {
    const file = 'content/' + id + '.md';
    requireField(order === i, file, 'order 누락 또는 중복');
    for (const [key, refs] of Object.entries({ pre, rec })) {
      requireField(Array.isArray(refs) && refs.every(ref => ids.has(ref)), file, '잘못된 ' + key);
    }
  });
  return nodes;
}

function torchOutput(file) {
  const python = join(root, '.venv/Scripts/python.exe');
  const local = existsSync(python);
  const run = spawnSync(local ? python : 'py', [
    ...(local ? [] : ['-3.12']), '-B', '-X', 'utf8', '-c',
    'import importlib.util, runpy, sys\n' +
    'if importlib.util.find_spec("torch") is None: sys.exit(77)\n' +
    'runpy.run_path(sys.argv[1], run_name="__main__")', join(src, file)
  ], { encoding: 'utf8', timeout: 30000 });
  if (run.status === 77) return null;
  requireField(run.status === 0, file, run.error?.message || run.stderr || 'PyTorch 실행 실패');
  return run.stdout.replaceAll('\r\n', '\n');
}

function readPractices(nodes) {
  const outputs = new Set(list('practice', '.txt'));
  for (const name of list('practice', '.py')) {
    const file = 'practice/' + name;
    const node = nodes.find(n => n.id + '.py' === name);
    requireField(node, file, '알 수 없는 노드');
    const code = read(file);
    const torch = code.startsWith('# requires: torch\n');
    const expected = node.id + '.txt';
    const saved = outputs.delete(expected) ? read('practice/' + expected) : '';
    const output = torch ? torchOutput(file) : saved;
    requireField(!pages || output !== null, file, 'PyTorch 미검증 — Pages 빌드에는 torch가 필요합니다.');
    requireField(output === null || output.trim(), file, expected + ' 기대 출력 필요');
    requireField(!torch || output === null || !saved || output === saved, file, expected + ' 실행 결과 불일치');
    const purpose = code.match(/^"""(.+?)"""$/m)?.[1] ?? node.src[0][2];
    const constants = code.match(/^[A-Z][A-Z_0-9]*\s*=.+$/gm) ?? [];
    requireField(constants.length, file, '바꿔 볼 상수 필요');
    node.practice = { purpose, constants, code, output, torch };
  }
  for (const name of outputs) requireField(false, 'practice/' + name, '실습 .py 필요');
}

const header = /(?:\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/)*/y;
const namedImport = /import[ \t]*\{[ \t]*([\w$]+(?:[ \t]*,[ \t]*[\w$]+)*)[ \t]*\}[ \t]+from[ \t]+(['"])(\.\.?\/[\w./-]+\.js)\2;?[ \t]*(?=\n|$|\/\/)/y;
const declaration = /^export[ \t]+(?:(?:async[ \t]+)?function[ \t]+([\w$]+)[ \t]*\(|const[ \t]+([\w$]+)[ \t]*=)/gm;

function compile(file, code) {
  try {
    new Script('"use strict";\n' + code, { filename: 'web/src/' + file });
  } catch (cause) {
    throw new Error('web/src/' + file + ': ' + cause.message, { cause });
  }
}

// A keyword at the start of a line may be inside Python text or a comment.
// Let V8 distinguish these cases: replacing its first letter by @ is legal
// only in literal text/comments. The probe is compiled, never executed.
function inCode(code, index) {
  try {
    new Script('"use strict";\n' + code.slice(0, index) + '@' + code.slice(index + 1));
    return false;
  } catch (error) {
    if (error instanceof SyntaxError) return true;
    throw error;
  }
}

function moduleSource(file, available) {
  const source = read(overrides[file] ?? file);
  requireField(!/<\/script/i.test(source), file, '스크립트 안에 </script 금지');
  let offset = 0;
  let prefix = '';
  while (true) {
    header.lastIndex = offset;
    const trivia = header.exec(source)[0];
    offset += trivia.length;
    prefix += trivia;
    namedImport.lastIndex = offset;
    const match = namedImport.exec(source);
    if (!match) break;
    requireField(!file.startsWith('labs/'), file, '실험 import 금지');
    const target = posix.join(posix.dirname(file), match[3]);
    const keys = match[1].split(',').map(s => s.trim());
    for (const key of keys) {
      requireField(available.get(target)?.has(key), file, '해결할 수 없는 import ' + target + ' ' + key);
    }
    prefix += 'const {' + keys.join(',') + '}=modules[' + json(target) + '];';
    offset = namedImport.lastIndex;
  }

  const body = prefix + source.slice(offset);
  const masked = body.replace(declaration, line => '      ' + line.slice(6));
  compile(file, masked);
  for (const match of masked.matchAll(/\bimport\b(?=\s*(?:\(|\/[*/]))/g)) {
    requireField(!inCode(masked, match.index), file, '동적 import 금지');
  }
  const names = new Set();
  const transformed = body.replace(declaration, (line, fn, variable, index) => {
    if (!inCode(masked, index)) return line;
    const name = fn || variable;
    requireField(!names.has(name), file, '중복 export ' + name);
    names.add(name);
    return line.slice(7);
  });
  // These are consumed by the generated entry points, without source import lines.
  const required = file === 'contract.js' ? ['progress', 'createRegistry', 'checkLab', 'labSchema']
    : file === 'shell/draw.js' ? ['paint', 'gray', 'plot'] : [];
  for (const key of required) requireField(names.has(key), file, key + ' 내보내기 필요');
  available.set(file, names);
  return 'modules[' + json(file) + ']=(()=>{\n' + transformed + '\n;return {' + [...names] + '};\n})();';
}

function bundle(files, labFiles, nodes, end, entry, args) {
  const available = new Map();
  const code = files.map(file => moduleSource(file, available)).join('\n');
  requireField(available.get(end).has(entry), end, entry + ' 내보내기 필요');
  const entries = labFiles.map(file => {
    requireField(available.get(file).has('register'), file, 'register 내보내기 필요');
    return '{file:' + json('web/src/' + file) + ',register:modules[' + json(file) + '].register}';
  });
  const script = [
    '(()=>{"use strict";',
    'const modules=Object.create(null);',
    code,
    'const nodes=' + json(nodes) + ';',
    'const {progress,createRegistry}=modules["contract.js"];',
    'const {paint,gray,plot}=modules["shell/draw.js"];',
    'const entries=[' + entries.join(',') + '];',
    'const api={progress,paint,gray,plot};',
    'const labs=createRegistry(entries,api,nodes);',
    'modules[' + json(end) + '].' + entry + '(' + args + ');',
    '})();'
  ].join('\n');
  requireField(!/<\/script/i.test(script), end, '스크립트 안에 </script 금지');
  compile(end, script);
  return script;
}

async function checkLabs(labFiles, nodes) {
  const load = file => import(pathToFileURL(join(src, file)));
  const { progress, createRegistry, checkLab, labSchema } = await load('contract.js');
  const { paint, gray, plot } = await load('shell/draw.js');
  const entries = [];
  for (const file of labFiles) {
    const { register } = await load(file);
    entries.push({ file: 'web/src/' + file, register });
  }
  const labs = createRegistry(entries, { progress, paint, gray, plot }, nodes);
  for (const lab of labs.values()) await checkLab(lab, 'web/src/labs/' + lab.id + '.js');
  return [...labs.values()].map(labSchema);
}

function fontStyles(text) {
  const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');
  const input = [...new Set(ascii + '\u00a0µμσ²³±×÷−≈∞≥≤→…°' + text)].join('');
  const result = spawnSync('py', ['-3.12', '-B', '-X', 'utf8', join(root, 'web/subset.py')],
    { input, encoding: 'utf8', maxBuffer: 32 << 20 });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('web/subset.py: ' + result.stderr);
  if (result.stderr) process.stdout.write(result.stderr);
  return result.stdout.replace(/\r\n?/g, '\n');
}

function render(template, css, schema, app) {
  const hash = createHash('sha256').update(app, 'utf8').digest('base64');
  const csp = "default-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'; " +
    "script-src 'sha256-" + hash + "'; worker-src blob:; style-src 'unsafe-inline'; " +
    "font-src data:; img-src blob: data:; connect-src 'none'";
  const sections = {
    CSP: '<meta http-equiv="Content-Security-Policy" content="' + csp + '">',
    STYLE: '',
    SCHEMA: '<script type="application/json" id="mi-schema">' + json(schema) + '</script>',
    APP: '<script>' + app + '</script>'
  };
  for (const key of Object.keys(sections)) {
    requireField(template.split('<!--' + key + '-->').length === 2, 'shell/index.html', key + ' 한 개 필요');
  }
  requireField(template.split('<meta name="mi-token" content="">').length === 2,
    'shell/index.html', 'mi-token 한 개 필요');
  requireField(!/claude:search|preconnect|fonts\.google|<(?:script|link)\b/i.test(template),
    'shell/index.html', '외부 링크 또는 템플릿 스크립트 금지');
  const styles = fontStyles(template + css + app) + css;
  requireField(!/<\/style/i.test(styles), 'shell/style.css', '스타일 안에 </style 금지');
  sections.STYLE = '<style>\n' + styles + '\n</style>';
  return template.replace(/<!--(CSP|STYLE|SCHEMA|APP)-->/g, (_, key) => sections[key]);
}

function writeDownloads(dir, practices) {
  const names = practices.map(n => n.id + '.py').sort();
  const result = spawnSync('py', ['-3.12', '-B', '-X', 'utf8', '-c', String.raw`
import sys
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

files = Path(sys.argv[1]) / "files"
scripts = {name: (Path("web/src/practice") / name).read_bytes() for name in sys.argv[2:]}
entries = dict(scripts)
for module in ("__init__", "data", "optics", "samples", "train"):
    name = f"mi_lab/{module}.py"
    entries[name] = (Path("engine") / name).read_bytes()
entries["README.txt"] = f"""Python 3.12를 설치하고 압축을 푼 폴더에서 다음 명령을 실행하세요.
python -m pip install numpy scipy opencv-python torch
python {sys.argv[2]}
복사한 코드는 mi_lab 폴더 옆에 .py 파일로 저장해 실행하세요.
""".encode("utf8")
files.mkdir(parents=True, exist_ok=True)
with ZipFile(files / "mi-lab-python.zip", "w") as archive:
    for name, data in sorted(entries.items()):
        archive.writestr(ZipInfo(name, (1980, 1, 1, 0, 0, 0)), data, compress_type=ZIP_DEFLATED)
for name, data in scripts.items():
    (files / name).write_bytes(data)
`, dir, ...names], { cwd: root, encoding: 'utf8' });
  if (result.status !== 0) throw new Error('Pages ZIP 생성 실패: ' + (result.error?.message || result.stderr));
  writeFileSync(join(dir, '.nojekyll'), '');
}

async function build() {
  const course = JSON.parse(read('course.json'));
  const nodes = readNodes(course);
  readPractices(nodes);
  const labFiles = list('labs', '.js').map(name => 'labs/' + name);
  const common = ['contract.js', 'shell/draw.js', ...labFiles];
  const worker = bundle([...common, 'engine/worker.js'], labFiles, nodes.map(({ id }) => ({ id })),
    'engine/worker.js', 'startWorker', 'labs');
  const workerBase64 = Buffer.from(worker, 'utf8').toString('base64');
  const page = [...common, 'legacy.js', 'shell/state.js', 'shell/levels.js', 'shell/concept.js',
    'shell/home.js', 'shell/runs.js', 'shell/guide.js', 'shell/images.js', 'engine/python.js', 'engine/browser.js',
    'shell/bench.js', 'shell/app.js'];
  const app = bundle(page, labFiles, nodes, 'shell/app.js', 'startApp',
    '{nodes,course:' + json(course) + ',labs,workerBase64:' + json(workerBase64) + '}');
  const schema = await checkLabs(labFiles, nodes);
  const template = read('shell/index.html');
  const html = render(pages ? template.replace(/<title>.*?<\/title>/, '<title>MI 검사 실습</title>') : template,
    read('shell/style.css'), schema, app);

  const dir = join(root, '.tmp/A');
  mkdirSync(dir, { recursive: true });
  const output = join(root, pages ? 'site' : 'dist');
  const practices = nodes.filter(n => n.practice);
  if (pages) writeDownloads(output, practices);
  else mkdirSync(output, { recursive: true });
  const temp = join(dir, randomUUID() + '.html');
  try {
    writeFileSync(temp, html);
    renameSync(temp, join(output, 'index.html'));
  } finally {
    rmSync(temp, { force: true });
  }
  console.log('강의 ' + nodes.filter(n => n.lecture).length + '/' + nodes.length +
    ' · 실험 ' + schema.length + ' · 코드 실습 ' + practices.length +
    ' · 미검증 ' + practices.filter(n => !n.practice.output).length);
}

await build();
