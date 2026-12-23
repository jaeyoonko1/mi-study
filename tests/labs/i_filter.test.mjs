import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, checkLab } from '../../web/src/contract.js';
import { register, filter, filterImage, weights } from '../../web/src/labs/i_filter.js';

const lab = register({});
const run = patch => filter({ ...defaults(lab), ...patch });
const passes = patch => { const r = run(patch); return lab.goal.ok(r.m, r.p); };

test('커널 합 1은 상수를 보존한다. 백색잡음의 평균 필터 분산은 입력의 1/k²다', () => {
  for (const k of [3,5,7,9,11]) {
    const a = new Float64Array(17*17).fill(90);
    for (const mode of ['box','gauss','median','bilateral']) {
      const b = filterImage(a,17,{mode,k,range:18});
      assert.ok(b.every(v => Math.abs(v-90) < 90*k*k*Number.EPSILON));
    }
    // 중앙 출력에 대한 각 독립 입력의 계수를 단위 충격으로 직접 구한다.
    let variance = 0;
    for (let i=0; i<k*k; i++) {
      const input = new Float64Array(k*k);
      input[i] = 1;
      variance += filterImage(input,k,{mode:'box',k})[k*k>>1]**2;
    }
    assert.ok(Math.abs(variance*k*k-1) < k*k*Number.EPSILON);
  }
});

test('단독 임펄스는 3×3 중앙값에서 사라진다. 양방향 범위를 키우면 가우시안으로 간다', () => {
  const a = new Float64Array(81);
  a[40] = 255;
  const peak = (mode,range) => filterImage(a,9,{mode,k:3,range})[40];
  assert.equal(peak('median'),0);
  assert.ok(peak('gauss') > 0);
  assert.ok(peak('bilateral',10) > peak('bilateral',100));
  assert.equal(peak('bilateral',Infinity),peak('gauss'));
});

test('백색잡음에서 정합 폭이 이산 가우시안 점의 CNR을 최대화한다', () => {
  const kernels = [3,5,7,9,11].map(k => weights('gauss',k));
  for (const signal of kernels) {
    const scores = kernels.map(w => {
      const d = (signal.length-w.length)/2;
      const dot = w.reduce((s,v,i) => s+v*(signal[i+d] || 0),0);
      return dot**2/w.reduce((s,v) => s+v*v,0);
    });
    assert.equal(scores.indexOf(Math.max(...scores)),kernels.indexOf(signal));
  }
});

test('기본값과 한 조절의 양 끝은 실패하고 풀이 프리셋은 통과한다', async () => {
  await checkLab(lab, 'i_filter.js');
  assert.ok(!passes({}));
  for (const c of lab.groups.flatMap(g => g.c)) {
    for (const v of c.seg?.map(([v]) => v) ?? [c.min,c.max]) assert.ok(!passes({[c.k]:v}), c.k+'='+v);
  }
  assert.ok(lab.presets.some(([,patch]) => passes(patch)));
});

test('기본값·프리셋·양 끝에서 반 픽셀 광학 합과 직접 2차원 가중합으로 입자 단면을 재현한다', () => {
  const patches = [{}, ...lab.presets.map(([,v]) => v)];
  for (const mode of ['box','gauss','median','bilateral']) for (const k of [3,11])
    for (const size of [1,9]) for (const range of [4,80]) patches.push({mode,k,size,range});
  for (const patch of patches) {
    const {p,line} = run(patch), r = p.k>>1, half = p.size>>1;
    // 두 하위 칸 각각에 광학 커널을 적용하고 평균한다. 세로축도 같은 표를 쓴다.
    const fraction = x => {
      let sum = 0;
      for (const sub of [2*x,2*x+1]) for (const d of [-1,0,1]) {
        if (Math.abs(Math.floor((sub+d)/2))<=half) sum += d===0 ? 2 : 1;
      }
      return sum/8;
    };
    const input = (x,y) => Math.round(48*fraction(x)*fraction(y));
    for (const [x,before,after] of line) {
      const values = [];
      let total = 0, mass = 0;
      assert.equal(before,input(x,0));
      for (let j=-r; j<=r; j++) for (let i=-r; i<=r; i++) {
        const v = input(x+i,j);
        const spatial = p.mode==='box' ? 0 : (i*i+j*j)/(r/2)**2;
        const color = p.mode==='bilateral' ? ((v-before)/p.range)**2 : 0;
        const w = Math.exp(-.5*(spatial+color));
        values.push(v);
        total += w*v;
        mass += w;
      }
      const expected = p.mode==='median' ? values.sort((a,b) => a-b)[values.length>>1] : total/mass;
      // 두 정규화 합의 곱셈·누적 오차를 배경을 포함한 최대 138 DN 기준으로 제한한다.
      assert.ok(Math.abs(after-expected) <= 6*p.k*p.k*138*Number.EPSILON);
    }
  }
});

test('3 px 입자에서 중앙값 창을 넓히면 잡음과 꼭대기가 함께 낮아진다', () => {
  const p = {mode:'median',noise:'impulse'};
  const a = run({...p,k:3}), b = run({...p,k:5});
  assert.deepEqual([a.m.peak,a.m.keep,b.m.peak,b.m.keep],[42,87.5,6,12.5]);
  assert.ok(a.m.sd>b.m.sd && a.m.cnr>b.m.cnr);
  assert.ok(passes(a.p) && !passes(b.p));
});
