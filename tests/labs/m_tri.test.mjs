import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, controls, defaults } from '../../web/src/contract.js';
import { register, triangulate } from '../../web/src/labs/m_tri.js';

const lab=register({}), run=(q,seed)=>triangulate({...defaults(lab),...q},seed);
const edges=controls(lab).flatMap(c=>(c.seg?.map(([v])=>v)??[c.min,c.max]).map(v=>({[c.k]:v})));
const cases=[{},...lab.presets.map(([,q])=>q),...edges];

test('실험 계약과 과제는 기본값과 단일 끝값을 거르고 풀이 프리셋을 받는다',async()=>{
  await checkLab(lab,'m_tri.js');
  const pass=q=>{const {m,p}=run(q);return lab.goal.ok(m,p);};
  assert.ok([{},...edges].every(q=>!pass(q)));
  assert.ok(lab.presets.some(([,q])=>pass(q)));
});

test('투사축과 수직 관측 광선의 교차를 직접 풀어 높이와 그림자를 확인한다',()=>{
  for(const q of [...cases,{angle:70,mag:8,height:100}]) {
    const {p,m}=run(q);
    const theta=p.angle*Math.PI/180;
    // Unit ray (sin θ, −cos θ) reaches x=0 on the reference plane.
    const z=x=>-x/Math.sin(theta)*Math.cos(theta);
    const h=z(-m.shift*5/p.mag);
    assert.ok(Math.abs(h-p.height)<1e-12);
    const shifted=z(-(m.shift+p.precision)*5/p.mag);
    assert.ok(Math.abs(shifted-h-m.resolution)<1e-12);
    assert.ok(Math.abs(p.height+z(m.shadow))<1e-12);
    assert.equal(m.margin>=0,p.gap>=m.shadow);
    assert.ok(Math.abs(m.field*p.mag-640)<1e-12);
  }
});

test('각도가 커지면 가림이 길고 높이 산포는 작다. 배율은 시야와 산포를 함께 줄인다',()=>{
  let a=run({angle:15}).m;
  for(let angle=16;angle<=70;angle++) {
    const b=run({angle}).m;
    assert.ok(b.shadow>a.shadow && b.resolution<a.resolution && b.shift>a.shift);
    a=b;
  }
  const b=run({mag:2}).m,c=run({mag:4}).m;
  assert.equal(b.field,2*c.field);
  assert.equal(b.resolution,2*c.resolution);
  assert.equal(b.shadow,c.shadow);
  assert.ok(run({angle:65}).m.margin<0);
  assert.equal(run({height:0}).m.shift,0);
});
