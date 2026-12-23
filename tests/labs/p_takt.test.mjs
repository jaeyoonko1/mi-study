import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, controls, defaults } from '../../web/src/contract.js';
import { register, pipeline, arrivals, station } from '../../web/src/labs/p_takt.js';

const lab=register({});
const run=patch=>pipeline({...defaults(lab),...patch});
const edges=controls(lab).flatMap(c=>(c.seg?.map(([v])=>v)??[c.min,c.max]).map(v=>({[c.k]:v})));

test('시드 7의 강의 수치와 병목 이동, 같은 유입률에서 불규칙 도착의 꼬리 지연',()=>{
  const quick=run({batch:'2',parallel:2}), large=run({batch:'8',parallel:2});
  const burst=run({...quick.p,kind:'poisson'});
  assert.deepEqual([quick.m.p50,quick.m.p99,large.m.p99].map(v=>v.toFixed(2)),['28.16','34.92','98.52']);
  assert.equal(quick.m.rate,200);
  assert.equal(large.m.rate,quick.m.rate);
  assert.equal(burst.m.rate,quick.m.rate);
  assert.ok(burst.m.p99>quick.m.p99 && burst.m.queue>quick.m.queue);
  assert.equal(large.m.capacity,1000/large.p.transfer);
  assert.ok(large.m.capacity>quick.m.capacity);
});

test('일정한 시간과 포화 입력에서 병목 역수는 완료율과 같고 비병목 단축에 불변이다',()=>{
  for(const patch of [{},{transfer:16},{save:15},{batch:'2',parallel:2},{batch:'4',parallel:2}]) {
    const {p,m,ends}=run({...patch,gap:1,jitter:0});
    const b=+p.batch;
    const slow=Math.max(p.camera,p.transfer,p.pre,p.infer*(3+2*b)/(5*b*p.parallel),p.save);
    assert.equal(m.capacity,1000/slow);
    // 정상 반복 구간에서 정수 개의 배치·서버 주기를 센다.
    const n=ends.length/2;
    assert.ok(Math.abs((ends.at(-1)-ends[n-1])/n-slow)<=ends.length*slow*Number.EPSILON);
  }
  assert.equal(run({jitter:0}).m.capacity,run({jitter:0,pre:1}).m.capacity);
  assert.equal(run({gap:18,jitter:0}).m.rate,1000/18);
});

test('기본·프리셋·양 끝의 실제 출입 사건을 적분하면 L=λW이고 대기량은 체류량에서 작업 중인 양을 뺀 값이다',()=>{
  for(const q of [{},...lab.presets.map(x=>x[1]),...edges]) {
    const {times,ends,busy,m,span,delays}=run(q);
    const events=times.map(t=>[t,1]).concat(ends.map(t=>[t,-1])).sort((a,b)=>a[0]-b[0]);
    let area=0,last=0,count=0;
    for(const [t,delta] of events) {
      area+=(t-last)*count;
      count+=delta;
      last=t;
    }
    assert.equal(count,0);
    const bound=events.length*Number.EPSILON*Math.max(area,span);
    assert.ok(Math.abs(area-m.load*span)<=bound);
    assert.ok(Math.abs(area-m.mean*times.length)<=bound);
    assert.ok(Math.abs(area-busy-m.queue*span)<=bound);
    assert.ok(m.queue>=0);
    const ordered=delays.slice().sort((a,b)=>a-b);
    assert.equal(m.p50,ordered[Math.ceil(times.length*.5)-1]);
    assert.equal(m.p99,ordered[Math.ceil(times.length*.99)-1]);
  }
});

test('포아송 도착과 고정 서비스의 M/D/1 대기는 부하에 따라 급증한다',()=>{
  let last=0;
  for(const rho of [.5,.8,.95]) {
    const means=[];
    for(let k=1;k<=24;k++) {
      const a=arrivals(100000,1/rho,'poisson',k);
      const ends=station(a,()=>1,1);
      let sum=0;
      for(let i=10000;i<a.length;i++) sum+=ends[i]-a[i]-1;
      means.push(sum/(a.length-10000));
    }
    const mean=means.reduce((a,b)=>a+b)/means.length;
    const se=Math.sqrt(means.reduce((s,v)=>s+(v-mean)**2,0)/(means.length-1)/means.length);
    // 독립 실행별 평균을 써서 같은 대기열 안의 자기상관을 보존한다.
    const exact=rho/(2*(1-rho));
    assert.ok(Math.abs(mean-exact)<=5*se,mean+' vs '+exact+' ± '+5*se);
    assert.ok(mean>last*3);
    last=mean;
  }
});

test('병렬 서버는 먼저 빈 순서로 일하고 완료 순서가 바뀌어도 원래 영상에 지연을 매긴다',()=>{
  assert.deepEqual(station([0,1,2,3],i=>[10,3,1,2][i],2),[10,4,5,7]);
  const {delays}=run({gap:20,jitter:0,batch:'2'});
  // 2+3+2 ms, 묶음당 16.8 ms, 저장 1 ms씩
  assert.deepEqual(delays.slice(0,2).map(v=>v.toFixed(1)),['44.8','25.8']);
  const a=run({gap:20,jitter:0}),b=run({gap:20,jitter:0,batch:'4'});
  assert.ok(a.m.capacity<b.m.capacity && a.m.p99<b.m.p99);
});

test('이용률 1부터 밀림을 표시하고 배치와 병렬도, 지연 예산을 함께 판정한다',async()=>{
  await checkLab(lab,'p_takt.js');
  for(const gap of [12,11]) {
    const r=run({gap,jitter:0});
    assert.equal(lab.mets.find(([k])=>k==='rho')[3](r.m.rho),'밀림');
    assert.ok(!lab.goal.ok(r.m,r.p));
  }
  const pass=q=>{const r=run(q);return lab.goal.ok(r.m,r.p);};
  assert.ok([{},...edges].every(q=>!pass(q)) && lab.presets.some(([,q])=>pass(q)));
  assert.ok(!pass({batch:'8',parallel:2}));
});
