import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, controls, defaults } from '../../web/src/contract.js';
import { register, warp, radial, undistort, project, transform, homography, sample } from '../../web/src/labs/a_warp.js';

const lab = register({}), run = q => warp({ ...defaults(lab), ...q });
const cases = [{}, ...lab.presets.map(([,q])=>q), ...controls(lab).flatMap(c=>
  (c.seg?.map(([v])=>v) ?? [c.min,c.max]).map(v=>({ [c.k]:v })))];
const corners = [[-32,-32],[32,-32],[32,32],[-32,32]];

test('무왜곡 정수 이동은 세 보간에서 오차가 정확히 0이다', () => {
  for (const method of ['nearest','linear','cubic']) {
    const r = run({angle:0,scale:1,dx:-4,dy:3,perspective:0,k:0,steps:0,method});
    assert.equal(r.m.rms,0);
    assert.equal(r.m.count,56*56);
    assert.ok(r.error.every(x=>x===0));
  }
});

test('선형·삼차 보간은 1차 평면을 복원한다. 최근접의 반 픽셀은 큰 쪽으로 간다', () => {
  const f = (x,y) => 7+3*x-2*y;
  const plane = Float64Array.from({length:100},(_,i)=>f(i%10,Math.floor(i/10)));
  for (const method of ['linear','cubic']) for (const x of [1.25,4,6.875]) for (const y of [1.5,3.25,7.75]) {
    assert.equal(sample(plane,10,x,y,method),f(x,y));
  }
  assert.equal(sample(plane,10,3.5,4.5,'nearest'),f(4,5));
});

test('0.8배 축소의 반 픽셀 경계에서 최근접은 정확한 유리수 좌표와 일치한다', () => {
  const r = run({angle:0,scale:.8,perspective:0,k:0,method:'nearest',steps:3});
  // dx = 1/2, dy = -1, 1/scale = 5/4. Each extra +1/2 shift samples the same integer.
  for (let i = 0; i < r.output.length; i++) {
    const u = i%56-28, v = Math.floor(i/56)-28;
    const x = 48+Math.floor(((2*u-1)*5+12+4)/8);
    const y = 48+Math.floor(((v+1)*5+2)/4);
    assert.equal(r.valid[i],1);
    assert.equal(r.output[i],r.sensor[y*96+x]);
  }
});

test('비아핀 네 점의 호모그래피와 퇴화 입력, 조절 양끝의 정변환·역변환', () => {
  const target = [[1,2],[62,3],[54,57],[6,50]];
  const H = homography(corners,target);
  corners.forEach(([x,y],i)=>project(H,x,y).forEach((v,j)=>assert.ok(Math.abs(v-target[i][j])<1e-12)));
  assert.throws(()=>homography([[0,0],[1,0],[2,0],[3,0]],target),RangeError);
  for (const q of cases) {
    const forward = transform({...defaults(lab),...q});
    const back = homography(corners.map(a=>project(forward,...a)),corners);
    for (const x of [-27,0,25]) for (const y of [-25,4,28]) {
      const [u,v] = project(back,...project(forward,x,y));
      assert.ok(Math.hypot(u-x,v-y)<1e-12);
    }
  }
});

test('센서 전역의 방사 역해와 격자 잔차를 직접 합으로 확인한다', () => {
  for (const k of [-.12,-.1,0,.12]) {
    for (let y=-48;y<48;y++) for (let x=-48;x<48;x++) {
      const [u,v] = radial(...undistort(x,y,k),k);
      // 52회 이분과 좌표 곱셈의 배정밀도 반올림 범위.
      assert.ok(Math.hypot(u-x,v-y) < 16*Number.EPSILON*48);
    }
    assert.equal(run({k,fix:k}).m.grid,0);
  }
  for (const q of cases) {
    const r = run(q);
    let sum = 0;
    for (let y=-30;y<=30;y+=10) for (let x=-30;x<=30;x+=10) sum += (x*x+y*y)**3;
    const exact = Math.abs(r.p.k-r.p.fix)*Math.sqrt(sum/49)/80**2;
    assert.ok(Math.abs(r.m.grid-exact)<1e-14);
    assert.equal(r.m.count,r.valid.reduce((s,v)=>s+v));
    assert.equal(r.m.rms,Math.sqrt(r.error.reduce((s,v)=>s+v*v,0)/r.m.count));
    assert.ok(r.curve.every(([,v])=>Number.isFinite(v)));
  }
});

test('격자를 맞춰도 반복 보간은 대비를 잃는다. 기본 변환을 유지하고 한 번에 처리한다', async () => {
  await checkLab(lab,'a_warp.js');
  const q = {fix:-.1,method:'cubic',steps:0};
  const pass = q => { const r=run(q); return lab.goal.ok(r.m,r.p); };
  assert.ok(pass(q) && lab.presets.some(([,q])=>pass(q)));
  for (const patch of [{},{fix:-.1},{...q,steps:1},{...q,fix:0},{...q,method:'linear'}]) assert.ok(!pass(patch));
  const {curve} = run(q);
  assert.ok(curve.every(([,v],i)=>!i || v>curve[i-1][1]));
  assert.ok(run({fix:-.1}).m.rms < run({}).m.rms);
});
