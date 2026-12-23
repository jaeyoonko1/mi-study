import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, controls, defaults } from '../../web/src/contract.js';
import { register, periodic, estimate, glcm, lbp } from '../../web/src/labs/r_periodic.js';

const lab=register({}), run=(q,seed)=>periodic({...defaults(lab),...q},seed);
const edges=controls(lab).flatMap(c=>(c.seg?.map(([v])=>v)??[c.min,c.max]).map(v=>({[c.k]:v})));
const cases=[{},...lab.presets.map(([,q])=>q),...edges];
const pass=q=>{const {m,p}=run(q);return lab.goal.ok(m,p);};

const solved={rows:8,rule:'first',cut:19};

test('정수·분수 참피치와 한 주기 평행 이동, 평탄 입력의 추정 실패',()=>{
  assert.equal(estimate(Array(192).fill(10),'first').pitch,null);
  for(let pitch=8;pitch<=16;pitch+=.25){
    const profile=dx=>Array.from({length:192},(_,x)=>110+60*Math.cos(2*Math.PI*(x-96-dx)/pitch));
    const a=estimate(profile(0),'first'), b=estimate(profile(pitch),'first');
    assert.ok(Math.abs(a.pitch-b.pitch)<1e-12);
    assert.ok(Math.abs(a.pitch-pitch)<.05); // 과제 허용 오차의 절반을 보간 오차에 배정한다.
  }
  const r=run({loss:0,noise:0});
  assert.equal(r.k,25);
  assert.ok(Math.abs(r.pitch-2*r.p.pitch)<.05);
});

test('GLCM의 방향·확률 질량과 3 × 3 LBP 비트 순서, 증가 변환 불변',()=>{
  // 0→0, 0→1, 1→0, 0→1
  assert.deepEqual(glcm([0,0,255,255,0,255],3,2),[.25,.5,.25,0]);
  assert.equal(lbp([0,0,0,0,5,6,0,0,5],3)[3],1);
  for(const q of cases){
    const {raw,pairs,codes,m}=run(q);
    for(const [h,key,n] of [[pairs,'glcm',120],[codes,'lbp',84]]){
      assert.equal(m[key],h.distance);
      assert.ok(h.top.every((v,i)=>!i || Math.abs(v.delta)<=Math.abs(h.top[i-1].delta)));
      for(const {from,to,delta} of h.top){
        assert.equal(delta,to-from);
        for(const prob of [from,to]) assert.ok(Math.abs(prob*n-Math.round(prob*n))<n*Number.EPSILON);
      }
    }
    assert.ok(Math.abs(glcm(raw,192).reduce((a,b)=>a+b)-1)<64*Number.EPSILON);
    assert.deepEqual(lbp(raw,192),lbp(raw.map(v=>Math.log1p(v)),192));
  }
});

test('기본·프리셋·양 끝의 상관은 중심화한 직접 합과 일치하고 보간 잔차는 양쪽 이웃으로 검산된다',()=>{
  for(const q of cases){
    const {raw,p,line,corr,pitch,residual,m}=run(q);
    // 잘못 고른 배수와 봉우리 자체의 보간 오차를 분리한다.
    const multiple=Math.round(pitch/p.pitch);
    assert.ok(multiple>=1 && Math.abs(pitch-multiple*p.pitch)<.1);
    assert.equal(m.error,Math.abs(pitch-p.pitch));
    const data=line.map((_,x)=>{
      let sum=0;
      for(let j=16-p.rows/2;j<16+p.rows/2;j++) sum+=raw[j*192+x];
      return sum/p.rows;
    });
    const centered=a=>{
      const mean=a.reduce((s,x)=>s+x)/a.length;
      return a.map(x=>x-mean);
    };
    const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
    corr.forEach((v,k)=>{
      const a=centered(data.slice(0,192-k)), b=centered(data.slice(k));
      assert.ok(Math.abs(v-dot(a,b)/Math.sqrt(dot(a,a)*dot(b,b)))<1e-12);
    });
    const k=Math.floor(pitch), t=pitch-k;
    let sq=0;
    for(const [x,d] of residual){
      const neighbor=s=>(1-t)*data[x+s*k]+t*data[x+s*(k+1)];
      const exact=Math.min(neighbor(-1),neighbor(1))-data[x];
      assert.ok(Math.abs(d-exact)<2e-12);
      sq+=d*d;
    }
    assert.equal(m.rms,Math.sqrt(sq/residual.length));
    assert.ok(m.glcm>=0 && m.glcm<=1 && m.lbp>=0 && m.lbp<=1);
  }
});

test('정상 배선 잔차는 투영 잡음 수준이며 분수 피치 보간의 무잡음 잔차는 곡률 한계 안이다',()=>{
  for(let seed=1;seed<=12;seed++){
    const q={...solved,loss:0};
    const {m,p}=run(q,seed);
    assert.equal(m.fp+m.hit,0);
    assert.equal(m.glcm+m.lbp,0);
    // 12.5 px 선형 보간은 이웃 두 표본에 거의 절반씩 준다.
    // 좌우 독립 동분산 대칭 잡음의 최솟값도 2차 모멘트는 한쪽과 같다.
    const sd=p.noise/Math.sqrt(p.rows);
    assert.ok(m.rms>=sd && m.rms<=Math.SQRT2*sd+run({...q,noise:0}).m.rms);
  }
  for(let pitch=8;pitch<=16;pitch+=.25){
    const {residual,m}=run({...solved,pitch,noise:0,loss:0});
    const w=2*Math.PI/pitch;
    // |보간 오차| ≤ max|I″|/8, |위치 오차 효과| ≤ max|I′| × 피치 오차.
    assert.ok(residual.every(([,v])=>Math.abs(v)<=60*(w*w/8+w*m.error)));
  }
});

test('12개 시드에서 배수 선택과 희석, 저문턱 과검을 구분한다',async()=>{
  await checkLab(lab,'r_periodic.js');
  assert.ok([{},...edges].every(q=>!pass(q)) && lab.presets.some(([,q])=>pass(q)));
  for(let seed=1;seed<=12;seed++){
    const {m,p}=run(solved,seed);
    assert.ok(lab.goal.ok(m,p) && m.glcm>0 && m.lbp>0);
    assert.equal(run({...solved,rows:32},seed).m.hit,0);
    assert.ok(run({...solved,rows:2,cut:5},seed).m.fp>0);
    assert.ok(Math.abs(run({...solved,rule:'best'},seed).m.pitch-25)<.1);
  }
});
