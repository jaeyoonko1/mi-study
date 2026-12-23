import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lecture } from '../../web/lectures.mjs';

const md = readFileSync('web/src/content/n_masktr.md', 'utf8').replaceAll('\r', '');
const lesson = md.slice(md.indexOf('## 현장 질문'));
const output = readFileSync('web/src/practice/n_masktr.txt', 'utf8').replaceAll('\r', '');

test('n_masktr 원문 주제, 계산 예시, 확인 문제와 기본 과제', () => {
  const topics = JSON.parse(md.split('```')[1].slice(4));
  assert.equal(lecture(lesson, topics).quiz.length, 3);
  assert.match(output, /^장치 (cpu|cuda) · 합성 데이터/);
  assert.match(output, /검증 과제 미달/);
  assert.doesNotMatch(output, /\b(?:nan|inf)\b/i);
});

test('한 정답을 두 번 고르는 경우를 제외하고 없음까지 여섯 배정을 비교한다', () => {
  const costs = [[1,2,8],[1,6,7],[9,8,0]];
  const totals = [];
  for (let i=0; i<3; i++) for (let j=0; j<3; j++) {
    if (i !== j) totals.push(costs[0][i]+costs[1][j]+costs[2][3-i-j]);
  }
  assert.equal(totals.length,6);
  assert.equal(Math.min(...totals),3);
  assert.ok(Math.min(...totals)>costs.reduce((s,row)=>s+Math.min(...row),0));
  const loss = (p,dice,empty) => -Math.log(p)+(empty ? 0 : 3*(1-dice));
  assert.equal(loss(1,0,true),0);
  assert.equal(loss(1,1,false),0);
  assert.ok(loss(.9,.7,false)<loss(.8,.6,false));
});

test('붙은 흠의 전체 Dice와 개체 IoU, 중복 예측과 절반 경계', () => {
  const iou = (area,hits) => hits/(area+9-hits);
  assert.equal(iou(18,9),.5);
  assert.equal(iou(11,8).toFixed(3),'0.667');
  for (let l=0; l<=9; l++) for (let r=0; r<=9; r++) {
    assert.ok(!(iou(l+r,l)>.5 && iou(l+r,r)>.5));
  }
  const masks = [...output.matchAll(/^Q\d 유형 (\d).*?면적 (\d+) px · 좌우 교집합 (\d+) (\d+) px (.+)$/gm)];
  assert.equal(masks.length,3);
  const accepted = masks.filter(m=>m[5]==='채택');
  const hits = pred => [3,4].filter(j=>pred.some(m=>+m[1]===2 && iou(+m[2],+m[j])>.5)).length;
  assert.equal(hits(accepted),2);
  assert.equal(hits([accepted[0],accepted[0]]),1);
  assert.equal(hits([]),0);
  assert.equal(masks[2][1],'0');
  assert.equal(masks[2][5],'제외');
});

test('검증 격자에서 F1과 과제를 다시 계산하고 시험 참검, 미검, 미출력 수를 보존한다', () => {
  const rows = [...output.matchAll(/^검증 ([\d.]+) ([\d.]+) · (\d+) (\d+) (\d+) (\d+)$/gm)]
    .map(m=>m.slice(1).map(Number));
  assert.equal(rows.length,9);
  const pass = ([,,,,fp,both]) => fp<=20 && both>=36;
  const f1 = ([,,tp,fn,fp]) => 2*tp/(2*tp+fn+fp);
  const [cut,score] = rows.toSorted((a,b)=>f1(b)-f1(a))[0];
  assert.ok(output.includes('마스크 '+cut+' 유형 '+score));
  for (const [m,s,tp,fn,fp,both] of rows) {
    assert.equal(tp+fn,150);
    assert.ok(2*both<=tp);
    if (m===.999 || s===.4) assert.equal(pass([m,s,tp,fn,fp,both]),false);
  }
  const solution = rows.find(([m,s])=>m===.5 && s===.8);
  assert.ok(pass(solution));
  assert.ok(lesson.includes(solution[5]+'쌍, 과검 '+solution[4]+'건'));
  const counts = [...output.matchAll(/^(의미|쿼리) (\d+) (\d+) (\d+) (\d+)$/gm)];
  assert.equal(counts.length,2);
  for (const [,name,tp,fn,fp,pairs] of counts) {
    assert.equal(+tp + +fn,250);
    assert.ok(lesson.includes('|'+[name,tp,fn,fp,pairs].join('|')+'쌍|'));
  }
  const [,none,total,unused] = output.match(/물체 없음 (\d+) \/ (\d+)개 · 미출력 (\d+)/);
  assert.ok(+none<=+unused);
  assert.equal(+total - unused,+counts[1][2] + +counts[1][4]);
  assert.ok(lesson.includes('미출력 '+unused+'개'));
});

test('CUDA 시드 100~111에서 검증 풀이와 붙은 쌍의 결과를 확인한다', () => {
  // 검증 과검, 검증 두 흠 검출, 시험 의미 분할과 쿼리의 두 흠 검출 순서.
  const runs = [[11,45,1,72],[20,42,0,77],[9,42,2,73],[15,45,0,72],[20,36,1,82],[12,42,1,68],[8,43,1,68],[13,47,0,76],[10,40,1,75],[20,41,1,70],[15,37,0,79],[9,39,0,74]];
  assert.ok(runs.every(([fp,both,semantic,query])=>fp<=20 && both>=36 && query>semantic));
  assert.match(lesson,/12회 모두 통과/);
});
