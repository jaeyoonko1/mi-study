import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lecture } from '../../web/lectures.mjs';

const md = readFileSync('web/src/content/n_cnn.md', 'utf8').replaceAll('\r', '');
const output = readFileSync('web/src/practice/n_cnn.txt', 'utf8').replaceAll('\r', '');
const lesson = md.slice(md.indexOf('## 현장 질문'));
const topics = JSON.parse(md.split('```')[1].slice(4));

test('원문 주제와 계산 블록, 시드가 있는 실제 기대 출력', () => {
  assert.equal(lecture(lesson, topics).quiz.length, 3);
  assert.match(output, /^장치 (cuda|cpu) · 합성 데이터/);
  assert.match(output, /검증 과제 .*미달/);
  assert.doesNotMatch(output, /\b(?:nan|inf)\b/i);
});

test('출력 폭, 풀링 뒤 간격, 수용영역과 학습 파라미터', () => {
  let width = 12, jump = 1, field = 1;
  const layers = [[3,1,1], [2,2,0], [3,1,1]];
  const shapes = layers.map(([k,s,p]) => {
    width = Math.floor((width + 2*p - k)/s) + 1;
    field += (k-1)*jump;
    jump *= s;
    return [width,field,jump];
  });
  assert.deepEqual(shapes, [[12,3,1],[6,4,2],[6,8,2]]);
  const params = (cin,cout,k) => (k*k*cin+1)*cout;
  assert.equal(params(1,6,3)+params(6,8,3)+params(8,1,1), 509);
  assert.match(lesson, /509개/);
});

const seeds = Array.from({length:12}, (_,i)=>100+i);
const runs = output.split('\n').filter(row=>/^\d+ · /.test(row)).map(row=>{
  const [seed, data] = row.split(' · ');
  return {seed:Number(seed), counts:data.split(' | ').map(col=>col.split(' ').map(Number))};
});
const sum = values => values.reduce((s,v)=>s+v,0);
// Python의 한 자리 % 표시와 같은 짝수 반올림. 65/80 = 81.25% 같은 경계도 검산한다.
const percent = new Intl.NumberFormat('en-US', {
  style:'percent', minimumFractionDigits:1, maximumFractionDigits:1, roundingMode:'halfEven'
});
function summary(values,n) {
  const [mean,lo,hi] = [sum(values)/(values.length*n), Math.min(...values)/n, Math.max(...values)/n]
    .map(v=>percent.format(v));
  return mean+' ['+lo+'~'+hi+']';
}

test('12개 시드의 원시 건수로 검증 과제, 시험 표와 합산 혼동 행렬을 복원한다', () => {
  assert.deepEqual(runs.map(r=>r.seed),seeds);
  assert.match(output,/검증 과제 처음 미달/);
  const matrices = [...output.matchAll(/혼동 행렬 \((\d+), (\d+), (\d+), (\d+)\)/g)];
  assert.equal(matrices.length,3);
  for (const [i,name] of ['처음','고정','미세조정'].entries()) {
    const [val,fp,tp] = [0,1,2].map(k=>runs.map(r=>r.counts[i][k]));
    const total = seeds.length*120;
    assert.deepEqual(matrices[i].slice(1).map(Number), [total-sum(fp),sum(fp),total-sum(tp),sum(tp)]);
    const validation = summary(val,80), cap = summary(tp,120), fpr = summary(fp,120);
    assert.ok(output.includes(name+' 검증 과검률 '+validation+'\n시험 Capture '+cap+' 과검률 '+fpr));
    assert.ok(lesson.includes(('|'+name+'|'+cap+'|'+fpr+'|').replaceAll('%','')));
    assert.ok(lesson.includes(name+' '+validation.split(' ')[0]));
    assert.equal(sum(val)<=48*seeds.length, name!=='처음');
  }
});

test('같은 시드끼리 뺀 과검률 차이와 승리·동점 수를 반올림 전 건수에서 구한다', () => {
  for (const [i,name] of [[1,'고정'],[2,'미세조정']]) {
    const d = runs.map(r=>r.counts[0][1]-r.counts[i][1]);
    const [mean,lo,hi] = [sum(d)/d.length,Math.min(...d),Math.max(...d)]
      .map(v=>(v>=0?'+':'')+(100*v/120).toFixed(1));
    const wins = d.filter(v=>v>0).length, ties = d.filter(v=>v===0).length;
    assert.ok(output.includes('처음−'+name+' '+mean+'%p ['+lo+'~'+hi+']%p · '+
      name+' 승리 '+wins+'/12 · 동점 '+ties));
    assert.ok(lesson.includes('|처음−'+name+'|'+mean+' ['+lo+'~'+hi+']|'+wins+'/12|'));
    assert.ok(Math.min(...d)<0 && Math.max(...d)>0);
    if (name==='고정') assert.ok(wins<d.length/2);
  }
});

test('이전 세 시드의 별도 재현값은 12개 시드 통계에 합치지 않는다', () => {
  const old = output.split('이전 시드 7 23 41 · 별도 재현 · 시험 과검률\n')[1];
  assert.ok(old);
  for (const name of ['처음','고정']) {
    const mean = old.split(name+' ')[1].split(' ')[0];
    assert.ok(lesson.includes(name+' '+mean));
  }
  assert.match(lesson,/고정 방식의 이점은 확인되지 않았습니다/);
});

test('검증 목표를 높이면 허용 미검은 줄고 동점은 모두 포함한다', () => {
  const scores = Array.from({length:80}, (_,i)=>Math.floor((79-i)/3));
  const cut = goal => scores[Math.ceil(goal*scores.length)-1];
  assert.equal(cut(1), 0);
  assert.ok(cut(0.9) > cut(1));
  // 73번째 점수 2와 동점인 72~74번째를 모두 받고 점수 0과 1인 여섯 장을 제외한다.
  assert.equal(cut(0.91), 2);
  assert.equal(scores.filter(s=>s>=cut(0.91)).length, 80-2*3);
  assert.ok([0,1,2].filter(s=>s>=cut(1)).length > [0,1,2].filter(s=>s>=cut(0.9)).length);
});
