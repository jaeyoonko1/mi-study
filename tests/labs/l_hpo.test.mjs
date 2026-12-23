import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const base = 'web/src/practice/l_hpo';
const python = process.env.MI_TEST_PYTHON || '.venv/Scripts/python.exe';
const options = { skip: !existsSync(python) && 'MI_TEST_PYTHON 또는 로컬 .venv 필요' };
const source = readFileSync(base + '.py', 'utf8').replaceAll('\r', '');
const output = readFileSync(base + '.txt', 'utf8').replaceAll('\r', '');
function run(input) {
  const result = spawnSync(python, ['-B', '-X', 'utf8', '-'], { input, encoding: 'utf8', timeout: 10000 });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  return result.stdout.replaceAll('\r', '');
}

test('l_hpo 기본 출력과 강의 풀이의 과제 판정', options, () => {
  assert.equal(run(source), output);
  assert.match(output, /과제 미달\n$/);
  const solved = source.replace('SCALE = "선형"', 'SCALE = "로그"').replace('REPEATS = 1', 'REPEATS = 4');
  assert.match(run(solved), /과제 달성\n$/);
});

test('독립 추출의 여사건과 48회 예산에서 가능한 반복 수', () => {
  const miss = n => Array(n).fill(.9).reduce((p, x) => p*x, 1);
  assert.equal((100*(1-miss(12))).toFixed(2), '71.76');
  assert.equal((100*(1-miss(6))).toFixed(2), '46.86');
  assert.equal(24+12+6*2, 12*4);
  assert.equal(output.match(/\| 48회 /g).length, 5);
});

test('능형 회귀의 정상 방정식, 감쇠 극한, 눈금과 반감 탈락 순서', options, () => {
  run(`import runpy
import numpy as np
m = runpy.run_path('${base}.py')
fit, coverage = m['fit'], m['coverage']
assert coverage(.5, 0) == coverage(0, 10) == 0
assert coverage(1, 1) == 1 and coverage(.5, 3) == 7/8
u = np.array([0, .5, 1])
np.testing.assert_allclose(m['candidates'](u, '로그'), [.001, 1, 1000])
np.testing.assert_allclose(m['candidates'](u, '선형'), [.001, 500.0005, 1000])
y = np.arange(8.)
assert np.array_equal(fit(y, np.zeros(2)), y)
assert np.max(fit(y, np.full(2, 1e12))) < 7e-12
for a, b in [(.001, 1000), (1000, .001), (.1, 1)]:
    w = fit(y, np.array([a, b]))
    np.testing.assert_allclose(w*(1+np.array([a]*4+[b]*4)), y, rtol=2e-16)
# 첫 묶음은 감쇠가 작은 0,1만 남긴다. 뒤 묶음은 탈락한 3을 되살릴 수 없다.
data = np.zeros((3, 4, 8))
data[0] = 1
data[1, 0] = 1
data[1, 1:] = -1
params = np.repeat(np.array([[0.], [1.], [3.], [9.]]), 2, axis=1)
v, a, cost, winner = m['search'](data, params, (1, 2, 4))
assert (v, a, cost, winner) == (1.75, .25, 8, 1)
data[2] = 99
assert m['search'](data, params, (1, 2, 4))[3] == winner`);
});

test('256개 시드에서 반복 전후의 낙관과 동일 비용, 과제의 양끝', options, () => {
  run(`import runpy
import numpy as np
m = runpy.run_path('${base}.py')
for scale in ('로그', '선형'):
    for r in (1, 2, 4, 8):
        runs = [m['experiment'](s, scale, r) for s in range(100, 356)]
        assert all(row[2] == 48 for run in runs for row in run.values())
        def stats(name):
            v, a = np.array([run[name][:2] for run in runs]).T
            return a.mean(), (a-v).mean(), a.std(ddof=1)
        avg, gap, sd = stats('선택')
        assert (avg <= 1.85 and abs(gap) <= .12 and m['coverage'](.1, 48//r) >= .7) == (scale == '로그' and r == 4)
        assert stats('한 번씩')[1] > stats('무작위')[1] > 0
        assert stats('한 번씩')[2] > stats('무작위')[2]
        assert stats('연속 반감')[1] > 0
for start in range(1000, 4000, 256):
    scores = np.array([m['experiment'](s, '로그', 4)['선택'][:2] for s in range(start,start+256)])
    v, a = scores.mean(axis=0)
    assert a <= 1.85 and abs(a-v) <= .12`);
});
