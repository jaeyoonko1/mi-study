import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { lecture } from '../web/lectures.mjs';
import { nodeTabs } from '../web/src/shell/app.js';
import { mountCode } from '../web/src/shell/bench.js';
import { mountLecture } from '../web/src/shell/concept.js';

// The project test command matches only the files immediately under tests/.
const labTests = readdirSync('web/src/labs').filter(name => name.endsWith('.js'))
  .map(name => name.slice(0, -3) + '.test.mjs');
const tests = readdirSync('tests/labs').filter(name => name.endsWith('.test.mjs'));
for (const name of new Set([...labTests, ...tests])) {
  await import('./labs/' + name);
}

const read = id => readFileSync('web/src/content/' + id + '.md', 'utf8').replaceAll('\r\n', '\n');
const source = read('o_cnr').slice(read('o_cnr').indexOf('## 현장 질문'));
const parse = text => lecture(text, [['단일']]);

test('모든 강의의 계산, 확인 문제, 원문 HTML 이스케이프와 블록 표시', () => {
  for (const name of readdirSync('web/src/content').filter(f => f.endsWith('.md'))) {
    const [, json, body] = read(name.slice(0, -3)).match(/```json\n([\s\S]+?)\n```([\s\S]*)/);
    const result = lecture(body, JSON.parse(json));
    if (!body.trim()) continue;
    assert.deepEqual(result.quiz.map(item => item.lv), [30, 70, 100]);
    assert.doesNotMatch(result.html, /```|=>|<a\b|<script/i);
    assert.match(result.html, /<svg[^>]*>\s*<title>[^<]+<\/title>/);
  }
  const { html } = parse(source + '\n<img src=x onerror=alert(1)>\n```python\n<script>\n```');
  assert.doesNotMatch(html, /<img|<script/);
  for (const tag of ['strong', 'code', 'h3', 'table', 'sup', 'sub', 'ul', 'ol', 'pre']) {
    assert.ok(html.includes('<' + tag + '>'), tag);
  }
});

test('제목 순서와 필수 블록, 통합 주제, 계산 결과와 본문 자릿수 검사', () => {
  for (const title of source.match(/^## .+$/gm)) {
    assert.throws(() => parse(source.replace(title, '')), new RegExp(title.slice(3)));
  }
  for (const type of ['svg', 'check', 'quiz']) {
    const missing = source.replace(new RegExp('```' + type + '[\\s\\S]*?```'), '');
    assert.throws(() => parse(missing), /svg|check|quiz|확인 문제/);
  }
  const topics = [['첫째'], ['둘째']];
  const first = source.replace('## 핵심 원리', '## 핵심 원리\n### 첫째');
  assert.throws(() => lecture(first, topics), /둘째/);
  assert.ok(lecture(first.replace('### 첫째', '### 첫째\n### 둘째'), topics));
  assert.throws(() => parse(source.replace('=> 4.80', '=> 4.81')), /계산 불일치/);
  assert.throws(() => parse(source.replace('4.80입니다', '14.80입니다')), /본문에 4.80/);
  for (const expr of ['process.exit()', 'Math.random()', 'Math.constructor("bad")', '1/0', 'sd.foo']) {
    assert.throws(() => parse(source.replace('delta/sd', expr)), /check/);
  }
});

test('svg 허용 목록이 색, 이벤트, 외부 참조와 잘못된 태그를 거부한다', () => {
  for (const fragment of ['<script/>', '<foreignObject/>', '<use href="x"/>', '<g onload="bad"/>',
    '<path stroke="#fff"/>', '<g fill="red"/>', '<g fill="url(https://example.org)"/>',
    '<g style="fill:var(--ink)"/>', '<g stroke="var(--ink,red)"/>', '<g></svg>', '<svg/>']) {
    assert.throws(() => parse(source.replace('</title>', '</title>' + fragment)), /svg/);
  }
  assert.throws(() => parse(source.replace(/<title>.*?<\/title>/, '')), /title/);
});

test('강의 그림은 viewBox 폭 420과 글자 크기 14를 경계로 검사한다', () => {
  const diagram = attrs => source.replace(/<svg[\s\S]*?<\/svg>/,
    '<svg ' + attrs + '><title>그림</title><g font-size="14"><text>값</text></g></svg>');
  const valid = diagram('viewBox="-10 0 420 200"');
  assert.match(parse(valid).html, /<figure class="diagram"><svg/);
  for (const box of ['', '0 0 0 100', '0 0 420.1 100', '0 0 400', '0 0 400 NaN', '0 0 400 -1']) {
    assert.throws(() => parse(diagram(box && 'viewBox="' + box + '"')), /svg.*viewBox/);
  }
  assert.throws(() => parse(valid.replace('font-size="14"', 'font-size="13.9"')), /svg.*font-size/);
  assert.throws(() => parse(valid.replace('<text>', '<text font-size="12px">')), /svg.*font-size/);
  assert.throws(() => parse(valid.replace('<text>값', '<text><tspan font-size="1em">값</tspan>')), /svg.*font-size/);
  assert.ok(parse(valid.replace('font-size="14"', 'font-size="14px"')));
});

test('두 견본은 그림을 스크롤 영역에서 분리하고 표에만 넘침 처리를 남긴다', () => {
  for (const id of ['o_cnr', 'e_split']) {
    const md = read(id);
    const { html } = parse(md.slice(md.indexOf('## 현장 질문')));
    assert.match(html, /<figure class="diagram"><svg/);
    assert.doesNotMatch(html, /<div class="scroll"><svg/);
    assert.match(html, /<div class="scroll"><table>/);
  }
  const css = readFileSync('web/src/shell/style.css', 'utf8');
  assert.match(css, /\.lecture \.diagram\{[^}]*max-width:560px/);
  assert.doesNotMatch(css, /\.lecture [^{]*svg\{[^}]*min-width:\d+px/);
  assert.match(css, /\.lecture table\{[^}]*width:100%/);
  assert.doesNotMatch(css, /\.lecture table\{[^}]*width:max-content/);
});

test('단계, 보기, 해설과 정답 분산을 검사한다', () => {
  for (const [from, to] of [['"lv":70', '"lv":30'], ['"a":1', '"a":3'], ['"a":1', '"a":0'],
    ['"why":"', '"why":"","extra":"'], ['"choices":[', '"choices":["",']]) {
    assert.throws(() => parse(source.replace(from, to)), /quiz/);
  }
});

test('실험, 실습, 강의만 있는 노드와 빈 노드의 탭 순서', () => {
  const keys = (node, lab) => nodeTabs(node, lab).map(([key]) => key);
  assert.deepEqual(keys({ practice: {}, lecture: {} }, {}), ['lab', 'practice', 'lecture', 'read', 'code']);
  assert.deepEqual(keys({ lecture: {} }, {}), ['lab', 'lecture', 'read', 'code']);
  assert.deepEqual(keys({ practice: {}, lecture: {} }), ['practice', 'lecture', 'read']);
  assert.deepEqual(keys({ lecture: {} }), ['lecture', 'read']);
  assert.deepEqual(keys({}), ['read']);
});

test('실험과 실습이 함께 있으면 실습 원문과 현재 조건 코드를 구분한다', () => {
  const n = { id: 'dual', practice: { code: 'train()', output: '결과', purpose: '학습', constants: ['A = 1'] } };
  const lab = { groups: [], code: p => 'detect(' + p.cut + ')' };
  const pre = {}, root = { querySelector: () => pre };
  const ctx = { session: { tab: 'practice' }, state: { params: { dual: { cut: 7 } } } };
  mountCode(root, ctx, n, lab);
  assert.equal(pre.innerHTML, 'train()');
  assert.match(root.innerHTML, /기대 출력/);
  ctx.session.tab = 'code';
  mountCode(root, ctx, n, lab);
  assert.equal(pre.innerHTML, 'detect(<mark>7</mark>)');
  assert.doesNotMatch(root.innerHTML, /기대 출력/);
});

test('30점 정답만 승급을 제안한다. 명시적으로 눌러 저장하고 되돌릴 수 있다', () => {
  const n = { id: 'test', lecture: parse(source) };
  const groups = n.lecture.quiz.map(() => ({
    button: { hidden: true }, answer: {},
    querySelector(key) { return key === 'button' ? this.button : this.answer; }
  }));
  const root = { querySelector: () => ({}), querySelectorAll: () => groups };
  let saves = 0, undo;
  const ctx = { state: { levels: {} }, course: { LV: [[30, '인지', '설명']] },
    save() { saves++; }, refresh() {}, toast(text, label, fn) { undo = fn; } };
  mountLecture(root, ctx, n);
  for (const [i, group] of groups.entries()) {
    const { a, why } = n.lecture.quiz[i];
    group.onchange({ target: { value: String((a + 1) % 3) } });
    assert.equal(group.answer.textContent, '오답입니다. ' + why);
    assert.ok(group.button.hidden);
    group.onchange({ target: { value: String(a) } });
    assert.equal(group.answer.textContent, '정답입니다. ' + why);
    assert.equal(group.button.hidden, i !== 0);
  }
  assert.equal(saves, 0);
  groups[0].button.onclick();
  assert.equal(ctx.state.levels.test, 30);
  undo();
  assert.deepEqual(ctx.state.levels, {});
  for (const score of [30, 70, 100]) {
    ctx.state.levels.test = score;
    groups[0].onchange({ target: { value: '1' } });
    assert.ok(groups[0].button.hidden);
  }
  assert.equal(saves, 2);
});
