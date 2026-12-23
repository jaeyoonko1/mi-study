import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, controls, defaults } from '../../web/src/contract.js';
import { register, evaluate, tail, operating } from '../../web/src/labs/l_imbalance.js';

const lab=register({}), run=q=>evaluate({...defaults(lab),...q});
const edges=controls(lab).flatMap(c=>[c.min,c.max].map(v=>({[c.k]:v})));
const pass=q=>{const {p,m}=run(q);return lab.goal.ok(m,p);};

// 밀도를 직접 Simpson 적분한다. 16σ 이후의 질량은 φ(16)/16 미만이다.
function integral(z) {
  if(z<0) return 1-integral(-z);
  const n=8192, h=(16-z)/n;
  let s=0;
  for(let i=0;i<=n;i++) s+=(i===0||i===n ? 1 : i%2 ? 4 : 2)*Math.exp(-.5*(z+h*i)**2);
  return s*h/(3*Math.sqrt(2*Math.PI));
}

test('동분산 정규 모형의 두 꼬리 확률을 기본값·프리셋·조절 양끝에서 직접 적분한다',()=>{
  assert.equal(tail(0),.5);
  assert.ok(Math.abs(tail(5)-2.866515718791933e-7)<1e-20);
  for(const q of [{},...lab.presets.map(([,q])=>q),...edges]){
    const {p,m,cut}=run(q);
    const f=integral(cut), c=integral(cut-p.d), pi=p.rate/100;
    // 7σ에서도 Simpson의 4차 오차는 표시 단위(0.001%p)보다 훨씬 작다.
    assert.ok(Math.abs(m.fpr/f-1)<1e-9 && Math.abs(m.capture/c-1)<1e-9);
    assert.ok(Math.abs(m.precision-pi*c/(pi*c+(1-pi)*f))<1e-9);
    assert.ok(Math.abs(m.accuracy-(pi*c+(1-pi)*(1-f)))<1e-10);
  }
});

test('결함률만 바꾸면 ROC와 Capture는 같고 PR과 검출 중 과검 비율은 바뀐다',()=>{
  const a=run({rate:1}), b=run({rate:.1});
  assert.deepEqual(a.roc,b.roc);
  assert.equal(a.m.capture,b.m.capture);
  assert.ok(a.m.precision>b.m.precision);
  assert.ok(a.pr.every(([x,y],i)=>x===b.pr[i][0] && y>=b.pr[i][1]));
  const all=operating({...a.p,rate:.001},Infinity);
  assert.equal(all.capture,0);
  assert.equal(all.precision,null);
  assert.equal(all.accuracy,.99999);
});

test('비용 최소점은 가능도비 방정식을 풀며 양옆보다 싸다',()=>{
  for(const q of [{},...lab.presets.map(([,v])=>v),...edges]){
    const {p,best,m}=run(q), pi=p.rate/100;
    const ratio=p.fp*(1-pi)/(p.fn*pi);
    assert.ok(Math.abs(Math.exp(p.d*best-p.d**2/2)/ratio-1)<1e-13);
    assert.equal(m.minimum,operating(p,best).cost);
    for(const delta of [-.1,.1]) assert.ok(operating(p,best+delta).cost>m.minimum);
    assert.ok(m.cost>=m.minimum-1e-12);
  }
});

test('가중 교차엔트로피의 로그 오즈 이동과 보정 뒤 운영점 복원',()=>{
  const a=run({weight:1});
  for(const weight of [2,10,20]){
    const b=run({weight}), shift=Math.log(weight);
    assert.ok(Math.abs(b.logit-a.logit-shift)<1e-14);
    const pi=b.p.rate/100;
    assert.ok(Math.abs(b.weighted-weight*pi/(weight*pi+1-pi))<1e-15);
    assert.ok(Math.abs(b.calibrated-pi)<1e-15);
    assert.ok(Math.abs(b.cut-a.cut+shift/a.p.d)<1e-14);
    const restored=run({weight,t:a.p.t+shift/a.p.d});
    assert.ok(Math.abs(restored.m.precision-a.m.precision)<1e-14);
    assert.deepEqual(a.roc,b.roc);
  }
});

test('운영점과 곡선의 꼬리 전체를 밀도 적분으로 검산한다',()=>{
  // 12σ까지 대표 간격 0.25σ로 검산한다. 가장 작은 꼬리도 상대 오차로 비교한다.
  for(let i=0;i<=48;i++){
    const x=i/4;
    assert.ok(Math.abs(tail(x)/integral(x)-1)<1e-9);
  }
  for(const q of [{},...lab.presets.map(([,q])=>q),...edges]){
    const r=run(q);
    for(const [i,[f,c]] of r.roc.entries()){
      const pi=r.p.rate/100;
      assert.equal(c,r.pr[i][0]);
      assert.equal(r.pr[i][1],pi*c/(pi*c+(1-pi)*f));
      if(i) assert.ok(r.roc[i-1][0]<=f && r.roc[i-1][1]<=c);
    }
  }
});

test('과제는 정해진 가중 모델에서 미검과 과검을 함께 제한한다',async()=>{
  await checkLab(lab,'l_imbalance.js');
  assert.ok(!pass({}) && edges.every(q=>!pass(q)));
  const [,q]=lab.presets.find(([,q])=>pass(q));
  assert.ok(!pass({...q,t:2}) && !pass({...q,t:5}));
});
