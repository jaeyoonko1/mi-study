import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, checkLab } from '../../web/src/contract.js';
import { register, tone, histogram, equalize, stats } from '../../web/src/labs/i_tone.js';

const lab = register({});
const run = patch => tone({ ...defaults(lab), ...patch });
const passes = patch => { const r = run(patch); return lab.goal.ok(r.m, r.p); };

test('전역 LUT는 순서를 뒤집지 않는다. 포화와 반올림 전 양의 선형 변환은 CNR을 보존한다', () => {
  for (const mode of ['gamma','stretch','he']) for (const gamma of [.4,1,2]) {
    const { curve } = run({ mode, gamma });
    assert.ok(curve.every((v,i) => !i || v >= curve[i-1]));
  }
  const raw = run({}).raw;
  const cnr = a => { const s = stats(a); return s.delta/s.sd; };
  assert.equal(cnr(raw), cnr(raw.map(v => 2*v+4)));
});

test('누적분포의 최대 편차는 평활화 뒤 줄고, 빈도 질량 한 칸과 출력 양자화 오차 이하다', () => {
  const { raw, out } = run({ mode:'he', gamma:1 });
  const distance = a => {
    let n = 0;
    return Math.max(...histogram(a).map((v,i) => Math.abs((n+=v)/a.length-i/255)));
  };
  assert.ok(distance(out) < distance(raw));
  assert.ok(distance(out) <= Math.max(...histogram(raw))/raw.length+.5/255);
});

test('클립 한도가 256배면 국소 CDF와 같다. 타일 한 장은 전역과 같다', () => {
  const h = histogram([0,1,1,1,80,100,255,255]);
  const full = equalize(h);
  assert.equal(full[1], 255*4/8);
  assert.deepEqual(equalize(h,256), full);
  assert.ok(equalize(h,64)[1] > equalize(h,2)[1]);
  const local = (tiles,clip) => run({mode:'clahe',tiles,clipPower:Math.log2(clip),gamma:1});
  assert.deepEqual(local(1,256).out, run({mode:'he',gamma:1}).out);
  assert.notDeepEqual(local(4,256).out, local(1,256).out);
  assert.ok(local(4,256).m.noise > local(4,2).m.noise);
});

test('기본값과 한 조절의 양 끝은 실패하고 풀이 프리셋은 통과한다', async () => {
  await checkLab(lab, 'i_tone.js');
  assert.ok(!passes({}));
  for (const c of lab.groups.flatMap(g => g.c)) {
    for (const v of c.seg?.map(([v]) => v) ?? [c.min,c.max]) assert.ok(!passes({[c.k]:v}), c.k+'='+v);
  }
  assert.ok(lab.presets.some(([,patch]) => passes(patch)));
});

test('기본값·프리셋·각 끝값의 중앙 LUT를 픽셀 순위와 잘린 누적합으로 검산한다', () => {
  const patches = [{}, ...lab.presets.map(([,v]) => v)];
  for (const gamma of [.4,2]) for (const tiles of ['1','8']) for (const clipPower of [0,8])
    patches.push({mode:'clahe',tiles,gamma,clipPower});
  for (const patch of patches) {
    const {raw,curve,p,out} = run(patch);
    const sorted = raw.slice().sort(), n = +p.tiles, w = 96/n, h = 64/n;
    const lo = sorted[Math.ceil(.02*raw.length)-1], hi = sorted[Math.ceil(.98*raw.length)-1];
    const tiles = [];
    if (p.mode==='clahe') {
      for (let y=0; y<n; y++) for (let x=0; x<n; x++) {
        const dx = Math.max(0,1-Math.abs(48.5/w-x-.5));
        const dy = Math.max(0,1-Math.abs(32.5/h-y-.5));
        if (!dx || !dy) continue;
        const bins = new Array(256).fill(0);
        for (let j=y*h; j<(y+1)*h; j++) for (let i=x*w; i<(x+1)*w; i++) bins[raw[96*j+i]]++;
        const mass = bins.map(v => Math.min(v,2**p.clipPower*w*h/256));
        const remaining = w*h-mass.reduce((s,v) => s+v);
        tiles.push({weight:n===1 ? 1 : dx*dy,mass,remaining});
      }
    }
    for (let i=0; i<256; i++) {
      let v = i/255;
      if (p.mode==='he') v = sorted.filter(x => x<=i).length/raw.length;
      if (p.mode==='stretch') v = Math.max(0,Math.min(1,(i-lo)/(hi-lo)));
      if (p.mode==='clahe') v = tiles.reduce((s,t) => {
        const count = t.mass.slice(0,i+1).reduce((a,b) => a+b) + (i+1)*t.remaining/256;
        return s+t.weight*count/(w*h);
      },0);
      assert.equal(curve[i],Math.round(255*v**p.gamma));
    }
    assert.equal(out[32*96+48],curve[raw[32*96+48]]);
  }
});

test('국소 대비 과제에서 너무 작은 한도는 대비가 부족하고 제한 해제는 잡음을 키운다', () => {
  const p = {mode:'clahe',tiles:'8'};
  assert.ok(run({...p,clipPower:0}).m.contrast < 3);
  assert.ok(passes({...p,clipPower:2}));
  assert.ok(run({...p,clipPower:8}).m.noise > 5);
  assert.notDeepEqual(run({gamma:.5}).out,run({gamma:1}).out);
});
