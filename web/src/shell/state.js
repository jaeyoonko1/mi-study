import { defaults, validateParams } from '../contract.js';
import { isSampleRun } from '../legacy.js';

const key = 'mi-lab-v1';

function initial(course) {
  return { version: 1, levels: {}, tracks: [...course.defaultTracks], view: 'map',
    lines: false, last: null, params: {}, runs: [], theme: null };
}

function record(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validParams(lab, p) {
  if (!lab || !record(p)) return false;
  try {
    validateParams(lab, p);
    return true;
  } catch (error) {
    if (error instanceof TypeError) return false;
    throw error;
  }
}

function validRun(run, lab) {
  return record(run) && typeof run.id === 'string' && run.id.trim() &&
    Number.isSafeInteger(run.at) && Number.isFinite(new Date(run.at).getTime()) &&
    validParams(lab, run.p) && record(run.m) &&
    Object.keys(run.m).length === lab.mets.length &&
    lab.mets.every(([k]) => Number.isFinite(run.m[k]));
}

function restore(raw, state, nodes, labs, course) {
  let source;
  try {
    source = JSON.parse(raw);
  } catch (error) {
    if (error instanceof SyntaxError) return { damaged: true, samples: [] };
    throw error;
  }
  const legacy = record(source) && !Object.hasOwn(source, 'version');
  if (!record(source) || (!legacy && source.version !== 1)) return { damaged: true, samples: [] };

  const ids = new Set(nodes.map(n => n.id));
  const samples = [];
  const allowed = Object.keys(state);
  if (legacy) allowed.push('sample', 'done');
  let damaged = Object.keys(source).some(k => !allowed.includes(k)) ||
    (!legacy && allowed.some(k => !Object.hasOwn(source, k)));
  function accept(condition) {
    if (!condition) damaged = true;
    return condition;
  }

  if ('view' in source && accept(['map', 'table'].includes(source.view))) state.view = source.view;
  if ('theme' in source && accept([null, 'light', 'dark'].includes(source.theme))) state.theme = source.theme;
  if ('lines' in source && accept(typeof source.lines === 'boolean')) state.lines = source.lines;
  if ('last' in source && accept(source.last === null || ids.has(source.last))) state.last = source.last;
  if ('tracks' in source && accept(Array.isArray(source.tracks))) {
    state.tracks = source.tracks.filter((track, i, all) =>
      accept(course.TR.includes(track) && all.indexOf(track) === i));
  }

  if (legacy && 'sample' in source) accept(typeof source.sample === 'boolean');
  const sample = legacy && source.sample === true;
  if (!sample && legacy && 'done' in source && accept(Array.isArray(source.done))) {
    for (const id of source.done) if (accept(ids.has(id))) state.levels[id] = 70;
  }
  if (!sample && 'levels' in source && accept(record(source.levels))) {
    for (const [id, score] of Object.entries(source.levels)) {
      if (!accept(ids.has(id) && [0, 30, 70, 100].includes(score))) continue;
      if (score) state.levels[id] = score;
      else delete state.levels[id];
    }
  }
  if ('params' in source && accept(record(source.params))) {
    for (const [id, p] of Object.entries(source.params)) {
      const lab = labs.get(id);
      if (!accept(lab && record(p))) continue;
      const full = legacy ? { ...defaults(lab), ...p } : p;
      if (accept(validParams(lab, full))) state.params[id] = full;
    }
  }
  const seen = new Set();
  if ('runs' in source && !(legacy && source.runs === null) && accept(Array.isArray(source.runs))) {
    for (const r of source.runs) {
      if (!accept(validRun(r, labs.get(r?.lab)) && !seen.has(r.id))) continue;
      seen.add(r.id);
      const run = { id: r.id, lab: r.lab, p: r.p, m: r.m, at: r.at };
      accept(Object.keys(r).length === Object.keys(run).length);
      if (sample && isSampleRun(run)) samples.push(run);
      else state.runs.push(run);
    }
  }
  return { damaged, samples, legacy };
}

export function openState(nodes, labs, course, warn) {
  const state = initial(course);
  let storage;

  function memoryOnly() {
    storage = null;
    warn('브라우저 저장소를 사용할 수 없습니다. 변경 사항은 이 화면을 닫으면 사라집니다.');
    return false;
  }

  function save() {
    if (!storage) return false;
    const levels = Object.fromEntries(Object.entries(state.levels).filter(([, score]) => score !== 0));
    const { version, tracks, view, lines, last, params, runs, theme } = state;
    const text = JSON.stringify({ version, levels, tracks, view, lines, last, params, runs, theme });
    try {
      storage.setItem(key, text);
      return true;
    } catch {
      // localStorage는 할당량 초과 시 기존 값을 유지한다. 이후에는 쓰기를 재시도하지 않는다.
      return memoryOnly();
    }
  }

  function keep(kind, text) {
    const destination = key + ':' + kind + ':' + crypto.randomUUID();
    storage.setItem(destination, text);
    return storage.getItem(destination) === text;
  }

  const opened = { state, save };
  let raw;
  try {
    storage = globalThis.localStorage;
    raw = storage.getItem(key);
  } catch {
    memoryOnly();
    return opened;
  }
  if (raw === null) return opened;
  const { damaged, samples, legacy } = restore(raw, state, nodes, labs, course);
  if (damaged || samples.length) {
    let verified;
    try {
      verified = (!damaged || keep('backup', raw)) &&
        (!samples.length || keep('sample', JSON.stringify(samples)));
    } catch {
      verified = false;
    }
    if (!verified) {
      memoryOnly();
      return opened;
    }
  }
  if (legacy || damaged) save();
  return opened;
}
