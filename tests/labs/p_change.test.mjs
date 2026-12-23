import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, controls, defaults } from '../../web/src/contract.js';
import { upper } from '../../web/src/labs/e_ci.js';
import { register, compare, mcnemar, pairedInterval, decide } from '../../web/src/labs/p_change.js';

const lab=register({}),run=q=>compare({...defaults(lab),...q});
const edges=controls(lab).flatMap(c=>(c.seg?.map(([v])=>v)??[c.min,c.max]).map(v=>({[c.k]:v})));
const cases=[{},...lab.presets.map(([,q])=>q),...edges];

// Enumerate all binary direction sequences, including both tails and ties.
test('불일치 0~15쌍의 모든 방향 조합과 맥니마 양측 정확 p값',()=>{
  for(let d=0;d<=15;d++) {
    const counts=Array(d+1).fill(0);
    for(let mask=0;mask<2**d;mask++) {
      let ones=0;
      for(let v=mask;v;v>>=1) ones+=v&1;
      counts[ones]++;
    }
    for(let b=0;b<=d;b++) {
      const tail=counts.reduce((s,n,i)=>s+(Math.abs(2*i-d)>=Math.abs(2*b-d)?n:0),0);
      assert.equal(mcnemar(b,d-b),tail/2**d);
    }
  }
  assert.equal(mcnemar(0,8),1/128);
  assert.equal(mcnemar(8,0),1/128);
});

test('같은 ID의 전후 판정에서 네 칸을 복원한다. 일치 쌍을 늘려도 p값은 같다',()=>{
  for(const q of cases) {
    const {p,cases:items,m,table}=run(q);
    assert.deepEqual(items.map(x=>x.id),Array.from({length:p.n},(_,i)=>i+1));
    const old=items.filter(x=>x.before).length, now=items.filter(x=>x.after).length;
    const both=items.filter(x=>x.before&&x.after).length;
    const lost=old-both, gained=now-both;
    assert.deepEqual(table,[both,lost,gained,p.n-old-now+both]);
    assert.equal(m.delta,100*(now-old)/p.n);
    assert.equal(m.old,old/p.n);assert.equal(m.current,now/p.n);
    // Sum the full binomial mass with exact integer coefficients.
    const d=lost+gained;
    let comb=1n,sum=0n;
    for(let j=0;j<=d;j++) {
      if(Math.abs(2*j-d)>=Math.abs(lost-gained)) sum+=comb;
      comb=comb*BigInt(d-j)/BigInt(j+1);
    }
    const exact=Number(sum)/2**d;
    assert.ok(Math.abs(m.prob/exact-1)<(d+2)*Number.EPSILON);
    assert.equal(m.prob,mcnemar(lost,gained));
  }
  const r=run({n:150});
  assert.equal(r.m.old,r.m.current);
  assert.deepEqual([r.m.lost,r.m.gained,r.m.prob],[4,4,1]);
  const model=run({n:150,change:'model'});
  assert.deepEqual(r.cases.map(x=>x.before),model.cases.map(x=>x.before));
});

test('차이 구간 양끝은 개별 이항 꼬리의 역함수와 같다. 0건과 전수 불일치 포함',()=>{
  const points=cases.map(q=>{const {m,p}=run(q);return [p.n,m.lost,m.gained];});
  for(const [n,b,c] of [...points,[50,0,0],[50,0,50],[50,50,0]]) {
    const [lo,hi]=pairedInterval(n,b,c);
    const low=k=>k ? upper(n,k-1,.0125) : 0;
    // Two bisections and subtraction, allowing for summation of k log terms.
    const tol=4*(b+c+2)*Number.EPSILON;
    assert.ok(Math.abs(lo-(low(c)-upper(n,b,.9875)))<tol);
    assert.ok(Math.abs(hi-(upper(n,c,.9875)-low(b)))<tol);
    assert.ok(lo<=(c-b)/n && (c-b)/n<=hi);
  }
});

test('유의하지 않아도 소표본은 보류다. 일치 500쌍이면 1%p 비열등성을 확인한다',()=>{
  for(const n of [50,500]) {
    const [l,h]=pairedInterval(n,0,0);
    assert.equal(mcnemar(0,0),1);
    assert.ok(Math.abs(h-(1-.0125**(1/n)))<Number.EPSILON);
    assert.equal(l,-h);
    assert.equal(decide(l*100,h*100,0,1,9),n===50?1:2);
  }
  assert.equal(decide(-1,2,0,1,9),1);
  assert.equal(decide(-3,-1,0,1,9),1);
  assert.equal(decide(-3,-1.01,0,1,9),0);
  assert.equal(decide(1,3,1,1,9),0);
  assert.equal(decide(1,3,0,1,13),1);
  assert.equal(decide(1,3,0,1,12),2);
});

test('문턱을 낮추면 Capture와 과검이 함께 오른다. 합격·보류·되돌리기를 구별한다',async()=>{
  await checkLab(lab,'p_change.js');
  const p={n:1000,change:'model'},a=run(p),b=run({...p,cut:-1});
  assert.ok(a.m.current<b.m.current && a.m.fp<b.m.fp);
  assert.deepEqual([a.m.lost,a.m.gained,a.m.verdict,b.m.verdict],[10,42,2,1]);
  assert.equal(run({...p,cut:1}).m.verdict,0);
  assert.equal(run({...p,change:'hardware'}).m.verdict,0);
  const pass=q=>{const r=run(q);return lab.goal.ok(r.m,r.p);};
  for(const q of [{},...edges,{...p,margin:3},{...p,n:2000},{...p,cut:-1}]) assert.ok(!pass(q));
  assert.ok(lab.presets.some(([,q])=>pass(q)));
});
