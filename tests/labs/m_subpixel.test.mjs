import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, checkLab } from '../../web/src/contract.js';
import { register, gauge, pixel, circleFit, lineFit } from '../../web/src/labs/m_subpixel.js';

const lab = register({});
const run = patch => gauge({ ...defaults(lab), ...patch });

test('가우스 누적함수의 픽셀 적분은 직접 적분과 일치한다', () => {
  const sigmas = new Set([.2, 1.5, defaults(lab).sigma, ...lab.presets.map(([,p]) => p.sigma).filter(Boolean)]);
  // 독립 검산. 표준정규 밀도에 픽셀과 계단의 겹친 길이를 곱해 구간별 Simpson 적분.
  for (const s of sigmas) for (const x of [-5,-1,-.5,-.25,0,.25,.5,1,5]) {
    const cuts = [-10, (x-.5)/s, (x+.5)/s, 10].map(z => Math.max(-10,Math.min(10,z)));
    let sum = 0;
    for (let i=1;i<cuts.length;i++) {
      const h = (cuts[i]-cuts[i-1])/4096;
      for (let k=0;k<=4096;k++) {
        const z=cuts[i-1]+h*k;
        sum += (k===0 || k===4096 ? 1 : k%2 ? 4 : 2)*h/3*Math.exp(-z*z/2)*
          Math.min(1,Math.max(0,x+.5-s*z))/Math.sqrt(2*Math.PI);
      }
    }
    assert.ok(Math.abs(pixel(x,s)-sum)<1e-10);
  }
});

test('무잡음 적분 모델의 모든 위상에서 오차 0, 반값 보간에는 대칭 S곡선이 남는다', () => {
  for (const sigma of [.2,.5,1.5]) {
    const r = run({ noise: 0, method: 'fit', sigma });
    assert.ok(r.m.bias < 1e-12 && r.m.sd < 1e-12);
  }
  const r = run({ noise: 0, method: 'half', sigma: .2 });
  assert.ok(r.m.bias > .05);
  r.bias.forEach(([,b],i) => assert.ok(Math.abs(b+r.bias.at(-i-1)[1])<1e-12));
});

test('독립 M줄의 평균 잡음과 기울기 중심 반복 산포는 1/√M로 준다', () => {
  const p = { method: 'centroid', noise: 1, lines: 1, sigma: .6 };
  const a = run(p);
  for (const lines of [4,16,32]) {
    const b = run({ ...p, lines });
    assert.equal(b.m.noise, 1/Math.sqrt(lines));
    // 중심의 분모는 양 끝 밝기 차이로, 이 조건에서 100 DN의 수 % 안에서 변한다.
    assert.ok(Math.abs(b.m.sd*Math.sqrt(lines)/a.m.sd-1) < .01);
  }
});

test('정확한 원과 직선, 일직선 점의 원 피팅 거부', () => {
  const points = Array.from({length:32},(_,i)=>[2+9*Math.cos(i*Math.PI/16),-4+9*Math.sin(i*Math.PI/16)]);
  const c = circleFit(points);
  assert.ok(Math.hypot(c.x-2,c.y+4,c.r-9,c.rms)<1e-12);
  const line = [[-1,1],[0,3],[1,5],[2,7]];
  assert.equal(circleFit(line), null);
  assert.deepEqual(lineFit(line), { slope:2, intercept:3, rms:0 });
});

test('계약과 과제에는 잡음 조건과 줄 수 예산이 모두 적용된다', async () => {
  await checkLab(lab, 'm_subpixel.js');
  const pass = p => { const r=run(p); return lab.goal.ok(r.m,r.p); };
  for (const p of [{},{ noise:0 },{ lines:32 },{ method:'fit' },{ sigma:1.5 }]) assert.ok(!pass(p));
  assert.ok(lab.presets.some(([,p])=>pass(p)));
  const solved=lab.presets.find(([,p])=>pass(p))[1];
  for(const patch of [{lines:13},{lines:3},{noise:0},{sigma:1.5},{method:'half'}])
    assert.ok(!pass({...solved,...patch}));
});

test('기본값·프리셋과 양 끝에서 독립 판독을 직접 합산해 평균 잡음 분산을 검산한다', () => {
  const edges=lab.groups.flatMap(g=>g.c).flatMap(c=>
    (c.seg ? c.seg.map(([v])=>v) : [c.min,c.max]).map(v=>({[c.k]:v})));
  for(const patch of [{},...lab.presets.map(([,p])=>p),...edges]) {
    const {m,p,sample,points}=run(patch);
    assert.ok(sample.length===11 && points.length===32);
    assert.ok(Object.values(m).every(Number.isFinite));
    // 독립 줄의 공분산 행렬에서 평균의 분산을 이중 합으로 구한다.
    let variance=0;
    for(let i=0;i<p.lines;i++) for(let j=0;j<p.lines;j++)
      variance+=i===j ? p.noise**2 : 0;
    assert.ok(Math.abs(m.noise**2-variance/p.lines**2)<=4*Number.EPSILON*Math.max(1,m.noise**2));
  }
});
