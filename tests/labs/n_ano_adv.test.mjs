import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lecture } from '../../web/lectures.mjs';

const md = readFileSync('web/src/content/n_ano_adv.md', 'utf8').replaceAll('\r', '');
const lesson = md.slice(md.indexOf('## 현장 질문'));
const output = readFileSync('web/src/practice/n_ano_adv.txt', 'utf8').replaceAll('\r', '');

test('n_ano_adv 원문 주제, 계산 예시, 확인 문제와 기본 과제', () => {
  const topics = JSON.parse(md.split('```')[1].slice(4));
  assert.equal(lecture(lesson, topics).quiz.length, 3);
  assert.match(output, /^장치 (cpu|cuda) · 합성 데이터/);
  assert.match(output, /검증 과제 미달/);
  assert.doesNotMatch(output, /\b(?:nan|inf)\b/i);
});

test('선형 병목의 직교 투영, 모든 축의 항등 복원과 결함 에너지', () => {
  // 길이 5인 정수 기저로 분자를 먼저 더해 소수 곱의 상쇄 오차를 피한다.
  const x = [3,4], u = [[3,4],[-4,3]];
  const dot = (a,b) => a.reduce((s,v,i)=>s+v*b[i],0);
  const project = (v,d) => u.slice(0,d).reduce((y,a)=>y.map((b,i)=>b+a[i]*dot(a,v)),[0,0]).map(x=>x/25);
  assert.deepEqual(project(x,0),[0,0]);
  assert.deepEqual(project([5,0],2),[5,0]);
  const proj = project([25,0],1);
  assert.equal(dot(proj,proj)/625,.36);
  const energies = [...output.matchAll(/^복원\d+ 결함 에너지 보존 ([\d.]+)%/gm)].map(m=>+m[1]);
  assert.equal(energies.length,3);
  assert.ok(energies[0]<energies[1] && energies[1]<energies[2]);
  assert.ok(lesson.includes(energies[1].toFixed(1)+'%와 '+energies[2].toFixed(1)+'%'));
});

test('검증 순위와 동점, 정상 에지의 실패 및 폭·과검 예산', () => {
  const sorted = Array.from({length:200},(_,i)=>i);
  const alarms = (v,b) => v.filter(x=>x>v[199-2*b]).length;
  for (const b of [0,1,5,10]) assert.equal(alarms(sorted,b),2*b);
  sorted[190] = sorted[189];
  assert.equal(alarms(sorted,5),9);
  const rows = [...output.matchAll(/^검증 (\S+) [\d.]+ (\d+)장 ([\d.]+) ([\d.]+)$/gm)];
  assert.equal(rows.length,4);
  for (const [,name,fp,edge,flat] of rows) {
    assert.equal(+fp,20);
    if (name==='복원1') {
      assert.ok(+edge>+flat);
      assert.ok(lesson.includes(edge) && lesson.includes(flat));
    }
    if (name.startsWith('복원')) {
      const width = Number(name.slice(2));
      assert.equal(width<=12 && +edge<=.09,name==='복원8');
    }
  }
});

// 시행을 하나씩 추가한 분포로 조합식의 양쪽 꼬리를 독립 검산한다.
function tail(n,p,k) {
  const mass = [1];
  for (let i=1; i<=n; i++) {
    for (let j=i; j>=0; j--) mass[j]=(mass[j]??0)*(1-p)+(mass[j-1]??0)*p;
  }
  return mass.slice(k).reduce((s,v)=>s+v,0);
}

test('두 집단의 건수와 강의 표, 8개 정확 이항 구간의 표시 자릿수', () => {
  const lines = output.split('\n').filter(line=>line.includes('/240'));
  assert.equal(lines.length,4);
  for (const line of lines) {
    const cells = [...line.matchAll(/(\d+)\/240 ([\d.]+)% \[([\d.]+)%~([\d.]+)%\]/g)];
    assert.equal(cells.length,2);
    const row = [line.split(' ')[0]];
    for (const [,k,p,lo,hi] of cells) {
      // 한 자리 %의 반올림 구간을 정수 산술로 확인한다.
      assert.ok(Math.abs(1000*k-Math.round(10*p)*240)<=120);
      for (const [count,bound] of [[+k,+lo],[240-k,100-hi]]) {
        assert.ok(tail(240,(bound-.05)/100,count)<=.025);
        assert.ok(tail(240,(bound+.05)/100,count)>=.025);
      }
      row.push(p+' ['+lo+'~'+hi+']');
    }
    assert.ok(lesson.includes('|'+row.join('|')+'|'));
  }
  assert.equal(240-142,98);
  assert.ok(Number(lines[2].split(' ')[4].split('/')[0])>Number(lines[3].split(' ')[4].split('/')[0]));
});

test('CUDA 시드 100~111에서 같은 시험 결함의 병목별 참검 수를 비교한다', () => {
  const tp = [[189,138],[177,124],[203,129],[187,132],[202,150],[188,146],[189,137],[183,131],[194,145],[192,121],[182,132],[185,142]];
  assert.ok(tp.every(([eight,wide])=>eight>wide));
  assert.match(lesson,/시드 12개 모두에서 복원48/);
});
