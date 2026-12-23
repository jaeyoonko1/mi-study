import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const base = 'web/src/practice/n_found';
const python = process.env.MI_TEST_PYTHON || '.venv/Scripts/python.exe';
const options = { skip: !existsSync(python) && 'MI_TEST_PYTHON 또는 로컬 .venv 필요' };
const source = readFileSync(base + '.py', 'utf8').replaceAll('\r', '');
const output = readFileSync(base + '.txt', 'utf8').replaceAll('\r', '');
function run(input) {
  const result = spawnSync(python, ['-B', '-X', 'utf8', '-'], { input, encoding: 'utf8', timeout: 10000 });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  return result.stdout.replaceAll('\r', '');
}

test('n_found 기본 출력과 강의 풀이의 과제 판정', options, () => {
  assert.equal(run(source), output);
  assert.match(output, /과제 미달\n$/);
  const solved = source.replace('THRESHOLD = 0.5', 'THRESHOLD = 0.8').replace('AUDIT = 40', 'AUDIT = 160');
  assert.match(run(solved), /과제 달성\n$/);
});

test('같은 문턱과 시간에서 보정과 과신의 차이, 전수 검수 비용', () => {
  const [good, bad] = output.split('\n과신\n');
  assert.match(good, /36분 .*잔류 16건 .*100.0% .*124\/128/);
  assert.match(bad, /36분 .*잔류 90건 .*86.0% .*0\/128/);
  for (const rows of [good, bad]) assert.match(rows, /100분 .*잔류 0건 .*통과 0\/128/);
});

test('초기하 구간을 작은 모집단의 전수 열거와 대조하고 실제 양 끝의 꼬리를 검산한다', options, () => {
  run(`import runpy
from itertools import combinations
from math import comb
m = runpy.run_path('${base}.py')
ci = m['interval']
for N in range(10):
    for n in range(N+1):
        samples = list(combinations(range(N), n))
        for k in range(n+1):
            valid = []
            for K in range(N+1):
                hits = [sum(i < K for i in sample) for sample in samples]
                if 40*min(sum(x<=k for x in hits),sum(x>=k for x in hits)) >= len(samples):
                    valid.append(K)
            assert ci(N,n,k) == (min(valid),max(valid))
assert ci(800,160,4) == (7,47)
for K in (6,7,47,48):
    # 전체 K건을 감사 160칸과 비감사 640칸에 배치한다.
    weights = [comb(160,i)*comb(640,K-i) for i in range(K+1)]
    accepted = 40*min(sum(weights[:5]),sum(weights[4:])) >= comb(800,K)
    assert accepted == (7 <= K <= 47)
assert ci(800,800,16) == (16,16)
assert ci(800,40,0)[1] > 60`);
});

test('128개 시드의 조건부 오류 수, 문턱 등호, 감사와 학습 분리', options, () => {
  run(`import runpy
import numpy as np
m = runpy.run_path('${base}.py')
for seed in range(100,228):
    for confident in [True,False]:
        x, y, auto, score, test = m['labeler'](seed,confident)
        assert (y & ~auto).sum() == 60 and (~y & auto).sum() == 40
        assert (score==.58).sum() == 200
        assert ((score==.98) & (y!=auto)).sum() == (90 if confident else 16)
        def check(t, n):
            return m['review'](seed,t,n,confident)
        assert check(0,40) == check(.58,40)
        assert check(.8,40)[:3] == (24,90 if confident else 16,check(.98,160)[2])
        assert check(.8,320)[0] == 52 and not check(.8,320)[-1]
        assert check(1,160) == (100,0,1,0,0,0,0,0,False)
        if confident:
            assert check(.8,160)[2] == check(0,40)[2]
        else:
            assert check(.8,160)[2] > check(0,40)[2]
counts = [sum(m['review'](s,.8,160,False)[-1] for s in range(start,start+128))
          for start in range(1000,4000,256)]
assert (len(counts), min(counts), max(counts)) == (12,123,127)`);
});
