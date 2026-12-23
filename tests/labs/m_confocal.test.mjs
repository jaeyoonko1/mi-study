import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, controls, defaults } from '../../web/src/contract.js';
import { register, stack, pupil, fwhm, fit } from '../../web/src/labs/m_confocal.js';

const lab=register({}), run=(q,seed)=>stack({...defaults(lab),...q},seed);
const edges=controls(lab).flatMap(c=>(c.seg?.map(([v])=>v)??[c.min,c.max]).map(v=>({[c.k]:v})));
const cases=[{},...lab.presets.map(([,q])=>q),...edges];

test('실험 계약과 과제는 기본값과 단일 끝값을 거르고 풀이 프리셋을 받는다',async()=>{
  await checkLab(lab,'m_confocal.js');
  const pass=q=>{const {m,p}=run(q);return lab.goal.ok(m,p);};
  assert.ok([{},...edges].every(q=>!pass(q)));
  assert.ok(lab.presets.some(([,q])=>pass(q)));
});

// Integrate the azimuth with plane waves instead of the J0 series.
// Simpson in cos θ and detector radius, no Gauss nodes from the lab.
function disk(na,pin,z,n=128) {
  const u=Math.sqrt(1-na**2), R=3.8317059702075125*pin;
  const w=i=>(i===0||i===n?1:i%2?4:2)/(3*n);
  const angles=Array.from({length:32},(_,i)=>Math.cos(2*Math.PI*i/32));
  let re=0, im=0, energy=0;
  for(let i=0;i<=n;i++) {
    const t=u+(1-u)*i/n, phase=2*Math.PI*z*t/.55;
    re+=w(i)*Math.cos(phase); im+=w(i)*Math.sin(phase);
  }
  for(let j=1;j<=n;j++) {
    const r=R*j/n;
    let a=0,b=0;
    for(let i=0;i<=n;i++) {
      const t=u+(1-u)*i/n, phase=2*Math.PI*z*t/.55;
      const arg=r*Math.sqrt(1-t*t)/na;
      let ring=0;
      for(const q of angles) ring+=Math.cos(arg*q)/angles.length;
      a+=w(i)*ring*Math.cos(phase); b+=w(i)*ring*Math.sin(phase);
    }
    energy+=R*w(j)*r*(a*a+b*b);
  }
  return energy*(re*re+im*im)*(1-u)**2/(-na*na*Math.log(u));
}

test('기본·프리셋·끝값에서 초점 광량과 FWHM을 독립 동공 적분으로 검산한다',()=>{
  const seen=new Set();
  for(const q of cases) {
    const {p,m}=run(q), key=p.na+'-'+p.pin;
    if(seen.has(key)) continue;
    seen.add(key);
    const lens=pupil(p.na,p.pin);
    for(const z of [0,m.width/2]) {
      const coarse=disk(p.na,p.pin,z,64), fine=disk(p.na,p.pin,z);
      const exact=lens.peak*(z===0 ? 1 : .5);
      // Simpson error scales as h^4. Require convergence within one part per million.
      assert.ok(Math.abs(fine-exact)<Math.abs(coarse-fine)/8+1e-12);
      assert.ok(Math.abs(fine/exact-1)<1e-6);
    }
  }
});

test('점 핀홀과 전면 검출의 sinc⁴·sinc² 해, 고NA의 근축식 이탈',()=>{
  for(const na of [.3,.6,.95]) {
    const span=1-Math.sqrt(1-na*na);
    const point=pupil(na,0), tiny=pupil(na,1e-6), open=pupil(na,Infinity);
    assert.equal(point.peak,0); assert.equal(open.peak,1);
    for(const z of [0,.2,.7,1,2]) {
      const x=Math.PI*z*span/.55, s=x?Math.sin(x)/x:1;
      assert.ok(Math.abs(tiny.shape(z)-s**4)<1e-11);
      assert.ok(Math.abs(open.shape(z)-s*s)<1e-14);
    }
    // Positive half-maximum roots of (sin x/x)^4 and (sin x/x)^2.
    for(const [lens,root] of [[point,1.001906357696607],[open,1.39155737825151]]) {
      const width=fwhm(na,lens.shape);
      assert.ok(Math.abs(width-2*.55*root/(Math.PI*span))<1e-12);
      if(na===.95) assert.ok(4*.55*root/(Math.PI*na**2)>1.5*width);
    }
    assert.ok(pupil(na,2).peak>pupil(na,.5).peak);
    assert.ok(pupil(na,2).peak<1);
  }
});

test('세 점 포물선과 실제 축 응답의 무잡음 피팅, 간격과 급경사 결측',()=>{
  assert.equal(fit([-1,0,1].map(x=>[x,4-(x-.25)**2])),.25);
  assert.equal(fit([[0,2],[1,1],[2,0]]),null);
  for(const q of cases) {
    const r=run({...q,noise:0});
    if(r.estimate!==null) assert.ok(r.m.error<=r.p.step/2);
  }
  assert.ok(run({na:.9,step:120,pin:.6,noise:0}).m.error<1);
  assert.equal(run({na:.95,pin:.1,step:400}).estimate,null);
  assert.equal(run({tilt:80}).m.light,0);
  assert.equal(run({tilt:80}).estimate,null);
});

test('48개 시드에서 같은 Z 격자의 잡음 증가와 광량 부족은 높이 RMS를 키운다',()=>{
  function rms(noise,pin) {
    let sum=0;
    for(let i=1;i<=48;i++) {
      const r=run({na:.9,pin,step:120,noise},i);
      assert.notEqual(r.estimate,null);
      sum+=r.m.error**2;
    }
    return Math.sqrt(sum/48);
  }
  assert.ok(rms(1,.6)<rms(5,.6));
  assert.ok(rms(5,.6)<rms(5,.2));
});
