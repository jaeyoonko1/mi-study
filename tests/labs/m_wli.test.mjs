import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, controls, defaults } from '../../web/src/contract.js';
import { register, scan, packet, decode } from '../../web/src/labs/m_wli.js';

const lab=register({}), run=(q,seed)=>scan({...defaults(lab),...q},seed);
const edges=controls(lab).flatMap(c=>(c.seg?.map(([v])=>v)??[c.min,c.max]).map(v=>({[c.k]:v})));
const cases=[{},...lab.presets.map(([,q])=>q),...edges];

test('실험 계약과 과제는 기본값과 단일 끝값을 거르고 풀이 프리셋을 받는다',async()=>{
  await checkLab(lab,'m_wli.js');
  const pass=q=>{const {m,p}=run(q);return lab.goal.ok(m,p);};
  assert.ok([{},...edges].every(q=>!pass(q)));
  assert.ok(lab.presets.some(([,q])=>pass(q)));
});

test('파수 가우스를 직접 적분해 네 위상과 포락선의 반값, 대역폭 반비례를 확인한다',()=>{
  for (const q of cases) {
    const {p,m}=run(q);
    if(!p.band) {
      assert.equal(lab.mets.find(([k])=>k==='width')[3](m.width),'무한');
      assert.ok(Math.abs(decode(packet(2000,p))[0]-p.visibility/100)<1e-14);
      continue;
    }
    const sd=p.band*1e-6/Math.sqrt(8*Math.log(2));
    assert.ok(Math.abs(m.width*p.band*1e-6-2*Math.log(2)/Math.PI)<1e-15);
    for(const delta of [0,p.step,m.width/2,3*p.step]) {
      const sum=[0,0,0,0];
      let weight=0;
      // ±10σ tails < 2e−23. 0.005σ spacing resolves even the fastest test fringe.
      for(let i=-2000;i<=2000;i++) {
        const t=i/200,w=Math.exp(-t*t/2);
        weight+=w;
        for(let j=0;j<4;j++) sum[j]+=w*Math.cos(4*Math.PI*delta*(1/600+t*sd)+j*Math.PI/2);
      }
      const frames=packet(p.height+delta,p);
      frames.forEach((v,j)=>assert.ok(Math.abs(v-(1+p.visibility/100*sum[j]/weight))<1e-12));
      if(delta===m.width/2) assert.ok(Math.abs(decode(frames)[0]-p.visibility/200)<1e-13);
    }
  }
});

test('전체 유효 간격과 여러 표면에서 최대 표본은 반 칸 이내, 위상으로 잔차 복원',()=>{
  for(const band of [200,320,400]) for(const height of [400,737,850,1500]) {
    for(let step=20;step<=200;step+=10) {
      const {m,limit}=run({step,band,height});
      assert.equal(m.status,step>=limit?1:0);
      if(!m.status) {
        assert.ok(Math.abs(m.coarse-height)<=step/2);
        assert.ok(m.error<1e-12);
      } else assert.equal(lab.mets.find(([k])=>k==='height')[3](m.height),'결측');
    }
  }
});

test('중심 주기 300 nm의 표본 한계와 차수 도약, 미약·단색 결측',()=>{
  for(const step of [150,160,200]) assert.equal(run({band:300,step}).m.status,1);
  for(const order of [-1,1]) {
    const {p,m}=run({order,step:100,band:340});
    assert.equal(m.height-p.height,order*300);
  }
  for(const band of [0,20]) assert.equal(run({step:60,band}).m.status,2);
  assert.equal(run({step:60,band:340,visibility:5}).m.status,3);
});
