export function level(state, id) {
  return state.levels[id] ?? 0;
}

export function path(nodes, state) {
  const byId = new Map(nodes.map(n => [n.id, n]));
  const included = new Set();
  function include(n) {
    if (included.has(n.id)) return;
    included.add(n.id);
    for (const id of n.pre) include(byId.get(id));
  }
  for (const n of nodes) {
    if (n.tier === 'core' || state.tracks.includes(n.tier)) include(n);
  }
  return included;
}

export function next(nodes, state) {
  const included = path(nodes, state);
  return nodes.find(n => included.has(n.id) && level(state, n.id) < 70 &&
    n.pre.every(id => level(state, id) >= 30)) ?? null;
}

export function average(nodes, state) {
  if (!nodes.length) return 0;
  return Math.round(nodes.reduce((sum, n) => sum + level(state, n.id), 0) / nodes.length);
}

export function bar(state, id) {
  const value = level(state, id);
  const ticks = [30, 70, 100].map(p => `<i class="${value >= p ? 'on' : ''}"></i>`).join('');
  return `<span class="lv" title="${value}점">${ticks}</span>`;
}

export function setLv(ctx, n, value) {
  const previous = level(ctx.state, n.id);
  if (previous === value) return;

  function apply(score) {
    if (score === 0) delete ctx.state.levels[n.id];
    else ctx.state.levels[n.id] = score;
    ctx.save();
    ctx.refresh();
  }

  apply(value);
  const description = ctx.course.LV.find(([p]) => p === value)[2];
  ctx.toast(`${value}점 · ${description}`, '되돌리기', () => apply(previous));
}

export function mountLevel(root, ctx, n) {
  const value = level(ctx.state, n.id);
  const buttons = ctx.course.LV.map(([score, label]) =>
    `<button data-lv="${score}" aria-pressed="${value === score}"><b>${score}</b> ${label}</button>`
  ).join('');
  root.innerHTML = `<div class="seg lvseg" role="group" aria-label="내 단계">${buttons}</div>`;
  root.onclick = event => {
    const button = event.target.closest('[data-lv]');
    if (button) setLv(ctx, n, Number(button.dataset.lv));
  };
}
