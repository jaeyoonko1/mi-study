import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lecture } from '../../web/lectures.mjs';

const md = readFileSync('web/src/content/n_semseg.md', 'utf8').replaceAll('\r', '');
const output = readFileSync('web/src/practice/n_semseg.txt', 'utf8').replaceAll('\r', '');
const lesson = md.slice(md.indexOf('## 현장 질문'));
const topics = JSON.parse(md.split('```')[1].slice(4));

test('원문 주제와 계산 블록, 시드가 있는 실제 기대 출력', () => {
  assert.equal(lecture(lesson, topics).quiz.length, 3);
  assert.match(output, /^장치 (cuda|cpu) · 합성 데이터/);
  assert.match(output, /검증 과제 .*미달/);
  assert.doesNotMatch(output, /\b(?:nan|inf)\b/i);
});

const blocks = output.split(/^(?=스킵)/m).slice(1);
const stats = row => [...row.matchAll(/[\d.]+% \[[\d.]+%~[\d.]+%\]/g)].map(m=>m[0]);

test('25 px만 맞힌 예시와 빈 예측, 완전 일치, 영상별 비선형 관계', () => {
  const dice = j => 2*j/(1+j);
  assert.equal((100*dice(25/29)).toFixed(2), '92.59');
  assert.equal((100*25/29).toFixed(2), '86.21');
  assert.deepEqual([0,1].map(dice), [0,1]);
  assert.notEqual(dice(0.5), (dice(0)+dice(1))/2);
  for (let hit=0; hit<=29; hit++) for (let fp=0; fp<=227; fp++) {
    const score = 2*hit/(29+hit+fp);
    assert.ok(Math.abs(score-dice(hit/(29+fp))) <= 2*Number.EPSILON);
  }
  assert.deepEqual([0,1,2,3,4].map(hit=>2*hit>=4), [false,false,true,true,true]);
});

test('임계값을 높여도 큰 결함과 작은 결함의 검출 수는 늘지 않는다', () => {
  assert.equal(blocks.length, 3);
  for (const block of blocks) {
    const rows = block.split('\n').filter(r=>/^검증 0\./.test(r));
    assert.equal(rows.length, 4);
    let prev = [100,100];
    for (const row of rows) {
      const [d,j,b,s] = stats(row).map(parseFloat);
      assert.ok(j<=d && d<=100);
      assert.ok(b<=prev[0] && s<=prev[1]);
      prev = [b,s];
    }
  }
});

test('강의의 검증 프리셋과 별도 시험 평균 및 범위를 출력과 대조한다', () => {
  for (const [i,t,pass] of [[0,'0.4',false],[2,'0.4',false],[2,'0.2',true]]) {
    const name = blocks[i].split(' ·')[0];
    const [dice,,,small] = stats(blocks[i].split('\n').find(r=>r.startsWith('검증 '+t)));
    assert.ok(lesson.includes(('|'+name+' '+t+'|'+dice+'|'+small+'|').replaceAll('%','')));
    assert.equal(parseFloat(dice)>=84 && parseFloat(small)>=78, pass);
  }
  const exam = i => stats(blocks[i].split('\n').find(r=>r.startsWith('시험 ')));
  for (const result of [exam(2)[0], exam(2)[3], exam(1)[3]]) assert.ok(lesson.includes(result));
});
