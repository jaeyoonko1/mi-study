function escapeHtml(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

export function formatControl(control, value) {
  if (control.seg) return control.seg.find(([key]) => key === value)[1];
  const number = control.log ? +(10 ** value).toPrecision(2) :
    control.pow ? 2 ** value : typeof value === 'number' ? +value.toFixed(3) : value;
  return number.toLocaleString('ko-KR', { maximumSignificantDigits: 5 }) + (control.u ? ' ' + control.u : '');
}

export function addRun(ctx, lab, result) {
  const run = { id: crypto.randomUUID(), lab: lab.id, p: { ...result.p }, m: { ...result.m }, at: Date.now() };
  ctx.state.runs.unshift(run);
  ctx.save();
  ctx.sidebar();
  return run;
}

function row(ctx, run) {
  const lab = ctx.labs.get(run.lab);
  const changed = lab.groups.flatMap(g => g.c).filter(c => run.p[c.k] !== c.d);
  const conditions = changed.map(c => c.ko + ' ' + formatControl(c, run.p[c.k])).join(', ');
  const metrics = lab.mets.slice(0, 2).map(([key, title, unit, format]) =>
    `${escapeHtml(title)} <b>${escapeHtml(format(run.m[key]))}</b>${unit ? ' ' + escapeHtml(unit) : ''}`).join('<br>');
  const at = new Date(run.at).toLocaleString('ko-KR', {
    month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit'
  });
  return `<tr><td><button data-r="${escapeHtml(run.id)}" style="font-weight:600;color:var(--acc-t)">${escapeHtml(ctx.byId.get(run.lab).ko)}</button></td><td class="num nw">${metrics}</td><td class="num muted">${escapeHtml(conditions || '기본값 그대로')}</td><td class="muted num nw">${at}</td><td><button class="btn sm quiet" data-d="${escapeHtml(run.id)}">삭제</button></td></tr>`;
}

function empty(ctx) {
  const node = ctx.nodes.find(n => ctx.labs.has(n.id));
  const button = node ? `<button class="btn" data-go="${escapeHtml(node.id)}">${escapeHtml(ctx.labs.get(node.id).openLabel || node.ko)}</button>` : '';
  return `<div class="empty"><p>아직 저장한 실험이 없습니다.</p><br>${button}</div>`;
}

export function mountRuns(root, ctx) {
  const { runs } = ctx.state;
  const content = runs.length ? `<table class="runs"><thead><tr><th>실험</th><th>결과</th><th>바꾼 조건</th><th>저장 시각</th><th aria-label="삭제"></th></tr></thead><tbody>${runs.map(r => row(ctx, r)).join('')}</tbody></table>` : empty(ctx);
  root.innerHTML = `<div class="wrap page"><h1>실험 기록</h1><p>저장한 조건을 누르면 그 상태로 실험을 다시 엽니다.</p>${content}</div>`;
  const reopen = root.querySelectorAll('[data-r]');
  const remove = root.querySelectorAll('[data-d]');
  for (const button of reopen) {
    button.onclick = () => {
      const run = runs.find(r => r.id === button.dataset.r);
      ctx.state.params[run.lab] = { ...run.p };
      ctx.session.tab = 'lab';
      ctx.save();
      ctx.go(run.lab);
    };
  }
  for (const button of remove) {
    button.onclick = () => {
      const index = runs.findIndex(r => r.id === button.dataset.d);
      if (index < 0) return;
      const [deleted] = runs.splice(index, 1);
      const next = runs[index];
      ctx.save();
      ctx.refresh();
      ctx.toast('기록을 삭제했습니다', '되돌리기', () => {
        const current = ctx.state.runs;
        if (current.includes(deleted)) return;
        const before = current.indexOf(next);
        current.splice(before < 0 ? current.length : before, 0, deleted);
        ctx.save();
        ctx.refresh();
      });
    };
  }
  return {
    dispose() {
      for (const button of [...reopen, ...remove]) button.onclick = null;
    }
  };
}
