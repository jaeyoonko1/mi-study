import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, controls, defaults } from '../../web/src/contract.js';
import { register, storage, dct, basis, table, block, bits } from '../../web/src/labs/o_storage.js';

const lab=register({});
const run=q=>storage({...defaults(lab),...q});
const edges=controls(lab).flatMap(c=>(c.seg?.map(([v])=>v)??[c.min,c.max]).map(v=>({[c.k]:v})));
const cases=[{},...lab.presets.map(([,q])=>q),...edges];
const pass=q=>{const {m,p}=run(q);return lab.goal.ok(m,p);};
const close=(a,b,tol=1e-12)=>assert.ok(Math.abs(a-b)<=tol, a+' ≠ '+b);

test('기본값과 단일 조절 끝은 실패하고 풀이 프리셋은 통과한다',async()=>{
  await checkLab(lab,'o_storage.js');
  assert.ok([{},...edges].every(q=>!pass(q)));
  assert.ok(lab.presets.some(([,q])=>pass(q)));
});

test('8개 기저가 직교하고 모든 블록의 파시발 에너지와 역변환이 맞는다',()=>{
  for(let i=0;i<8;i++) for(let j=0;j<8;j++) {
    let sum=0;
    for(let x=0;x<8;x++) sum+=basis[8*i+x]*basis[8*j+x];
    close(sum,+(i===j),16*Number.EPSILON);
  }
  const energy=a=>a.reduce((s,x)=>s+x*x,0);
  for(const q of cases) {
    const {raw,tiles,m,p}=run(q);
    const residual=raw.map((x,i)=>x-(i%32?raw[i-1]:128));
    const lower=residual.reduce((s,x)=>s-Math.log2(residual.filter(y=>y===x).length/512),0)/8;
    close(m.lower,lower,512*Number.EPSILON*lower);
    let n=0;
    tiles.forEach(({coeff,z},t)=>{
      const a=Array.from({length:64},(_,i)=>raw[(8*(t>>2)+(i>>3))*32+8*(t%4)+i%8]-128);
      close(energy(coeff),energy(a),64*Number.EPSILON*energy(a));
      dct(coeff,true).forEach((v,i)=>close(v,a[i]));
      const steps=table(p.q);
      coeff.forEach((v,i)=>assert.ok(Math.abs(v-z[i]*steps[i])<=steps[i]/2+1e-12));
      n+=bits(z,t?tiles[t-1].z[0]:0);
    });
    assert.equal(Math.ceil(n/8),m.bytes);
  }
});

test('T.81 K.1 휘도 예시와 정수 품질 환산을 1~100에서 전수 대조한다',()=>{
  const K1=[
    [16,11,10,16,24,40,51,61],[12,12,14,19,26,58,60,55],
    [14,13,16,24,40,57,69,56],[14,17,22,29,51,87,80,62],
    [18,22,37,56,68,109,103,77],[24,35,55,64,81,104,113,92],
    [49,64,78,87,103,121,120,101],[72,92,95,98,112,100,103,99]
  ].flat();
  assert.deepEqual(table(50),K1);
  for(let q=1;q<=100;q++) {
    const s=q<50?Math.trunc(5000/q):2*(100-q);
    assert.deepEqual(table(q),K1.map(v=>Math.max(1,Math.min(255,Math.round(v*s/100)))));
  }
});

test('간격 1에서 반올림 전 RMSE ≤ 0.5 DN, 정수 복원 후 ≤ 1 DN',()=>{
  for(const q of cases) for(const {coeff,back,decoded} of run({...q,q:100}).tiles) {
    const a=dct(coeff,true);
    const rms=v=>Math.sqrt(v.reduce((s,x,i)=>s+(a[i]-x)**2,0)/64);
    assert.ok(rms(back)<=.5+1e-12 && rms(decoded.map(x=>x-128))<=1+1e-12);
  }
});

test('평탄 영상은 DC만 남고 문턱 아래의 한 점은 통째로 사라진다',()=>{
  for(const q of [1,50,96,100]) for(const x of [0,128,143,255]) {
    const {coeff,z,decoded}=block(Array(64).fill(x),table(q));
    close(coeff[0],8*(x-128));
    assert.ok(z.slice(1).every(v=>v===0) && decoded.every(v=>v===decoded[0]));
    if(q===100) assert.equal(decoded[0],x);
  }
  const a=Array(64).fill(128); a[18]=127;
  const b=block(a,table(100));
  assert.ok(b.coeff.every(x=>Math.abs(x)<.5) && b.z.every(x=>x===0));
  assert.ok(b.decoded.every(v=>v===128));
  assert.equal(bits(b.z,0),16);
  const z=Array(64).fill(0);z[63]=3;
  assert.equal(bits(z,0),8+4*8+2);
});

test('블록 정렬이 위치와 점 대비를 바꾸며 최고 품질은 용량을 넘긴다',()=>{
  assert.deepEqual(run({}).profiles.map(a=>a[3]),[0,8]);
  assert.equal(lab.mets.find(([key])=>key==='dp')[3](run({}).m.dp),'미정');
  assert.equal(run({x:1,q:89}).m.dp,1);
  assert.equal(run({q:96}).m.point,6);
  assert.ok(pass({q:96,x:0}) && !pass({q:100,x:0}));
  assert.equal(run({q:96,x:0}).m.bytes,290);
});
