import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, controls, defaults } from '../../web/src/contract.js';
import { register, stage, fitMarks, stitch } from '../../web/src/labs/a_stage.js';

const lab = register({});
const run = (q, seed) => stage({ ...defaults(lab), ...q }, seed);
const edges = controls(lab).flatMap(c => (c.seg?.map(([v]) => v) ?? [c.min, c.max]).map(v => ({ [c.k]: v })));
const cases = [{}, ...lab.presets.map(([, q]) => q), ...edges];
const pass = q => { const { m, p } = run(q); return lab.goal.ok(m, p); };

test('무잡음 닮음 복원과 배율을 바꿀 수 없는 스테이지의 잔여 오차', () => {
  for (const side of [10, 60, 100]) for (const use of ['all', 'skip']) {
    const { m, fit } = run({ side, use, noise: 0, miss: 0 });
    assert.ok(Math.hypot(fit.tx-6, fit.ty+4, fit.angle-80, fit.ppm-8) < 1e-9);
    assert.ok(m.rms < 1e-12 && m.angleError < 1e-10);
    assert.ok(Math.abs(m.edge-.64) < 1e-10);
    assert.equal(m.df, use === 'all' ? 4 : 2);
  }
  assert.throws(() => fitMarks(Array(3).fill([0,0,0,0])), RangeError);
});

test('각도 오차의 간격 반비례와 잔차 자유도를 정확한 atan2 모의실험으로 검산한다', () => {
  const n = 12000;
  for (const side of [10, 40, 100]) for (const use of ['all','skip']) {
    let angle2 = 0, rss = 0;
    const df = use === 'all' ? 4 : 2;
    const S = side**2 * (use === 'all' ? 2 : 4/3);
    const sd = 1000 / (1.000008*Math.sqrt(S));
    for (let i = 1; i <= n; i++) {
      const { m, fit } = run({ side, noise: 1, miss: 0, use }, Math.imul(i,2654435761)>>>0);
      angle2 += m.angleError**2;
      rss += fit.rss;
    }
    // 정규 잡음 제곱합의 표준편차 √(2ν). 최대 각도 σ는 87 µrad 미만이다.
    assert.ok(Math.abs(angle2/(n*sd**2)-1) < 5*Math.sqrt(2/n));
    assert.ok(Math.abs(rss/(n*df)-1) < 5*Math.sqrt(2/(n*df)));
  }
});

test('모든 조건에서 중심화한 두 계수와 잔차의 직교성, 실제 회전각을 확인한다', () => {
  for (const q of cases) {
    const { fit, marks, p, m } = run(q);
    const selected = marks.slice(p.use === 'skip' ? 1 : 0);
    const sums = [0,0,0,0];
    for (const [x,y,u,v] of selected) {
      const a = u-fit.tx-fit.a*x+fit.b*y, b = v-fit.ty-fit.b*x-fit.a*y;
      [a,b,x*a+y*b,x*b-y*a].forEach((v,i) => sums[i]+=v);
    }
    assert.ok(Math.max(...sums.map(Math.abs)) < 1e-11);
    assert.equal(m.angleError, Math.abs(1e6*Math.atan2(fit.b,1000+fit.a)-80));
    // 참 회전을 나눈 계수를 1+z로 두면 각도 오차는 Im log(1+z).
    // 1차항 뒤의 급수 절댓값은 |z|²/[2(1−|z|)] 이하이다. 오인식 편향도 포함한다.
    const t=80e-6, a=(1000+fit.a)/1000.008, b=fit.b/1000.008;
    const tangential=b*Math.cos(t)-a*Math.sin(t);
    const norm=Math.hypot(a*Math.cos(t)+b*Math.sin(t)-1,tangential);
    assert.ok(norm<1);
    assert.ok(Math.abs((fit.angle-80)*1e-6-tangential)<=
      norm**2/(2*(1-norm))+16*Number.EPSILON*(Math.abs(b)+t));
  }
});

test('오인식이 없는 모든 간격과 잡음 경계에서 각도 산포 근사와 정확한 회전의 차이를 제한한다', () => {
  for (const side of [10,20,30,40,50,60,70,80,90,100]) for (const use of ['skip','all']) {
    for (const noise of [.5,2]) {
      let exact=0,linear=0;
      for (let seed=1;seed<=256;seed++) {
        const {fit}=run({side,use,noise,miss:0},seed);
        const projection=(fit.b*Math.cos(80e-6)-(1000+fit.a)*Math.sin(80e-6))/1000.008;
        linear+=projection**2;
        exact+=((fit.angle-80)*1e-6)**2;
      }
      // 같은 표본의 RMS 차이를 화면 각도 표시 간격(0.01 µrad)의 절반과 비교한다.
      assert.ok(Math.abs(Math.sqrt(linear/256)-Math.sqrt(exact/256))*1e6<.005);
    }
  }
});

test('끝점 구속 전역해는 닫힘 오차를 등분한다. 연쇄는 편향을 누적한다', () => {
  const { chain, global } = stitch([1,1,1,1]);
  assert.deepEqual(chain, [0,1,2,3,4]);
  assert.deepEqual(global, [0,0,0,0,0]);
  assert.deepEqual(stitch([2,-1,-1]).global, [0,2,1,0]);
  const r = run({});
  assert.ok(r.m.tile > run({ mode: 'global' }).m.tile);
});

test('오인식 검토, 간격과 스티칭을 함께 고른다', async () => {
  await checkLab(lab, 'a_stage.js');
  assert.ok([{},...edges].every(q=>!pass(q)) && lab.presets.some(([,q])=>pass(q)));
  const solution={side:80,use:'skip',mode:'global'};
  assert.ok(pass(solution));
  for (const patch of [{side:20},{side:100},{use:'all'},{mode:'chain'},{noise:0},{miss:0}])
    assert.ok(!pass({...solution,...patch}));
  for (let seed=1; seed<=24; seed++) {
    const bad = run({side:80},seed), clean = run({side:80,use:'skip'},seed);
    assert.ok(bad.m.rms > clean.m.rms);
  }
});
