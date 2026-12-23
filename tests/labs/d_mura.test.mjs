import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, controls, defaults } from '../../web/src/contract.js';
import { register, mura, field, response, spot, ripple } from '../../web/src/labs/d_mura.js';

const lab=register({});
const run=q=>mura({...defaults(lab),...q});
const edges=controls(lab).flatMap(c=>(c.seg?.map(([v])=>v)??[c.min,c.max]).map(v=>({[c.k]:v})));
const cases=[{},...lab.presets.map(([,q])=>q),...edges];
const pass=q=>{const {m,p}=run(q);return lab.goal.ok(m,p);};
const close=(a,b,tol=1e-12)=>assert.ok(Math.abs(a-b)<=tol, a+' ≠ '+b);

test('기본값과 단일 조절 끝은 실패하고 풀이 프리셋은 통과한다',async()=>{
  await checkLab(lab,'d_mura.js');
  assert.ok([{},...edges].every(q=>!pass(q)));
  assert.ok(lab.presets.some(([,q])=>pass(q)));
});

test('가우스 차분은 평면과 상수에 영으로 응답한다',()=>{
  for(const s of [1,4,12]) {
    const {raw,bg,diff,p}=run({s,noise:0,depth:0,shade:0});
    assert.ok(field(p,s,0).every(x=>x===128) && field(p,2*s,0).every(x=>x===128));
    assert.ok(raw.every((x,i)=>bg[i]===x && diff[i]===0));
    close(spot(0,7,0),1);
    // 대칭 점의 평균은 평면의 중심값이다.
    close((raw[0]+raw[110])/2,raw[55]);
  }
});

test('원형 얼룩의 차분 최대는 s=w/√2이고 정수 스케일은 그 양옆 중 하나다',()=>{
  for(let w=3;w<=12;w++) {
    const t=w/Math.SQRT2;
    close(response(w,t),1/3);
    const {m,curve}=run({width:w});
    assert.ok([Math.floor(t),Math.ceil(t)].includes(m.peak));
    curve.forEach(([s,v])=>close(v,9*w*w*s*s/((w*w+s*s)*(w*w+4*s*s))));
    assert.ok(response(w,1)<response(w,t));
  }
});

test('기본·프리셋·끝값에서 2차원 연속 적분을 축별 직접 수치 합으로 검산한다',()=>{
  // 표준정규 ±9 밖 질량 < 3e-19. 1/64 σ 간격에서 가장 좁은 가우스도 8점/σ 이상.
  function integrate(fn) {
    let sum=0;
    for(let i=-576;i<=576;i++) sum+=Math.exp(-.5*(i/64)**2)*fn(i/64);
    return sum/(64*Math.sqrt(2*Math.PI));
  }
  for(const q of cases) {
    const {p,diff}=run(q);
    for(const [x,y] of [[29,32],[38,29],[85,32],[2,1]]) {
      function smooth(t) {
        const g=(d,w)=>integrate(z=>Math.exp(-.5*((d+t*z)/w)**2));
        let a=-p.depth*g(x-29,p.width)*g(y-32,p.width)-p.shade*g(x-85,21)*g(y-32,21);
        for(const [k,l,h] of [[7,2,1.6],[3,-6,1.2],[2,1,.65]]) {
          const wave=f=>integrate(z=>Math.cos(Math.PI*t*f*z/32));
          a+=p.noise*h*Math.sin(Math.PI*(k*(x-29)+l*(y-32))/32)*wave(k)*wave(l);
        }
        return a;
      }
      close(diff[112*y+x],smooth(2*p.s)-smooth(p.s));
    }
  }
});

test('한 주기 전체의 잡음 RMS는 직교 성분 합과 같고 평활로 줄어든다',()=>{
  for(let s=1;s<=12;s++) {
    const v=field({...defaults(lab),depth:0,shade:0},s);
    let sum=0;
    for(let y=0;y<64;y++) for(let x=0;x<64;x++) sum+=(v[y*112+x]-128-.04*(x-56))**2;
    close(Math.sqrt(sum/4096),ripple(s));
    assert.ok(ripple(s)<ripple(s-1));
  }
  assert.ok(pass({s:4,cut:.9}) && !pass({s:4}) && !pass({s:4,cut:1}));
  assert.ok(run({s:5,cut:.9}).m.fp>0);
});
