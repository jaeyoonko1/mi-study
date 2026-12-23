import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lecture } from '../../web/lectures.mjs';

const md = readFileSync('web/src/content/n_compare.md', 'utf8').replaceAll('\r', '');
const output = readFileSync('web/src/practice/n_compare.txt', 'utf8').replaceAll('\r', '');
const lesson = md.slice(md.indexOf('## 현장 질문'));
const topics = JSON.parse(md.split('```')[1].slice(4));

test('원문 주제와 계산 블록, 시드가 있는 실제 기대 출력', () => {
  assert.equal(lecture(lesson, topics).quiz.length, 3);
  assert.match(output, /^장치 (cuda|cpu) · 합성 데이터/);
  assert.match(output, /검증 과제 .*미달/);
  assert.doesNotMatch(output, /\b(?:nan|inf)\b/i);
});

const runs = output.split(/^시드 \d+ ·/m).slice(1).map(r=>r.split('\n').slice(1,7));
const names = ['룰','CNN','이상'];
const counts = row => [...row.matchAll(/(\d+) \[([\d.]+)%~([\d.]+)%\]/g)]
  .map(m=>m.slice(1).map(Number));

// 한 번씩 베르누이 시행을 더해 유한 분포를 만든다. Python의 조합식과 독립이다.
function distribution(n,p) {
  const mass = [1];
  for (let i=0; i<n; i++) {
    for (let j=i+1; j>=0; j--) mass[j] = (mass[j]??0)*(1-p)+(mass[j-1]??0)*p;
  }
  return mass;
}
const sum = values => values.reduce((a,b)=>a+b,0);
function exact(b,c) {
  const mass = distribution(b+c,0.5);
  return Math.min(1,2*sum(mass.slice(0,Math.min(b,c)+1)));
}

test('모든 짝의 불일치 차이는 검출 수 차이와 같고 양측 정확 p값을 복원한다', () => {
  const seeds = [...output.matchAll(/^시드 (\d+) ·/gm)].map(m=>Number(m[1]));
  assert.deepEqual(seeds, Array.from({length:12},(_,i)=>100+i));
  // Python의 .4g는 정확히 중간인 0.015625 등을 마지막 짝수 자리로 반올림한다.
  const rounded = new Intl.NumberFormat('en-US', {maximumSignificantDigits:4, roundingMode:'halfEven'});
  assert.equal(exact(0,0),1);
  assert.equal(exact(4,0),0.125);
  assert.equal(exact(1,10).toFixed(5),'0.01172');
  assert.match(lesson,/0.01172/);
  const example = runs[seeds.indexOf(104)];
  assert.deepEqual([counts(example[0])[1][0],counts(example[1])[1][0]],[114,105]);
  assert.ok(example[3].includes('10/1 p=0.01172'));
  assert.match(lesson,/시드 104에서 기존 결함 120장/);
  for (const rows of runs) {
    for (const [i,j,row] of [[0,1,3],[0,2,4],[1,2,5]]) {
      const pairs = [...rows[row].matchAll(/(\d+)\/(\d+) p=([\d.e+-]+)/g)];
      assert.equal(pairs.length,3);
      pairs.forEach(([,a,b,p],k) => {
        const left = counts(rows[i])[k][0], right = counts(rows[j])[k][0];
        assert.equal(a-b,left-right);
        assert.ok(+a<=left && +b<=right && left+(+b)<=120);
        assert.equal(Number(rounded.format(exact(+a,+b))),Number(p));
      });
    }
  }
});

test('108개 이항 구간의 표시 반올림 폭 안에서 양쪽 꼬리 확률을 직접 검산한다', () => {
  for (const rows of runs) for (const row of rows.slice(0,3)) {
    assert.equal(counts(row).length,3);
    for (const [hits,lo,hi] of counts(row)) {
      const tail = (k,p) => sum(distribution(120,p).slice(k));
      for (const [k,limit] of [[hits,lo],[120-hits,100-hi]]) {
        if (!k) { assert.equal(limit,0); continue; }
        // 한 자리 %의 마지막 자릿수 절반은 0.05%p다.
        assert.ok(tail(k,Math.max(0,(limit-0.05)/100))<=0.025);
        assert.ok(tail(k,(limit+0.05)/100)>=0.025);
      }
    }
  }
});

const validation = [...output.matchAll(/^(\d+) (\d+) (\d+) (\d+) · 1등 (\S+)$/gm)]
  .map(m=>({seed:Number(m[1]), fp:m.slice(2,5).map(Number), winner:m[5]}));
const summary = ns => {
  const [mid,lo,hi] = [sum(ns)/ns.length,Math.min(...ns),Math.max(...ns)].map(v=>(v*100/120).toFixed(1));
  return mid+'% ['+lo+'%~'+hi+'%]';
};

test('검증 과제는 전체 평균으로 고르고, 한도를 넘긴 시드도 포함해 보류를 판정한다', () => {
  assert.match(output,/최소 76\/80장/);
  assert.match(output,/검증 과제 룰 미달/);
  assert.deepEqual(validation.map(r=>r.seed),Array.from({length:12},(_,i)=>100+i));
  for (const {winner,fp} of validation) assert.equal(winner,names[fp.indexOf(Math.min(...fp))]);
  for (const [i,name] of names.entries()) {
    const vals = validation.map(r=>r.fp[i]);
    const over = validation.filter(r=>r.fp[i]>12).map(r=>r.seed);
    const line = output.split(name+' 검증 과검률 ')[1].split('\n');
    assert.equal(line[0],summary(vals));
    assert.ok(lesson.includes(line[0]));
    assert.deepEqual(line[1].match(/\d+/g).slice(1).map(Number),over);
    assert.equal(sum(vals)<=12*validation.length, name==='CNN');
    assert.ok(over.length>0);
    if (name==='CNN') assert.deepEqual(over,[111]);
  }
  assert.ok(lesson.includes('HOLD = (111,)'));
});

test('검증에서 드러난 CNN 실패를 정상·기존·신규 독립 시험에서 추적한다', () => {
  const i = validation.findIndex(r=>r.seed===111);
  assert.deepEqual(validation[i].fp,[58,72,66]);
  const hits = counts(runs[i][1]).map(c=>c[0]);
  assert.deepEqual(hits,[76,119,79]);
  const rates = [validation[i].fp[1], ...hits].map(n=>(100*n/120).toFixed(1)+'%');
  const line = output.split('\n').find(r=>r.startsWith('CNN 검증 한도 초과 · 시드 111'));
  assert.deepEqual(line.match(/\d+\.\d+%/g),rates);
  for (const rate of rates) assert.ok(lesson.includes('**'+rate+'**'));
});

test('실패를 포함한 시험 평균과 범위, 신규 순위 및 선택 효과', () => {
  const means = names.map((name,i)=>{
    const block = output.split(name+' 검증 과검률 ')[1].split('\n');
    const cells = ['과검률','기존 Capture','신규 Capture'].map((label,k)=>{
      const cell = summary(runs.map(r=>counts(r[i])[k][0]));
      assert.ok(block.includes('시험 '+label+' '+cell));
      return cell.replaceAll('%','');
    });
    assert.ok(lesson.includes('|'+name+'|'+cells.join('|')+'|'));
    return cells.map(parseFloat);
  });
  assert.ok(means[1][1]>means[2][1] && means[1][2]<means[2][2]);
  const [,chosen,audit] = output.match(/선택 (.*) 재평가 (.*)$/m);
  assert.ok(lesson.includes(chosen) && lesson.includes(audit));
  assert.ok(parseFloat(chosen)<parseFloat(audit));
});
