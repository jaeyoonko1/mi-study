import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, controls, defaults } from '../../web/src/contract.js';
import { register, height, plane, residuals } from '../../web/src/labs/m_height.js';

const lab = register({});
const run = (q, seed) => height({ ...defaults(lab), ...q }, seed);
const edges = controls(lab).flatMap(c => (c.seg?.map(([v]) => v) ?? [c.min, c.max]).map(v => ({ [c.k]: v })));
const cases = [{}, ...lab.presets.map(([, q]) => q), ...edges];
const pass = q => { const { m, p } = run(q); return lab.goal.ok(m, p); };

const methods=['ls','three','seat'];
const labLimit=4;
test('순수 기울기는 세 방식에서 모두 사라진다', () => {
  for (const method of methods) {
    const {m}=run({method,bow:0,burr:0,dish:0,trim:6,thickness:0});
    for (const v of [m.gap,m.dishing,m.span,m.bow,m.warp,m.ttv]) assert.ok(Math.abs(v)<1e-12);
  }
});

test('안착면은 모든 점 위에서 세 비공선 점에 닿고 하중을 지지한다', () => {
  for (const q of cases) for (const rows of run(q).clouds) {
    const fit=plane(rows,'seat'), e=residuals(rows,fit);
    assert.ok(Math.max(...e)<1e-11);
    const contacts=rows.filter((_,j)=>Math.abs(e[j])<1e-11);
    assert.ok(contacts.length>=3);
    // 접촉점의 볼록껍질에 하중점이 있으면 임의의 방향으로 모두 한쪽에 있지 않다.
    for (const [a,b] of contacts) {
      const cross=contacts.map(([x,y])=>(a-.13)*(y-.07)-(b-.07)*(x-.13));
      assert.ok(Math.min(...cross)<0 && Math.max(...cross)>0);
    }
  }
  assert.throws(()=>plane([[0,0,1],[1,1,2],[2,2,3]],'seat'),RangeError);
});

test('포물면의 부호 있는 bow와 양의 warp, 두께 범위는 독립이다', () => {
  for (const bow of [-8,0,4,12]) for (const thickness of [0,2,5]) {
    const {m}=run({bow,thickness});
    assert.equal(m.bow,bow);
    assert.equal(m.warp,Math.abs(bow));
    assert.equal(m.ttv,thickness);
  }
});

test('가장자리 이상점 9 µm의 영향은 접점과 기존 휨에 따라 다르다', () => {
  const rows=run({bow:0,burr:9,trim:6}).clouds[0];
  const [a,b,c]=methods.map(method=>residuals(rows,plane(rows,method)));
  assert.ok(Math.abs(a[8]+1)<1e-12 && Math.abs(a[0]-5)<1e-12);
  assert.equal(b[8],-4.5);
  assert.ok(Math.min(...c)<Math.min(...a) && Math.max(...c)===0);
  // 평판에서는 지정한 세 점이 그대로 지지점이다. 중앙이 솟으면 접점이 바뀐다.
  assert.deepEqual(b,c);
  assert.deepEqual(run({burr:0}).all.map(r=>r.gap),[4,4,8]);
  assert.deepEqual(run({burr:9}).all.map(r=>r.gap),[7,9.5,8]);
});

test('기본값·프리셋·끝값에서 직접 합과 중앙 단차, 동일 자료의 판정 차이',async()=>{
  await checkLab(lab,'m_height.js');
  for(const q of cases) {
    const {clouds,p,m}=run(q);
    for(const rows of clouds) {
      const e=residuals(rows,plane(rows,'ls'));
      for(const k of [0,1,2]) assert.ok(Math.abs(e.reduce((s,v,i)=>s+v*(k===2?1:rows[i][k]),0))<1e-11);
    }
    assert.equal(m.center,56-p.trim);
    assert.ok(Math.abs(run({...q,bow:0}).m.dishing-p.dish)<1e-12);
  }
  assert.ok([{},...edges].every(q=>!pass(q)) && lab.presets.some(([,q])=>pass(q)));
  const gaps=methods.map(method=>run({method}).m.gap);
  assert.deepEqual(gaps,[4,4.5,8]);
  assert.ok(Math.min(...gaps)<=labLimit && Math.max(...gaps)>labLimit);
  assert.ok(pass({method:'seat',trim:6}));
  const over=run({method:'seat',trim:8});
  assert.ok(over.m.gap<labLimit && over.m.center<50 && !pass(over.p));
});
