import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, controls, defaults } from '../../web/src/contract.js';
import { register, starts, peak, tile } from '../../web/src/labs/n_tile.js';

const lab = register({});
const run = patch => tile({ ...defaults(lab), ...patch });
const edges = controls(lab).flatMap(c => (c.seg?.map(([v])=>v) ?? [c.min,c.max]).map(v=>({[c.k]:v})));

test('강의의 4096 px 예시에서 위상과 해상도에 따른 CNR 및 네 타일 병합을 구별한다', () => {
  const aligned=run({size:8,offset:0}), split=run({size:8,offset:-4});
  assert.equal(aligned.m.delta,24);
  assert.equal(split.m.delta,6);
  const low=run({overlap:64,offset:-10}), high=run({...low.p,scale:'2'});
  // 같은 평균 격자 위상이라도 510 px부터는 첫 타일에서 잘린다.
  assert.equal(run({...high.p,offset:-2}).local,1);
  assert.deepEqual([low.full,low.local,low.m.cnr],[4,0,3]);
  assert.deepEqual([high.full,high.local,high.m.cnr],[4,4,12]);
  assert.deepEqual([high.m.tiles,high.m.work,high.m.hits],[81,5.308416,1]);
  // 한 축에 타일마다 509곳씩 검출한다. 병합하면 고유 시작점은 4093곳이다.
  assert.equal(high.m.copies,(9*509)**2/4093**2);
});

test('한 변의 타일 수, 당긴 끝점과 중복 없는 시작 좌표', () => {
  assert.equal(starts(4096,512,64).length**2,81);
  assert.deepEqual(starts(1024,384,64),[0,320,640]);
  assert.deepEqual(starts(1024,384,32),[0,352,640]);
  for (const side of [1024,4096,8192]) for (const width of [256,512,768])
    for (const overlap of [0,8,64,128]) {
      const s = starts(side,width,overlap);
      assert.equal(s.length,1+Math.ceil((side-width)/(width-overlap)));
      assert.equal(s.at(-1),side-width);
      assert.ok(s.every((x,i)=>i ? x>s[i-1] && x-s[i-1]<=width-overlap : x===0));
    }
});

test('충분한 겹침은 모든 정수 위치를 덮는다. 부족한 경우 당긴 경계까지 전수 검산한다', () => {
  for (const overlap of [0,3,4,5,8,12]) for (const size of [1,4,8,12]) {
    const side=71, width=24, s=starts(side,width,overlap);
    let cut=0, copies=0;
    for (let y=0;y<=side-size;y++) for (let x=0;x<=side-size;x++) {
      let count=0;
      for (const i of s) for (const j of s)
        if (i<=x && x+size<=i+width && j<=y && y+size<=j+width) count++;
      if (overlap>=size) assert.ok(count>0);
      if (!count) cut++;
      copies+=count;
    }
    const n=side-size+1;
    const gap=s.slice(1).reduce((a,x,i)=>a+Math.max(0,x-s[i]-width+size-1),0);
    assert.equal(cut,n*n-(n-gap)**2);
    const m=run({side,width,overlap,size,scale:'1'}).m;
    assert.equal(m.cut,cut/n**2);
    assert.equal(m.hits,1-m.cut);
    assert.equal(m.copies,copies/n**2);
  }
});

test('기본·프리셋·조절 끝에서 면적 평균과 독립 잡음 분산을 픽셀 합으로 복원한다', () => {
  for (const patch of [{},...lab.presets.map(x=>x[1]),...edges]) {
    const {p,m,x}=run(patch), f=+p.scale;
    let variance=0;
    for(let i=0;i<f*f;i++) variance+=(4/(f*f))**2;
    assert.equal(m.sd,Math.sqrt(variance));
    for(let a=0;a<f;a++) for(let b=0;b<f;b++) {
      const bins=new Map();
      for(let i=a;i<a+p.size;i++) for(let j=b;j<b+p.size;j++) {
        const key=Math.floor(i/f)+','+Math.floor(j/f);
        bins.set(key,(bins.get(key)??0)+24);
      }
      const delta=Math.max(...bins.values())/f**2;
      assert.equal(delta,24*peak(a,p.size,f)*peak(b,p.size,f)/f**2);
      if(a===x%f && b===x%f) assert.equal(m.cnr,delta/Math.sqrt(variance));
    }
  }
  assert.equal(run({offset:0}).m.delta,6);
  assert.equal(run({offset:-2}).m.delta,1.5);
  assert.ok(run({scale:'2'}).m.cnr>run({scale:'1'}).m.cnr);
  assert.ok(run({scale:'8'}).m.cnr<run({scale:'1'}).m.cnr);
});

test('위상과 잘림을 함께 세고 같은 좌표의 중복만 제거한다', async () => {
  await checkLab(lab,'n_tile.js');
  for (const scale of ['1','2','4','8']) for(const overlap of [0,8,16]) {
    const r=run({side:104,width:40,size:4,scale,overlap});
    let hits=0,copies=0;
    for(let x=0;x<=100;x++) for(let y=0;y<=100;y++) {
      if(6*peak(x,4,+scale)*peak(y,4,+scale)/+scale<5) continue;
      const count=z=>r.origins.filter(a=>a<=z && z+4<=a+40).length;
      const k=count(x)*count(y);
      hits+=+(k>0);
      copies+=k;
    }
    assert.equal(r.m.hits,hits/101**2);
    assert.equal(r.m.copies,copies/101**2);
  }
  const pass=q=>{const r=run(q);return lab.goal.ok(r.m,r.p);};
  assert.ok([{},...edges].every(q=>!pass(q)) && lab.presets.some(([,q])=>pass(q)));
  assert.ok(!pass({scale:'1',overlap:8}) && !pass({scale:'2',overlap:128}));
});
