import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, controls, defaults } from '../../web/src/contract.js';
import { register, infrared, gapTransmission, absorption, encircled } from '../../web/src/labs/t_ir.js';

const lab = register({});
const edges = controls(lab).flatMap(c => [c.min, c.max].map(v => ({ [c.k]: v })));
const cases = [{}, ...lab.presets.map(([, q]) => q), ...edges];
const pass = q => { const {p,m} = run(q); return lab.goal.ok(m,p); };
const run = q => infrared({...defaults(lab), ...q});
const close = (x,y) => assert.ok(Math.abs(x-y) < 128*Number.EPSILON, x+' vs '+y);

test('두께 0에서는 표면만 남는다. 내부 투과율은 두께에 대해 곱해진다', () => {
  for (const q of cases) {
    const {p,m} = run(q);
    const surface = (1-(2.5/4.5)**2)**2;
    close(run({...p, thickness:0}).m.trans, surface);
    const half = run({...p, thickness:p.thickness/2});
    close(m.trans/surface, (half.m.trans/surface)**2);
    close(m.trans, surface*Math.exp(-absorption(p.wl,p.doping)*p.thickness/1000));
  }
  assert.ok(absorption(950,2)>absorption(1100,2));
  assert.ok(absorption(1600,5)>absorption(1300,5));
  assert.ok(run({doping:5}).m.trans<run({doping:0}).m.trans);
});

test('틈 0과 반파장의 정수배는 대비 0, 사분파장에서 차이가 가장 크다', () => {
  for (const wl of [950,1100,1300,1650]) {
    for (const gap of [0,wl/2,wl]) assert.equal(run({wl,gap}).m.contrast,0);
    const peak = run({wl,gap:wl/4}).m.contrast;
    for (const gap of [wl/4-1,wl/4+1]) assert.ok(run({wl,gap}).m.contrast<peak);
  }
  assert.equal(encircled(0),0);
  assert.ok(run({diameter:1}).m.contrast<run({diameter:4}).m.contrast);
});

// Airy 원반의 반지름 방향 적분. J1은 멱급수로 구한다.
function diskIntegral(x) {
  function density(t) {
    if (!t) return 0;
    let term=t/2, j=term;
    for (let k=1;k<48;k++) {
      term *= -t*t/(4*k*(k+1));
      j += term;
    }
    return 2*j*j/t;
  }
  const n=4096;
  let sum=density(x);
  for (let i=1;i<n;i++) sum+=(i%2?4:2)*density(i*x/n);
  return sum*x/(3*n);
}

test('기본·프리셋·끝값의 다중 반사 복소 진폭 합, 원형 동공 적분, 스넬 광선', () => {
  for (const q of [...cases,{wl:950,na:.6,diameter:6}]) {
    const {p,m,fill} = run(q);
    const R=(2.5/4.5)**2, phase=2*Math.PI*p.gap/p.wl;
    let re=0, im=0;
    // 버린 진폭 합은 R^40 미만이다.
    for (let k=0;k<40;k++) {
      re+=(1-R)*R**k*Math.cos((2*k+1)*phase);
      im+=(1-R)*R**k*Math.sin((2*k+1)*phase);
    }
    close(gapTransmission(p.wl,p.gap), re*re+im*im);
    const x=Math.PI*p.na*p.diameter*1000/p.wl;
    // x < 12. 교대 급수의 상쇄와 Simpson 적분 오차를 포함해 표시 0.1%p보다 훨씬 작다.
    assert.ok(Math.abs(fill-diskIntegral(x))<1e-11);
    close(m.delta, m.trans*fill*(1-re*re-im*im));
    const h=p.thickness/2*Math.tan(Math.asin(p.na/3.5));
    assert.ok(Math.abs(m.shift-(p.thickness/2-h/Math.tan(Math.asin(p.na))))<1e-12);
    // 원형 동공의 첫 영점에서 적분 세기는 약 83.78%.
    assert.equal(encircled(Math.PI*p.na*m.ray*2000/p.wl).toFixed(4),'0.8378');
  }
});

test('시료를 유지하고 파장과 NA를 함께 골라야 한다', async () => {
  await checkLab(lab,'t_ir.js');
  assert.ok(!pass({}) && edges.every(q=>!pass(q)));
  const [,q]=lab.presets.find(([,q])=>pass(q));
  for (const patch of [{wl:950},{wl:1650},{na:.2},{diameter:6},{thickness:0}])
    assert.ok(!pass({...q,...patch}));
});
