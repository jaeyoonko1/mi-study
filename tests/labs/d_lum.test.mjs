import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, controls, defaults } from '../../web/src/contract.js';
import { register, measure, xyz, xyY, uv, fromUV, fit, uniform, labColor } from '../../web/src/labs/d_lum.js';

const lab=register({});
const run=q=>measure({...defaults(lab),...q});
const edges=controls(lab).flatMap(c=>(c.seg?.map(([v])=>v)??[c.min,c.max]).map(v=>({[c.k]:v})));
const cases=[{},...lab.presets.map(([,q])=>q),...edges];
const pass=q=>{const {m,p}=run(q);return lab.goal.ok(m,p);};
const close=(a,b,tol=1e-12)=>assert.ok(Math.abs(a-b)<=tol, a+' ≠ '+b);

test('기본값과 단일 조절 끝은 실패하고 풀이 프리셋은 통과한다',async()=>{
  await checkLab(lab,'d_lum.js');
  assert.ok([{},...edges].every(q=>!pass(q)));
  assert.ok(lab.presets.some(([,q])=>pass(q)));
});

test('sRGB 원색과 D65의 CIE 1931 좌표, u′v′와 XYZ 왕복',()=>{
  // 선형 sRGB → XYZ 행렬의 열, 단위 백색 Y=1.
  for(const [col,ref] of [
    [[.4124564,.2126729,.0193339],[.64,.33]],
    [[.3575761,.7151522,.119192],[.30,.60]],
    [[.1804375,.072175,.9503041],[.15,.06]],
    [[.95047,1,1.08883],[.3127,.329]]
  ]) {
    const xy=xyY(col);
    ref.forEach((x,i)=>close(xy[i],x,.00005)); // 표의 백색점은 소수 넷째 자리
    xyz(xy).forEach((x,i)=>close(x,col[i]));
    fromUV(uv(xy)).forEach((x,i)=>close(x,xy[i]));
  }
  for(const [x,y,u,v] of [[.64,.33,32/71,297/568],[.30,.60,1/8,9/16],[.15,.06,10/57,3/19]]) {
    const pair=uv([x,y]);
    close(pair[0],u);
    close(pair[1],v);
  }
  const D=[.3127,.329,100];
  close(uv(D)[0],.19783,.000005);
  close(uv(D)[1],.46832,.000005);
  assert.deepEqual(labColor(D),[100,0,0]);
  assert.deepEqual(labColor([.3127,.329,0]),[0,0,0]);
  assert.equal(xyY([0,0,0]),null);
  assert.throws(()=>xyz([0,0,1]),RangeError);
});

test('흑색을 무시하면 로그 기울기가 작아지고 차감하면 참 감마를 복원한다',()=>{
  for(const q of cases) {
    const {rows,p,m}=run(q);
    close(fit(rows,p.black),p.gamma);
    const zero=fit(rows,0);
    if(p.black) assert.ok(zero<p.gamma);
    else close(zero,p.gamma);
    const b=p.method==='black'?p.black:0;
    const residual=rows.slice(1,-1).reduce((a,[g,y])=>
      a+Math.log(g)*(Math.log((y-b)/(rows.at(-1)[1]-b))-m.gamma*Math.log(g)),0);
    close(residual,0);
  }
  assert.ok(run({black:10}).m.gamma<run({}).m.gamma);
});

test('격자를 직접 표본화해 최저/최고와 휘도·색도·색차를 복원한다',()=>{
  close(uniform([90,100,80]),80);
  for(const q of cases) {
    const {n,m,map,p}=run(q), sampled=[];
    for(let j=0;j<97;j+=96/(n-1)) for(let i=0;i<97;i+=96/(n-1)) sampled.push(map[97*j+i]);
    close(m.Y,Math.min(...sampled));
    close(m.U,100*m.Y/Math.max(...sampled));
    close(m.gap,m.U-100*Math.min(...map)/Math.max(...map));
    close(m.reads,sampled.length+p.steps);
    const [X,Y,Z]=xyz([m.x,m.y,m.Y]),d=X+15*Y+3*Z;
    close(m.u,4*X/d); close(m.v,9*Y/d);
    const a=labColor([m.x,m.y,m.Y]), b=labColor([.3127,.329,200+p.black]);
    close(m.de,Math.sqrt(a.reduce((s,x,i)=>s+(x-b[i])**2,0)));
  }
  const good={grid:'5',method:'black'};
  close(run(good).m.U,100*172/204);
  assert.ok(run({}).m.gap>15 && pass(good) && !pass({...good,grid:'9'}));
  assert.ok(run({...good,tint:0}).m.de<run(good).m.de);
});
