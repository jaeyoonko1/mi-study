import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const python=process.env.MI_TEST_PYTHON || '.venv/Scripts/python.exe';
const path='web/src/practice/o_ipu';
const output=readFileSync(path+'.txt','utf8').replaceAll('\r','');
const needsPython={skip:!existsSync(python) && 'MI_TEST_PYTHON 또는 로컬 .venv 필요'};
function execute(code) {
  const r=spawnSync(python,['-B','-X','utf8','-c',code],{encoding:'utf8'});
  assert.equal(r.status,0,r.stderr);
  return r.stdout.replaceAll('\r','');
}

test('기본 스트림과 프레임의 크기, 첫 판정과 두 순서 변경',()=>{
  assert.match(output,/250×122 px · 후보 679 px · 불일치 0 px/);
  assert.match(output,/133 px 차이 · 임계값 먼저 244 px 차이/);
  assert.match(output,/8줄 · 4076 B .*7줄 · 70.00 µs/);
  assert.match(output,/과제 미달/);
});

test('실제 출력과 예산 풀이를 대조한다',needsPython,()=>{
  assert.equal(execute("import runpy; runpy.run_path('"+path+".py',run_name='__main__')"),output);
  const solved=execute(`import runpy
f = runpy.run_path('${path}.py')['main']
f.__globals__.update(K=9,WIDTH=222)
f()`);
  assert.match(solved,/불일치 0 px/);
  assert.match(solved,/12줄 · 5292 B .*11줄 · 110.00 µs/);
  assert.match(solved,/81848 B\/장/);
  assert.match(solved,/과제 달성/);
});

test('홀수 창의 첫 산출 시점, 전 화소, 임계값 등호, 보정과 버퍼 산식',needsPython,()=>{
  execute(`import runpy
import numpy as np
ns=runpy.run_path('${path}.py')
frame,stream,scene,budget=[ns[k] for k in ('frame','stream','scene','budget')]
for w,k in [(192,3),(256,5),(222,9),(220,11),(256,15)]:
    data=scene(w)
    rows=iter(list(zip(*data)))
    result=stream(rows,k,965)
    first=next(result)
    assert rows.__length_hint__()==128-k-2
    out=np.stack([first,*result])
    assert out.shape==(127-k,w-k-1)
    assert np.array_equal(out,frame(data,k,965))
    ring,peak,a,b,extra=budget(w,k,100000)
    assert ring==np.empty((3,w),'u2').nbytes+np.empty((k,w-2),'u2').nbytes
    assert peak==2*data[0].nbytes and a==data[0].nbytes and b==out.nbytes
    assert extra==4*(128*w+126*(w-2)+out.size)
    assert (w>=220 and k>=9 and ring<=5500 and a+b<=82000)==(w==222)
a=np.full((9,9),1000,'u2')
z=np.zeros_like(a)
assert not frame((a,z,a),5,1000).any()
assert frame((a,z,a),5,1001).all()
assert not ns['ffc'](z,a,2*a).any()
assert ns['box'](np.full_like(a,65535),5).min()==65535
with np.testing.assert_raises(ValueError):
    ns['ffc'](a,a,a)`);
});
