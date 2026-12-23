import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, controls, defaults } from '../../web/src/contract.js';
import { register, study, folds, fit } from '../../web/src/labs/l_regular.js';

const lab = register({}), run = (q,seed) => study({...defaults(lab),...q},seed);
const edges = controls(lab).flatMap(c => (c.seg?.map(([v])=>v) ?? [c.min,c.max]).map(v=>({[c.k]:v})));
const pass = q => { const {m,p}=run(q); return lab.goal.ok(m,p); };

test('균일 각도에서 감쇠 0은 참 계수를 복원하고 큰 감쇠는 절편까지 0으로 보낸다', () => {
  const q = {noise:0,degree:2,stop:'full',decay:0};
  const {solution}=run(q);
  [0.5,1.6,0,1.6,0].forEach((v,j)=>assert.ok(Math.abs(solution[j]-v)<1e-14));
  for(const decay of [1,100,1e12]) {
    const r=run({...q,decay});
    assert.ok(Math.abs(r.solution[0]-.5/(1+decay))<1e-14);
    assert.ok(Math.abs(r.solution[3]-1.6/(1+8*decay))<1e-14);
    assert.ok(Math.max(...r.solution.map(Math.abs))<2/decay);
  }
});

test('기본·프리셋·조절 양끝에서 반복 경사하강과 직교 기저 닫힌 해를 대조한다', () => {
  for(const q of [{},...lab.presets.map(([,v])=>v),...edges]){
    const {p,rows,solution,weights,m,train,valid}=run(q);
    const iter = fit(rows,p,10000);
    // 가장 느린 축도 (1−0.75/128)^10000 미만. 남는 오차는 반복의 부동소수점 누적이다.
    assert.ok(iter.every((v,j)=>Math.abs(v-solution[j])<1e-11));
    assert.ok(fit(rows,p,m.epoch).every((v,j)=>Math.abs(v-weights[j])<1e-12));
    assert.equal(train[m.epoch][1],m.train);
    assert.equal(valid[m.epoch][1],m.valid);
    assert.equal(m.gap,m.valid-m.train);
    if(p.stop==='early') assert.equal(m.valid,Math.min(...valid.map(([,y])=>y)));
  }
});

test('무감쇠 최소제곱의 학습 오차는 차수를 올려도 늘지 않고 표본을 늘리면 평균 간격이 줄어든다', () => {
  let prior=Infinity;
  for(let degree=1;degree<=8;degree++){
    const {least}=run({degree,decay:0,aug:'none'});
    assert.ok(least<=prior); prior=least;
  }
  const gap = n => Array.from({length:40},(_,i)=>run({n},i+1).m.gap).reduce((a,b)=>a+b)/40;
  assert.ok(gap(20)>gap(100));
});

test('로트 단위 검증은 매 원본을 한 번씩만 평가하고 증강본도 경계를 넘지 않는다', () => {
  for(const n of [20,40,60,80,100]) for(const k of [2,5]){
    const parts=folds(n,k), seen=[];
    assert.equal(parts.length,k);
    for(const {train,valid} of parts){
      const lots=new Set(train.map(i=>Math.floor(i/2)));
      assert.ok(valid.every(i=>!lots.has(Math.floor(i/2))));
      assert.equal(new Set([...train,...valid]).size,n);
      seen.push(...valid);
    }
    assert.deepEqual(seen.sort((a,b)=>a-b),Array.from({length:n},(_,i)=>i));
  }
});

test('검증 반등과 잘못된 회전의 손해, 감쇠 과다와 과제 판정', async () => {
  await checkLab(lab,'l_regular.js');
  const start=run({}), early=run({stop:'early'});
  assert.ok(early.m.valid<start.m.valid && early.m.train>start.m.train);
  const q={noise:0,degree:2};
  assert.ok(run({...q,aug:'rotate'}).m.valid>1);
  assert.ok(run({...q,aug:'mirror'}).m.valid<1e-9);
  assert.ok(!pass({}) && edges.every(q=>!pass(q)));
  const solved=lab.presets.find(([,q])=>pass(q));
  assert.ok(solved && !pass({...solved[1],decay:1}));
});
