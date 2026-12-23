import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, controls, defaults } from '../../web/src/contract.js';
import { register, panel, beat, overlap, stripes } from '../../web/src/labs/d_pixel.js';

const lab=register({});
const run=q=>panel({...defaults(lab),...q});
const edges=controls(lab).flatMap(c=>(c.seg?.map(([v])=>v)??[c.min,c.max]).map(v=>({[c.k]:v})));
const cases=[{},...lab.presets.map(([,q])=>q),...edges];
const pass=q=>{const {m,p}=run(q);return lab.goal.ok(m,p);};
const close=(a,b,tol=1e-12)=>assert.ok(Math.abs(a-b)<=tol, a+' ≠ '+b);

test('기본값과 단일 조절 끝은 실패하고 풀이 프리셋은 통과한다',async()=>{
  await checkLab(lab,'d_pixel.js');
  assert.ok([{},...edges].every(q=>!pass(q)));
  assert.ok(lab.presets.some(([,q])=>pass(q)));
});

test('정수 정렬에서는 정상 격자가 직류다. 정렬된 부화소 광량은 겹친 폭에 비례한다',()=>{
  for(const fill of [40,55,70,90,100]) {
    const r=run({fill,mag:3,angle:0,blur:0});
    const y=128*Math.min(1,fill/70);
    assert.equal(r.m.period,0);
    r.normal.forEach(v=>close(v,y));
    close(r.image[32*97+36],0);
    close(r.image[32*97+60],2*y);
  }
  const a=run({mag:3,angle:0,blur:1});
  close(a.m.dark,64);close(a.m.bright,64);
  assert.ok(a.m.hits===0 && pass({mag:3,angle:0,blur:0}));
});

test('회전한 카메라 개구의 다각형 교집합과 정사각형 투영 적분이 일치한다',()=>{
  const length=(x,w)=>Math.max(0,Math.min(x+.35,w/2)-Math.max(x-.35,-w/2));
  for(const x of [0,.125,.5,.75]) for(const y of [0,.25,.9,1.5])
    close(overlap(x,y,1,0,.6,2),length(x,.6)*length(y,2)/.49);
  const k=Math.SQRT1_2;
  close(overlap(0,0,k,k,.7,.7),2*(Math.SQRT2-1));
  for(const q of cases) {
    const p={...defaults(lab),...q},t=p.angle*Math.PI/180,c=Math.cos(t),s=Math.sin(t);
    const h=p.mag/3,w=h*p.fill/100;
    for(let j=-50;j<=50;j++) {
      const x=h*j/100;
      const exact=[-1,0,1].reduce((sum,i)=>sum+overlap(x-i*h,0,c,s,w,3),0);
      close(stripes(x,c,s,h,w),exact);
    }
  }
});

test('실제 정상 영상의 2차원 DFT 피크가 회전한 부화소 기본파의 접힘과 맞는다',()=>{
  const W=97,H=65;
  for(const [mag,angle] of [[3.15,0],[2.8,0],[3,4],[3.15,3],[3.5,10],[2.5,0]]) {
    const {normal,mean,fx,fy,m}=run({mag,angle,blur:0});
    const t=angle*Math.PI/180;
    close(m.period,1/Math.sqrt((3/mag-1)**2+12/mag*Math.sin(t/2)**2));
    let best=0,peak;
    for(let k=0;k<=48;k++) {
      const re=new Float64Array(H),im=re.slice();
      for(let j=0;j<H;j++) for(let i=0;i<W;i++) {
        const a=2*Math.PI*k*i/W,v=normal[j*W+i]-mean;
        re[j]+=v*Math.cos(a); im[j]+=v*Math.sin(a);
      }
      for(let l=-32;l<=32;l++) {
        let x=0,y=0;
        for(let j=0;j<H;j++) {
          const a=2*Math.PI*l*j/H,c=Math.cos(a),s=Math.sin(a);
          x+=c*re[j]-s*im[j];y+=s*re[j]+c*im[j];
        }
        if(x*x+y*y>best) {best=x*x+y*y;peak=[k,l];}
      }
    }
    assert.ok([1,-1].some(sign=>Math.abs(peak[0]-sign*fx*W)<=.5 &&
      Math.abs(peak[1]-sign*fy*H)<=.5),JSON.stringify({mag,angle,peak,fx,fy}));
  }
  close(beat(3,5).period,1/(2*Math.sin(5*Math.PI/360)));
});

test('모든 조건에서 정상 영상과 두 등록 중심의 판정을 다시 센다',()=>{
  for(const q of cases) {
    const {p,m,normal,image}=run(q), avg=normal.reduce((a,b)=>a+b)/normal.length;
    assert.equal(m.fp,normal.filter(v=>Math.abs(v-avg)>=p.cut).length);
    let hits=0;
    for(const k of [-1,1]) {
      const t=p.angle*Math.PI/180;
      const v=image[(32+Math.round(k*4*p.mag*Math.sin(t)))*97+48+Math.round(k*4*p.mag*Math.cos(t))];
      hits+=+(k*(v-avg)>=p.cut);
    }
    assert.equal(m.hits,hits);
  }
  assert.ok(run({cut:10}).m.fp>0);
  assert.ok(run({blur:4}).m.rms<run({blur:0}).m.rms);
  assert.ok(run({fill:100}).m.rms<1e-12);
});
