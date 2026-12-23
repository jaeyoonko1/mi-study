import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, controls, defaults } from '../../web/src/contract.js';
import { register, deform, projectGrid } from '../../web/src/labs/a_deform.js';

const lab = register({});
const run = (q, seed) => deform({ ...defaults(lab), ...q }, seed);
const edges = controls(lab).flatMap(c => (c.seg?.map(([v]) => v) ?? [c.min, c.max]).map(v => ({ [c.k]: v })));
const cases = [{}, ...lab.presets.map(([, q]) => q), ...edges];
const pass = q => { const { m, p } = run(q); return lab.goal.ok(m, p); };

test('영변위, 순수 이동과 이중선형 변위장은 무잡음에서 복원된다', () => {
  for (const step of [1,2,4,6,12]) for (const shift of [0,1.25,-2]) {
    const a = Array.from({length:625},(_,i)=>shift + (i%25)*Math.floor(i/25)/512);
    assert.ok(projectGrid(a,step,0).every((v,i)=>Math.abs(v-a[i])<1e-13));
    const r = run({ step:String(step), bend:0, shift, contrast:0, noise:0 });
    assert.ok(r.u.every(v=>Math.abs(v-shift)<1e-13) && r.v.every(v=>Math.abs(v)<1e-13));
    assert.ok(r.m.clean<1e-12 && r.m.signal===0);
  }
});

test('기본값·프리셋·양끝에서 모든 기저에 대한 정규방정식을 직접 합산한다', () => {
  for (const q of cases) {
    const { p,u,v,x,y } = run(q), h = +p.step;
    for (const [field,data] of [[u,x],[v,y]]) {
      const mean = data.reduce((a,b)=>a+b)/625;
      for (let j=0;j<=24;j+=h) for (let i=0;i<=24;i+=h) {
        let dot=0;
        for (let b=0;b<25;b++) for (let a=0;a<25;a++) {
          const k=25*b+a, w=Math.max(0,1-Math.abs(a-i)/h)*Math.max(0,1-Math.abs(b-j)/h);
          dot += w*(field[k]-data[k]+p.lambda*(field[k]-mean));
        }
        assert.ok(Math.abs(dot)<1e-10);
      }
    }
  }
});

test('부드러운 왜곡과 강한 정규화의 강체 극한', () => {
  const q={bend:1,contrast:0,noise:0,lambda:0};
  const r=run({...q,step:'2'});
  assert.ok(r.m.clean < .1 && r.m.clean < run({...q,step:'12'}).m.clean);
  const rigid=run({lambda:1e12});
  for (const [field,data] of [[rigid.u,rigid.x],[rigid.v,rigid.y]]) {
    const mean=data.reduce((a,b)=>a+b)/625;
    assert.ok(field.every(v=>Math.abs(v-mean)<1e-11));
  }
});

test('24개 시드의 중첩 격자에서 결함이 지워지고 규제가 지나치면 정상부가 어긋난다', () => {
  for (let seed=1;seed<=24;seed++) {
    const list=['12','6','2','1'].map(step=>run({step,lambda:0},seed));
    assert.ok(list.every((r,i)=>!i || r.m.signal<list[i-1].m.signal));
    assert.ok(list.at(-1).m.signal<1e-12);
    const r=run({step:'4',lambda:.1},seed), stiff=run({step:'4',lambda:10},seed);
    assert.ok(stiff.m.clean>r.m.clean && stiff.m.signal>r.m.signal);
  }
});

test('과제는 같은 결함과 왜곡에서 정상 잔차와 결함 신호를 모두 요구한다', async () => {
  await checkLab(lab,'a_deform.js');
  assert.ok([{},...edges].every(q=>!pass(q)) && lab.presets.some(([,q])=>pass(q)));
  const q=lab.presets.find(([,q])=>pass(q))[1];
  for (const patch of [{contrast:0},{noise:0},{step:'1'},{step:'12'},{lambda:0},{lambda:10}])
    assert.ok(!pass({...q,...patch}));
});
