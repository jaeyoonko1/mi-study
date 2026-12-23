import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, defaults } from '../../web/src/contract.js';
import { register, morph, components, merge, blobs } from '../../web/src/labs/i_blob.js';

const lab = register({}), run = q => blobs({ ...defaults(lab), ...q });

test('3 × 3 이진 영상 512종의 열림·닫힘은 멱등이고 열림 ⊆ 원본 ⊆ 닫힘이다', () => {
  for (let bits = 0; bits < 512; bits++) for (const shape of ['square','vertical','horizontal']) {
    const raw = Uint8Array.from({length:9},(_,i)=>(bits>>i)&1);
    const open = morph(raw,3,'open',3,shape), close = morph(raw,3,'close',3,shape);
    assert.ok(raw.every((v,i)=>open[i]<=v && v<=close[i]));
    assert.deepEqual(morph(open,3,'open',3,shape),open);
    assert.deepEqual(morph(close,3,'close',3,shape),close);
  }
  const line = Uint8Array.from({length:81},(_,i)=>+(i>=36 && i<45));
  assert.deepEqual(morph(line,9,'open',7,'horizontal'),line);
  assert.ok(morph(line,9,'open',7,'vertical').every(v=>!v));
});

test('대각선 두 픽셀의 연결성과 행 경계, 병합 거리의 등호', () => {
  const pair = [1,0,0,1];
  assert.deepEqual(components(pair,2,4),[[0],[3]]);
  assert.deepEqual(components(pair,2,8),[[0,3]]);
  assert.equal(components([0,0,1,1,0,0],3,8).length,2);
  assert.equal(merge([[0],[3]],2,1).length,2);
  assert.equal(merge([[0],[3]],2,Math.SQRT2).length,1);
});

test('단일 연결의 전이성과 최단 픽셀 거리 그래프의 전수 도달성', () => {
  const parts = [[0,1],[4],[7],[10,11],[19],[55,56]];
  assert.deepEqual(merge(parts,20,3)[0],[0,1,4,7,10,11]);
  for (let d = 0; d <= 10; d++) {
    const linked = parts.map(a=>parts.map(b=>a.some(i=>b.some(j=>
      Math.hypot(i%20-j%20,Math.floor(i/20)-Math.floor(j/20))<=d))));
    for (let k=0;k<parts.length;k++) for (let i=0;i<parts.length;i++) for (let j=0;j<parts.length;j++) {
      linked[i][j] ||= linked[i][k] && linked[k][j];
    }
    const groups = merge(parts,20,d);
    assert.equal(groups.flat().length,parts.flat().length);
    parts.forEach(([a],i)=>parts.forEach(([b],j)=>
      assert.equal(groups.some(g=>g.includes(a) && g.includes(b)),linked[i][j])));
  }
});

test('거리 3 px는 긁힘을 복원하고 4 px는 이웃 입자도 합친다. 개수만 맞으면 실패한다', async () => {
  await checkLab(lab,'i_blob.js');
  const q = {op:'none',area:3,distance:3};
  const r = run(q);
  assert.deepEqual(r.counts.slice(2,5),[[2,7],[3,5],[4,4]]);
  assert.equal(r.m.correct,5);
  assert.equal(run({...q,area:5}).m.correct,4);
  assert.equal(run({...q,distance:4}).m.correct,3);
  assert.equal(run({...q,area:1}).m.kept,9);
  assert.ok(run({op:'close',shape:'horizontal'}).mask.reduce((a,b)=>a+b)>r.raw.reduce((a,b)=>a+b));
  const pass = q => { const r=run(q); return lab.goal.ok(r.m,r.p); };
  assert.ok(!pass({}) && lab.presets.some(([,q])=>pass(q)));
  assert.ok(!lab.goal.ok({correct:3,kept:5}));
});
