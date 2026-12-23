import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lecture } from '../../web/lectures.mjs';

const md = readFileSync('web/src/content/g_gen.md', 'utf8').replaceAll('\r', '');
const lesson = md.slice(md.indexOf('## 현장 질문'));
const output = readFileSync('web/src/practice/g_gen.txt', 'utf8').replaceAll('\r', '');

test('g_gen 원문 주제, 계산 예시, 확인 문제와 기본 과제', () => {
  const topics = JSON.parse(md.split('```')[1].slice(4));
  assert.equal(lecture(lesson, topics).quiz.length, 3);
  assert.match(output, /^장치 (cpu|cuda) · 합성 데이터/);
  assert.match(output, /검증 과제 미달/);
  assert.doesNotMatch(output, /\b(?:nan|inf)\b/i);
});

test('16·24·32단계 전방 분산의 정확한 합과 역방향 조건부 평균·분산', () => {
  for (const steps of [16,24,32]) {
    let A = 1, weights = [];
    for (let t=0; t<steps; t++) {
      const beta = .02+.68*t/(steps-1), alpha = 1-beta, prev = A;
      A *= alpha;
      weights = [...weights.map(w=>w*Math.sqrt(alpha)),Math.sqrt(beta)];
      const variance = weights.reduce((s,w)=>s+w*w,0);
      // 최대 32단계의 곱과 합에 누적되는 배정도 오차.
      assert.ok(Math.abs(variance-(1-A))<32*Number.EPSILON);
      const x0 = .9, xt = -.25;
      const eps = (xt-Math.sqrt(A)*x0)/Math.sqrt(1-A);
      const mean = (xt-beta*eps/Math.sqrt(1-A))/Math.sqrt(alpha);
      const v = beta*(1-prev)/(1-A);
      if (t===0) {
        assert.equal(v,0);
        assert.ok(Math.abs(mean-x0)<8*Number.EPSILON);
      } else {
        // q(x 이전|원본)과 q(x 현재|x 이전)의 정규 밀도 곱에서 직접 구한다.
        const precision = 1/(1-prev)+alpha/beta;
        const center = (Math.sqrt(prev)*x0/(1-prev)+Math.sqrt(alpha)*xt/beta)/precision;
        assert.ok(Math.abs(center-mean)<32*Number.EPSILON);
        assert.ok(Math.abs(1/precision-v)<32*Number.EPSILON);
      }
    }
    // CUDA 시드 100~111의 전방 KL 최댓값. 같은 원본으로 단계 수만 바꿨다.
    const observed = {16:.000855,24:.000016,32:.000000297}[steps];
    const kl = norm2 => (A*norm2-24*(A+Math.log1p(-A)))/2;
    // 합성 학습 64장씩 12회에서 실측한 최대 제곱합. 출력은 유효 숫자 세 자리다.
    const norm2 = 5.572018424291572;
    assert.equal(Number(kl(norm2).toPrecision(3)),observed);
    assert.ok(kl(norm2)<.002 && kl(1e6)>.002);
    if (steps===24) assert.equal(Number(output.match(/최댓값 (\S+) nat/)[1]),observed);
  }
});

test('단선 위치와 조각 수, 중복 거리 극한과 첫 생성 패치', () => {
  const legal = mask => {
    const on = mask.flatMap((x,i)=>x>.45 ? [i] : []);
    const [a,b] = on;
    return on.length===2 && a>=6 && b<18 && b===a+1 && b%6!==0;
  };
  const mask = (...ids) => Array.from({length:24},(_,i)=>ids.includes(i) ? 1 : 0);
  assert.ok(legal(mask(6,7)) && legal(mask(16,17)));
  for (const ids of [[],[1,2],[6,8],[11,12],[18,19],[6,7,8]]) assert.ok(!legal(mask(...ids)));
  const patch = output.split('첫 생성 차영상 · 상대 밝기 감소\n')[1].split('\n').slice(0,4)
    .flatMap(row=>row.trim().split(/\s+/).map(Number));
  assert.equal(patch.length,24);
  assert.ok(legal(patch));
  const rms = (a,b) => Math.sqrt(a.reduce((s,x,i)=>s+(x-b[i])**2,0)/24);
  assert.equal(rms(patch,patch),0);
  assert.equal(rms(mask(),mask(6,7).map(v=>v*.6)).toFixed(3),'0.173');
});

test('중복과 배선 위반의 교집합, 과제 예산과 독립 원본 비교', () => {
  const [,bad,rate] = output.match(/배선 위반 (\d+)장 \(([\d.]+)%\)/);
  assert.equal((100*bad/256).toFixed(1),rate);
  const rows = [...output.matchAll(/하위 (\d+)% · 경계 ([\d.]+) · 중복 의심 (\d+)장 · 규칙까지 통과 (\d+)장/g)];
  assert.equal(rows.length,3);
  for (const [i,[,tail,cut,dup,left]] of rows.entries()) {
    assert.equal(+tail>=5 && +left>=30,tail==='5');
    assert.ok(+dup + +left<=256);
    if (i) {
      assert.ok(+cut>+rows[i-1][2] && +dup>=+rows[i-1][3] && +left<=+rows[i-1][4]);
    }
  }
  const [,count,wrong] = output.match(/선택 (\d+)장 · 위반 (\d+)장/);
  assert.equal(+count - wrong,+rows[2][4]);
  assert.equal(+bad + +rows[1][3] - (256-rows[1][4]),29);
  for (const value of [rate,rows[1][2],rows[1][3]+'장',rows[1][4]+'장',wrong+'장']) {
    assert.ok(lesson.includes(value));
  }
  const exam = [...output.matchAll(/^(원본|추가) 과검 (\d+)\/240 .*?Capture (\d+)\/240/gm)];
  assert.equal(exam.length,2);
  for (const [,name,fp,tp] of exam) {
    assert.ok(lesson.includes('|'+(name==='추가'?'생성본 추가':name)+'|'+fp+' / 240|'+tp+' / 240|'));
  }
  assert.equal((100*(exam[1][3]-exam[0][3])/240).toFixed(1),'3.8');
});

test('외부 반복 시드 100~111의 선별 미달과 짝지은 Capture 차이', () => {
  // CUDA 실행에서 하위 5%와 배선 검사 후 장수, 원본 TP, 추가 TP 순이다.
  const runs = [[60,204,213],[76,209,211],[58,211,218],[24,209,213],[49,217,215],[54,219,220],[60,218,213],[49,222,215],[47,215,203],[42,202,201],[50,207,214],[65,204,203]];
  assert.deepEqual(runs.flatMap(([n],i)=>n<30?[100+i]:[]),[103]);
  assert.equal(runs[3][0],24);
  const d = runs.map(([,a,b])=>100*(b-a)/240);
  assert.equal(d.filter(v=>v<0).length,6);
  assert.equal((d.reduce((a,b)=>a+b)/12).toFixed(1),'0.1');
  assert.equal(Math.min(...d),-5);
  assert.equal(Math.max(...d),3.75);
  assert.match(lesson,/11\/12회/);
  // 시드 100~199 반복은 CUDA에서 따로 실행했다. 여기서는 12개만 다시 센다.
  assert.match(lesson,/12개 중 6개에서는 떨어졌고 평균 차이는 \+0.1%p/);
  const [,real,rate] = output.match(/검증 원본 결함의 위반 (\d+)장 \(([\d.]+)%\)/);
  assert.equal((real/2).toFixed(1),rate);
  assert.ok(lesson.includes(real+'장('+rate+'%)'));
});
