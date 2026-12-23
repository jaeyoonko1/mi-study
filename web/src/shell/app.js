import { mountHome } from './home.js';
import { mountConcept, mountLecture } from './concept.js';
import { path, average, bar, mountLevel } from './levels.js';
import { mountBench, mountCode } from './bench.js';
import { mountRuns } from './runs.js';
import { mountImages } from './images.js';
import { openState } from './state.js';
import { createPython } from '../engine/python.js';
import { createExecutor } from '../engine/browser.js';

const icons = {
  map: '<path d="M3 4h4v4H3zM9 4h4v4H9zM3 10h4v4H3z"/><path d="M9 12h4"/>',
  run: '<path d="M2.5 13.5h11M4.5 11V7M8 11V3M11.5 11V5.5"/>',
  img: '<rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="m3 11 3.2-3 2.3 2 2-1.8L13.5 11"/>',
  find: '<circle cx="7" cy="7" r="4.2"/><path d="m10.2 10.2 3 3"/>',
  sun: '<circle cx="8" cy="8" r="2.8"/><path d="M8 1.6v1.2M8 13.2v1.2M1.6 8h1.2M13.2 8h1.2M3.5 3.5l.8.8M11.7 11.7l.8.8M12.5 3.5l-.8.8M4.3 11.7l-.8.8"/>',
  l: '<path d="M9.5 3.5 5 8l4.5 4.5"/>',
  r: '<path d="M6.5 3.5 11 8l-4.5 4.5"/>'
};
const icon = key => `<svg class="i" viewBox="0 0 16 16" aria-hidden="true">${icons[key]}</svg>`;
const esc = value => String(value).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

export function nodeTabs(n, lab) {
  const tabs = [];
  if (lab) tabs.push(['lab', '실험']);
  else if (n.practice) tabs.push(['practice', '실습']);
  if (n.lecture || tabs.length) tabs.push(['lecture', '강의']);
  tabs.push(['read', '단계 기준']);
  if (lab) tabs.push(['code', '코드']);
  return tabs;
}

export function startApp({ nodes, course, labs, workerBase64 }) {
  const byId = new Map(nodes.map(n => [n.id, n]));
  const { STAGES } = course;
  const main = document.querySelector('main');
  const side = document.querySelector('#side');
  const palette = document.querySelector('#pal');
  const query = document.querySelector('#q');
  const hits = document.querySelector('#hits');
  const notice = document.querySelector('#toast');
  const systemTheme = matchMedia('(prefers-color-scheme:dark)');
  const session = { tab: 'lab', base: null, engine: 'browser', caps: null };
  let current, screen, toastTimer, resizeTimer;
  let warning = '';
  const { state, save } = openState(nodes, labs, course, message => {
    warning = message;
    toast(message);
  });

  const meta = document.querySelector('meta[name="mi-token"]');
  const client = location.protocol !== 'file:' && meta?.content ? createPython(meta.content) : null;
  meta?.remove();
  const execute = createExecutor(labs, workerBase64, client, reason => {
    // 실행기는 같은 요청을 브라우저에서 다시 시도하므로 화면을 다시 마운트하지 않는다.
    session.engine = 'browser';
    session.caps = null;
    sidebar();
    screen?.redraw?.();
    toast(reason);
  });
  const ctx = { nodes, byId, course, labs, state, topics: new Map(), save, go, refresh, sidebar, toast, execute, session };

  function toast(text, label, action) {
    clearTimeout(toastTimer);
    notice.innerHTML = '<span></span>' + (label ? '<button></button>' : '');
    notice.firstChild.textContent = warning && warning !== text ? text + ' · ' + warning : text;
    function hide() {
      notice.classList.remove('on');
      if (label) notice.lastChild.disabled = true;
    }
    if (label) {
      notice.lastChild.textContent = label;
      notice.lastChild.onclick = () => {
        clearTimeout(toastTimer);
        hide();
        action?.();
      };
    }
    notice.classList.add('on');
    toastTimer = setTimeout(hide, 4500);
  }

  function theme() {
    document.documentElement.dataset.theme = state.theme || (systemTheme.matches ? 'dark' : 'light');
  }

  function sidebar() {
    const node = byId.get(current);
    const included = path(nodes, state);
    const score = average(nodes.filter(n => included.has(n.id)), state);
    const active = id => current === id ? 'aria-current="page"' : '';
    const engine = session.engine === 'python' ? 'Python' : '브라우저';
    const engineInfo = session.caps ? '로컬 Python 연결됨' : '로컬 Python은 실험에서 사용 방법 확인';
    document.querySelector('#app').classList.toggle('rail', current === 'map');
    side.innerHTML = `<div class="brand"><svg viewBox="0 0 22 22" aria-hidden="true"><circle cx="11" cy="11" r="9.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M4 8h14M4 14h14M8 3v16M14 3v16" stroke="currentColor" stroke-width="1" opacity=".45"/><rect x="8" y="8" width="6" height="6" fill="var(--acc)"/></svg><span>MI 검사 실습</span></div>
      <button class="find" id="open" aria-label="검색">${icon('find')}<span>검색</span><kbd>/</kbd></button>
      <button class="nav" data-go="map" aria-label="로드맵" ${active('map')}>${icon('map')}<span>로드맵</span><span class="num">${score}점</span></button>
      <button class="nav" data-go="runs" aria-label="실험 기록" ${active('runs')}>${icon('run')}<span>실험 기록</span><span class="num">${state.runs.length || ''}</span></button>
      <button class="nav" data-go="images" aria-label="실습 이미지" ${active('images')}>${icon('img')}<span>실습 이미지</span></button>
      <div class="outline">${node ? `<h3>${node.st}. ${esc(STAGES[node.st])}</h3>` +
        nodes.filter(n => n.st === node.st && (included.has(n.id) || n === node)).map(n =>
          `<button class="nav" data-go="${esc(n.id)}" ${active(n.id)}>${bar(state, n.id)}<span>${esc(n.ko)}</span></button>`).join('') : ''}</div>
      <div class="foot"><div class="engine"><i class="dot"></i><span>${engine} 엔진 사용 중<br>${engineInfo}</span></div>
        <button class="nav" id="theme" aria-label="화면 밝기 바꾸기">${icon('sun')}<span>${document.documentElement.dataset.theme === 'dark' ? '밝은 화면' : '어두운 화면'}</span></button></div>`;
    side.querySelector('#open').onclick = openSearch;
    side.querySelector('#theme').onclick = () => {
      state.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      save();
      theme();
      refresh();
    };
  }

  function mountNode(n) {
    const lab = labs.get(n.id);
    const tabs = nodeTabs(n, lab);
    if (!tabs.some(([key]) => session.tab === key)) session.tab = tabs[0][0];
    const i = nodes.indexOf(n);
    const sub = lab ? lab.why : STAGES[n.st] + ' · ' + (n.tier === 'core' ? '필수' : n.tier + ' 과정');
    const head = `<header class="lhead"><div class="row"><div><h1>${esc(n.ko)}</h1><p class="sub">${esc(sub)}</p></div>
      <button class="btn sm quiet" id="pv" aria-label="이전 노드" ${i ? '' : 'disabled'}>${icon('l')}</button>
      <button class="btn sm quiet" id="nx" aria-label="다음 노드" ${i < nodes.length - 1 ? '' : 'disabled'}>${icon('r')}</button></div>
      <div class="row lvrow"><span class="muted">내 단계</span><div style="display:contents"></div></div>
      <div class="tabs" role="tablist" aria-label="학습 내용">${tabs.map(([key, title]) =>
        `<button role="tab" id="tab-${key}" data-tab="${key}" aria-controls="body" aria-selected="${session.tab === key}">${title}</button>`).join('')}
        ${lab ? `<span class="fid">시뮬레이션 수준 <b>${esc(lab.level)}</b></span>` : ''}
        ${tabs.length === 1 ? '<span class="muted">강의 준비 중</span>' : ''}</div></header>`;
    main.innerHTML = `<div class="lab">${head}<div id="body" role="tabpanel" aria-labelledby="tab-${session.tab}" style="min-height:0;overflow:auto"></div></div>`;
    main.querySelector('#pv').onclick = () => go(nodes[i - 1].id);
    main.querySelector('#nx').onclick = () => go(nodes[i + 1].id);
    mountLevel(main.querySelector('.lvrow > div'), ctx, n);
    for (const button of main.querySelectorAll('[data-tab]')) {
      button.onclick = () => {
        session.tab = button.dataset.tab;
        refresh();
        main.querySelector('[aria-selected=true][data-tab]').focus({ preventScroll: true });
      };
      button.onkeydown = event => {
        const offset = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
        if (!offset) return;
        event.preventDefault();
        const index = tabs.findIndex(([key]) => key === button.dataset.tab);
        const next = tabs[(index + offset + tabs.length) % tabs.length][0];
        main.querySelector('#tab-' + next).click();
      };
    }
    const body = main.querySelector('#body');
    if (session.tab === 'read') return mountConcept(body, ctx, n, 'page');
    if (session.tab === 'lecture') return mountLecture(body, ctx, n);
    if (session.tab === 'code' || session.tab === 'practice') return mountCode(body, ctx, n, lab);
    return mountBench(body, ctx, n, lab);
  }

  function route() {
    const hash = location.hash.slice(1);
    return hash === 'runs' || hash === 'images' || byId.has(hash) ? hash : 'map';
  }

  function go(hash) {
    location.hash = hash;
    if (current !== route()) refresh();
  }

  function refresh() {
    const target = route();
    const node = byId.get(target);
    const same = current === target;
    const y = main.scrollTop;
    screen?.dispose();
    palette.classList.remove('on');
    if (!same) {
      session.base = null;
      if (node) session.tab = nodeTabs(node, labs.get(node.id))[0][0];
    }
    current = target;
    if (node) {
      const lab = labs.get(node.id);
      if (lab && !(lab.engine.includes('python') && session.caps?.labs.includes(node.id))) session.engine = 'browser';
      state.last = node.id;
      save();
    }
    sidebar();
    if (node) screen = mountNode(node);
    else if (current === 'runs') screen = mountRuns(main, ctx);
    else if (current === 'images') screen = mountImages(main, ctx);
    else screen = mountHome(main, ctx);
    main.scrollTop = same ? y : 0;
    if (!same && innerWidth <= 860) window.scrollTo(0, 0);
  }

  let selected = 0, previousFocus;
  const index = nodes.map(n => ({
    n, text: [n.ko, n.id, STAGES[n.st], n.tier, ...n.src.flatMap(t => [t[0], t[1], t[9]])].join(' ').toLowerCase()
  }));

  function openSearch() {
    previousFocus = document.activeElement;
    palette.classList.add('on');
    query.value = '';
    selected = 0;
    list();
    query.focus();
  }

  function closeSearch() {
    palette.classList.remove('on');
    if (previousFocus?.isConnected) previousFocus.focus();
    else side.querySelector('#open').focus();
  }

  function list() {
    const words = query.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matches = index.filter(item => words.every(word => item.text.includes(word))).slice(0, 40);
    selected = Math.max(0, Math.min(selected, matches.length - 1));
    hits.innerHTML = matches.map(({ n }, i) =>
      `<li><button data-h="${esc(n.id)}" aria-selected="${i === selected}">${bar(state, n.id)}<span>${esc(n.ko)}</span><span>${labs.has(n.id) ? '실험 · ' : ''}${esc(STAGES[n.st])}</span></button></li>`
    ).join('') || '<li class="empty">맞는 노드가 없습니다</li>';
    hits.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  }

  query.oninput = () => {
    selected = 0;
    list();
  };
  palette.onclick = event => {
    if (event.target === palette) closeSearch();
    const button = event.target.closest('[data-h]');
    if (!button) return;
    closeSearch();
    if (current === 'map' && state.view === 'map') screen.pick(button.dataset.h);
    else go(button.dataset.h);
  };

  window.addEventListener('keydown', event => {
    if (event.isComposing || event.keyCode === 229) return;
    const { key, code, target } = event;
    if (palette.classList.contains('on')) {
      if (key === 'Escape') closeSearch();
      else if (key === 'ArrowDown' || key === 'ArrowUp') {
        event.preventDefault();
        selected += key === 'ArrowDown' ? 1 : -1;
        list();
      } else if (key === 'Enter') {
        event.preventDefault();
        hits.querySelector('[aria-selected=true]')?.click();
      }
      return;
    }
    if (target.isContentEditable || target.tagName === 'TEXTAREA' ||
        (target.tagName === 'INPUT' && target.type !== 'range')) return;
    if ((event.ctrlKey || event.metaKey) && code === 'KeyK') {
      event.preventDefault();
      openSearch();
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (code === 'Slash') {
      event.preventDefault();
      openSearch();
    } else if (code === 'KeyJ') main.querySelector('#nx')?.click();
    else if (code === 'KeyK') main.querySelector('#pv')?.click();
    else if (session.tab === 'lab' && labs.has(current)) {
      if (code === 'KeyS') screen.saveRun();
      if (code === 'KeyB') screen.pin();
      if (code === 'KeyR') screen.reset();
    }
  });
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-go]');
    if (button) go(button.dataset.go);
  });
  window.addEventListener('hashchange', () => {
    if (current !== route()) refresh();
  });
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => screen.redraw?.(), 120);
  });
  systemTheme.addEventListener('change', () => {
    theme();
    refresh();
  });
  theme();
  refresh();
  document.fonts?.ready.then(() => screen.redraw?.());
  client?.capabilities().then(caps => {
    session.caps = caps;
    sidebar();
    screen.redraw?.();
  }, () => toast('로컬 Python 엔진에 연결할 수 없습니다. 브라우저 엔진을 사용합니다.'));
}
