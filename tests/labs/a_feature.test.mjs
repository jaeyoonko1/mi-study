import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const path='web/src/practice/a_feature';
const output=readFileSync(path+'.txt','utf8').replaceAll('\r','');
const python=process.env.MI_TEST_PYTHON || '.venv/Scripts/python.exe';

test('서로 다른 두 쌍을 뽑을 때 목표 확률의 최소 반복 횟수',()=>{
  const success=(40/100)*(39/99);
  const prob=k=>1-(1-success)**k;
  assert.ok(prob(26)<.99 && prob(27)>=.99);
  assert.match(output,/RANSAC 27회/);
  assert.equal(Math.ceil(Math.log(.01)/Math.log(1-.4**2)),27);
});

test('마크 면적과 비율 검사 조건을 동시에 지킨 경우에만 12회 성공한다',()=>{
  const rows=[...output.matchAll(/마크 (\d+) px · 비율 ([.\d]+) \| 비율 통과 (\d+)쌍 \| 합의 (\d+)쌍 \| 정답 (\d+)회 \| 한 피치 (\d+)회 \| 기타 (\d+)회/g)];
  assert.equal(rows.length,5);
  for(const [,width,ratio,pairs,votes,hits,slips,other] of rows){
    assert.equal(+hits + +slips + +other,12);
    assert.ok(+votes<=+pairs);
    if(+width===0) assert.ok(+slips===12 && votes/pairs>.95);
    if(+width===72) assert.equal(+hits,12);
    assert.equal(+width<=66 && +hits===12,+width===66 && +ratio===.85);
  }
  assert.match(output,/선택 0 px · 비율 0.75 · 과제 미달/);
});

test('NumPy 실습의 실제 출력과 코너·동점·회전·배율·이상치·퇴화 입력',
  {skip:!existsSync(python) && 'MI_TEST_PYTHON 또는 로컬 .venv 필요'},()=>{
    const run=source=>{
      const r=spawnSync(python,['-B','-X','utf8','-c',source],{encoding:'utf8'});
      assert.equal(r.status,0,r.stderr);
      return r.stdout.replaceAll('\r','');
    };
    assert.equal(run("import runpy; runpy.run_path('"+path+".py',run_name='__main__')"),output);
    const check=run(`import runpy
import numpy as np
ns = runpy.run_path('${path}.py')
features, matches, fit = [ns[k] for k in ('features', 'matches', 'ransac')]
image = np.zeros((40,40))
assert not len(features(image)[0])
image[:,20:] = 180
assert not len(features(image)[0])
image[:20] = 0
points, bits = features(image)
assert len(points) == 1 and bits.shape == (1,128)
assert not len(matches(bits, np.repeat(bits, 2, axis=0), .75)[0])
assert not len(matches(bits, bits, .75)[0])
assert len(matches(bits, np.stack([bits[0], ~bits[0]]), .75)[0]) == 1
x = np.arange(10)+1j*np.arange(10)**2
y = (1+1j)*x+4-3j
y[0] = 1000j
assert fit(x, x*0, 7) is None and fit(x[:1], y[:1], 7) is None
for seed in range(12):
    a,b,n = fit(x,y,seed)
    assert abs(a-1-1j)<1e-13 and abs(b-4+3j)<1e-13 and n==9
assert ns['trials'](.99,100,100)==1
for seed in range(100,112):
    assert ns['inspect'](seed,0,.75)[0]=='한 피치'
    assert ns['inspect'](seed,66,.85)[0]=='정답'
print('ok')`);
    assert.equal(check.trim(),'ok');
  });
