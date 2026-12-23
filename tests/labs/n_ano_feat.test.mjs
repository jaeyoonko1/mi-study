import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lecture } from '../../web/lectures.mjs';

const md = readFileSync('web/src/content/n_ano_feat.md', 'utf8').replaceAll('\r', '');
const output = readFileSync('web/src/practice/n_ano_feat.txt', 'utf8').replaceAll('\r', '');
const lesson = md.slice(md.indexOf('## 현장 질문'));
const topics = JSON.parse(md.split('```')[1].slice(4));

test('원문 주제와 계산 블록, 시드가 있는 실제 기대 출력', () => {
  assert.equal(lecture(lesson, topics).quiz.length, 3);
  assert.match(output, /^장치 (cuda|cpu) · 합성 데이터/);
  assert.match(output, /검증 과제 .*미달/);
  assert.doesNotMatch(output, /\b(?:nan|inf)\b/i);
});

test('대각 공분산 거리, 같은 점의 거리 0과 분산이 없는 방향의 정칙화', () => {
  const distance = (x,y,a,b,r) => Math.hypot(x/Math.sqrt(a+r),y/Math.sqrt(b+r));
  assert.equal(distance(3,4,9,4,0).toFixed(3),'2.236');
  assert.equal(distance(0,0,0,0,0.05),0);
  assert.equal(distance(0,1,1,0,0),Infinity);
  assert.ok(distance(0,1,1,0,0.05) > distance(0,1,1,0,1));
  assert.equal(12-1,11);
  assert.match(lesson, /최대 11방향/);
});

test('최근접은 뱅크가 커지면 증가하지 않으며 위치 교환에 불변이다', () => {
  const normal = [[0,0],[3,3]], query = [3,4];
  const nearest = (x,bank) => Math.min(...bank.map(b=>Math.hypot(x[0]-b[0],x[1]-b[1])));
  assert.equal(nearest(query,normal.slice(0,1)),5);
  assert.equal(nearest(query,normal),1);
  const swapped = normal.toReversed();
  assert.equal(Math.max(...swapped.map(x=>nearest(x,normal))),0);
  assert.ok(swapped.every((x,i)=>nearest(x,[normal[i]])>0));
});

test('정상 순위 판정선은 동점과 목표 0에서 초과를 만들지 않는다', () => {
  const alarms = (scores,alpha) => {
    const cut = scores.toSorted((a,b)=>a-b)[Math.ceil(scores.length*(1-alpha))-1];
    return scores.filter(v=>v>cut).length;
  };
  const unique = Array.from({length:100},(_,i)=>99-i);
  for (const rate of [0,0.03,0.05,0.5]) {
    assert.equal(alarms(unique,rate),100*rate);
    assert.equal(alarms(unique.map(()=>2),rate),0);
  }
  assert.equal(Math.ceil(12*4*0.25),12);
  assert.match(output, /뱅크 24개/);
  assert.match(lesson, /KEEP = 0.25/);
  assert.match(lesson, /ALPHA = 0.03/);
});

test('두 방법의 검증 목표와 시험 평균 및 범위가 강의 표와 일치한다', () => {
  for (const name of ['마할라노비스','최근접']) {
    const rows = output.split('\n'+name+'\n')[1].split('\n');
    assert.equal(rows[1],'검증 과검률 5.0% [5.0%~5.0%]');
    const [fp,cap] = rows.slice(2,4).map(r=>r.split(' ').slice(2).join(' ').replaceAll('%',''));
    assert.ok(lesson.includes('|'+name+'|'+fp+'|'+cap+'|'));
    assert.notEqual(parseFloat(fp),5);
  }
});
