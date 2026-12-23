// Results cross a worker boundary, so views receive clones: object identity is lost.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { defaults } from '../web/src/contract.js';
import * as api from '../web/src/shell/draw.js';

const stub = () => new Proxy(function () {}, {
  get: (t, k) => k === Symbol.toPrimitive ? () => 1 : k in t && k !== 'name' && k !== 'length' ? t[k] : t[k] = stub(),
  set: (t, k, v) => (t[k] = v, true), apply: () => stub()
});
const ctx = () => {
  const target = {
    measureText: s => ({ width: 8 * String(s).length }),
    createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(4 * w * h) })
  };
  return new Proxy(target, { get: (t, k) => k in t ? t[k] : () => stub(), set: (t, k, v) => (t[k] = v, true) });
};
const canvas = () => {
  const c = ctx();
  return { clientWidth: 340, clientHeight: 200, width: 340, height: 200, style: {}, dataset: {}, getContext: () => c,
    setAttribute() {}, getBoundingClientRect: () => ({ width: 340, height: 200, left: 0, top: 0 }) };
};
globalThis.window ??= { devicePixelRatio: 1 };
globalThis.devicePixelRatio ??= 1;
globalThis.document ??= { documentElement: {}, createElement: canvas };
globalThis.getComputedStyle ??= () => ({ getPropertyValue: () => '#123456' });

for (const name of readdirSync('web/src/labs').filter(n => n.endsWith('.js'))) {
  const { register } = await import('../web/src/labs/' + name);
  const lab = register({ ...api, progress() {} });
  if (!lab?.engine?.includes('browser')) continue;
  test('복제된 결과로 그린다: ' + lab.id, async () => {
    for (const [, preset] of lab.presets) {
      const p = { ...defaults(lab), ...preset };
      const result = structuredClone(await lab.run(p, 1, new AbortController().signal));
      for (const view of [...lab.views, ...lab.charts]) assert.doesNotThrow(() => view.d(canvas(), result, null), lab.id + ' ' + view.t);
    }
  });
}
