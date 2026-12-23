const engines = ['browser', 'python'];
const levels = ['개념 실험', '물리 근사', '실측 기반'];
const jobs = new WeakMap();

function requireValue(condition, path, reason) {
  if (!condition) throw new TypeError(path + ': ' + reason);
}

function record(value, path, keys) {
  requireValue(Object.prototype.toString.call(value) === '[object Object]', path, '객체 필요');
  if (keys) {
    for (const key of Object.keys(value)) {
      requireValue(keys.includes(key), path + '.' + key, '알 수 없는 필드');
    }
  }
}

function list(value, path, length) {
  requireValue(Array.isArray(value), path, '배열 필요');
  if (length === undefined) requireValue(value.length > 0, path, '빈 배열');
  else requireValue(value.length === length, path, '길이 ' + length + ' 필요');
  return value;
}

function text(value, path) {
  requireValue(typeof value === 'string' && value.trim(), path, '문자열 필요');
}

function name(value, path) {
  requireValue(typeof value === 'string' && /^[a-zA-Z][a-zA-Z0-9_]*$/.test(value) &&
    !Object.hasOwn(Object.prototype, value), path, '잘못된 식별자');
}

function fn(value, path) {
  requireValue(typeof value === 'function', path, '함수 필요');
}

function finite(value, path) {
  requireValue(Number.isFinite(value), path, '유한한 수 필요');
}

function unique(set, key, path) {
  requireValue(!set.has(key), path, '중복 값');
  set.add(key);
}

function checkValue(c, value, path) {
  if (c.seg) {
    requireValue(c.seg.some(([key]) => key === value), path, '선택지에 없는 값');
    return;
  }
  finite(value, path);
  requireValue(value >= c.min && value <= c.max, path, '범위 초과');
  const ticks = (value - c.min) / c.step;
  requireValue(Math.abs(ticks - Math.round(ticks)) <= 1e-9, path, 'step 간격 불일치');
}

function checkControl(c, path, keys) {
  const fields = ['k', 'ko', 'd'];
  record(c, path);
  const segmented = Object.hasOwn(c, 'seg');
  record(c, path, fields.concat(segmented ? ['seg'] : ['min', 'max', 'step', 'u', 'log', 'pow']));
  name(c.k, path + '.k');
  unique(keys, c.k, path + '.k');
  text(c.ko, path + '.ko');
  if (segmented) {
    const values = new Set();
    for (const [i, pair] of list(c.seg, path + '.seg').entries()) {
      const at = path + '.seg[' + i + ']';
      list(pair, at, 2);
      text(pair[0], at + '[0]');
      text(pair[1], at + '[1]');
      unique(values, pair[0], at + '[0]');
    }
  } else {
    for (const k of ['min', 'max', 'step']) finite(c[k], path + '.' + k);
    requireValue(c.max > c.min, path + '.max', 'min보다 큰 값 필요');
    requireValue(c.step > 0, path + '.step', '양수 필요');
    if ('u' in c) requireValue(typeof c.u === 'string', path + '.u', '단위 문자열 필요');
    for (const flag of ['log', 'pow']) {
      if (flag in c) requireValue(c[flag] === 1, path + '.' + flag, '1만 허용');
    }
    requireValue(!(c.log && c.pow), path, 'log와 pow 동시 사용 불가');
  }
  checkValue(c, c.d, path + '.d');
}

export function controls(lab) {
  return lab.groups.flatMap(group => group.c);
}

export function defaults(lab) {
  return Object.fromEntries(controls(lab).map(c => [c.k, c.d]));
}

export function labSchema(lab) {
  return {
    id: lab.id, version: lab.version, engine: [...lab.engine],
    controls: controls(lab).map(({ k, seg, min, max, step }) =>
      seg ? { k, seg: seg.map(([value]) => value) } : { k, min, max, step })
  };
}

function checkParams(lab, params, path, partial) {
  const all = controls(lab);
  record(params, path, all.map(c => c.k));
  for (const c of all) {
    if (partial && !Object.hasOwn(params, c.k)) continue;
    checkValue(c, params[c.k], path + '.' + c.k);
  }
}

export function validateParams(lab, params) {
  checkParams(lab, params, 'params', false);
  return params;
}

export function validateLab(lab, file) {
  const path = file + ' ';
  record(lab, file, ['id', 'version', 'engine', 'level', 'why', 'slow', 'openLabel',
    'groups', 'presets', 'goal', 'run', 'views', 'charts', 'mets', 'code', 'limits']);
  name(lab.id, path + 'id');
  requireValue(file.split(/[\\/]/).pop() === lab.id + '.js', path + 'id', '파일명과 불일치');
  requireValue(Number.isSafeInteger(lab.version) && lab.version > 0, path + 'version', '양의 정수 필요');
  requireValue(levels.includes(lab.level), path + 'level', '지원하지 않는 수준');
  const supported = new Set();
  for (const [i, engine] of list(lab.engine, path + 'engine').entries()) {
    const at = path + 'engine[' + i + ']';
    requireValue(engines.includes(engine), at, '지원하지 않는 엔진');
    unique(supported, engine, at);
  }
  requireValue(supported.has('browser'), path + 'engine', '오프라인 브라우저 지원 필요');
  text(lab.why, path + 'why');
  if ('openLabel' in lab) text(lab.openLabel, path + 'openLabel');
  requireValue(typeof lab.slow === 'boolean', path + 'slow', '불리언 필요');
  const keys = new Set();
  for (const [i, group] of list(lab.groups, path + 'groups').entries()) {
    const at = path + 'groups[' + i + ']';
    record(group, at, ['t', 'c']);
    text(group.t, at + '.t');
    for (const [j, c] of list(group.c, at + '.c').entries()) {
      checkControl(c, at + '.c[' + j + ']', keys);
    }
  }
  for (const [i, pair] of list(lab.presets, path + 'presets').entries()) {
    const at = path + 'presets[' + i + ']';
    list(pair, at, 2);
    text(pair[0], at + '[0]');
    checkParams(lab, pair[1], at + '[1]', true);
  }
  record(lab.goal, path + 'goal', ['t', 'ok']);
  text(lab.goal.t, path + 'goal.t');
  fn(lab.goal.ok, path + 'goal.ok');
  fn(lab.run, path + 'run');
  fn(lab.code, path + 'code');
  for (const field of ['views', 'charts']) {
    if (field === 'charts' && Array.isArray(lab.charts) && !lab.charts.length) continue;
    for (const [i, view] of list(lab[field], path + field).entries()) {
      const at = path + field + '[' + i + ']';
      record(view, at, ['t', 's', 'd', 'chart', 'smooth']);
      text(view.t, at + '.t');
      if ('s' in view) requireValue(typeof view.s === 'string', at + '.s', '문자열 필요');
      for (const k of ['chart', 'smooth']) {
        if (k in view) requireValue(view[k] === 1, at + '.' + k, '1만 허용');
      }
      fn(view.d, at + '.d');
    }
  }
  const metrics = new Set();
  for (const [i, metric] of list(lab.mets, path + 'mets').entries()) {
    const at = path + 'mets[' + i + ']';
    list(metric, at, 5);
    name(metric[0], at + '[0]');
    unique(metrics, metric[0], at + '[0]');
    text(metric[1], at + '[1]');
    requireValue(typeof metric[2] === 'string', at + '[2]', '단위 문자열 필요');
    fn(metric[3], at + '[3]');
    requireValue([1, -1].includes(metric[4]), at + '[4]', '방향은 1 또는 -1');
  }
  for (const [i, limit] of list(lab.limits, path + 'limits').entries()) {
    text(limit, path + 'limits[' + i + ']');
  }
  return lab;
}

export function createRegistry(entries, api, nodes) {
  const ids = nodes.map(node => node.id);
  const labs = new Map();
  for (const { file, register } of entries) {
    fn(register, file + ' register');
    const lab = validateLab(register(api), file);
    requireValue(ids.includes(lab.id), file + ' id', '대응하는 노드 없음');
    requireValue(!labs.has(lab.id), file + ' id', '실험 중복');
    labs.set(lab.id, lab);
  }
  return new Map(ids.filter(id => labs.has(id)).map(id => [id, labs.get(id)]));
}

function numericArray(values, path, length, width) {
  list(values, path, length);
  for (let i = 0; i < values.length; i++) {
    if (width) numericArray(values[i], path + '[' + i + ']', width);
    else if (!Number.isFinite(values[i])) finite(values[i], path + '[' + i + ']');
  }
}

function dimension(value, path) {
  requireValue(Number.isSafeInteger(value) && value > 0, path, '양의 정수 필요');
}

export function validateResult(lab, params, result) {
  record(result, 'result');
  checkParams(lab, result.p, 'result.p', false);
  for (const key of Object.keys(params)) {
    requireValue(result.p[key] === params[key], 'result.p.' + key, '요청 조건과 불일치');
  }
  record(result.m, 'result.m', lab.mets.map(([k]) => k));
  for (const [k] of lab.mets) finite(result.m[k], 'result.m.' + k);

  // 영상과 학습 배열은 전송 시 모두 JSON 배열이다. 실험 id에는 의존하지 않는다.
  const hasCnr = ['cur', 'raw', 'dif'].some(k => k in result);
  const hasDie = ['A', 'Bb', 'D', 'cls'].some(k => k in result);
  const hasTrain = ['G', 'map', 'lv', 'lt', 'va'].some(k => k in result);
  requireValue(Number(hasCnr) + Number(hasDie) + Number(hasTrain) <= 1, 'result', '결과 형식 혼합');
  if (hasCnr || hasDie || 'W' in result || 'H' in result) {
    dimension(result.W, 'result.W');
    dimension(result.H, 'result.H');
    const size = result.W * result.H;
    if (hasCnr) {
      numericArray(result.raw, 'result.raw', size);
      numericArray(result.dif, 'result.dif', size);
      numericArray(result.cur, 'result.cur', 48, 2);
      for (const [i, [d, pod]] of result.cur.entries()) {
        const at = 'result.cur[' + i + ']';
        requireValue(d === 30 + 10 * i, at + '[0]', '지름 간격 불일치');
        requireValue(pod >= 0 && pod <= 1, at + '[1]', '검출률 범위 초과');
      }
      const point = result.cur.find(([d]) => d === params.size);
      requireValue(point && point[1] === result.m.pod, 'result.m.pod', '현재 지름의 곡선 값과 불일치');
    } else {
      for (const key of ['A', 'Bb', 'D', 'cls']) numericArray(result[key], 'result.' + key, size);
      requireValue(result.cls.every(v => v === 0 || v === 1 || v === 2), 'result.cls', '잘못된 분류');
    }
  } else if (hasTrain) {
    dimension(result.G, 'result.G');
    numericArray(result.map, 'result.map', result.G ** 2);
    numericArray(result.va, 'result.va', 400, 3);
    numericArray(result.lt, 'result.lt', params.ep + 1, 2);
    numericArray(result.lv, 'result.lv', params.ep + 1, 2);
  }
  return result;
}

function checkSeed(seed) {
  requireValue(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff, 'seed', 'uint32 필요');
}

export function validateRequest(lab, request) {
  record(request, 'request', ['job', 'id', 'version', 'params', 'seed']);
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  requireValue(typeof request.job === 'string' && uuid.test(request.job), 'job', 'UUID v4 필요');
  requireValue(request.id === lab.id, 'id', '실험 불일치');
  requireValue(request.version === lab.version, 'version', '버전 불일치');
  checkSeed(request.seed);
  validateParams(lab, request.params);
  return request;
}

function checkFraction(fraction) {
  requireValue(Number.isFinite(fraction) && fraction >= 0 && fraction <= 1, 'progress.fraction', '0~1 필요');
}

export function validateMessage(lab, request, message) {
  record(message, 'message');
  requireValue(message.job === request.job, 'message.job', '작업 불일치');
  switch (message.type) {
    case 'progress':
      record(message, 'message', ['job', 'type', 'fraction']);
      checkFraction(message.fraction);
      break;
    case 'result':
      record(message, 'message', ['job', 'type', 'result']);
      validateResult(lab, request.params, message.result);
      break;
    case 'error':
      record(message, 'message', ['job', 'type', 'message']);
      text(message.message, 'message.message');
      break;
    default:
      throw new TypeError('message.type: 알 수 없는 응답');
  }
  return message;
}

export function progress(signal, fraction) {
  signal.throwIfAborted();
  checkFraction(fraction);
  const job = jobs.get(signal);
  if (!job) return;
  requireValue(fraction >= job.last, 'progress.fraction', '진행률 역행');
  if (fraction === job.last) return;
  job.last = fraction;
  job.notify(fraction);
}

export async function runLab(lab, params, seed, signal, onProgress) {
  signal.throwIfAborted();
  checkSeed(seed);
  validateParams(lab, params);
  fn(onProgress, 'onProgress');
  requireValue(!jobs.has(signal), 'signal', '실행마다 별도 signal 필요');
  const p = Object.freeze({ ...params });
  jobs.set(signal, { last: -1, notify: onProgress });
  let onAbort;
  try {
    progress(signal, 0);
    signal.throwIfAborted();
    const pending = lab.run(p, seed, signal);
    requireValue(typeof pending?.then === 'function', 'run', 'Promise 필요');
    const aborted = new Promise((_, reject) => {
      onAbort = () => reject(signal.reason);
      if (signal.aborted) onAbort();
      else signal.addEventListener('abort', onAbort, { once: true });
    });
    const result = await Promise.race([pending, aborted]);
    signal.throwIfAborted();
    validateResult(lab, p, result);
    progress(signal, 1);
    signal.throwIfAborted();
    return result;
  } finally {
    if (onAbort) signal.removeEventListener('abort', onAbort);
    jobs.delete(signal);
  }
}

export async function checkLab(lab, file) {
  validateLab(lab, file);
  const cases = [{}, ...lab.presets.map(([, patch]) => patch)];
  for (const [i, patch] of cases.entries()) {
    const p = Object.freeze({ ...defaults(lab), ...patch });
    const where = file + ' ' + (i ? 'presets[' + (i - 1) + ']' : 'defaults');
    let field = 'run';
    try {
      const { m } = await runLab(lab, p, 7, new AbortController().signal, () => {});
      field = 'goal.ok';
      requireValue(typeof lab.goal.ok(m, p) === 'boolean', field, '불리언 반환 필요');
      field = 'code';
      text(lab.code(p), field);
      for (const [j, [key, , , format]] of lab.mets.entries()) {
        field = 'mets[' + j + '][3]';
        const value = format(m[key]);
        requireValue(typeof value === 'string' || Number.isFinite(value), field, '문자열 또는 수 반환 필요');
      }
    } catch (cause) {
      throw new TypeError(where + ' ' + field + ': ' + cause.message, { cause });
    }
  }
}
