import { controls, defaults } from '../contract.js';
import { addRun, formatControl } from './runs.js';

const escape = value => String(value).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

function figure(view, id, chart) {
  const kind = chart || view.chart ? 'chart' : view.smooth ? '' : 'px';
  return `<figure><figcaption>${escape(view.t)}<span>${escape(view.s || '')}</span></figcaption>
    <canvas id="${id}" class="${kind}" role="img" aria-label="${escape(view.t)}"></canvas></figure>`;
}

function control(c) {
  const label = escape(c.ko);
  if (c.seg) {
    return `<div class="ctl" data-c="${c.k}"><div class="lab2"><span>${label}</span></div>
      <div class="seg" role="group" aria-label="${label}">${c.seg.map(([value, text]) =>
        `<button data-k="${c.k}" data-v="${escape(value)}">${escape(text)}</button>`).join('')}</div></div>`;
  }
  return `<div class="ctl" data-c="${c.k}"><label for="r-${c.k}"><span>${label}</span><output class="num" for="r-${c.k}"></output></label>
    <input type="range" id="r-${c.k}" data-k="${c.k}" min="${c.min}" max="${c.max}" step="${c.step}"></div>`;
}

export function mountBench(root, ctx, n, lab) {
  const { state, session, toast } = ctx;
  const initial = defaults(lab);
  let params = state.params[n.id] = { ...initial, ...state.params[n.id] };
  let result = null;
  let active = null, timer;
  let isLatest = false;
  let disposed = false;
  root.style.overflow = 'hidden';
  root.innerHTML = `<div class="bench" style="height:100%"><div class="stagev">
    <div class="goal" id="goal"><span><b>과제</b>&nbsp; ${escape(lab.goal.t)}</span><span class="st" role="status"></span></div>
    <div class="imgs n${lab.views.length}">${lab.views.map((v, i) => figure(v, 'v' + i, false)).join('')}</div>
    <div class="mets num" aria-live="polite">${lab.mets.map(([k, label, unit]) =>
      `<div class="met"><span>${escape(label)}</span><b data-m="${k}"></b><small>${escape(unit)}</small><i data-b="${k}"></i></div>`).join('')}</div>
    <div class="charts n1">${lab.charts.map((v, i) => figure(v, 'c' + i, true)).join('')}</div>
    <p class="muted">합성 데이터 기준</p>
    <details><summary>이 결과만으로 판단할 수 없는 것</summary><ul>${lab.limits.map(t => `<li>${escape(t)}</li>`).join('')}</ul></details>
    <p class="muted" data-engine-help hidden>로컬 Python 엔진을 사용하려면 프로젝트 폴더에서 <code>.venv\\Scripts\\python -m engine.mi_lab.server</code>를 실행한 뒤 <code>http://127.0.0.1:8931/</code>을 여세요. 포트를 바꾸려면 명령 끝에 <code>--port 8932</code>을 붙이고 출력된 주소를 여세요.</p></div>
    <aside class="panel" aria-label="실험 조건"><div class="pscroll">
      <div class="pg"><h3>빠른 조건</h3><div style="display:flex;flex-wrap:wrap;gap:6px">${lab.presets.map(([label], i) =>
        `<button class="chip" data-p="${i}">${escape(label)}</button>`).join('')}</div></div>
      ${lab.groups.map(g => `<div class="pg"><h3>${escape(g.t)}</h3>${g.c.map(control).join('')}</div>`).join('')}
      <div data-engine></div></div>
      <div class="pfoot"><button class="btn" id="pin" disabled>기준으로 고정</button><button class="btn pri" id="sv" disabled>실험 저장</button></div>
    </aside></div>`;

  const find = selector => root.querySelector(selector);
  const status = find('#goal .st');
  const pinButton = find('#pin');
  const saveButton = find('#sv');
  const fields = controls(lab).map(c => [c, find(`[data-c="${c.k}"]`)]);
  const metrics = lab.mets.map(([k, , unit, format, dir]) => ({
    k, unit, format, dir, value: find(`[data-m="${k}"]`), comparison: find(`[data-b="${k}"]`)
  }));

  function sync() {
    for (const [c, element] of fields) {
      const value = params[c.k];
      element.classList.toggle('chg', value !== c.d);
      if (c.seg) {
        for (const button of element.querySelectorAll('button')) {
          button.setAttribute('aria-pressed', button.dataset.v === value);
        }
      } else {
        const slider = element.querySelector('input');
        slider.value = value;
        slider.style.setProperty('--p', (value - c.min) / (c.max - c.min) * 100 + '%');
        const text = formatControl(c, value);
        element.querySelector('output').textContent = text;
        slider.setAttribute('aria-valuetext', text);
      }
    }
  }

  function syncEngine() {
    if (!lab.engine.includes('python')) return;
    const { caps, engine } = session;
    const host = find('[data-engine]');
    find('[data-engine-help]').hidden = !!caps;
    if (!caps) {
      host.replaceChildren();
      return;
    }
    const available = caps.labs.includes(lab.id);
    if (!available) {
      host.innerHTML = `<div class="pg"><h3>${caps.torch ? 'Python 미지원' : 'PyTorch 없음'} · 브라우저 엔진 사용 중</h3></div>`;
      return;
    }
    if (!host.querySelector('button')) {
      host.innerHTML = `<div class="pg"><h3>실험 엔진</h3><div class="seg" role="group" aria-label="실험 엔진">
        <button data-engine-id="browser">브라우저</button><button data-engine-id="python">Python</button></div></div>`;
      for (const button of host.querySelectorAll('button')) {
        button.onclick = () => {
          const id = button.dataset.engineId;
          if (id === session.engine || !session.caps?.labs.includes(lab.id)) return;
          session.engine = id;
          cancel();
          update(params);
          syncEngine();
          ctx.sidebar();
        };
      }
    }
    for (const button of host.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', button.dataset.engineId === engine);
    }
  }

  function show(redraw = false) {
    const { base } = session;
    lab.views.forEach((v, i) => v.d(find('#v' + i), result, base));
    lab.charts.forEach((v, i) => v.d(find('#c' + i), result, base));
    for (const { k, unit, format, dir, value, comparison } of metrics) {
      const current = format(result.m[k]);
      value.textContent = current;
      comparison.textContent = '';
      comparison.style.color = '';
      if (base) {
        const previous = format(base.m[k]);
        const better = (result.m[k] - base.m[k]) * dir > 0;
        const suffix = unit && !unit.startsWith('/') ? ' ' + unit : '';
        comparison.textContent = current === previous ? '기준과 같음'
          : `기준 ${previous}${suffix} · ${better ? '나아짐' : '나빠짐'}`;
        if (current !== previous) comparison.style.color = better ? 'var(--ok)' : 'var(--bad)';
      }
    }
    if (redraw) return;
    const ok = lab.goal.ok(result.m, result.p);
    find('#goal').classList.toggle('ok', ok);
    status.textContent = ok ? '달성' : '아직 달성하지 못함';
    pinButton.textContent = base ? '기준 해제' : '기준으로 고정';
    saveButton.disabled = pinButton.disabled = !isLatest;
  }

  function cancel() {
    clearTimeout(timer);
    if (active) {
      clearTimeout(active.delay);
      active.controller.abort();
      active = null;
    }
  }

  function progress(job) {
    if (active === job && job.long) {
      status.textContent = `계산 중 ${Math.round(job.fraction * 100)}%`;
    }
  }

  async function calculate() {
    const job = { controller: new AbortController(), params, fraction: 0, long: false };
    active = job;
    job.delay = setTimeout(() => {
      if (active !== job) return;
      job.long = true;
      if (params !== job.params) {
        cancel();
        calculate();
      } else {
        find('#goal').classList.remove('ok');
        progress(job);
      }
    }, 151);
    try {
      const next = await ctx.execute(session.engine, lab.id, { ...job.params }, 7, job.controller.signal, fraction => {
        job.fraction = fraction;
        progress(job);
      });
      if (active !== job) return;
      result = next;
      isLatest = job.params === params;
      show();
    } catch (error) {
      if (active !== job || job.params !== params) return;
      isLatest = false;
      find('#goal').classList.remove('ok');
      status.textContent = '계산 실패';
      toast(`실험 계산 실패 · ${error.message}`);
    } finally {
      clearTimeout(job.delay);
      if (active === job) {
        active = null;
        if (job.params !== params) calculate();
      }
    }
  }

  function update(next, first = false) {
    if (disposed) return;
    // Each input replaces the single pending snapshot. Only the active job may paint.
    params = state.params[n.id] = { ...next };
    isLatest = false;
    pinButton.disabled = saveButton.disabled = true;
    pinButton.textContent = session.base ? '기준 해제' : '기준으로 고정';
    sync();
    if (!first) ctx.save();
    if (active && !lab.slow && !active.long) return;
    cancel();
    if (status.textContent.startsWith('계산 중')) status.textContent = '';
    if (lab.slow && !first) timer = setTimeout(calculate, 110);
    else calculate();
  }

  function pin() {
    if (!isLatest || disposed) return;
    session.base = session.base ? null : result;
    show();
  }

  function saveRun() {
    if (!isLatest || disposed) return;
    addRun(ctx, lab, result);
    toast('실험을 저장했습니다', '기록 보기', () => ctx.go('runs'));
  }

  for (const slider of root.querySelectorAll('input[type=range]')) {
    slider.oninput = () => update({ ...params, [slider.dataset.k]: Number(slider.value) });
  }
  for (const button of root.querySelectorAll('.ctl .seg button')) {
    button.onclick = () => update({ ...params, [button.dataset.k]: button.dataset.v });
  }
  for (const button of root.querySelectorAll('[data-p]')) {
    button.onclick = () => {
      const previous = params;
      const [label, patch] = lab.presets[button.dataset.p];
      update({ ...initial, ...patch });
      toast(label + ' 조건을 적용했습니다', '되돌리기', () => {
        if (!disposed) update(previous);
        else {
          state.params[n.id] = previous;
          ctx.save();
          if (state.last === n.id) ctx.refresh();
        }
      });
    };
  }
  pinButton.onclick = pin;
  saveButton.onclick = saveRun;
  syncEngine();
  update(params, true);
  return {
    saveRun, pin,
    reset() { update({ ...initial }); },
    redraw() {
      syncEngine();
      if (result) show(true);
    },
    dispose() {
      disposed = true;
      cancel();
    }
  };
}

export function mountCode(root, ctx, n, lab) {
  const practice = ctx.session.tab === 'practice' ? n.practice : null;
  const code = practice ? practice.code : lab.code({ ...defaults(lab), ...ctx.state.params[n.id] });
  const intro = practice ? `<h2>실습 목적</h2><p>${escape(practice.purpose)}</p>
    <h3>바꿔 볼 값</h3><pre>${escape(practice.constants.join('\n'))}</pre>
    <h3>실행 명령</h3><p>저장소 루트에서 실행하세요.</p>
    <pre>.venv\\Scripts\\python web/src/practice/${escape(n.id)}.py</pre>` : '';
  const result = !practice ? '' : practice.output
    ? `<h3>기대 출력</h3><pre>${escape(practice.output)}</pre>` : '<p>미검증 — PyTorch 설치 전</p>';
  root.innerHTML = `<div class="wrap ${practice ? 'lecture' : ''}">${intro}<div class="codebar">
    <span>${practice ? '합성 데이터 · Python' + (practice.torch ? ' · PyTorch' : '') :
      '실험 탭의 현재 값이 그대로 들어갑니다. 로컬 패키지 mi_lab을 기준으로 한 코드입니다.'}</span>
    <button class="btn sm" id="cp"><svg class="i" viewBox="0 0 16 16" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 3.5v-1h-8v8h1"/></svg>복사</button>
    </div><pre class="source"></pre>${result}</div>`;
  const pre = root.querySelector('.source');
  pre.innerHTML = escape(code).replace(/(?<![\w&#])(-?\d+\.?\d*(?:e-?\d+)?)(?![\w;]|\*)/g, '<mark>$1</mark>');
  let disposed = false;
  root.querySelector('#cp').onclick = async () => {
    try {
      await navigator.clipboard.writeText(code);
      if (!disposed) ctx.toast('코드를 복사했습니다');
    } catch {
      // 파일 실행 또는 클립보드 권한 거부 시 직접 복사할 수 있게 한다.
      if (disposed) return;
      getSelection().selectAllChildren(pre);
      ctx.toast('선택했습니다. Ctrl+C로 복사하세요');
    }
  };
  return { dispose() { disposed = true; } };
}
