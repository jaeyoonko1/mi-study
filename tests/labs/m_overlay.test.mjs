import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, controls, defaults } from '../../web/src/contract.js';
import { register, overlay, pair, predict } from '../../web/src/labs/m_overlay.js';

const lab = register({});
const run = (q, seed) => overlay({ ...defaults(lab), ...q }, seed);
const edges = controls(lab).flatMap(c => (c.seg?.map(([v]) => v) ?? [c.min, c.max]).map(v => ({ [c.k]: v })));
const cases = [{}, ...lab.presets.map(([, q]) => q), ...edges];
const pass = q => { const { m, p } = run(q); return lab.goal.ok(m, p); };

test('장비 고정축의 반합은 TIS, 반차는 층간 변위다. 웨이퍼 축 평균에서 TIS가 상쇄된다', () => {
  const zero=[9,-5], turn=[-3,1];
  assert.deepEqual(pair(zero,turn),{tis:[3,-2],wafer:[6,-3]});
  for (const q of cases) {
    const {rows,m,p}=run(q);
    for (const r of rows) for (let j=0;j<2;j++) {
      assert.equal(r.wafer[j],(r.zero[j]+(-r.turn[j]))/2);
      assert.equal(r.tis[j],(r.zero[j]+r.turn[j])/2);
    }
    assert.equal(m.reads,rows.length*(p.method==='raw'?1:2));
  }
});

test('무잡음에서 이동, 필드 간·내 배율과 회전, 장비 편향을 복원한다', () => {
  for (const sites of [4,8,12]) for (const model of ['6','10']) {
    const { coef,m }=run({sites,model,noise:0,method:'pair',inter:-.2,intra:.7});
    const expected=[3,-2,-.2,.06,-.3,.7,0,0,0,0];
    coef.forEach((v,i)=>assert.ok(Math.abs(v-expected[i])<1e-12));
    assert.ok(m.train<1e-12 && m.test<1e-12);
    assert.ok(Math.abs(m.tx-3)<1e-12 && Math.abs(m.ty+2)<1e-12);
  }
  const raw=run({noise:0,method:'raw',model:'6'});
  assert.ok(Math.abs(raw.m.test-Math.hypot(3,2))<1e-12);
});

test('기본값·프리셋·조절 끝에서 잔차가 채택한 모든 열에 직교하고 남긴 점을 따로 검산한다', () => {
  for (const q of cases) {
    const {p,rows,held,coef,m}=run(q);
    for(let j=0;j<+p.model;j++) {
      const column=coef.map((_,k)=>+(k===j));
      let sum=0;
      for(const r of rows) {
        const f=predict(column,r);
        sum+=f[0]*r.err[0]+f[1]*r.err[1];
      }
      assert.ok(Math.abs(sum)<1e-9);
    }
    assert.equal(held.length,36);
    assert.ok(held.every(r=>!rows.some(t=>r.X===t.X && r.Y===t.Y && r.x===t.x && r.y===t.y)));
    const mse=held.reduce((s,r)=>s+predict(coef,r).reduce((v,x,i)=>v+(x-r.truth[i])**2,0),0)/held.length;
    assert.ok(Math.abs(m.test**2-mse)<1e-12);
  }
});

test('256개 시드에서 과잉 항은 학습 잔차를 줄이지만 예측을 해친다. 이동 분산은 σ²/(2N)이다', () => {
  const risk=[];
  for (const sites of [4,12]) {
    let lean=0,full=0,varT=0;
    for (let seed=1;seed<=256;seed++) {
      const q={sites,method:'pair',noise:1,model:'6'};
      const a=run(q,seed),b=run({...q,model:'10'},seed);
      assert.ok(a.m.train>=b.m.train);
      lean+=a.m.test**2;
      full+=b.m.test**2;
      varT+=(a.coef[0]-3)**2;
    }
    assert.ok(full>lean);
    assert.ok(Math.abs(varT*2*9*sites/256-1)<5*Math.sqrt(2/256));
    risk.push(lean);
  }
  assert.ok(risk[1]<risk[0]);
});

test('기본 벡터장과 잡음에서 측정 예산과 예측 오차를 함께 제한한다', async () => {
  await checkLab(lab,'m_overlay.js');
  assert.ok([{},...edges].every(q=>!pass(q)) && lab.presets.some(([,q])=>pass(q)));
  const solution={sites:8,model:'6',method:'pair'};
  assert.ok(pass(solution));
  for (const patch of [{sites:4},{sites:12},{model:'4'},{model:'10'},{method:'raw'},{noise:0}])
    assert.ok(!pass({...solution,...patch}));
});
