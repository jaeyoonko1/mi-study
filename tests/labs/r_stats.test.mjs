import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, defaults } from '../../web/src/contract.js';
import { register, summarize, sample, inspect } from '../../web/src/labs/r_stats.js';

const lab = register({});
const run = patch => inspect({ ...defaults(lab), ...patch });
const pass = patch => { const r = run(patch); return lab.goal.ok(r.m, r.p); };

test('표준정규 표본의 보정 MAD는 σ에 수렴한다', () => {
  // MAD의 모집단 값은 Φ⁻¹(.75). 표본 중앙값의 점근 표준오차는 1/(2√n f),
  // f는 |Z|의 밀도이다. 대칭이므로 중심 추정의 일차 기여는 0이다.
  const q = .6744897501960817, f = Math.sqrt(2/Math.PI)*Math.exp(-q*q/2);
  assert.equal((1/q).toFixed(4), '1.4826');
  for (const n of [10000, 160000]) {
    const a = summarize(sample(n, 7));
    assert.ok(Math.abs(a.scale - 1.4826*q) < 5*1.4826/(2*Math.sqrt(n)*f));
  }
});

test('한 점이 평균을 밀고, 절반 미만의 교체는 중앙값을 정상 범위 안에 둔다', () => {
  for (const x of [100, 1e6, 1e12]) {
    const a = summarize([1, 2, 3, 4, 5, x]);
    assert.equal(a.mean, (15+x)/6);
    assert.equal(a.median, 3.5);
    assert.equal(summarize([1, 2, 3, 4, x, x]).median, 3.5);
    assert.equal(summarize([1, 2, 3, x, x, x]).median, (3+x)/2);
  }
  assert.equal(summarize([1, 1, 1, 7]).scale, 0);
});

test('자기 자신을 포함한 표본 표준편차의 z 상한은 (n−1)/√n이다', () => {
  for (const n of [3, 5, 10, 40, 100]) {
    const a = summarize([n, ...Array(n-1).fill(0)]);
    assert.equal(a.sd, Math.sqrt(n));
    assert.equal((n-a.mean)/a.sd, (n-1)/Math.sqrt(n));
  }
  const r = run({ shift: 20, k: 3 });
  assert.equal(r.m.zMiss, 1);
  assert.equal(r.m.madMiss, 0);
  assert.ok(r.curve.every(([x,z]) => z <= 9/Math.sqrt(10)));
});

test('기본값·프리셋·양 끝의 모든 판정을 원자료 순위와 제곱합으로 재계산한다', async () => {
  await checkLab(lab, 'r_stats.js');
  const corners = [];
  for (const n of [10,100]) for (const rate of [0,60]) for (const shift of [0,20])
    for (const k of [1,5]) corners.push({n, rate, shift, k});
  for (const patch of [{}, ...lab.presets.map(x => x[1]), ...corners]) {
    const { values, count, p, m, curve } = run(patch);
    assert.equal(count, p.n*p.rate/100);
    const mid = list => {
      list.sort((a,b) => a-b);
      return (list[p.n/2-1]+list[p.n/2])/2;
    };
    const center = mid([...values]), mad = mid(values.map(x => Math.abs(x-center)));
    // Σᵢ<ⱼ (xᵢ−xⱼ)² = n Σᵢ (xᵢ−平均)²
    let pairs = 0;
    values.forEach((x,i) => { for (let j=0; j<i; j++) pairs += (x-values[j])**2; });
    const sd = Math.sqrt(pairs/(p.n*(p.n-1))), mean = values.reduce((a,b) => a+b)/p.n;
    const [,z,robust] = curve[p.shift*2];
    // 양수인 쌍별 제곱합의 덧셈 횟수로 상대 반올림 오차를 제한한다.
    const terms = p.n*(p.n-1)/2;
    const expected = Math.abs(values[0]-mean)/sd;
    assert.ok(Math.abs(z-expected) <= terms*Number.EPSILON*expected);
    assert.equal(robust, Math.abs(values[0]-center)/(1.4826*mad));
    for (const [key,c,s] of [['z',mean,sd], ['mad',center,1.4826*mad]]) {
      const hit = values.map(x => Math.abs(x-c) > p.k*s);
      assert.equal(m[key+'Miss'], hit.slice(0,count).filter(v => !v).length);
      assert.equal(m[key+'FP'], hit.slice(count).filter(Boolean).length);
    }
    assert.equal(curve[p.shift*2][0], p.shift);
  }
});

test('오염과 표본 수를 고정하면 낮은 배수는 과검, 높은 배수는 미검을 만든다', () => {
  const p = { n: 40, k: 3 };
  assert.ok(pass(p) && lab.presets.some(([,patch]) => pass(patch)));
  assert.equal(run(p).m.zMiss, 4);
  assert.equal(run({ ...p, k: 2 }).m.madFP, 1);
  assert.equal(run({ ...p, k: 5 }).m.madMiss, 1);
  assert.ok(run({ n: 40, k: 1 }).m.madFP > 0);
  assert.ok(!pass({}) && !pass({ k: 3 }) && !pass({ n: 100 }));
  for (const n of [10,20,30,40,50,60,70,80,90,100]) assert.ok(!pass({ n }));
  for (const patch of [{ rate: 0 }, { shift: 20 }, { k: 1 }, { k: 5 }]) assert.ok(!pass({ ...p, ...patch }));
});
