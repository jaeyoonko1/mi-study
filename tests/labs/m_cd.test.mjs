import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, controls, defaults } from '../../web/src/contract.js';
import { register, measure, roughness, spectrum, intensity, offset } from '../../web/src/labs/m_cd.js';

const lab=register({}), run=(q,seed)=>measure({...defaults(lab),...q},seed);
const edges=controls(lab).flatMap(c=>(c.seg?.map(([v])=>v)??[c.min,c.max]).map(v=>({[c.k]:v})));
const cases=[{},...lab.presets.map(([,q])=>q),...edges];

test('실험 계약과 과제는 기본값과 단일 끝값을 거르고 풀이 프리셋을 받는다',async()=>{
  await checkLab(lab,'m_cd.js');
  const pass=q=>{const {m,p}=run(q);return lab.goal.ok(m,p);};
  assert.ok([{},...edges].every(q=>!pass(q)));
  assert.ok(lab.presets.some(([,q])=>pass(q)));
});

test('각 문턱의 실제 교차점과 미분 최대, 알려진 40 nm 폭의 복원',()=>{
  for(const method of ['level','gradient']) for(let t=20;t<=80;t+=5) {
    const d=offset(method,t);
    if (method==='level') assert.ok(Math.abs(intensity(d)-t/100)<1e-15);
    else {
      const slope=x=>intensity(x+.01)-intensity(x-.01);
      for(let i=-50;i<=50;i++) assert.ok(slope(i/10)<=slope(d));
    }
    const stats=roughness([-21+d,-19+d],[21-d,19-d],0);
    assert.equal(stats.cd+2*d,40);
    const r=run({method,threshold:t,noise:0});
    assert.ok(Math.abs(r.m.delta-Math.abs(run({method:'level',threshold:t,noise:0}).m.raw-r.m.cd))<1e-12);
    const widths=r.a.map((a,i)=>40+r.b[i]-a);
    assert.ok(Math.abs(r.m.cd-widths.reduce((a,b)=>a+b)/widths.length)<1e-12);
  }
  assert.ok(run({threshold:80}).m.raw<run({threshold:20}).m.raw);
});

test('독립인 두 이산 분포의 모든 조합은 LWR² = 2 LER², 공통 이동은 LWR 0',()=>{
  const a=[-1,-1,1,1], b=[-1,1,-1,1];
  const s=roughness(a,b,0);
  assert.equal(9*s.width,2*9*s.raw);
  assert.equal(roughness(a,a,0).width,0);
});

test('한쪽 PSD의 파시발 합과 직류 제거분, 나이퀴스트 바닥을 검산한다',()=>{
  for(const q of cases) {
    const {p,psd,stats}=run(q);
    for(const [j,v] of [[1,stats.raw],[2,stats.raw-stats.corrected],[3,stats.corrected]]) {
      const integral=psd.reduce((s,row)=>s+row[j],0)/p.length;
      assert.ok(Math.abs(integral-v)<psd.length*16*Number.EPSILON*Math.max(1,stats.raw));
    }
    assert.equal(psd.at(-1)[2],psd[0][2]/2);
  }
  const alternating=spectrum([1,-1,1,-1],0);
  assert.equal(alternating.at(-1)[1],8);
});

test('긴 파장의 일부만 재면 첫 주파수도 높고 평균을 뺀 뒤 남는 분산도 작다',()=>{
  const wave=Array.from({length:512},(_,i)=>Math.cos(2*Math.PI*i/512));
  const full=spectrum(wave,0), short=spectrum(wave.slice(0,32),0);
  assert.equal(full[0][0],1/1024);
  assert.equal(short[0][0],1/64);
  assert.ok(Math.abs(full[0][1]/1024-.5)<1e-14);
  assert.ok(short.reduce((s,t)=>s+t[1],0)/64<.001);
});

test('192개 시드에서 바닥 차감은 같은 구간의 에지와 폭 분산을 평균적으로 복원한다',()=>{
  const n=192, err=[],width=[],raw=[];
  for(let seed=1;seed<=n;seed++) {
    const a=run({length:256,noise:1.5},seed).stats,b=run({length:256,noise:0},seed).stats;
    raw.push(a.raw-b.raw); err.push(a.corrected-b.raw); width.push(a.correctedWidth-b.width);
  }
  for(const values of [err,width,raw]) {
    const avg=values.reduce((s,x)=>s+x)/n;
    const se=Math.sqrt(values.reduce((s,x)=>s+(x-avg)**2,0)/(n-1)/n);
    assert.ok(values===raw ? avg>5*se : Math.abs(avg)<5*se);
  }
});

test('잡음 바닥을 넘지 못한 분산은 0 nm 대신 미정으로 표시한다',()=>{
  const format=lab.mets.find(([key])=>key==='clean')[3];
  let count=0;
  for(let seed=1;seed<=32;seed++) {
    const {m,stats}=run({noise:2,length:64,corr:48},seed);
    if(stats.corrected<0) {
      count++;
      assert.equal(format(m.clean),'미정');
    }
  }
  assert.ok(count>0);
});
