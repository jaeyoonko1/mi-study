import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, defaults } from '../../web/src/contract.js';
import { register, sample } from '../../web/src/labs/o_sampling.js';

const lab = register({});
const run = patch => sample({ ...defaults(lab), ...patch });
const close = (a,b) => assert.ok(Math.abs(a-b) < 1e-12, `${a} ≠ ${b}`);

test('수평축은 |f − round(f/fs) fs|로 접힌다. 정수배는 직류다', () => {
  for (const pitch of [500, 625, 750, 800, 1500, 2000]) {
    const { m, pixels } = run({ pitch });
    const f = 1000/pitch, fs = 1000/750;
    close(m.fold, Math.abs(f-Math.round(f/fs)*fs));
    if (pitch === 750) {
      assert.ok(pixels.every(v => v === pixels[0]));
      assert.equal(m.period, 0);
    }
  }
  assert.equal(run({ pitch: 1500 }).m.margin, 0);
});

test('같은 피치에서 회전하면 두 주파수 벡터의 차가 커져 모아레 주기가 짧아진다', () => {
  const period = angle => run({ px: 800, angle }).m.period;
  for (const angle of [5, 10, 20]) close(period(angle), .8/(2*Math.sin(angle*Math.PI/360)));
  assert.ok(period(5) > period(10));
  close(run({ angle: 90 }).m.fold, run({}).m.fold);
});

// Test-only radix-2 FFT, applied to rows then columns of the actual image.
function fft(z) {
  if (z.length === 1) return z;
  const even = fft(z.filter((_,i) => !(i%2))), odd = fft(z.filter((_,i) => i%2));
  return z.map((_,i) => {
    const j = i % even.length, a = -2*Math.PI*i/z.length;
    const [x,y] = odd[j], c = Math.cos(a), s = Math.sin(a);
    return [even[j][0]+x*c-y*s, even[j][1]+x*s+y*c];
  });
}

test('2차원 FFT 최고점은 접힌 두 축의 예측과 한 빈의 절반 이내에서 일치한다', () => {
  for (const angle of [0, 15, 45]) {
    const { n, pixels, fx, fy, p } = run({ angle, px: 900 });
    const rows = Array.from({ length: n }, (_,y) => fft(Array.from(
      pixels.subarray(y*n, (y+1)*n), v => [v-.5, 0])));
    let max = -1, peak;
    for (let x = 0; x < n; x++) {
      fft(rows.map(row => row[x])).forEach(([a,b], y) => {
        if (a*a+b*b > max) {
          max = a*a+b*b;
          peak = [x,y].map(i => (i > n/2 ? i-n : i)*1000/(n*p.px));
        }
      });
    }
    const half = 500/(n*p.px);
    assert.ok([1,-1].some(sign => Math.abs(peak[0]-sign*fx) <= half &&
      Math.abs(peak[1]-sign*fy) <= half));
  }
});

test('블러와 개구 평균은 진폭만 줄이고 같은 시야에서 표본 간격을 반으로 줄이면 화소 수가 네 배다', async () => {
  await checkLab(lab, 'o_sampling.js');
  const a = run({ px: 400, blur: 0 }), b = run({ px: 400, blur: 80 });
  close(a.m.contrast, 2/Math.PI);
  close(b.m.contrast/a.m.contrast, Math.exp(-2*Math.PI**2*.1**2));
  assert.ok(run({ px: 400, blur: 0, fill: 64 }).m.contrast > a.m.contrast);
  assert.equal(a.m.fold, b.m.fold);
  assert.equal(a.m.mp, 4*run({ px: 800 }).m.mp);
  assert.equal(a.m.field, 1.6384);
  assert.equal(run({ px: 800, blur: 0 }).m.contrast, 0);
  const passes = patch => { const r = run(patch); return lab.goal.ok(r.m, r.p); };
  assert.ok(!passes({}) && !passes({ px: 200 }) && !passes({ blur: 0 }));
  assert.ok(lab.presets.some(([, patch]) => passes(patch)));
});
