import { level, path, next, average, bar, mountLevel } from './levels.js';
import { mountConcept } from './concept.js';

const RM = { W: 1114, CW: 192, CH: 66, G: 8, P: 14 };
const esc = text => text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

function layout(nodes, course) {
  const pos = {}, doms = [], bands = [];
  let y = 84;
  for (const [name, sub, stages] of course.LAYERS) {
    const top = y;
    let x = 30, height = 0;
    y += 46;
    for (const [st, cols] of stages) {
      const w = cols * RM.CW + (cols - 1) * RM.G + 2 * RM.P;
      let row = y + 44;
      const groups = [];
      for (const tier of course.TIERS) {
        const group = nodes.filter(n => n.st === st && n.tier === tier);
        if (!group.length) continue;
        if (tier !== 'core') {
          groups.push([tier, x + RM.P, row + 6]);
          row += 28;
        }
        group.forEach((n, i) => {
          pos[n.id] = {
            x: x + RM.P + (i % cols) * (RM.CW + RM.G),
            y: row + Math.floor(i / cols) * (RM.CH + RM.G)
          };
        });
        row += Math.ceil(group.length / cols) * (RM.CH + RM.G);
      }
      const h = row - y + RM.P - RM.G;
      doms.push({ st, x, y, w, h, groups });
      height = Math.max(height, h);
      x += w + 14;
    }
    for (const d of doms.slice(-stages.length)) d.h = height;
    bands.push({ name, sub, y: top, h: height + 60 });
    y += height + 48;
  }
  return { pos, doms, bands, H: y - 8 };
}

function link(a, b) {
  const { CW: w, CH: h } = RM;
  if (Math.abs(a.y - b.y) < h) {
    const right = b.x > a.x;
    const x1 = a.x + (right ? w : 0), x2 = b.x + (right ? 0 : w);
    const y1 = a.y + h / 2, y2 = b.y + h / 2;
    const c = Math.max(14, Math.abs(x2 - x1) / 2) * (right ? 1 : -1);
    return `M${x1} ${y1}C${x1 + c} ${y1} ${x2 - c} ${y2} ${x2} ${y2}`;
  }
  const down = b.y > a.y;
  const x1 = a.x + w / 2, x2 = b.x + w / 2;
  const y1 = a.y + (down ? h : 0), y2 = b.y + (down ? 0 : h);
  const c = Math.min(120, Math.max(18, Math.abs(y2 - y1) / 2)) * (down ? 1 : -1);
  return `M${x1} ${y1}C${x1} ${y1 + c} ${x2} ${y2 - c} ${x2} ${y2}`;
}

function edges({ nodes, byId, state, course }, g, mine) {
  const n = byId.get(state.last);
  const cx = RM.W / 2;
  let svg = '';
  g.bands.forEach((band, i) => {
    const previous = g.bands[i - 1];
    const start = previous ? previous.y + previous.h - 12 : 58;
    svg += `<path class="trunk" d="M${cx} ${start}V${band.y + 4}"/>`;
    for (const [st] of course.LAYERS[i][2]) {
      const d = g.doms.find(dom => dom.st === st);
      svg += `<path class="trunk" d="M${cx} ${band.y + 4}V${band.y + 20}H${d.x + d.w / 2}V${d.y}"/>`;
    }
  });
  const line = (type, from, to) => `<path class="${type}" d="${link(g.pos[from], g.pos[to])}"/>`;
  if (state.lines) {
    for (const m of nodes) {
      if (mine.has(m.id)) for (const id of m.pre) svg += line('all', id, m.id);
    }
  }
  for (const id of n.pre) svg += line('pre', id, n.id);
  for (const m of nodes) if (m.pre.includes(n.id)) svg += line('nxt', n.id, m.id);
  return svg;
}

function cells(ctx, n) {
  const t = n.src[ctx.topics.get(n.id) ?? 0];
  const v = level(ctx.state, n.id);
  return `<td><b>${esc(n.ko)}</b>${bar(ctx.state, n.id)}</td>` +
    ctx.course.LV.slice(1).map(([score], k) => `<td class="${v >= score ? 'got' : ''}">${esc(t[3 + k])}</td>`).join('');
}

function table(ctx, active) {
  const { course, state } = ctx;
  const headings = course.LV.slice(1).map(([score, label]) =>
    `<th>${score} ${label}${score === 100 ? ' · ' + course.EX[0] : ''}</th>`
  ).join('');
  const rows = course.STAGES.map((name, st) => {
    const group = active.filter(n => n.st === st);
    if (!group.length) return '';
    return `<tr class="sec"><td colspan="4">${name}<span class="num"> 평균 ${average(group, state)}점</span></td></tr>` +
      group.map(n => `<tr data-n="${n.id}" tabindex="0">${cells(ctx, n)}</tr>`).join('');
  }).join('');
  return `<div id="cv" class="tbl"><table><thead><tr><th>노드</th>${headings}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

function materials(n, labs) {
  return [labs.has(n.id) && '실험', n.practice && '실습', n.lecture && '강의'].filter(Boolean).join(' · ');
}

function hierarchy(ctx, g, mine, active) {
  const { course, nodes, state, labs } = ctx;
  const bands = g.bands.map(b =>
    `<div class="band" style="top:${b.y}px;height:${b.h}px"><h2>${b.name}<span>${b.sub}</span></h2></div>`
  ).join('');
  const domains = g.doms.map(d => {
    const score = average(active.filter(n => n.st === d.st), state);
    return `<div class="dom" style="left:${d.x}px;top:${d.y}px;width:${d.w}px;height:${d.h}px"><h3>${course.STAGES[d.st]}<span class="num">평균 ${score}점</span></h3></div>` +
      d.groups.map(([tier, x, y]) => `<span class="grp" style="left:${x}px;top:${y}px">${tier} 선택</span>`).join('');
  }).join('');
  const cards = nodes.map(n => {
    const p = g.pos[n.id], v = level(state, n.id);
    return `<button class="card l${v} ${mine.has(n.id) ? '' : 'off'}" data-n="${n.id}" style="left:${p.x}px;top:${p.y}px">` +
      `<span class="t">${esc(n.ko)}</span><span class="b">${bar(state, n.id)}<span class="num">${v || ''}</span><em>${materials(n, labs)}</em></span></button>`;
  }).join('');
  return `<div id="cv" tabindex="-1"><div id="fit"><div id="world" style="width:${RM.W}px;height:${g.H}px">
    <svg id="edges" width="${RM.W}" height="${g.H}" aria-hidden="true"></svg><div class="root">반도체 MI 검사</div>
    ${bands}${domains}${cards}</div></div></div>
    <div class="zoom"><button class="btn sm" id="ln" aria-pressed="${state.lines}">${state.lines ? '연결 모두 끄기' : '연결 모두 보기'}</button><button class="btn sm" id="z0">전체</button><button class="btn sm" id="z1">폭 맞춤</button><button class="btn sm" id="zm" aria-label="축소">−</button><button class="btn sm" id="zp" aria-label="확대">+</button></div>`;
}

function roadmap(ctx, g, mine) {
  const { course, nodes, state } = ctx;
  const active = nodes.filter(n => mine.has(n.id));
  const views = [['map', '계층도'], ['table', '단계표']].map(([view, label]) =>
    `<button data-view="${view}" aria-pressed="${state.view === view}">${label}</button>`
  ).join('');
  const count = tier => nodes.filter(n => n.tier === tier).length;
  const chips = course.TR.map(t =>
    `<button class="chip" data-t="${t}" aria-pressed="${state.tracks.includes(t)}">${t} ${count(t)}</button>`
  ).join('');
  const summary = course.LV.map(([score]) =>
    `<span><i class="k k${score}"></i>${score}점 <b>${active.filter(n => level(state, n.id) === score).length}</b></span>`
  ).join('');
  return `<div class="road"><header class="rbar"><h1>로드맵</h1><div class="seg" role="group" aria-label="보기">${views}</div>
    <div class="tks"><button class="chip" disabled>필수 ${count('core')}</button>${chips}</div>
    <div class="sum num" title="내 과정 ${mine.size}개 노드의 단계별 개수">${summary}</div></header>
    ${state.view === 'map' ? hierarchy(ctx, g, mine, active) : table(ctx, active)}
    <aside class="insp" id="insp" aria-label="선택한 노드"></aside></div>`;
}

function panel(ctx, n, following) {
  const { state, course, labs, nodes, byId } = ctx;
  function relations(type, title, ids) {
    if (!ids.length) return '';
    return `<h3 class="ih"><i class="ln ${type}"></i>${title}</h3>` + ids.map(id =>
      `<button class="rel" data-pick="${id}"><span>${esc(byId.get(id).ko)}</span>${bar(state, id)}</button>`
    ).join('');
  }
  const tier = n.tier === 'core' ? '필수' : n.tier + ' 선택';
  const recommended = next(nodes, state)?.id === n.id ? ' · 다음 추천' : '';
  return `<div class="ihead"><div><p class="muted">${course.STAGES[n.st]} · ${tier}${recommended}</p><h2>${esc(n.ko)}</h2></div><button class="btn sm quiet" id="ix" aria-label="닫기">닫기</button></div>
    <div class="ibody"><div data-level></div><div data-concept></div>
    ${relations('pre', '먼저 배울 것', n.pre)}${relations('nxt', '이어지는 것', following)}</div>
    <div class="pfoot"><button class="btn pri" data-go="${n.id}">${materials(n, labs) || '노드'} 열기</button></div>`;
}

function mountViewport(road, g, state, session, signal) {
  const cv = road.querySelector('#cv');
  const fit = road.querySelector('#fit');
  const world = road.querySelector('#world');
  let scale, dragging = false, dragTimer;
  let pan;

  function fitZoom(value) {
    session.zoom = value;
    scale = value ?? Math.max(.62, Math.min(1.15, cv.clientWidth / RM.W));
    world.style.transform = `scale(${scale})`;
    fit.style.width = RM.W * scale + 'px';
    fit.style.height = g.H * scale + 'px';
  }

  function center(id) {
    const p = g.pos[id];
    cv.scrollTop = (p.y + RM.CH / 2) * scale - cv.clientHeight / 2;
    cv.scrollLeft = (p.x + RM.CW / 2) * scale - cv.clientWidth / 2;
  }

  function zoomBy(factor) {
    const x = (cv.scrollLeft + cv.clientWidth / 2) / scale;
    const y = (cv.scrollTop + cv.clientHeight / 2) / scale;
    fitZoom(Math.max(.25, Math.min(1.6, scale * factor)));
    cv.scrollLeft = x * scale - cv.clientWidth / 2;
    cv.scrollTop = y * scale - cv.clientHeight / 2;
  }

  fitZoom(session.zoom ?? null);
  road.querySelector('#zp').addEventListener('click', () => zoomBy(1.2), { signal });
  road.querySelector('#zm').addEventListener('click', () => zoomBy(1 / 1.2), { signal });
  road.querySelector('#z1').addEventListener('click', () => {
    fitZoom(null);
    center(state.last);
  }, { signal });
  road.querySelector('#z0').addEventListener('click', () => {
    fitZoom(Math.min(cv.clientWidth / RM.W, cv.clientHeight / g.H));
    cv.scrollTop = 0;
    cv.scrollLeft = 0;
  }, { signal });
  cv.addEventListener('wheel', event => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    zoomBy(event.deltaY < 0 ? 1.1 : 1 / 1.1);
  }, { passive: false, signal });

  cv.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    pan?.abort();
    pan = new AbortController();
    clearTimeout(dragTimer);
    dragging = false;
    const left = cv.scrollLeft, top = cv.scrollTop;
    function move(e) {
      if (e.pointerId !== event.pointerId) return;
      const dx = e.clientX - event.clientX, dy = e.clientY - event.clientY;
      if (Math.abs(dx) + Math.abs(dy) > 5) dragging = true;
      if (!dragging) return;
      cv.classList.add('pan');
      cv.scrollLeft = left - dx;
      cv.scrollTop = top - dy;
    }
    function stop(e) {
      if (e.pointerId != null && e.pointerId !== event.pointerId) return;
      pan.abort();
      cv.classList.remove('pan');
      // The click generated by pointerup must not select the card after a drag.
      dragTimer = setTimeout(() => { dragging = false; }, 0);
    }
    const win = cv.ownerDocument.defaultView;
    win.addEventListener('pointermove', move, { signal: pan.signal });
    for (const name of ['pointerup', 'pointercancel', 'blur']) {
      win.addEventListener(name, stop, { signal: pan.signal });
    }
  }, { signal });
  signal.addEventListener('abort', () => {
    pan?.abort();
    clearTimeout(dragTimer);
    cv.classList.remove('pan');
  }, { once: true });

  return {
    center,
    dragging: () => dragging,
    redraw() { if (session.zoom === null) fitZoom(null); }
  };
}

export function mountHome(root, ctx) {
  const { nodes, byId, course, state } = ctx;
  const g = layout(nodes, course);
  let mine, viewport, child, listener, road, inspector;
  let disposed = false;
  if (!byId.has(state.last)) {
    state.last = (next(nodes, state) ?? nodes[0]).id;
    ctx.save();
  }

  function disposePanel() {
    child?.dispose();
    child = null;
  }

  function showPanel(n, following) {
    disposePanel();
    inspector.innerHTML = panel(ctx, n, following);
    mountLevel(inspector.querySelector('[data-level]'), ctx, n);
    child = mountConcept(inspector.querySelector('[data-concept]'), ctx, n, 'panel');
  }

  function select(id, open, move) {
    if (disposed || !byId.has(id)) return;
    const n = byId.get(id);
    if (open) {
      state.last = id;
      ctx.save();
      inspector.classList.add('open');
    }
    const following = nodes.filter(m => m.pre.includes(id)).map(m => m.id);
    if (viewport) {
      road.querySelector('#edges').innerHTML = edges(ctx, g, mine);
      if (move) viewport.center(id);
    }
    for (const item of road.querySelectorAll('[data-n]')) {
      const key = item.dataset.n;
      item.classList.toggle('sel', key === id);
      if (viewport) {
        item.classList.toggle('ispre', n.pre.includes(key));
        item.classList.toggle('isnxt', following.includes(key));
      }
    }
    showPanel(n, following);
  }

  function pick(id) {
    select(id, true, true);
  }

  function click(event) {
    const b = event.target.closest('button, tr[data-n]');
    if (!b) return;
    const { view, t, n, pick: related, tp } = b.dataset;
    if (view) {
      state.view = view;
      ctx.save();
      render();
    } else if (t) {
      state.tracks = state.tracks.includes(t) ? state.tracks.filter(x => x !== t) : [...state.tracks, t];
      ctx.save();
      ctx.sidebar();
      render();
    } else if (n && !viewport?.dragging()) {
      // Keep the card under the pointer for the second click of a double-click.
      select(n, true, false);
    } else if (related) {
      pick(related);
    } else if (tp !== undefined && !viewport) {
      const row = road.querySelector('tr.sel');
      if (row) row.innerHTML = cells(ctx, byId.get(state.last));
    } else if (b.id === 'ix') {
      inspector.classList.remove('open');
      disposePanel();
    } else if (b.id === 'ln') {
      state.lines = !state.lines;
      ctx.save();
      b.textContent = state.lines ? '연결 모두 끄기' : '연결 모두 보기';
      b.setAttribute('aria-pressed', String(state.lines));
      road.querySelector('#edges').innerHTML = edges(ctx, g, mine);
    }
  }

  function render() {
    const old = root.querySelector('#cv');
    const sameView = old && old.classList.contains('tbl') === (state.view === 'table');
    const wasOpen = root.querySelector('#insp')?.classList.contains('open');
    const top = old?.scrollTop, left = old?.scrollLeft;
    listener?.abort();
    disposePanel();
    mine = path(nodes, state);
    root.innerHTML = roadmap(ctx, g, mine);
    road = root.querySelector('.road');
    inspector = road.querySelector('#insp');
    if (wasOpen) inspector.classList.add('open');
    const cv = road.querySelector('#cv');
    listener = new AbortController();
    const { signal } = listener;
    viewport = null;
    if (state.view === 'map') {
      viewport = mountViewport(road, g, state, ctx.session, signal);
    } else {
      cv.addEventListener('keydown', event => {
        const row = event.target.closest('tr[data-n]');
        if (!row || (event.key !== 'Enter' && event.key !== ' ')) return;
        event.preventDefault();
        pick(row.dataset.n);
      }, { signal });
    }
    if (sameView) {
      cv.scrollLeft = left;
      cv.scrollTop = top;
    }
    select(state.last, false, !sameView);
    road.addEventListener('click', click, { signal });
    cv.addEventListener('dblclick', event => {
      const item = event.target.closest('[data-n]');
      if (item && !viewport?.dragging()) ctx.go(item.dataset.n);
    }, { signal });
  }

  render();
  return {
    pick,
    redraw() {
      if (disposed) return;
      viewport?.redraw();
      if (!child && root.ownerDocument.defaultView.innerWidth > 860) select(state.last, false, false);
    },
    dispose() {
      disposed = true;
      listener.abort();
      disposePanel();
    }
  };
}
