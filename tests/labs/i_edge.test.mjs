import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, checkLab } from '../../web/src/contract.js';
import { register, edge, detect, profile } from '../../web/src/labs/i_edge.js';

const lab = register({});
const run = patch => edge({ ...defaults(lab), ...patch });
const passes = patch => { const r = run(patch); return lab.goal.ok(r.m, r.p); };

test('상수 영상은 모든 응답이 0이고 잡음 없는 계단의 최대 기울기는 참 위치에 있다', () => {
  for (const mode of ['sobel','log','canny']) for (const sigma of [0,1,3]) {
    const p = {...defaults(lab), mode, sigma, low:1, high:2};
    const flat = detect(new Float64Array(80*16).fill(80),80,p);
    for (const a of [flat.mag,flat.lap,flat.map]) assert.ok(a.every(v => v === 0));
    for (const blur of [.5,1,2]) {
      const step = profile(80,blur,[[40,80,100]]);
      const {mag} = detect(Float64Array.from({length:80*16},(_,i) => step[i%80]),80,p);
      const row = mag.slice(640,720);
      assert.equal(row.indexOf(Math.max(...row)),40);
    }
  }
});

test('평활을 늘리면 잡음 에지가 줄지만 좁은 선의 두 기울기 봉우리는 바깥으로 밀린다', () => {
  const m = sigma => run({mode:'canny',sigma,low:2,high:4}).m;
  assert.ok(m(1.5).fp < m(0).fp);
  const peaks = sigma => {
    const a = run({mode:'sobel',noise:0,sigma,blur:1}).mag.slice(80*20,80*21);
    return [48,53].map(x => x+a.slice(x,x+5).indexOf(Math.max(...a.slice(x,x+5))));
  };
  const a = peaks(0), b = peaks(3);
  assert.ok(b[0] < a[0] && b[1] > a[1]);
});

test('기본값과 한 조절의 양 끝은 실패하고 풀이 프리셋은 통과한다', async () => {
  await checkLab(lab, 'i_edge.js');
  assert.ok(!passes({}));
  for (const c of lab.groups.flatMap(g => g.c)) {
    for (const v of c.seg?.map(([v]) => v) ?? [c.min,c.max]) assert.ok(!passes({[c.k]:v}), c.k+'='+v);
  }
  assert.ok(lab.presets.some(([,patch]) => passes(patch)));
});

test('기본값·프리셋·양 끝의 중앙 행에서 이차원 직접 평활과 Sobel·라플라시안 합을 비교한다', () => {
  const patches = [{}, ...lab.presets.map(([,v]) => v)];
  for (const noise of [0,18]) for (const blur of [.5,2]) for (const sigma of [0,3])
    patches.push({noise,blur,sigma});
  for (const patch of patches) {
    const {p,raw,mag,lap} = run(patch), r = Math.ceil(3*p.sigma);
    const mean = i => {
      if (!r) return raw[i];
      let s = 0, sum = 0;
      for (let y=-r; y<=r; y++) for (let x=-r; x<=r; x++) {
        const w = Math.exp(-.5*(x*x+y*y)/p.sigma**2);
        s += w*raw[i+x+80*y];
        sum += w;
      }
      return s/sum;
    };
    for (const x of [13,20,29,50,52,55]) {
      const i = 24*80+x, a = [-81,-80,-79,-1,0,1,79,80,81].map(j => mean(i+j));
      const dot = w => w.reduce((s,v,j) => s+v*a[j],0);
      const gx = dot([-1,0,1,-2,0,2,-1,0,1])/8, gy = dot([-1,-2,-1,0,0,0,1,2,1])/8;
      // 8은 라플라시안 절대 계수 합, 각 합은 최대 (2r+1)²개 항을 갖는다.
      const roundoff = 8*255*((2*r+1)**2+9)*Number.EPSILON;
      assert.ok(Math.abs(mag[i]-Math.hypot(gx,gy)) < roundoff);
      assert.ok(Math.abs(lap[i]-dot([0,1,0,1,-4,1,0,1,0])) < roundoff);
    }
  }
});

test('두 문턱과 1대1 대응, 전부 놓친 경우의 표시, 과도한 평활의 미검', () => {
  const p = {mode:'canny',sigma:1,low:7,high:13};
  const a = run(p), b = run({...p,sigma:3}), c = run({...p,high:36});
  assert.ok(passes(p));
  assert.deepEqual([a.m.hits,a.m.miss,a.m.fp,a.m.error],[176,0,0,2/176]);
  assert.deepEqual([b.m.hits,b.m.miss,b.m.error],[88,88,0]);
  assert.equal(c.m.hits,0);
  assert.equal(lab.mets[0][3](c.m.error),'없음');
  assert.ok(run({low:1}).m.fp>run({low:10}).m.fp);
  assert.ok(run({high:11}).m.miss<run({high:36}).m.miss);
  for (const mode of ['sobel','log','canny']) {
    const {m,labels,map} = run({mode});
    assert.equal(m.hits+m.miss,176);
    assert.equal(labels.filter(v => v===2).length,m.fp);
    assert.equal(map.filter((v,i) => v && i%80>=2 && i%80<78 && i>=160 && i<46*80).length,m.fp+m.hits);
  }
});
