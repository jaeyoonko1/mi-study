import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';

const practice = 'web/src/practice';
const names = readdirSync(practice).filter(name => name.endsWith('.py')).sort();
const archive = 'mi-lab-python.zip';
const read = path => readFileSync(path, 'utf8');
const forbidden = /127\.0\.0\.1|\.venv|C:\\|저장소 루트|mi_lab\.server|\/api\/(?:run|cancel|capabilities)|\bfetch\s*\(|미검증 — PyTorch|[\\/]Users[\\/]|\/home\//i;

function fixture(t) {
  mkdirSync('.tmp/A', { recursive: true });
  const root = mkdtempSync('.tmp/A/pages-');
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const file of ['web', 'engine/mi_lab', 'prototype/index.html']) {
    cpSync(file, join(root, file), { recursive: true });
  }
  // 실제 .py는 그대로 두고 별도 프로세스에서 torch 실행의 종료 상태와 표준 출력만 대체한다.
  const runner = String.raw`
    import child from 'node:child_process';
    import { syncBuiltinESMExports } from 'node:module';
    const spawn = child.spawnSync;
    child.spawnSync = (cmd, args, options) => args.some(arg => arg.includes('runpy.run_path'))
      ? { status: Number(process.argv[1]), stdout: '장치 cpu · 시험 출력\n' }
      : spawn(cmd, args, options);
    syncBuiltinESMExports();
    await import('./web/build.mjs');
  `;
  const build = status => spawnSync(process.execPath,
    ['--input-type=module', '-e', runner, String(status), '--pages'], { cwd: root, encoding: 'utf8' });
  return { root, build };
}

function checkSite(site) {
  assert.equal(names.length, 19);
  assert.deepEqual(readdirSync(site).sort(), ['.nojekyll', 'files', 'index.html']);
  assert.equal(readFileSync(join(site, '.nojekyll')).length, 0);
  const files = join(site, 'files');
  assert.deepEqual(readdirSync(files).sort(), [...names, archive].sort());
  for (const name of names) {
    assert.deepEqual(readFileSync(join(files, name)), readFileSync(join(practice, name)), name);
    assert.doesNotMatch(read(join(files, name)), forbidden);
  }
  const zip = join(files, archive);
  const check = spawnSync('py', ['-3.12', '-B', '-X', 'utf8', '-c', String.raw`
import sys, zipfile
from pathlib import Path
with zipfile.ZipFile(sys.argv[1]) as z:
    sources = {p.name: p for p in Path("web/src/practice").glob("*.py")}
    for name in ("__init__", "data", "optics", "samples", "train"):
        path = f"mi_lab/{name}.py"
        sources[path] = Path("engine") / path
    assert sorted(z.namelist()) == sorted([*sources, "README.txt"])
    assert {i.date_time for i in z.infolist()} == {(1980, 1, 1, 0, 0, 0)}
    for name, src in sources.items():
        assert z.read(name) == src.read_bytes(), name
    print(z.read("README.txt").decode("utf8"))
`, zip], { encoding: 'utf8' });
  assert.equal(check.status, 0, check.stderr);
  assert.match(check.stdout, /python \w+\.py/);
  assert.doesNotMatch(check.stdout, forbidden);

  const html = read(join(site, 'index.html'));
  assert.ok(html.includes('<title>MI 검사 실습</title>'));
  assert.equal(html.match(forbidden)?.[0], undefined);
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const hash = createHash('sha256').update(script).digest('base64');
  const csp = "default-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'; " +
    "script-src 'sha256-" + hash + "'; worker-src blob:; style-src 'unsafe-inline'; " +
    "font-src data:; img-src blob: data:; connect-src 'none'";
  assert.ok(html.includes('<meta http-equiv="Content-Security-Policy" content="' + csp + '">'));
  assert.ok(html.includes(':focus-visible{outline:2px solid'));
  assert.ok(/a\.btn\{[^}]*max-width:100%[^}]*white-space:normal/.test(html));
  assert.ok(!/\bhref=["'](?!files\/|\$\{source\})/i.test(html));
  assert.deepEqual([...new Set(html.match(/https?:\/\/github\.com[^'"\s<)]*/g))], ['https://github.com/jaeyoonko1/mi-study']);

  const { modules, nodes, labs } = runInNewContext(script.slice(0, script.lastIndexOf('modules["shell/app.js"].startApp(')) +
    'return {modules,nodes,labs};})();');
  assert.equal(modules['engine/python.js'].createPython('token'), null);
  assert.ok(html.includes('브라우저 엔진 사용 중<br>단계는 이 브라우저에만 저장'));
  assert.ok(html.includes('이미지는 이 브라우저 안에서만 열리고 전송되지 않습니다'));
  assert.equal(modules['shell/guide.js'].engineHelp, '');
  assert.deepEqual(Array.from(modules['shell/guide.js'].sources, row => row[0]), ['합성 결함', '내 폴더']);
  function render(n, tab, lab) {
    const root = { querySelector: () => ({}) };
    modules['shell/bench.js'].mountCode(root, { session: { tab }, state: { params: {} } }, n, lab);
    return root.innerHTML;
  }
  const practices = nodes.filter(n => n.practice);
  assert.equal(practices.length, 19);
  for (const n of practices) {
    const text = render(n, 'practice');
    assert.match(text, /이 실습은 내 PC에서 실행합니다[\s\S]+바꿔 볼 값[\s\S]+Python 3\.12[\s\S]+복사[\s\S]+실행 결과/);
    assert.ok(text.includes('<a class="btn" href="files/' + n.id + '.py" download>'));
    assert.ok(text.includes('python ' + n.id + '.py'));
    assert.ok(n.practice.output?.trim() && text.includes('합성 데이터'));
    assert.doesNotMatch(text, /미검증/);
    if (n.practice.torch) {
      assert.ok(text.includes(n.practice.output.split('\n')[0]));
      assert.match(text, /python -m pip install (?:numpy )?torch/);
      assert.match(text, /다른 장치/);
    }
    assert.equal(text.match(/<button\b/g).length, 1);
  }
  const code = source => render({}, 'code', { groups: [], code: () => source });
  assert.match(code('import cv2, numpy as np\nfrom mi_lab.samples import classify'),
    /<a class="btn" href="files\/mi-lab-python.zip" download>[\s\S]*mi_lab 폴더 옆에서 실행합니다/);
  const plain = code('import cv2, numpy as np\nfrom scipy.stats import beta\n# import torch');
  for (const pkg of ['opencv-python', 'numpy', 'scipy']) assert.ok(plain.includes(pkg));
  assert.doesNotMatch(plain, /torch|\.zip/);
  for (const lab of labs.values()) assert.ok(render(lab, 'code', lab).includes('복사'));
  return readFileSync(zip);
}

test('Pages는 저장된 출력이 있어도 PyTorch 미검증 시 빌드를 중단한다', t => {
  const { root, build } = fixture(t);
  const result = build(77);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /practice\/\w+\.py.*미검증/);
  assert.ok(!existsSync(join(root, 'site')) && !existsSync(join(root, 'dist')));
});

test('Pages 임시 빌드는 공개 파일만 만들고 같은 ZIP을 재현한다', t => {
  const { root, build } = fixture(t);
  for (const name of names) {
    if (read(join(practice, name)).startsWith('# requires: torch')) {
      writeFileSync(join(root, practice, name.replace('.py', '.txt')), '장치 cpu · 시험 출력\n');
    }
  }
  const site = join(root, 'site');
  const first = build(0);
  assert.equal(first.status, 0, first.stderr);
  assert.ok(!existsSync(join(root, 'dist')));
  const bytes = checkSite(site);
  const again = build(0);
  assert.equal(again.status, 0, again.stderr);
  assert.deepEqual(readFileSync(join(site, 'files', archive)), bytes);
});

if (existsSync('site')) test('실제 Pages 결과물도 공개 조건을 충족한다', () => checkSite('site'));
