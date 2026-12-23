const sections = ['현장 질문', '핵심 원리', '계산 예시', '실습 안내', '실수와 한계', '확인 문제', '출처'];
const esc = value => value.replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

function need(ok, message) {
  if (!ok) throw new Error(message);
}

function inline(text) {
  return esc(text).replace(/`([^`]+)`|\*\*(.+?)\*\*/g, (_, code, bold) =>
    code ? '<code>' + code + '</code>' : '<strong>' + bold + '</strong>');
}

const tags = new Set('svg title desc g path line polyline polygon rect circle ellipse text tspan'.split(' '));
const attributes = new Set(('viewBox width height x y x1 x2 y1 y2 dx dy cx cy r rx ry d points transform ' +
  'stroke fill stroke-width stroke-linecap stroke-linejoin stroke-dasharray opacity fill-opacity stroke-opacity ' +
  'font-size font-weight text-anchor dominant-baseline role aria-label').split(' '));

function diagram(source) {
  // Rebuild each tag. Never pass unchecked markup or entity references to innerHTML.
  const stack = [];
  let svg = '', title = false;
  for (const token of source.trim().match(/[^<]+|<[^<]*/g)) {
    if (!token.startsWith('<')) {
      need(stack.length, 'svg 바깥의 글자');
      svg += esc(token);
      continue;
    }
    const match = token.match(/^<(\/?)(\w+)([^>]*?)(\/?)>([^>]*)$/s);
    need(match && tags.has(match[2]), 'svg 태그 오류');
    const [, close, tag, attrs, self, text] = match;
    if (close) {
      need(!attrs && !self && stack.pop() === tag, 'svg 닫는 태그 오류');
      svg += '</' + tag + '>';
    } else {
      need(tag === 'svg' ? !svg : stack.length, 'svg 루트 오류');
      if (tag === 'title') {
        need(stack.length === 1 && text.trim() && !self, 'svg title 필요');
        title = true;
      }
      svg += '<' + tag;
      let rest = attrs;
      const seen = new Set();
      while (rest.trim()) {
        const attr = rest.match(/^\s+([\w-]+)\s*=\s*(["'])(.*?)\2/s);
        need(attr && attributes.has(attr[1]) && !seen.has(attr[1]), 'svg 속성 오류 ' + rest);
        const [, key, , value] = attr;
        seen.add(key);
        if (key === 'fill' || key === 'stroke') {
          need(/^(?:none|currentColor|var\(--[\w-]+\))$/.test(value), 'svg 색 오류 ' + value);
        } else if (key === 'viewBox') {
          const box = value.trim().split(/\s*,\s*|\s+/);
          need(tag === 'svg' && box.length === 4 &&
            box.every(n => /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(n) && Number.isFinite(Number(n))) &&
            box[2] > 0 && box[2] <= 420 && box[3] > 0, 'svg viewBox 폭은 420 이하, 폭과 높이는 양수여야 합니다');
        } else if (key === 'font-size') {
          const size = value.trim().match(/^(\d+(?:\.\d+)?)(?:px)?$/);
          need(size && Number.isFinite(Number(size[1])) && Number(size[1]) >= 14, 'svg font-size는 14 이상이어야 합니다');
        } else {
          need(!/[<>&\\:#;]|url\s*\(/i.test(value), 'svg 참조 금지');
        }
        svg += ' ' + key + '="' + esc(value) + '"';
        rest = rest.slice(attr[0].length);
      }
      if (tag === 'svg') need(seen.has('viewBox'), 'svg viewBox 필요');
      svg += self + '>';
      if (!self) stack.push(tag);
    }
    need(stack.length || !text.trim(), 'svg 바깥의 글자');
    svg += esc(text);
  }
  need(title && !stack.length, 'svg title 또는 닫는 태그 필요');
  return '<figure class="diagram">' + svg + '</figure>';
}

// Only numbers, prior results, arithmetic and deterministic Math members are expressions.
function calculate(source, values) {
  const tokens = source.match(/(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|Math\.\w+|[\p{L}_][\p{L}\d_]*|\*\*|\S/giu);
  const precedence = { '+': 1, '-': 1, '*': 2, '/': 2, '%': 2, '**': 3 };
  let i = 0;
  function expression(min = 1) {
    const token = tokens[i++];
    let x;
    if (token === '(') {
      x = expression();
      need(tokens[i++] === ')', 'check 괄호 오류');
    } else if (token === '+' || token === '-') {
      x = (token === '-' ? -1 : 1) * expression(3);
    } else if (values.has(token)) x = values.get(token);
    else if (token?.startsWith('Math.')) {
      const name = token.slice(5);
      need(Object.hasOwn(Math, name) && name !== 'random', 'check Math 오류');
      x = Math[name];
      if (typeof x === 'function') {
        need(tokens[i++] === '(', 'check 함수 오류');
        const args = [expression()];
        while (tokens[i] === ',') {
          i++;
          args.push(expression());
        }
        need(tokens[i++] === ')', 'check 함수 괄호 오류');
        x = x(...args);
      }
    } else x = Number(token);
    need(Number.isFinite(x), 'check 숫자 또는 앞 줄의 이름 필요');
    while (precedence[tokens[i]] >= min) {
      const op = tokens[i++];
      const y = expression(precedence[op] + (op === '**' ? 0 : 1));
      if (op === '+') x += y;
      if (op === '-') x -= y;
      if (op === '*') x *= y;
      if (op === '/') x /= y;
      if (op === '%') x %= y;
      if (op === '**') x **= y;
    }
    return x;
  }
  const result = expression();
  need(i === tokens.length && Number.isFinite(result), 'check 산술식 오류');
  return result;
}

function check(lines, body) {
  const values = new Map();
  const numbers = body.match(/(?<![\d.])[-−]?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi) ?? [];
  for (const line of lines.trim().split('\n')) {
    const row = line.match(/^([\p{L}_][\p{L}\d_]*)\s*=\s*(.+?)\s*=>\s*(-?\d+(?:\.\d+)?)$/u);
    need(row && !values.has(row[1]), 'check 형식 오류 ' + line);
    const [, name, source, expected] = row;
    const result = calculate(source, values);
    const places = expected.split('.')[1]?.length ?? 0;
    need(result.toFixed(places) === expected, 'check 계산 불일치 ' + line + ' (계산값 ' + result + ')');
    need(numbers.some(n => n.replace('−', '-') === expected), '계산 예시 본문에 ' + expected + ' 필요');
    values.set(name, result);
  }
}

function questions(source) {
  const quiz = JSON.parse(source);
  const text = s => typeof s === 'string' && s.trim();
  need(Array.isArray(quiz) && quiz.length === 3, 'quiz 문제 3개 필요');
  quiz.forEach(({ lv, q, choices, a, why }, i) => {
    need([30, 70, 100][i] === lv && text(q) && text(why) && Array.isArray(choices) &&
      choices.length === 3 && choices.every(text) && new Set(choices).size === 3 &&
      Number.isInteger(a) && a >= 0 && a < choices.length, 'quiz ' + (i + 1) + '번 오류');
  });
  need(new Set(quiz.map(item => item.a)).size === 3, 'quiz 정답 위치를 나누세요');
  return quiz;
}

export function lecture(source, topics) {
  if (!source.trim()) return;
  const html = [], headings = [], example = [];
  const lines = source.trim().split('\n');
  let section = -1, quiz, checks, figures = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    if (line.startsWith('## ')) {
      section++;
      need(line === '## ' + sections[section], '제목 누락 또는 순서 오류 ' + (sections[section] ?? line));
      html.push('<h2>' + sections[section] + '</h2>');
      continue;
    }
    need(section >= 0, '현장 질문 필요');
    if (line.startsWith('```')) {
      const type = line.slice(3).trim();
      const end = lines.indexOf('```', i + 1);
      need(end > i + 1, type + ' 블록 내용과 닫는 줄 필요');
      const body = lines.slice(i + 1, end).join('\n');
      i = end;
      if (type === 'svg') {
        html.push(diagram(body));
        if (section === 1) figures++;
      } else if (type === 'math') {
        need(!/[\\$]|[\^_](?!\{[^{}\n]+\})/.test(body), 'math 유니코드 식 필요');
        html.push('<div class="scroll formula">' + esc(body).replace(/([_^])\{([^{}]+)\}/g,
          (_, mark, value) => mark === '_' ? '<sub>' + value + '</sub>' : '<sup>' + value + '</sup>') + '</div>');
        if (section === 2) example.push(body);
      } else if (type === 'check') {
        need(section === 2 && !checks, '계산 예시에 check 한 개 필요');
        checks = body;
      } else if (type === 'quiz') {
        need(section === 5 && !quiz, '확인 문제에 quiz 한 개 필요');
        quiz = questions(body);
        html.push('<div class="quiz"></div>');
      } else html.push('<pre><code>' + esc(body) + '</code></pre>');
      continue;
    }
    if (section === 2) example.push(line);
    if (line.startsWith('### ')) {
      if (section === 1) headings.push(line.slice(4));
      html.push('<h3>' + inline(line.slice(4)) + '</h3>');
    } else if (/^([-*]|\d+\.) /.test(line)) {
      const tag = /^\d/.test(line) ? 'ol' : 'ul';
      const pattern = tag === 'ol' ? /^\d+\. / : /^[-*] /;
      html.push('<' + tag + '>');
      do {
        html.push('<li>' + inline(lines[i].trim().replace(pattern, '')) + '</li>');
        if (!pattern.test(lines[i + 1]?.trim())) break;
        i++;
        if (section === 2) example.push(lines[i]);
      } while (true);
      html.push('</' + tag + '>');
    } else if (line.startsWith('|')) {
      const cells = row => row.trim().slice(1, -1).split('|').map(s => s.trim());
      const columns = cells(line).length;
      const row = (line, tag) => {
        need(line.trim().endsWith('|') && cells(line).length === columns, '표 열 개수 오류');
        return '<tr>' + cells(line).map(s => '<' + tag + '>' + inline(s) + '</' + tag + '>').join('') + '</tr>';
      };
      need(lines[i + 1] && cells(lines[++i]).length === columns &&
        cells(lines[i]).every(s => /^:?-+:?$/.test(s)), '표 구분선 필요');
      html.push('<div class="scroll"><table><thead>' + row(line, 'th') + '</thead><tbody>');
      while (lines[i + 1]?.trim().startsWith('|')) {
        html.push(row(lines[++i], 'td'));
        if (section === 2) example.push(lines[i]);
      }
      html.push('</tbody></table></div>');
    } else {
      html.push('<p>' + inline(line) + '</p>');
    }
  }
  need(section === sections.length - 1, sections[section + 1] + ' 필요');
  for (const [i, name] of sections.entries()) {
    const next = html[html.indexOf('<h2>' + name + '</h2>') + 1];
    need(next && !next.startsWith('<h2>'), name + ' 내용 필요');
  }
  need(figures, '핵심 원리에 svg 필요');
  if (topics.length > 1) {
    for (const [title] of topics) need(headings.includes(title), '핵심 원리 주제 누락 ' + title);
  }
  need(checks, '계산 예시에 check 필요');
  check(checks, example.join('\n'));
  need(quiz, '확인 문제에 quiz 필요');
  return { html: html.join('\n'), quiz };
}
