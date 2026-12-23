import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, defaults } from '../../web/src/contract.js';
import { register, hybrid, joint } from '../../web/src/labs/p_hybrid.js';

const lab=register({});
const run=patch=>hybrid({...defaults(lab),...patch});
const close=(a,b)=>assert.ok(Math.abs(a-b)<=12*Number.EPSILON*Math.max(1,Math.abs(b)),a+' vs '+b);

test('강의의 직렬 예시는 AI 입력, 리뷰, 과검을 서로 다른 모집단에서 센다',()=>{
  const {m}=run({mode:'serial',point:'wide'});
  close(m.ai,891);
  close(m.time,55.64);
  close(m.capture,.9702);
  close(m.fp,23.76);
  close(m.review,120.78);
  assert.equal((10000*m.capture/m.review).toFixed(2),'80.33');
});

test('독립이면 교집합은 곱, 합집합은 두 확률의 합에서 곱을 뺀 값이다',()=>{
  for(const [point,r,f] of [['strict',.94,.01],['normal',.98,.03],['wide',.99,.08]]) {
    const {rows}=run({point,corr:0});
    close(rows.serial.capture,r*.98);
    close(rows.and.fp,9900*f*.03);
    close(rows.or.capture,r+.98-r*.98);
    close(rows.or.fp,9900*(f+.03-f*.03));
    close(rows.serial.ai,rows.rule.review);
    close(rows.serial.time,20+.04*rows.rule.review);
    assert.equal(rows.and.time,400);
  }
});

test('상관 강도 1은 공통 순위다. 주변 확률이 같으면 오류 상관도 1이다',()=>{
  for(const p of [0,.01,.5,.98,1]) for(const q of [0,.03,.8,1]) {
    assert.equal(joint(p,q,1),Math.min(p,q));
    assert.equal(joint(p,q,0),p*q);
  }
  const {rows}=run({point:'normal',corr:1});
  for(const key of ['or','and','serial','ai']) {
    close(rows[key].capture,rows.rule.capture);
    close(rows[key].fp,rows.rule.fp);
  }
});

test('모든 조절에서 직렬은 룰의 부분집합이며 네 칸의 합과 리뷰량, AI 시간이 맞는다',()=>{
  for(const point of ['strict','normal','wide']) for(let i=0;i<=20;i++) {
    const {rows}=run({point,corr:i/20});
    assert.ok(rows.serial.capture<=rows.rule.capture);
    assert.ok(rows.or.capture>=rows.rule.capture);
    assert.equal(rows.serial.capture,rows.and.capture);
    assert.equal(rows.serial.fp,rows.and.fp);
    for(const key of Object.keys(rows)) {
      const r=rows[key];
      close(r.review,100*r.capture+r.fp);
      close(r.fn+100*r.capture,100);
      close(r.aiTime,.04*r.ai);
      assert.ok(r.capture<=1 && r.fn>=0 && r.fp>=0);
    }
    // 100×100 격자에서 독립 두 순위와 공유 순위를 따로 세어 혼합한다.
    for(const [k,n] of [['capture',1],['fp',9900]]) {
      let independent=0, common=0;
      for(let a=0;a<100;a++) for(let b=0;b<100;b++) {
        if(a+.5>=100*rows.rule[k]/n) continue;
        independent+=+(b+.5<100*rows.ai[k]/n);
        common+=+(a+.5<100*rows.ai[k]/n);
      }
      close(rows.and[k],n*((20-i)*independent+i*common)/200000);
    }
  }
});

test('상관이 높으면 직렬 과검이 늘고 OR의 추가 검출은 줄어든다. 과제에는 세 조건이 필요하다',async()=>{
  await checkLab(lab,'p_hybrid.js');
  const a=run({corr:0}).rows,b=run({corr:.5}).rows;
  assert.ok(a.serial.fp<b.serial.fp && a.or.capture>b.or.capture);
  const pass=q=>{const r=run(q);return lab.goal.ok(r.m,r.p);};
  assert.ok(!pass({}) && lab.presets.some(([,q])=>pass(q)));
  for(const mode of ['rule','ai','or','and','serial']) {
    assert.ok(!pass({mode}));
    assert.equal(pass({mode,point:'wide'}),mode==='serial');
  }
  assert.ok(!pass({mode:'serial',point:'wide',corr:.05}));
});
