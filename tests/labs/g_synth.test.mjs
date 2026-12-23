import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, controls, defaults } from '../../web/src/contract.js';
import { register, synth, split, sampler, moments } from '../../web/src/labs/g_synth.js';

const lab=register({}), run=q=>synth({...defaults(lab),...q});
const edges=controls(lab).flatMap(c=>(c.seg?.map(([v])=>v)??[c.min,c.max]).map(v=>({[c.k]:v})));
const pass=q=>{const {p,m}=run(q);return lab.goal.ok(m,p);};

test('무번짐·무잡음이면 두 합성의 모든 DN이 같고 잡음 분산은 0이다',()=>{
  for(const light of [40,120,200]) for(const drop of [10,40,80]){
    const {physical,paste,m}=run({light,drop,r:0,noise:'off'});
    assert.deepEqual(physical,paste);
    assert.deepEqual([m.inside,m.added,m.width,m.hard],[0,0,0,0]);
    assert.equal(m.gap,m.pasteGap);
  }
});

test('광자 계수의 표본 평균과 분산은 포아송 이론값에서 표준오차 5배 이내다',()=>{
  const draw=sampler(7), n=40000;
  assert.equal(draw(0),0);
  for(const mu of [8,40,72,120,200]){
    const a=Array.from({length:n},()=>draw(mu));
    const mean=a.reduce((s,x)=>s+x,0)/n;
    const variance=a.reduce((s,x)=>s+(x-mean)**2,0)/(n-1);
    assert.ok(Math.abs(mean-mu)<5*Math.sqrt(mu/n));
    // 4차 중심적률 μ + 3μ²을 이용한 불편 표본분산의 표준오차.
    assert.ok(Math.abs(variance-mu)<5*Math.sqrt(mu/n+2*mu**2/(n-1)));
  }
});

test('유한 광학 커널의 분산은 r/2, 덧붙인 경계는 항상 한 칸에서 바뀐다',()=>{
  for(let r=0;r<=6;r++){
    const a=run({r});
    assert.equal(a.m.hard,0);
    assert.equal(a.m.width,Math.sqrt(r/2));
    assert.deepEqual(a.paste,run({r:0}).paste);
    assert.equal(a.mu.reduce((s,v)=>s+v),64*a.p.light-16*a.p.light*a.p.drop/100);
  }
});

// 독립 검산은 포아송 최빈값에서 양방향으로 질량을 쌓고 정규화한다.
function exact(mu,delta){
  const mode=Math.floor(mu), mass=[1];
  for(let k=mode;k>0;k--) mass.unshift(mass[0]*k/mu);
  for(let k=mode+1;k<=600;k++) mass.push(mass.at(-1)*mu/k);
  const total=mass.reduce((s,x)=>s+x,0);
  const dn=k=>Math.max(0,Math.min(255,k)-delta);
  const mean=mass.reduce((s,x,k)=>s+x*dn(k),0)/total;
  return [mean,mass.reduce((s,x,k)=>s+x*(dn(k)-mean)**2,0)/total];
}

test('기본값·프리셋·끝값에서 양자화와 포화 후의 밝기·분산과 갭을 정확한 합으로 검산한다',()=>{
  for(const q of [{},...lab.presets.map(([,q])=>q),...edges,{light:200,drop:80},{light:40,drop:80}]){
    const {p,m,mu,profile,added,target}=run(q);
    for(const [line,means] of [[profile,mu],[added,mu.map(()=>p.light)]]){
      let s=0;
      means.forEach((v,i)=>{
        const delta=line===added && i>=24 && i<40 ? p.light*p.drop/100 : 0;
        const [mean,variance]=p.noise==='on'?exact(v,delta):[Math.round(v)-delta,0];
        assert.ok(Math.abs(line[i][0]-mean)<1e-10 && Math.abs(line[i][1]-variance)<1e-9);
        s+=(mean-target[i][0])**2+(Math.sqrt(variance)-Math.sqrt(target[i][1]))**2;
      });
      assert.ok(Math.abs(Math.sqrt(s/64)-(line===added?m.pasteGap:m.gap))<1e-10);
    }
    assert.deepEqual(moments(p.light,0,p.noise),profile[0]);
  }
});

test('원본 20장 분할에서 양쪽 원본 교집합은 공집합이고 파생본 분할은 누수된다',()=>{
  for(const unit of ['source','copy']){
    const {train,test}=split(unit);
    assert.deepEqual([train.length,test.length],[60,20]);
    assert.equal(new Set([...train,...test]).size,80);
    const ids=a=>new Set(a.map(i=>Math.floor(i/4)));
    const common=[...ids(train)].filter(i=>ids(test).has(i));
    assert.equal(common.length,unit==='source'?0:20);
    assert.equal(run({unit}).m.leaks,common.length);
  }
});

test('목표 잡음과 번짐을 맞춰도 누수되면 실패하며 덧붙이기는 배경 분산을 남긴다',async()=>{
  await checkLab(lab,'g_synth.js');
  assert.ok(!pass({}) && edges.every(q=>!pass(q)));
  const [,q]=lab.presets.find(([,q])=>pass(q));
  const {m}=run(q);
  assert.equal(m.gap,0);
  assert.ok(m.pasteGap>m.gap && m.added>m.inside);
  for(const patch of [{unit:'copy'},{noise:'off'},{r:0},{r:6},{light:200},{drop:80}])
    assert.ok(!pass({...q,...patch}));
});
