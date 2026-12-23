import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, controls, defaults } from '../../web/src/contract.js';
import { register, spectrum, film } from '../../web/src/labs/o_wave.js';

const lab=register({}), run=(q,seed)=>spectrum({...defaults(lab),...q},seed);
const edges=controls(lab).flatMap(c=>(c.seg?.map(([v])=>v)??[c.min,c.max]).map(v=>({[c.k]:v})));
const cases=[{},...lab.presets.map(([,q])=>q),...edges];
const pass=q=>{const {m,p}=run(q);return lab.goal.ok(m,p);};

const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-13,x+' vs '+y);

test('두께 0은 맨 기판 프레넬 해이며 브루스터각에서 p가 사라진다',()=>{
  for(const a of [0,30,60,80]){
    const i=a*Math.PI/180, t=Math.asin(Math.sin(i)/4);
    const u=Math.cos(i), v=Math.cos(t);
    close(film(0,500,a,'s').R,((u-4*v)/(u+4*v))**2);
    close(film(0,500,a,'p').R,((4*u-v)/(4*u+v))**2);
  }
  close(film(0,500,Math.atan(4)*180/Math.PI,'p').R,0);
});

test('수직 입사 사분파·반파 해와 반파 두께 주기',()=>{
  for(const wl of [400,425,600,700]) for(const pol of ['s','p']){
    close(film(wl/6,wl,0,pol).R,((4-2.25)/(4+2.25))**2);
    close(film(wl/3,wl,0,pol).R,.36);
    for(const d of [0,20,183,400]) close(film(d+wl/3,wl,0,pol).R,film(d,wl).R);
  }
});

test('기본·프리셋·양 끝의 전체 파장에서 특성 행렬로 R, T를 검산한다',()=>{
  for(const q of cases){
    const {p,sites,curves}=run(q);
    const [u,v,w]=[1,1.5,4].map(n=>{
      const c=Math.cos(Math.asin(Math.sin(p.angle*Math.PI/180)/n));
      return p.pol==='s'?n*c:n/c;
    });
    for(const [i,s] of sites.entries()) for(const [wl,gap] of curves[i]){
      const rs=[s.d,s.defect].map(d=>{
        const h=2*Math.PI*d*Math.sqrt(2.25-Math.sin(p.angle*Math.PI/180)**2)/wl;
        const den=((u+w)*Math.cos(h))**2+((u*w/v+v)*Math.sin(h))**2;
        const {R,T}=film(d,wl,p.angle,p.pol);
        assert.ok(R>=0 && R<=1);
        close(R+T,1);
        close(T,4*u*w/den);
        return R;
      });
      close(gap,100*Math.abs(rs[0]-rs[1]));
    }
  }
});

test('한쪽 최적 파장과 양쪽 합격을 구분하고 두께와 손실 조건을 유지한다',async()=>{
  await checkLab(lab,'o_wave.js');
  assert.ok([{},...edges].every(q=>!pass(q)));
  const q={wl:425,pol:'s'};
  assert.ok(pass(q) && lab.presets.some(([,p])=>pass(p)));
  assert.ok(run({...q,wl:400}).m.a>run(q).m.a && run({...q,wl:400}).m.b<10);
  for(const patch of [{pol:'p'},{angle:0},{kind:'bare'},{d:205},{wl:700}]) assert.ok(!pass({...q,...patch}));
});
