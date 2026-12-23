import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, checkLab } from '../../web/src/contract.js';
import { register, study, components, agreement } from '../../web/src/labs/m_uncert.js';

const lab = register({});
const run = patch => study({ ...defaults(lab), ...patch });

test('균형 교차 설계의 기대 평균제곱에서 네 분산을 복원하고 음수는 각각 자른다', () => {
  for (const n of [2,3,6]) for (const interaction of [0,4]) {
    const cross = 1+n*interaction;
    assert.deepEqual(components({ part:cross+3*n*25, operator:cross+10*n*9, cross, repeat:1 },n),
      { part:25, operator:9, cross:interaction, repeat:1 });
  }
  assert.deepEqual(components({ part:2,operator:0,cross:1,repeat:3 },3),
    { part:1/9,operator:0,cross:0,repeat:3 });
});

test('90회 표본에서 연구 변동 제곱합, ndc와 공차 분모를 구분한다', () => {
  const r = run({}), m = r.m;
  assert.equal(r.data.length,90);
  assert.ok(Math.abs(m.study**2+m.pv**2-10000)<1e-11);
  assert.equal(m.ndc,1.41*Math.sqrt(r.v.part)/m.grr);
  const wide = run({ tolerance:2*r.p.tolerance });
  assert.equal(wide.m.tol,m.tol/2);
  assert.equal(wide.m.study,m.study);
  assert.ok(run({ part:1 }).m.study>m.study);
  assert.ok(run({ repeat:0, cross:0 }).v.cross<1e-24);
});

test('교호가 없으면 두 평균제곱의 차이는 0 주변에 퍼진다', () => {
  const n=500, p={ ...defaults(lab), cross:0 };
  let sum=0;
  for(let seed=1;seed<=n;seed++){
    const { ms }=study(p,seed);
    sum+=(ms.cross-ms.repeat)/p.reps;
  }
  // 독립 정규 오차의 MS 분산은 2σ⁴/df. 자르기 전 평균의 표준오차 5배.
  assert.ok(Math.abs(sum/n)<5*p.repeat/p.reps*Math.sqrt(2*(1/18+1/60)/n));
});

test('편향 이동은 분산을 바꾸지 않으며 기준 일치와 카파 퇴화를 구분한다', () => {
  const a = run({ bias:0 }), b = run({ bias:3 });
  assert.ok(Math.abs(b.bias-a.bias-3)<1e-12);
  assert.equal(a.m.bias,Math.abs(a.bias));
  assert.ok(Math.abs(a.m.grr-b.m.grr)<1e-12);
  assert.equal(agreement([5,0,0,5]).kappa,1);
  assert.equal(agreement([1,1,1,1]).kappa,0);
  assert.equal(agreement([10,0,0,0]).kappa,null);
  const zero = run({ repeat:0, cross:0, operator:0, bias:0 });
  assert.equal(zero.m.grr,0);
  assert.equal(zero.m.rate,100);
  assert.equal(zero.m.half,0);
  assert.equal(lab.mets.find(([k])=>k==='ndc')[3](zero.m.ndc),'미정');
  const flat=run({part:0,operator:0,repeat:0,cross:0});
  assert.equal(flat.m.study,-1);
  assert.equal(flat.m.pv,-1);
});

test('계약과 과제는 표본 범위나 공차만 늘려 통과할 수 없다', async () => {
  await checkLab(lab,'m_uncert.js');
  const pass=p=>{const r=run(p); return lab.goal.ok(r.m,r.p);};
  for(const p of [{},{ tolerance:80 },{ part:100 },{ repeat:0 },{ bias:0 }]) assert.ok(!pass(p));
  assert.ok(lab.presets.some(([,p])=>pass(p)));
  const solved=lab.presets.find(([,p])=>pass(p))[1];
  for(const patch of [{reads:8},{reads:1},{bias:1.5},{tolerance:80},{repeat:0}])
    assert.ok(!pass({...solved,...patch}));
});

test('기본값·프리셋과 양 끝에서 ANOVA 제곱합 분해, 판정 수와 편향 구간 검산', () => {
  const edges=lab.groups.flatMap(g=>g.c).flatMap(c=>[c.min,c.max].map(v=>({[c.k]:v})));
  for(const patch of [{},...lab.presets.map(([,p])=>p),...edges]) {
    const {p,data,table,ms,m,standard,bias}=run(patch);
    const avg=data.reduce((a,b)=>a+b,0)/data.length;
    const total=data.reduce((s,x)=>s+(x-avg)**2,0);
    const split=9*ms.part+2*ms.operator+18*ms.cross+30*(p.reps-1)*ms.repeat;
    assert.ok(Math.abs(total-split)<=data.length*Number.EPSILON*total);
    assert.equal(table.reduce((a,b)=>a+b),data.length);
    assert.equal(m.count,data.length*p.reads);
    if(!p.repeat) {assert.equal(m.half,0);continue;}
    const se=Math.sqrt(standard.reduce((s,x)=>s+(x-bias)**2,0)/90);
    // t(9)의 밀도를 t=3 tan θ로 치환하면 cos⁸θ에 비례한다.
    // 적분 점화식으로 양측 확률을 계산해 반폭의 계수를 검증한다.
    function integral(t) {
      let area=t;
      for(let n=2;n<=8;n+=2) area=(Math.sin(t)*Math.cos(t)**(n-1)+(n-1)*area)/n;
      return area;
    }
    const mass=integral(Math.atan(m.half/se/3))/integral(Math.PI/2);
    assert.ok(Math.abs(mass-.95)<1e-11);
  }
  const a=run({reads:1}),b=run({reads:4});
  assert.ok(Math.abs(a.m.half-2*b.m.half)<1e-14);
  assert.deepEqual(run({tolerance:8}).table,[28,8,4,50]);
});
