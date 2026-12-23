import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lecture } from '../../web/lectures.mjs';

const read = path => readFileSync('web/src/'+path,'utf8').replaceAll('\r','');
const md = read('content/n_instseg.md'), output = read('practice/n_instseg.txt');
const lesson = md.slice(md.indexOf('## 현장 질문'));

test('원문 주제·계산 예시·확인 문제와 기본 실습 출력', () => {
  assert.equal(lecture(lesson,JSON.parse(md.split('```')[1].slice(4))).quiz.length,3);
  assert.match(output,/^장치 (cuda|cpu) · 합성 데이터/);
  assert.match(output,/검증 과제 .*미달/);
  assert.doesNotMatch(output,/\b(nan|inf)\b/i);
});

test('붙은 두 입자는 전경 합집합이 맞아도 한 번만 매칭한다. 등호와 빈 예측을 구별한다',()=>{
  const a=new Set([0,1,2,3]), b=new Set([4,5,6,7]);
  const iou=(s,t)=>s.intersection(t).size/s.union(t).size;
  const merged=a.union(b);
  assert.equal(iou(merged,a),.5);
  assert.equal(iou(merged,b),.5);
  assert.equal(iou(merged,a.union(b)),1);
  assert.equal(iou(new Set(),a),0);
  assert.equal(iou(a,b),0);
  assert.equal(2*1/(1+2),2/3);
  assert.match(lesson,/66.67%/);
  assert.equal((Math.abs(1-2)+Math.abs(3-2))/2,1);
});

test('장수와 원시 개수에서 정밀도·재현율·MAE와 검증 최적 문턱을 복원한다',()=>{
  const rows=[...output.matchAll(/(검증|시험) (연결|중심 [\d.]+) · 일치 (\d+) \/ 예측 (\d+) \/ 정답 (\d+)개 · 절대오차 합 (\d+)개\n  정밀도 ([\d.]+)% · 재현율 ([\d.]+)% · MAE ([\d.]+)개\/장 · 접촉 중 한 덩어리 (\d+)\/(\d+)장/g)];
  assert.equal(rows.length,7);
  const val=[];
  for(const [,phase,name,tp,count,total,error,p,r,mae,merged,pairs] of rows) {
    const n=phase==='검증'?150:240;
    assert.equal(+pairs,n*2/3);
    assert.equal(+total,n+Number(pairs));
    assert.equal((100*tp/count).toFixed(1),p);
    assert.equal((100*tp/total).toFixed(1),r);
    assert.equal((error/n).toFixed(3),mae);
    assert.ok(+error>=Math.abs(count-total) && +merged<=+error);
    if(phase==='시험') assert.ok(lesson.includes('|'+[name,p+'%',r+'%',mae,merged+'/'+pairs].join('|')+'|'));
    else if(name!=='연결') val.push({name,f:2*tp/(+count + +total),error:+error});
  }
  const best=val.sort((a,b)=>b.f-a.f || a.error-b.error || b.name.localeCompare(a.name))[0];
  assert.equal(best.name,rows.at(-1)[2]);
  assert.ok(output.includes('검증 선택 문턱 '+best.name.split(' ')[1]));
  assert.ok(+rows[5][10]>+rows[6][10] && +rows[5][6]>+rows[6][6]);
});
