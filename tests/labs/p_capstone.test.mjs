import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, controls, defaults } from '../../web/src/contract.js';
import { sample } from '../../web/src/labs/o_sampling.js';
import { snr } from '../../web/src/labs/o_snr.js';
import { forward, sensor, adc } from '../../web/src/labs/o_cnr.js';
import { cdf } from '../../web/src/labs/r_recipe.js';
import { upper } from '../../web/src/labs/e_ci.js';
import { design, register, classify, phi, missUpper } from '../../web/src/labs/p_capstone.js';

const lab=register({}),run=q=>design({...defaults(lab),...q});
const edges=controls(lab).flatMap(c=>(c.seg?.map(([v])=>v)??[c.min,c.max]).map(v=>({[c.k]:v})));
const cases=[{},...lab.presets.map(([,q])=>q),...edges];
for(const size of [100,260]) for(const px of [60,140]) for(const na of [.4,.8]) for(const time of [2,12])
  cases.push({size,px,na,time});

test('표본화·화소 수·SNR·중심 CNR은 같은 조건의 선행 모형과 일치한다',()=>{
  for(const q of cases) {
    const {p,hw,m}=run(q);
    const {px,size,na,k}=p;
    const sampling=sample({px,pitch:size,angle:0,fill:100,blur:0});
    assert.equal(hw.margin,sampling.m.margin);
    assert.equal(m.mp,sampling.m.mp);
    assert.ok(Math.abs(m.snr-snr(hw.bg,36+1/(12*.12**2),1))<=2*Number.EPSILON*m.snr);
    const prior=forward({size,px,na,k,expo:hw.expo,mode:'BF',wl:436});
    // o_cnr uses the 5-term erf fit (absolute error < 1.5e-7).
    // Propagate that bound through f² and the area factor.
    const eps=1.5e-7,f=2*phi(px/(2*hw.width))-1;
    const bound=.27*hw.expo/hw.sd*Math.PI*size**2/(4*px**2)*eps*(2*f+eps);
    assert.ok(Math.abs(prior.m.cnr-m.cnr)<bound);
  }
});

test('기본값·프리셋·각 끝과 광학 모서리에서 가우스 면적 적분과 실제 ADC 모의시험',()=>{
  const n=150000;
  for(const q of cases) {
    const {p,m,hw}=run(q);
    // Simpson integral of the normalized target on one axis, independent of Φ.
    const h=p.px/2048;
    let mass=0;
    for(let j=0;j<=2048;j++) {
      const x=(j-1024)*h/hw.width;
      mass+=(j===0||j===2048 ? 1 : j%2 ? 4 : 2)*Math.exp(-x*x/2);
    }
    mass*=h/(3*hw.width*Math.sqrt(2*Math.PI));
    const area=Math.PI*(p.size/2)**2*(mass/p.px)**2;
    assert.ok(Math.abs(hw.fill-area)<2048*Number.EPSILON);
    const draw=sensor(713,6);
    let sum=0,squares=0,clipped=0;
    for(let j=0;j<n;j++) {
      const dn=adc(draw(hw.bg),.12,12);
      clipped+=+(dn===0||dn===4095);
      const error=dn/.12-hw.bg;
      sum+=error;squares+=error*error;
    }
    assert.equal(clipped,0);
    const sd=Math.sqrt(squares/n-(sum/n)**2);
    // Six standard errors of the sample SD including Poisson excess kurtosis.
    const rel=6*Math.sqrt((2+1/hw.bg)/n)/2;
    assert.ok(Math.abs(sd/hw.sd-1)<rel);
    assert.ok(Math.abs(sum/n)<6*hw.sd/Math.sqrt(n));
    assert.ok(Math.abs(m.snr*sd/hw.bg-1)<rel);
    assert.ok(Math.abs(m.cnr*sd/(.27*hw.expo*area)-1)<rel);
  }
});

test('정규 두 집단, AI 조건부 통과율과 시간·리뷰를 독립적으로 합산한다',()=>{
  for(let i=-40;i<=40;i++) assert.ok(Math.abs(phi(i/10)-cdf(i/10))<16*Number.EPSILON);
  for(const x of [5,6,8]) {
    const tail=[2.866515718791946e-7,9.865876450376946e-10,6.220960574271819e-16][[5,6,8].indexOf(x)];
    assert.ok(Math.abs(phi(-x)/tail-1)<32*Number.EPSILON);
  }
  for(const q of cases) {
    const {p,m}=run(q), ai=p.ai==='on';
    const a=classify(m.cnr,p.k,false),b=classify(m.cnr,p.k,true);
    assert.ok(Math.abs(a.fp-9900*(1-cdf(p.k)))<16*Number.EPSILON*9900);
    if(Math.abs(m.cnr-p.k)<=4) assert.ok(Math.abs(a.capture-cdf(m.cnr-p.k))<16*Number.EPSILON);
    assert.equal(b.capture,a.capture*.98);
    assert.equal(b.fp,a.fp*.1);
    assert.equal(m.review,100*m.capture+m.fp);
    assert.equal(m.ms,p.time+m.mp/5+(ai ? .02*a.review:0));
    assert.equal(m.rate,1000/m.ms);
  }
});

test('미검 0건·전수 미검·중간값 및 모든 시나리오의 독립 시험 하한',()=>{
  assert.equal(missUpper(20,20),1);
  assert.equal(missUpper(300,0),-Math.expm1(Math.log(.05)/300));
  for(const q of [...cases,{size:100,na:.4,k:4,n:1000},{n:1000,k:3.5}]) {
    const {p,m}=run(q);
    // Forward and reverse sums each accumulate up to n log terms.
    assert.ok(Math.abs(m.lower-(1-upper(p.n,m.missed,.95)))<(p.n+4)*Number.EPSILON);
  }
});

test('노출과 문턱의 맞바꿈, 불가능한 사양과 첫 실패 단계, 서로 다른 두 해',async()=>{
  await checkLab(lab,'p_capstone.js');
  const rule=lab.presets[1][1], ai=lab.presets[2][1];
  const pass=q=>{const r=run(q);return lab.goal.ok(r.m,r.p);};
  for(const q of [{},...edges]) assert.ok(!pass(q));
  assert.ok(pass(rule)&&pass(ai));
  assert.notEqual(run(rule).p.ai,run(ai).p.ai);
  for(let t=2;t<12;t++) {
    const a=run({...rule,time:t}).m,b=run({...rule,time:t+1}).m;
    assert.ok(b.snr>a.snr && b.rate<a.rate);
  }
  assert.ok(run({k:2}).m.capture>run({k:4}).m.capture && run({k:2}).m.fp>run({k:4}).m.fp);
  for(const [q,label] of [[{maxTime:5},'처리 시간'],[{budget:80},'리뷰'],[{maxFP:0},'과검'],[{n:40},'독립 시험']])
    assert.deepEqual(run({...rule,...q}).blocked,[label]);
  for(let px=60;px<=140;px+=10) assert.equal(run({...rule,size:100,px}).blocked[0],'표본화');
  assert.ok(!pass({...rule,target:90}));
  const impossible=run({...rule,target:100,size:260,time:12,k:2});
  assert.ok(impossible.blocked.includes('예상 Capture') && impossible.blocked.includes('독립 시험'));
  assert.equal(lab.mets.find(([k])=>k==='capture')[3](impossible.m.capture),'99.99…');
});
