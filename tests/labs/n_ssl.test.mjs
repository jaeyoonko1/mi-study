import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lecture } from '../../web/lectures.mjs';

const md = readFileSync('web/src/content/n_ssl.md', 'utf8').replaceAll('\r', '');
const lesson = md.slice(md.indexOf('## 현장 질문'));
const output = readFileSync('web/src/practice/n_ssl.txt', 'utf8').replaceAll('\r', '');

test('n_ssl 원문 주제, 계산 예시, 확인 문제와 기본 과제', () => {
  const topics = JSON.parse(md.split('```')[1].slice(4));
  assert.equal(lecture(lesson, topics).quiz.length, 3);
  assert.match(output, /^장치 (cpu|cuda) · 합성 데이터/);
  assert.match(output, /검증 과제 미달/);
  assert.doesNotMatch(output, /\b(?:nan|inf)\b/i);
});

test('방향이 같은 벡터와 반대 벡터, 누수 후보 제외 후의 두 분모', () => {
  const cosine = (a,b) => (a[0]*b[0]+a[1]*b[1])/(Math.hypot(...a)*Math.hypot(...b));
  assert.equal(cosine([3,4],[0,2]),.8);
  assert.equal(cosine([3,4],[6,8]),1);
  assert.equal(cosine([3,4],[-3,-4]),-1);
  const bank = [[7,1,[3,4]], [9,0,[0,2]], [10,1,[4,3]], [12,1,[-3,-4]]];
  const allowed = bank.filter(([id])=>id!==7)
    .toSorted((a,b)=>cosine([3,4],b[2])-cosine([3,4],a[2]));
  assert.equal(allowed[0][0],10);
  const hits = allowed.slice(0,1).filter(([,label])=>label===1).length;
  assert.equal(hits/allowed.filter(([,label])=>label===1).length,.5);
  assert.equal(hits/1,1);
  assert.equal((100*8/(13-1)).toFixed(1),'66.7');
  assert.equal(8/10,.8);
});

test('InfoNCE 동점의 해석해, 온도 방향과 완전 붕괴', () => {
  const loss = (a,b,t) => Math.log1p(Math.exp((b-a)/t));
  assert.equal(loss(1,1,.15),Math.log(2));
  assert.ok(loss(1,0,.1)<loss(1,0,.5));
  assert.ok(loss(0,1,.1)>loss(0,1,.5));
  for (const xs of [[1,1,1,1],[-1,1,-1,1],[1,1,1,-1]]) {
    const mean = xs.reduce((a,b)=>a+b)/xs.length;
    const variance = xs.reduce((s,x)=>s+(x-mean)**2,0)/xs.length;
    assert.equal(variance,1-mean**2);
    assert.equal(variance===0,xs.every(v=>v===xs[0]));
  }
});

test('모든 표시값에서 같은 정답 장수를 복원하고 강의의 검증 풀이와 독립 시험을 확인한다', () => {
  const rows = [...output.matchAll(/^(검증|시험) (\S+) @(\d+) · ([\d.]+)% ([\d.]+)% ([\d.]+)$/gm)];
  assert.equal(rows.length,20);
  for (const [,stage,name,k,r,p,spread] of rows) {
    const n = stage==='검증' ? 120 : 160;
    // 두 비율 모두 소수 첫째 자리 %로 반올림된 같은 정수 건수를 가져야 한다.
    const lower = Math.max((r-.05)*12,(p-.05)*k)*n/100;
    const upper = Math.min((+r+.05)*12,(+p+.05)*k)*n/100;
    assert.ok(Math.ceil(lower-1e-10)<=Math.floor(upper+1e-10));
    assert.ok(+spread>=0 && +spread<=1);
    if (stage==='시험') {
      assert.equal(k,'4');
      assert.ok(lesson.includes('|'+name+'|'+r+'%|'+p+'%|'+spread+'|'));
    } else if (['보존','회전'].includes(name)) {
      assert.equal(r>=45 && p>=60 && spread>=.1, name==='보존' && k==='10');
      if (k==='10') assert.ok(lesson.includes(r+'%와 '+p+'%'));
    }
  }
  assert.match(output,/첫 질의 유형 1 · 이웃 유형 0 0 0 1/);
});

test('CUDA 시드 100~111에서 방향 보존 풀이와 회전의 시험 정밀도 차이를 확인한다', () => {
  // 검증 보존 @10의 재현율, 정밀도, 분산합과 시험 @4 보존, 회전 정밀도.
  const runs = [[61.3,73.5,0.942,85,54.8],[59.9,71.8,0.92,89.7,56.7],[70.1,84.2,0.942,92.8,53.4],[62.6,75.2,0.966,89.1,46.9],[61.8,74.2,0.962,89.2,56.9],[63.2,75.8,0.981,88.6,52],[62.6,75.1,0.956,86.2,50],[69,82.8,0.919,91.9,55.8],[66,79.3,0.979,90.2,53.8],[69.5,83.4,0.959,93.9,50.9],[53.9,64.7,0.957,78.8,50.2],[66.5,79.8,0.937,90,49.4]];
  assert.ok(runs.every(([r,p,spread,kept,rotated])=>r>=45 && p>=60 && spread>=.1 && kept>rotated));
  assert.match(lesson,/12회 모두 통과/);
});

test('출력 이웃은 질의와 다른 웨이퍼이고 코사인 내림차순이다', () => {
  const query = Number(output.match(/질의 웨이퍼 (\d+)/)[1]);
  const top = [...output.matchAll(/^  (\d+) · (-?[\d.]+)$/gm)].map(m=>m.slice(1).map(Number));
  assert.equal(new Set(top.map(([id])=>id)).size,4);
  assert.ok(top.every(([id,sim],i)=>id!==query && sim>=-1 && sim<=1 && (!i || sim<=top[i-1][1])));
  assert.ok(lesson.includes('질의 웨이퍼 '+query));
  assert.ok(lesson.includes('웨이퍼 '+top[0][0]+'은 코사인이 '+top[0][1]));
});
