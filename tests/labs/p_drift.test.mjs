import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, controls, defaults } from '../../web/src/contract.js';
import { focus } from '../../web/src/labs/o_dof.js';
import { monitor, register, reference, update, normalStream, ewVariance, matchTools } from '../../web/src/labs/p_drift.js';

const lab=register({}),run=q=>monitor({...defaults(lab),...q});
const edges=controls(lab).flatMap(c=>(c.seg?.map(([v])=>v)??[c.min,c.max]).map(v=>({[c.k]:v})));
const cases=[{},...lab.presets.map(([,q])=>q),...edges];

function lengths(shift,n) {
  const draw=normalStream(12345);
  let s=0,w=0;
  for(let trial=0;trial<n;trial++) {
    let a=0,b=0,z=0;
    for(let i=1;!a||!b;i++) {
      const r=update(z,draw()+shift,.2,i);
      z=r.ew;
      if(!a && r.sAlarm) a=i;
      if(!b && r.eAlarm) b=i;
    }
    s+=a; w+=b;
  }
  return [s/n,w/n];
}

test('정상 독립 정규 3σ의 기하분포 ARL과 12000회 반복',t=>{
  const n=12000, p=2*.0013498980316300945;
  const draw=normalStream(301);
  let sum=0;
  for(let j=0;j<n;j++) {
    let alarm=false;
    do {
      sum++;
      alarm=update(0,draw(),1,1).sAlarm;
    } while(!alarm);
  }
  t.diagnostic('Shewhart ARL '+sum/n);
  assert.equal(Math.round(1/p),370);
  assert.ok(Math.abs(sum/n-1/p)<5*Math.sqrt((1-p)/n)/p);
});

test('평균 런 길이 30000회씩 · 작은 이동에서 EWMA 우세, 큰 단차에서 차이 축소',t=>{
  const [s,w]=lengths(.5,30000), [a,b]=lengths(4,30000);
  t.diagnostic(JSON.stringify({small:[s,w],large:[a,b]}));
  assert.ok(w<s/2);
  assert.ok(Math.abs(a-b)<.25 && Math.abs(a-b)<Math.abs(s-w));
});

test('EWMA의 각 시점 분산과 한계를 가중치 제곱합으로 검산한다',()=>{
  for(const q of cases) {
    const {rows,p}=run(q),l=p.lambda;
    for(const [j,r] of rows.entries()) {
      let v=0,z=0;
      for(let i=0;i<=j;i++) {
        const weight=l*(1-l)**(j-i);
        v+=weight**2;z+=weight*rows[i].x;
      }
      // 가중합의 누적 반올림. 작은 평균은 상대 오차 대신 절대 눈금 1을 쓴다.
      const tol=(j+10)*Number.EPSILON;
      assert.ok(Math.abs(ewVariance(l,j+1)-v)<tol);
      assert.ok(Math.abs(r.bound-3*Math.sqrt(v))<3*tol);
      assert.ok(Math.abs(r.ew-z)<tol*Math.max(1,Math.abs(z)));
      assert.equal(r.eAlarm,Math.abs(z)>3*Math.sqrt(v));
    }
    assert.equal(ewVariance(l,10000),l/(2-l));
  }
  assert.equal(update(0,3,1,1).sAlarm,false);
  assert.equal(update(0,3,1,1).eAlarm,false);
});

test('포아송 신호와 광자 잡음, 반치폭, 단차 시점, 표본 간격과 검출 수',()=>{
  for(const q of cases) {
    const {rows,p,m}=run(q);
    assert.equal(rows.length,720/p.interval);
    assert.equal(m.minutes,5*rows.length);
    for(const r of rows) {
      const a=1-(r.h>=144 ? p.step+p.loss*(r.h-144)/576 : 0)/100;
      assert.ok(Math.abs(r.signal/10000-a)<4*Number.EPSILON);
      assert.ok(Math.abs(r.shot/100-Math.sqrt(a))<4*Number.EPSILON);
      const exact=focus({na:.5,z:r.z,height:0,pitch:1,contrast:1,metric:'ten'}).m.sharp;
      assert.equal(r.sharp,exact);
      assert.equal(r.hits,Math.max(0,Math.min(100,Math.floor((r.contrast-80)*5+.5))));
    }
  }
  const p={step:10,loss:0,focus:0};
  assert.equal(reference(p,143).signal,10000);
  assert.equal(reference(p,144).signal,9000);
  assert.equal(run({...p,interval:12}).m.shewhart,144);
  assert.ok(run({focus:0}).m.hits>run({}).m.hits);
  assert.equal(run({loss:0,focus:0}).m.hits,100);
});

test('동일 시료의 평균 차이와 자유도 9인 t 구간, 보정 전후 반폭',()=>{
  const pairs=Array.from({length:10},(_,j)=>[10*j,10*j+4+(j%2?3:-3)]);
  const {bias,half,residual}=matchTools(pairs,4);
  assert.equal(bias,4);assert.equal(residual,0);
  // 차이의 표본 분산은 10, 표준오차는 1. t=3 tan θ 치환으로 직접 적분.
  function area(x){
    let a=x;
    for(let k=2;k<=8;k+=2) a=((k-1)*a+Math.sin(x)*Math.cos(x)**(k-1))/k;
    return a;
  }
  assert.ok(Math.abs(area(Math.atan(half/3))/area(Math.PI/2)-.95)<1e-11);
  for(const q of cases) {
    const {pairs,p,m}=run(q);
    const d=pairs.map(([a,b])=>b-a);
    const avg=d.reduce((a,b)=>a+b,0)/10;
    assert.equal(m.bias,avg);
    assert.equal(m.residual,avg-p.correction);
    assert.equal(m.half,half*Math.sqrt(d.reduce((s,x)=>s+(x-avg)**2,0)/90));
  }
});

test('혼입으로 관리 한계가 넓어지고 경보가 늦어진다. 예산과 매칭도 확인한다',async()=>{
  await checkLab(lab,'p_drift.js');
  const q={lambda:.4,interval:24,correction:4.5};
  const clean=run(q),mixed=run({...q,baseline:'mixed'});
  assert.ok(mixed.sd>clean.sd && mixed.center<clean.center);
  assert.ok(mixed.m.ewma>clean.m.ewma && !mixed.m.shewhart);
  assert.equal(clean.m.ewma,336);
  assert.equal(mixed.m.ewma,696);
  const pass=q=>{const r=run(q);return lab.goal.ok(r.m,r.p);};
  assert.ok(pass(q) && lab.presets.some(([,q])=>pass(q)));
  for(const patch of [{},...edges,{...q,interval:12},{...q,correction:4},{...q,lambda:.1},{...q,loss:0}])
    assert.ok(!pass(patch));
});
