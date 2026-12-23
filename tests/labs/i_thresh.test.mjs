import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, defaults } from '../../web/src/contract.js';
import { register, otsu, segment } from '../../web/src/labs/i_thresh.js';

const lab = register({}), run = q => segment({ ...defaults(lab), ...q });
function exhaustive(image) {
  let best = -1, cut = -1;
  for (let t = 0; t < 255; t++) {
    let n = 0, a = 0, b = 0;
    for (const x of image) {
      if (x <= t) { n++; a += x; } else b += x;
    }
    const m = image.length-n;
    if (!m || !n) continue;
    const score = (n/image.length)*(m/image.length)*(a/n-b/m)**2;
    if (score > best) { best = score; cut = t; }
  }
  return cut;
}

test('Otsu의 누적합은 모든 임계값의 클래스 간 분산 전수 비교와 같다', () => {
  for (const q of [{}, ...lab.presets.map(([,q])=>q), {area:10,slope:120,noise:24}, {slope:0,noise:0}]) {
    const r = run(q);
    assert.equal(otsu(r.hist),exhaustive(r.image));
    assert.equal(r.hist.reduce((s,x)=>s+x),4000);
  }
  assert.equal(otsu([3,0,0,2]),0);
  assert.equal(otsu([0,1,0]),-1);
});

test('평탄한 배경은 전역으로 분리된다. 0.1% 결함과 경사에서는 Otsu가 배경을 양분한다', () => {
  const even = run({slope:0});
  assert.equal(even.m.iou,1);
  assert.ok(even.image.every((x,i)=>even.truth[i] ? x<=122 : x>=134));
  const tiny = run({mode:'otsu',area:.1});
  assert.deepEqual([tiny.m.auto,tiny.m.fp,tiny.m.misses],[149,1975,0]);
  assert.equal(tiny.m.iou,4/1979);
  assert.ok(run({mode:'otsu',area:.1,slope:0,noise:16}).m.iou<.01);
});

test('잘린 블록 모서리와 중앙의 직접 합, 블록 폭과 C에 따른 미검과 과검', () => {
  for (const block of [3,9,49]) {
    const r = run({mode:'mean',block});
    for (const j of [0,79,3999,2040,2122]) {
      const values = r.image.filter((_,i) => Math.abs(i%80-j%80)<=block/2 &&
        Math.abs(Math.floor(i/80)-Math.floor(j/80))<=block/2);
      assert.equal(r.threshold[j],values.reduce((s,x)=>s+x,0)/values.length-r.p.c);
    }
  }
  assert.equal(run({mode:'mean',block:9,c:20}).m.misses,72);
  assert.ok(run({mode:'mean',block:35,c:20}).m.misses<72);
  assert.equal(run({mode:'bg',noise:0,c:43}).m.iou,1);
  assert.equal(run({mode:'bg',noise:0,c:44}).m.iou,0);
});

test('배경 빼기에서도 C가 작으면 과검, 너무 크면 미검이다', async () => {
  await checkLab(lab,'i_thresh.js');
  const pass = q => { const r=run(q); return lab.goal.ok(r.m,r.p); };
  for (const q of [{},{slope:0},{cut:70},{mode:'mean'},{mode:'otsu'},{mode:'bg'}]) assert.ok(!pass(q));
  assert.ok(run({mode:'bg',c:16}).m.fp>5 && run({mode:'bg',c:48}).m.misses>6);
  assert.ok(pass({mode:'bg',c:24}) && lab.presets.some(([,q])=>pass(q)));
});
