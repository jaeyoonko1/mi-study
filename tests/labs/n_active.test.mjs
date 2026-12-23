import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const base = 'web/src/practice/n_active';
const python = process.env.MI_TEST_PYTHON || '.venv/Scripts/python.exe';
const options = { skip: !existsSync(python) && 'MI_TEST_PYTHON 또는 로컬 .venv 필요' };
const source = readFileSync(base + '.py', 'utf8').replaceAll('\r', '');
const output = readFileSync(base + '.txt', 'utf8').replaceAll('\r', '');
function run(input) {
  const result = spawnSync(python, ['-B', '-X', 'utf8', '-'], { input, encoding: 'utf8', timeout: 10000 });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  return result.stdout.replaceAll('\r', '');
}

test('n_active 기본 출력과 강의 풀이의 과제 판정', options, () => {
  assert.equal(run(source), output);
  assert.match(output, /과제 미달\n$/);
  const solved = source.replace('EXPLORE = 0', 'EXPLORE = 1').replace('BUDGET = 12', 'BUDGET = 20');
  assert.match(run(solved), /과제 달성\n$/);
});

test('모든 예산에서 훈련과 무작위 평가를 구분하고 20장 결과를 복원한다', () => {
  assert.match(output, /학습 정확도 100.0% · 무작위 평가 결함률 51.0%/);
  const rows = [...output.matchAll(/^(\d+)장 \| (\d+)\/64 \| ([\d.]+)% \| ([\d.]+)%/gm)];
  assert.equal(rows.length, 36);
  for (let i=0; i<4; i++) {
    const curve = rows.slice(i*9, i*9+9);
    assert.deepEqual(curve.map(r=>+r[1]), [4,8,12,16,20,24,28,32,36]);
    assert.ok(curve.every((r,j)=>!j || +r[2]>=+curve[j-1][2]));
  }
  assert.deepEqual(rows.filter(r=>r[1]==='20').map(r=>r.slice(2).map(Number)),
    [[17,27.6,92.3], [0,0,95.1], [64,100,96.1], [64,100,96.5]]);
});

test('거리 해석해, 중복 없는 선택과 희귀 분모 0 처리', options, () => {
  run(`import runpy
import numpy as np
m = runpy.run_path('${base}.py')
z = np.array([-.5+.6j, -3+3.5j, .2j, -.2j, .4j, 100j])
d = np.stack([abs(z-(-1.9+.6j)), abs(z-(.9+.6j))])
free = np.array([True]*5+[False])
np.testing.assert_allclose(d[:,1]**2,[9.62,23.62])
for n in range(-1,5):
    ids = m['choose'](d,free,z,n,np.random.default_rng(2))
    assert len(set(ids)) == 4 and free[ids].all()
    if n != -1:
        assert ids[0] == (0 if n == 0 else 1)
assert m['summarize'](np.zeros((2,8)))[1] is None
assert not m['goal'](np.zeros((2,8)))`);
});

test('64개 시드에서 경계 선택의 누락, 탐색의 회복과 평가 자료 격리', options, () => {
  run(`import runpy
import numpy as np
m = runpy.run_path('${base}.py')
runs = []
for s in range(100,164):
    data = m['dataset'](s)
    assert not data[2][:4].any()
    assert data[2][4:404].any()
    curves = np.array([m['curve'](data,n,s) for n in (0,1,4,-1)])
    assert (curves[0,:,1:3] == 0).all()
    assert (curves[1:,0,1] == 0).all()
    assert (curves[1:3,1:,1] == 1).all()
    assert (curves[:,:,7] == 1).all()
    runs.append(curves)
    changed = tuple(a.copy() for a in data)
    changed[0][404:] = 100j
    changed[1][404:] = False
    changed[2][404:] = False
    other = m['curve'](changed,1,s)
    assert np.array_equal(curves[1][:,[0,1,5,7]],other[:,[0,1,5,7]])
runs = np.array(runs)
assert not m['goal'](runs[:,0,4]) and not m['goal'](runs[:,1,2])
assert m['goal'](runs[:,1,4]) and m['goal'](runs[:,2,4])
assert not m['goal'](runs[:,1,-1])
assert runs[:,1,4,4].mean() > runs[:,0,4,4].mean() > runs[:,3,4,4].mean()
failures = []
for start in range(1000,4000,256):
    rows = np.array([m['curve'](m['dataset'](s),1,s)[4] for s in range(start,start+64)])
    if not m['goal'](rows):
        failures.append((start, f'{rows[:,4].mean():.2%}'))
assert failures == [(2280, '95.97%')]`);
});
