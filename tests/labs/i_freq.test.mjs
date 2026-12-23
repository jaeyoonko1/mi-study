import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, controls, defaults } from '../../web/src/contract.js';
import { fft2, notch, register } from '../../web/src/labs/i_freq.js';

const lab = register({}), run = q => notch({ ...defaults(lab), ...q });
const energy = v => v.reduce((s,x)=>s+x*x,0);
const edges = controls(lab).flatMap(c => (c.seg?.map(([v])=>v) ?? [c.min,c.max]).map(v=>({ [c.k]:v })));

test('기본값·프리셋·조절 양끝에서 Parseval, 역변환과 실제 필터 출력의 에너지', () => {
  for (const q of [{}, ...lab.presets.map(([,q])=>q), ...edges]) {
    const { raw, filtered, p, distance } = run(q);
    const v = raw.map((a,i) => p.window === 'rect' ? a :
      a*Math.sin(Math.PI*(i%64)/64)**2*Math.sin(Math.PI*Math.floor(i/64)/64)**2);
    const { re,im } = fft2(v);
    // 양수 4096개를 순차 합산할 때의 상대 반올림 오차 한계.
    assert.ok(Math.abs((energy(re)+energy(im))/4096/energy(v)-1) < 4096*Number.EPSILON);
    const back = fft2(re,im,true);
    assert.ok(back.re.every((x,i)=>Math.abs(x-v[i]) < 1e-12));
    assert.ok(back.im.every(x=>Math.abs(x)<1e-12));
    for (let i = 0; i < v.length; i++) if (distance[i] <= p.radius**2) re[i] = im[i] = 0;
    assert.ok(Math.abs((energy(re)+energy(im))/4096/energy(filtered)-1)<4096*Number.EPSILON);
  }
});

test('순수 사인의 ±8 빈만 지우면 0이며 세 고조파도 각각 제거된다', () => {
  const {distance} = run({pitch:8, angle:0, count:1});
  const sine = Float64Array.from(distance,(_,i)=>Math.sin(2*Math.PI*(i%64)/8));
  const {re,im} = fft2(sine);
  assert.equal(distance.filter(d=>!d).length,2);
  for (const j of [8,56]) {
    assert.equal(distance[j],0);
    assert.equal(Math.abs(im[j]),2048);
    re[j] = im[j] = 0;
  }
  assert.ok(fft2(re,im,true).re.every(x=>Math.abs(x)<1e-14));
  const q = { pitch:8, angle:0 };
  assert.ok(Math.abs(run(q).m.residual-100*(18**2+10**2)/(42**2+18**2+10**2))<1e-12);
  assert.ok(run({...q,count:3}).m.residual<1e-24);
});

test('비정수 주기의 누설과 한 창의 주엽 확장, 넓은 노치의 결함 손실', async () => {
  await checkLab(lab,'i_freq.js');
  const rect = run({count:3}), hann = run({count:3,window:'hann'});
  assert.ok(rect.m.residual>4 && hann.m.residual>rect.m.residual);
  assert.ok(hann.curve[2][1] < rect.curve[2][1]/10);
  for (const { curve } of [rect,hann]) for (let i = 1; i < curve.length; i++) {
    assert.ok(curve[i][1] < curve[i-1][1] && curve[i][2] < curve[i-1][2]);
  }
  const passes = q => { const r=run(q); return lab.goal.ok(r.m,r.p); };
  assert.ok(!passes({}) && edges.every(q=>!passes(q)) && lab.presets.some(([,q])=>passes(q)));
  assert.ok(!passes({count:3,window:'hann',radius:6}));
});
