import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lecture } from '../../web/lectures.mjs';
import { register, compare, assign, greedy, overlap } from '../../web/src/labs/n_detr.js';
import { defaults, controls, checkLab } from '../../web/src/contract.js';

const read = path => readFileSync('web/src/'+path,'utf8').replaceAll('\r','');
const md = read('content/n_detr.md'), output = read('practice/n_detr.txt');
const lesson = md.slice(md.indexOf('## 현장 질문'));

test('원문 주제·계산 예시·확인 문제와 기본 실습 출력', () => {
  assert.equal(lecture(lesson,JSON.parse(md.split('```')[1].slice(4))).quiz.length,3);
  assert.match(output,/^장치 (cuda|cpu) · 합성 데이터/);
  assert.match(output,/검증 과제 .*미달/);
  assert.doesNotMatch(output,/\b(nan|inf)\b/i);
});

const lab=register(), run=q=>compare({...defaults(lab),...q});
const pass=q=>{ const r=run(q); return lab.goal.ok(r.m,r.p); };

test('GIoU는 같은 상자에서 1, 떨어진 상자에서 음수이고 대각선 겹침의 빈 면적을 뺀다',()=>{
  const a=[1,1,2,2];
  assert.deepEqual(overlap(a,a),{iou:1,giou:1});
  assert.deepEqual(overlap(a,[3,1,2,2]),{iou:0,giou:0});
  assert.deepEqual(overlap(a,[5,1,2,2]),{iou:0,giou:-1/3});
  assert.equal(overlap(a,[2,2,2,2]).giou,1/7-2/9);
  assert.equal((1/7-2/9).toFixed(4),'-0.0794');
  assert.match(lesson,/−0.0794/);
});

function permutations(a) {
  if(!a.length) return [[]];
  return a.flatMap((v,i)=>permutations(a.filter((_,j)=>i!==j)).map(p=>[v,...p]));
}
function exact(cost) {
  const n=cost.length, m=cost[0].length;
  const rows=permutations([...cost.keys()]), cols=permutations([...cost[0].keys()]);
  return Math.min(...rows.flatMap(a=>cols.map(b=>a.slice(0,Math.min(n,m))
    .map((i,k)=>[i,b[k]]).sort(([i],[j])=>i-j).reduce((s,[i,j])=>s+cost[i][j],0))));
}

test('직사각 비용 행렬의 모든 크기, 기본·프리셋·가중치 양끝의 최소 합을 순열 전수 비교한다',()=>{
  const weights=[{},...lab.presets.map(([,q])=>q)];
  for (const cls of [0,5]) for (const l1 of [0,8]) for (const giou of [0,4]) weights.push({cls,l1,giou});
  for(const w of weights) for(let queries=1;queries<=4;queries++) for(let objects=1;objects<=3;objects++) {
    const r=run({...w,queries,objects});
    const cost=r.cells.map(row=>row.map(({prob,l1,giou})=>r.p.cls*(1-prob)+r.p.l1*l1+r.p.giou*(1-giou)));
    assert.equal(r.optimal.sum,exact(cost));
    assert.equal(r.m.missing,Math.max(0,objects-queries));
    for(const {pairs} of [r.local,r.optimal]) for(const j of [0,1])
      assert.equal(new Set(pairs.map(pair=>pair[j])).size,Math.min(queries,objects));
  }
  assert.equal(assign([[1,2],[2,9]]).sum,4);
  assert.equal(greedy([[1,2],[2,9]]).sum,10);
  assert.deepEqual(assign([[1,1],[1,1],[1,1]]).pairs,[[0,0],[1,1]]);
});

test('분류와 위치를 절충하고 쿼리 수를 늘릴 때만 세 쌍이 양호하다',async()=>{
  await checkLab(lab,'n_detr.js');
  const edges=controls(lab).flatMap(c=>[c.min,c.max].map(v=>({[c.k]:v})));
  assert.ok([{},...edges].every(q=>!pass(q)));
  const [,q]=lab.presets.find(([,q])=>pass(q));
  const {optimal,local,m}=run(q);
  assert.deepEqual(optimal.pairs,[[0,1],[1,0],[3,2]]);
  assert.deepEqual([m.good,m.greedy],[3,2]);
  assert.equal(optimal.sum.toFixed(2),'3.30');
  assert.equal(local.sum.toFixed(2),'3.35');
  for(const patch of [{queries:3},{objects:2},{cls:0},{cls:5,l1:0,giou:0}]) assert.ok(!pass({...q,...patch}));
});

test('검증에서 같은 Capture를 맞추고 중복과 전체 과검을 따로 센다',()=>{
  const rows=[...output.matchAll(/(검증|시험) Capture (\d+)\/(\d+) \(([.\d]+)%\) · 중복 (\d+)건 · 과검 (\d+)건/g)];
  assert.equal(rows.length,4);
  for(const [line,name,tp,n,cap,dup,fp] of rows) {
    assert.ok(lesson.includes(line));
    assert.equal((100*tp/n).toFixed(1),cap);
    assert.ok(+dup<=+fp);
    if(name==='검증') assert.equal(+tp,312);
  }
  assert.ok(+rows[0][5]<=40 && +rows[0][6]<=60 && +rows[2][5]>40);
  assert.ok(+rows[1][5]<+rows[3][5]);
});
