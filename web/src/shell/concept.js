import { level, bar, setLv } from './levels.js';

const esc = text => text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

function topics(n, selected) {
  if (n.src.length < 2) return '';
  const buttons = n.src.map(([title, en], i) => {
    const short = en ? en.replace(/\s*\(.*$/, '') : title;
    return `<button class="chip" data-tp="${i}" aria-pressed="${selected === i}">${esc(short)}</button>`;
  });
  return `<div class="topics" role="group" aria-label="세부 주제">${buttons.join('')}</div>`;
}

function steps(course, topic, value) {
  const stages = course.LV.slice(1);
  const goal = stages.find(([score]) => score > value)?.[0];
  const sections = stages.map(([score, label, description], index) => {
    const status = value === score ? '지금 여기' : goal === score ? '다음 목표' :
      value > score ? '지나온 단계' : description;
    const body = score === 100
      ? course.EX.map((name, i) => `<p><strong>${name}</strong>${esc(topic[5 + i])}</p>`).join('')
      : `<p>${esc(topic[3 + index])}</p>`;
    return `<section class="step ${value >= score ? 'got' : ''} ${goal === score ? 'aim' : ''}"><h3><b class="num">${score}</b> ${label}<span>${status}</span></h3>${body}</section>`;
  });
  return `<div class="steps">${sections.join('')}</div>`;
}

function links(ctx, title, ids) {
  if (!ids.length) return '';
  const buttons = ids.map(id =>
    `<button class="chip" data-go="${id}">${esc(ctx.byId.get(id).ko)}${bar(ctx.state, id)}</button>`
  ).join('');
  return `<h2>${title}</h2><div class="links">${buttons}</div>`;
}

export function mountConcept(root, ctx, n, mode) {
  function render() {
    const index = ctx.topics.get(n.id) ?? 0;
    const t = n.src[index];
    const content = topics(n, index) + `<p class="isum">${esc(t[2])}</p>` +
      steps(ctx.course, t, level(ctx.state, n.id));
    if (mode === 'panel') {
      root.innerHTML = content +
        `<h3 class="ih">자주 하는 실수</h3><p>${esc(t[8])}</p><h3 class="ih">키워드</h3><p class="kw">${esc(t[9])}</p>`;
      return;
    }
    const following = ctx.nodes.filter(m => m.pre.includes(n.id)).map(m => m.id);
    const notice = ctx.labs.has(n.id) || n.practice || n.lecture ? '' :
      '<p class="muted">이 노드의 실험은 아직 없습니다. 실험 파일을 추가하면 실험 탭이 생깁니다.</p>';
    root.innerHTML = `<div class="wrap read">${content}` +
      `<div class="two"><section><h2>자주 하는 실수</h2><p>${esc(t[8])}</p></section><section><h2>키워드</h2><p class="kw">${esc(t[9])}</p></section></div>` +
      links(ctx, '먼저 배울 것', n.pre) + links(ctx, '함께 보면 좋은 것', n.rec) +
      links(ctx, '이어지는 것', following) + notice + '</div>';
  }

  render();
  root.onclick = event => {
    const button = event.target.closest('[data-tp]');
    if (!button) return;
    ctx.topics.set(n.id, Number(button.dataset.tp));
    render();
  };
  return { dispose() { root.onclick = null; } };
}

export function mountLecture(root, ctx, n) {
  if (!n.lecture) {
    root.innerHTML = '<p class="wrap muted">강의 준비 중</p>';
    return { dispose() {} };
  }
  const { html, quiz } = n.lecture;
  root.innerHTML = `<article class="wrap lecture">${html}</article>`;
  root.querySelector('.quiz').innerHTML = quiz.map(({ lv, q, choices }, i) =>
    `<fieldset><legend><b>${lv}점</b> ${esc(q)}</legend>` +
    choices.map((choice, j) => `<label><input type="radio" name="quiz-${i}" value="${j}">${esc(choice)}</label>`).join('') +
    '<p role="status"></p><button class="btn sm" hidden>30점으로 올릴까요?</button></fieldset>'
  ).join('');
  root.querySelectorAll('fieldset').forEach((group, i) => {
    const item = quiz[i];
    const offer = group.querySelector('button');
    group.onchange = event => {
      const correct = Number(event.target.value) === item.a;
      const answer = group.querySelector('[role=status]');
      answer.className = correct ? 'correct' : 'wrong';
      answer.textContent = (correct ? '정답입니다. ' : '오답입니다. ') + item.why;
      offer.hidden = !(correct && item.lv === 30 && level(ctx.state, n.id) < 30);
    };
    offer.onclick = () => {
      if (!offer.hidden && level(ctx.state, n.id) < 30) setLv(ctx, n, 30);
    };
  });
  return { dispose() { root.replaceChildren(); } };
}
