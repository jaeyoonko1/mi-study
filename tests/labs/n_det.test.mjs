import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lecture } from '../../web/lectures.mjs';
import { register, detect, iou, nms } from '../../web/src/labs/n_det.js';
import { checkLab, controls, defaults } from '../../web/src/contract.js';

const read = path => readFileSync('web/src/'+path,'utf8').replaceAll('\r','');
const md = read('content/n_det.md'), output = read('practice/n_det.txt');
const lesson = md.slice(md.indexOf('## 현장 질문'));

test('원문 주제·계산 예시·확인 문제와 기본 실습 출력', () => {
  assert.equal(lecture(lesson,JSON.parse(md.split('```')[1].slice(4))).quiz.length,3);
  assert.match(output,/^장치 (cuda|cpu) · 합성 데이터/);
  assert.match(output,/검증 과제 .*미달/);
  assert.doesNotMatch(output,/\b(nan|inf)\b/i);
});

const lab = register();
const run = q => detect({...defaults(lab),...q});
const pass = q => { const {p,m}=run(q); return lab.goal.ok(m,p); };
const solved = {side:12,match:.4,cut:.5,nms:.5};

test('연속 면적 IoU, 같은 상자와 변 접촉, RoIAlign 이중선형 보간',()=>{
  const a=[0,0,16,16];
  assert.equal(iou(a,a),1);
  assert.equal(iou(a,[8,0,24,16]),1/3);
  assert.equal(iou(a,[16,0,32,16]),0);
  assert.equal(iou(a,[4,4,12,12]),.25);
  const ux=.25, uy=.5;
  assert.equal((1-uy)*(10*(1-ux)+14*ux)+uy*(18*(1-ux)+22*ux),15);
  assert.match(lesson,/15 DN/);
});

test('작은 정답은 같은 중심의 면적비가 한계다. 매칭은 등호를 포함한다',()=>{
  assert.deepEqual(run({}).best,[1,1,.25]);
  assert.equal(run({match:.25}).m.covered,3);
  assert.equal(run({match:.25+Number.EPSILON}).m.covered,2);
  assert.deepEqual(run(solved).best,[9/16,9/16,4/9]);
  assert.equal(run({...solved,match:.45}).m.covered,2);
  assert.ok(run({...solved,match:.1}).m.positives>3);
});

test('NMS는 점수순이고 동점은 좌표순이다. 제거된 상자가 다음 상자를 지우지 않는다',()=>{
  const a=[0,0,3,3,.9], b=[1,0,4,3,.9], c=[2,0,5,3,.6];
  for(const boxes of [[a,b,c],[a,c,b],[b,a,c],[b,c,a],[c,a,b],[c,b,a]]) {
    assert.deepEqual(nms(boxes,.6,.5),[a,b,c]);
    assert.deepEqual(nms(boxes,.6,.49),[a,c]);
    assert.deepEqual(nms(boxes,.61,.49),[a]);
    assert.deepEqual(nms(boxes,1,1),[]);
  }
});

test('기본·프리셋·조절 양끝의 앵커를 1 px 격자에서 직접 세고 과제와 중복을 구분한다',async()=>{
  await checkLab(lab,'n_det.js');
  const edges=controls(lab).flatMap(c=>[c.min,c.max].map(v=>({[c.k]:v})));
  for(const q of [{},...edges,...lab.presets.map(x=>x[1])]) {
    const {p,m,kept}=run(q), h=p.side/2;
    const assigned=[];
    for(let y=8;y<=40;y+=8) for(let x=8;x<=72;x+=8) {
      const ratios=[24,32,64].map((cx,j)=>{
        const r=j===2?4:8;
        let hit=0;
        for(let i=x-h;i<x+h;i++) for(let k=y-h;k<y+h;k++)
          hit+=+(i>=cx-r && i<cx+r && k>=24-r && k<24+r);
        return hit/(p.side**2+4*r*r-hit);
      });
      if(Math.max(...ratios)>=p.match) assigned.push(ratios.indexOf(Math.max(...ratios)));
    }
    assert.equal(m.positives,assigned.length);
    assert.equal(m.covered,new Set(assigned).size);
    assert.equal(m.hits+m.fp,kept.length);
    assert.ok(kept.every((b,i)=>b[4]>=p.cut && kept.slice(0,i).every(a=>iou(a,b)<=p.nms)));
  }
  assert.ok([{},...edges].every(q=>!pass(q)) && lab.presets.some(([,q])=>pass(q)));
  assert.equal(run({...solved,nms:.2}).m.hits,2);
  assert.equal(run({...solved,nms:.9}).m.duplicates,2);
  assert.ok(pass({...solved,cut:.62}) && !pass({...solved,cut:.63}) && !pass({...solved,cut:.43}));
});

test('검증 문턱별 Capture와 영상당 과검 및 고정 문턱 시험 수치를 강의와 대조한다',()=>{
  const rows=[...output.matchAll(/검증 문턱 ([.\d]+) · Capture ([.\d]+%) · 과검 ([.\d]+)건/g)];
  assert.equal(rows.length,3);
  rows.forEach(([,t,cap,fp],i)=>{
    assert.ok(lesson.includes('|'+[t,cap,fp].join('|')+'|'));
    if(i) assert.ok(+t>+rows[i-1][1] && parseFloat(cap)<=parseFloat(rows[i-1][2]) && +fp<=+rows[i-1][3]);
  });
  for(const line of output.split('\n').filter(x=>/^(선택 문턱|시험 Capture)/.test(x))) assert.ok(lesson.includes(line));
});
