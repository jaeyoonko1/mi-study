import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lecture } from '../../web/lectures.mjs';

const read = path => readFileSync('web/src/'+path,'utf8').replaceAll('\r','');
const md = read('content/n_vit.md'), output = read('practice/n_vit.txt');
const lesson = md.slice(md.indexOf('## 현장 질문'));

test('원문 주제·계산 예시·확인 문제와 기본 실습 출력', () => {
  assert.equal(lecture(lesson,JSON.parse(md.split('```')[1].slice(4))).quiz.length,3);
  assert.match(output,/^장치 (cuda|cpu) · 합성 데이터/);
  assert.match(output,/검증 과제 .*미달/);
  assert.doesNotMatch(output,/\b(nan|inf)\b/i);
});

test('패치 크기마다 실제 토큰 쌍을 세고 CLS와 두 헤드를 포함한다',()=>{
  const lines=[...output.matchAll(/패치 (\d+) px · 패치 토큰 (\d+)개 · CLS 포함 두 헤드 (\d+)칸/g)];
  assert.equal(lines.length,3);
  for(const [,p,n,m] of lines) {
    let patches=0, pairs=0;
    for(let y=0;y<8;y+=+p) for(let x=0;x<16;x+=+p) patches++;
    for(let h=0;h<2;h++) for(let i=0;i<=patches;i++) for(let j=0;j<=patches;j++) pairs++;
    assert.equal(+n,patches);
    assert.equal(+m,pairs);
    assert.ok(lesson.includes('|'+[p,n,m].join('|')+'|'));
  }
  assert.equal(2*9*9*24,3888);
  assert.match(lesson,/3888회/);
  assert.equal(32**2/8**2,16);
  assert.notEqual(2178/162,16);
});

test('위치 항이 없으면 패치 교환은 CLS의 가중합을 바꾸지 않는다',()=>{
  function read(patches,bias) {
    const w=patches.map((x,i)=>Math.exp(x+bias[i]));
    return w.reduce((s,v,i)=>s+v*patches[i],0)/w.reduce((a,b)=>a+b);
  }
  const a=[1,-1], b=[-1,1];
  assert.equal(read(a,[0,0]),read(b,[0,0]));
  assert.notEqual(read(a,[1,0]),read(b,[1,0]));
  assert.equal(1+(3-1),3);
  assert.ok(12-3>3);
});

test('검증과 시험 정확도를 따로 대조하고 어텐션의 순위와 질량을 확인한다',()=>{
  const rows=[...output.matchAll(/^(위치 없음|위치 있음|국소 CNN) · 검증 위치 (\S+) 일치 (\S+) · 시험 위치 (\S+) 일치 (\S+)$/gm)];
  assert.equal(rows.length,3);
  for(const [,name,...scores] of rows) assert.ok(lesson.includes('|'+[name,...scores].join('|')+'|'));
  assert.ok(parseFloat(rows[1][2])>=75 && parseFloat(rows[1][3])>=75);
  assert.ok(parseFloat(rows[0][2])<75 && parseFloat(rows[2][5])<parseFloat(rows[1][5]));
  const heads=output.split('\n').filter(row=>row.includes('첫 시험 영상'));
  assert.equal(heads.length,4);
  for(const row of heads) {
    const top=[...row.matchAll(/(\d+)번 ([.\d]+)%/g)];
    assert.equal(new Set(top.map(m=>m[1])).size,3);
    assert.ok(top.every(([,id,p],j)=>+id>=1 && +id<=8 && (!j || +p<=+top[j-1][2])));
    assert.ok(top.reduce((s,m)=>s+Number(m[2]),0)<=100+3*.05);
  }
  assert.ok(lesson.includes(heads[2].split(' · ').at(-1)));
});
