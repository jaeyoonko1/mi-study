import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, controls, defaults } from '../../web/src/contract.js';
import { register, scan, transfer, collected } from '../../web/src/labs/o_linescan.js';

const lab=register({}), run=(q,seed)=>scan({...defaults(lab),...q},seed);
const edges=controls(lab).flatMap(c=>(c.seg?.map(([v])=>v)??[c.min,c.max]).map(v=>({[c.k]:v})));
const cases=[{},...lab.presets.map(([,q])=>q),...edges];
const pass=q=>{const {m,p}=run(q);return lab.goal.ok(m,p);};

test('정방과 속도 하락의 왜곡, 완전 동기에서 남는 한 줄 이동',()=>{
  for(const n of [1,32,256]) for(const duty of [10,60,100]){
    const p={rate:200,n,duty,error:0};
    const {m}=run(p);
    assert.equal(m.span,0);
    assert.equal(m.blur,duty/100);
    assert.ok(m.blur<=1 && m.stretch===0);
    assert.ok(Math.abs(run({...p,speed:180}).m.stretch-100/9)<1e-12);
  }
  assert.equal(run({rate:200,n:1,error:2}).m.span,0);
  assert.equal(run({rate:200,n:256}).m.span,255*.01);
});

test('기본·프리셋·끝값에서 연속 상자와 단별 합을 이산 등비급수 및 직접 노출 적분과 대조한다',()=>{
  const sinc=x=>x===0?1:Math.sin(Math.PI*x)/(Math.PI*x);
  for(const q of [...cases,{rate:80,speed:320,px:.8,error:2,n:256}]){
    const {p,m,slip,curve}=run(q);
    for(const [f,v] of curve){
      const u=f*slip-Math.round(f*slip);
      const ratio=sinc(p.n*u)/sinc(u);
      assert.ok(Math.abs(v-Math.abs(sinc(f*m.blur)*ratio))<1e-12);
    }
    // 각 노출을 4096등분한 중점 합. 중점 적분 오차 ≤ max|g″|/(24 L²).
    const L=4096, a=Math.PI/2;
    let sum=0;
    for(let j=0;j<L;j++) sum+=Math.cos(a*m.blur*((j+.5)/L-.5));
    let x=0,y=0;
    for(let j=0;j<p.n;j++){
      x+=Math.cos(a*slip*j);
      y+=Math.sin(a*slip*j);
    }
    const expected=Math.abs(sum/L)*Math.hypot(x,y)/p.n;
    assert.ok(Math.abs(m.mtf-expected)<=(a*m.blur)**2/(24*L**2)+L*Number.EPSILON);
  }
  assert.ok(transfer(.25,1,.01,256)<transfer(.25,1,0,256));
  assert.equal(transfer(0,3,2,256),1);
});

test('광자 지배와 읽기 지배에서 단수 4배의 이득이 각각 2와 4에 접근한다',()=>{
  const gain=x=>collected(4*x).snr/collected(x).snr;
  for(const x of [.01,1,100,750]) assert.ok(Math.abs(gain(x)-4*Math.sqrt((x+36)/(4*x+36)))<1e-12);
  assert.ok(gain(.01)>3.99 && gain(750)<2.04);
  assert.equal(collected(0).snr,0);
  const a=run({n:1}),b=run({n:4});
  assert.equal(b.m.signal,4*a.m.signal);
  assert.ok(Math.abs(Math.sqrt(b.stats.variance/a.stats.variance)-2)<1e-12);
});

test('풀웰 양쪽과 모든 조건의 잘린 평균·분산·도달 확률을 독립 로그 질량 합으로 검산한다',()=>{
  for(const mu of [...cases.map(q=>run(q).m.signal),4000,4095,4096,4200]){
    const mode=Math.floor(mu);
    // 0부터 더한 큰 로그끼리 빼면 최빈값 부근의 작은 차이를 잃는다.
    const log=Array(2*mode+101).fill(0);
    for(let i=mode;i>0;i--) log[i-1]=log[i]+Math.log(i/mu);
    for(let i=mode+1;i<log.length;i++) log[i]=log[i-1]+Math.log(mu/i);
    const prob=log.map(Math.exp);
    const mass=prob.reduce((s,v)=>s+v,0);
    const avg=fn=>prob.reduce((s,v,i)=>s+v*fn(Math.min(4096,i)),0)/mass;
    const mean=avg(x=>x), variance=avg(x=>(x-mean)**2);
    const stats=collected(mu);
    // 로그 질량의 누적 오차를 합산 항 수와 해당 통계량 크기로 제한한다.
    const eps=prob.length*Number.EPSILON;
    assert.ok(Math.abs(stats.mean-mean)<eps*Math.max(1,mean));
    assert.ok(Math.abs(stats.variance-variance)<eps*Math.max(1,variance));
    assert.ok(Math.abs(stats.full-avg(x=>+(x===4096)))<eps);
  }
});

test('속도와 피치를 고정하고 누적 부족·동기 오차·포화를 함께 피한다',async()=>{
  await checkLab(lab,'o_linescan.js');
  assert.ok([{},...edges].every(q=>!pass(q)));
  const q={rate:200,error:0,n:64,duty:60};
  assert.ok(pass(q) && lab.presets.some(([,p])=>pass(p)));
  for(const patch of [{speed:180},{n:16},{error:2},{duty:100},{light:60}]) assert.ok(!pass({...q,...patch}));
  assert.equal(run({...q,duty:100}).m.snr,-1);
});
