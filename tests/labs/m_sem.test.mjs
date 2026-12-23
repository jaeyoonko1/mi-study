import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, controls, defaults } from '../../web/src/contract.js';
import { register, sem, counter, yieldAt } from '../../web/src/labs/m_sem.js';

const lab=register({}), run=(q,seed)=>sem({...defaults(lab),...q},seed);
const edges=controls(lab).flatMap(c=>(c.seg?.map(([v])=>v)??[c.min,c.max]).map(v=>({[c.k]:v})));
const cases=[{},...lab.presets.map(([,q])=>q),...edges];

test('실험 계약과 과제는 기본값과 단일 끝값을 거르고 풀이 프리셋을 받는다',async()=>{
  await checkLab(lab,'m_sem.js');
  const pass=q=>{const {m,p}=run(q);return lab.goal.ok(m,p);};
  assert.ok([{},...edges].every(q=>!pass(q)));
  assert.ok(lab.presets.some(([,q])=>pass(q)));
});

test('전류·체류·장수로 셈한 선량과 두 독립 기여, 네 배 선량의 SNR',()=>{
  for (const q of cases) {
    const {p,m,rows}=run(q);
    const n=p.current*1e-12*p.dwell*1e-6*p.frames/1.602176634e-19;
    assert.ok(Math.abs(m.dose/n-1)<1e-15);
    assert.ok(Math.abs((m.shot**2+m.emission**2)/(.3125*n)-1)<1e-15);
    assert.ok(Math.abs(m.snr/Math.sqrt(n/5)-1)<1e-15);
    assert.equal(rows.length,p.frames);
    assert.ok(rows.flat().every(x=>Math.abs(x*n/p.frames-Math.round(x*n/p.frames))<1e-10));
  }
  for(const q of [{current:40},{dwell:1.6},{frames:8}]) assert.equal(run(q).m.snr,2*run({}).m.snr);
});

test('점 프로브 원형, 등속 이동의 실제 분산과 선량이 같은 두 주사',()=>{
  assert.deepEqual(run({probe:1e-12,frames:1}).mean,run({}).original);
  const a=run(lab.presets[1][1]), b=run(lab.presets[2][1]);
  assert.equal(a.m.snr,b.m.snr);
  assert.ok(a.m.spread<b.m.spread && a.m.peak>b.m.peak);
  assert.equal(run({contrast:0}).m.peak,0);
  for (const q of cases) {
    const {p,m,mean}=run(q);
    let shift2=0;
    for(let j=0;j<p.frames;j++) shift2+=((j-(p.frames-1)/2)*p.drift)**2/p.frames;
    assert.ok(Math.abs(m.spread**2-(2.25+p.probe**2+shift2))<1e-13);
    // Independent standard normal quadrature over ±10σ; remaining mass < 2e−23.
    for(const x of [-12,0,9]) {
      let sum=0;
      for(let i=-2000;i<=2000;i++) {
        const z=i/200;
        for(let j=0;j<p.frames;j++) {
          const d=x-(j-(p.frames-1)/2)*p.drift-p.probe*z;
          sum+=yieldAt(d,0,p.contrast)*Math.exp(-z*z/2);
        }
      }
      assert.ok(Math.abs(sum/(200*Math.sqrt(2*Math.PI)*p.frames)-mean[2*x+60])<1e-12);
    }
  }
});

test('12개 시드의 입사 및 조건부 방출을 따로 추첨해 평탄부 분산을 검산한다',()=>{
  for (const mu of [5,50,125]) {
    const n=12*2000, expected=mu*.3125;
    let sum=0,square=0;
    for(let seed=1;seed<=12;seed++) {
      const draw=counter(seed);
      for(let i=0;i<n/12;i++) {
        const x=draw(.25*draw(mu))-.25*mu;
        sum+=x; square+=x*x;
      }
    }
    // Compound Poisson fourth cumulant = mu times raw fourth moment of one yield.
    const t=.25, k4=mu*(t+7*t*t+6*t**3+t**4);
    assert.ok(Math.abs(sum/n)<5*Math.sqrt(expected/n));
    assert.ok(Math.abs(square/n-expected)<5*Math.sqrt((k4+2*expected**2)/n));
  }
});
