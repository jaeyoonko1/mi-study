import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const base = 'web/src/practice/p_klarf';
const python = process.env.MI_TEST_PYTHON || '.venv/Scripts/python.exe';
const options = { skip: !existsSync(python) && 'MI_TEST_PYTHON 또는 로컬 .venv 필요' };
const source = readFileSync(base + '.py', 'utf8').replaceAll('\r', '');
const output = readFileSync(base + '.txt', 'utf8').replaceAll('\r', '');
function run(input) {
  const result = spawnSync(python, ['-B', '-X', 'utf8', '-'], { input, encoding: 'utf8', timeout: 10000 });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  return result.stdout.replaceAll('\r', '');
}

test('p_klarf 기본 출력과 강의 풀이의 과제 판정', options, () => {
  assert.equal(run(source), output);
  assert.match(output, /과제 미달\n$/);
  const solved = source.replace('ALIGN = False', 'ALIGN = True').replace('RADIUS = 20', 'RADIUS = 4');
  assert.match(run(solved), /과제 달성\n$/);
});

test('반지름 150 mm의 현 길이와 12 mm 창의 균일 후보 수', () => {
  const angle = .01*Math.PI/180;
  assert.equal(Math.hypot(150000*(1-Math.cos(angle)),150000*Math.sin(angle)).toFixed(2),'26.18');
  assert.equal((8*9*Math.PI*4**2/12000**2).toFixed(7),'0.0000251');
  assert.doesNotMatch(output, /[\\/][\w.-]+\.(?:txt|py|klarf)\b/i);
});

test('비정방 피치, 단위 왕복과 잘림·레코드 수·열·범위 오류 거부', options, () => {
  run(`import runpy
import numpy as np
m = runpy.run_path('${base}.py')
parse, encode = m['parse'], m['encode']
s = """FileVersion DEMO;
DiePitch 2000 3000;
DieOrigin 120 80;
SampleCenterLocation 6000 6000;
DefectRecordSpec 4 i j u v;
DefectList
0 4 1480 620;
SummaryList 1;"""
assert parse(s,'µm')[0] == -4400+6700j
for unit in ('µm','nm'):
    for a in (np.array([],complex),np.array([-5880-5920j, 23.5+90j, -8000-3000j])):
        assert np.array_equal(parse(encode(a,unit),unit),a)
for bad in [s[:-1],s[:s.index('SummaryList')],s.replace('List 1','List 2'),
            s.replace('i j','j i'),s.replace('1480','nan'),s.replace('1480','2000'),
            s.replace('1480',''),s.replace('2000 3000','0 3000'),s.replace('0 4 ','0 4.5 ')]:
    try:
        parse(bad,'µm')
    except ValueError:
        continue
    raise AssertionError('잘못된 입력을 허용함')`);
});

test('닮음 변환 해석해와 퇴화 마크, 일대일 충돌과 경계 포함', options, () => {
  run(`import runpy
import numpy as np
m = runpy.run_path('${base}.py')
fit, match = m['fit'], m['match']
a = np.array([-2+1j, 2-1j, 0j])
assert fit(a,2j*a+5) == (2j,5)
for x,y in [(a,a[:1]),(a*0,a),(a,a*0)]:
    try:
        fit(x,y)
    except ValueError:
        continue
    raise AssertionError('퇴화 마크를 허용함')
assert match(a,a,0) == [(0,0),(1,1),(2,2)]
assert match(a,a[:0],100) == []
assert match(np.array([0,2]),np.array([1]),1) == [(0,0)]
assert match(np.array([0,2]),np.array([2,2]),0) == [(1,0)]
assert match(np.array([0]),np.array([3+4j]),5) == [(0,0)]
assert match(np.array([0]),np.array([3+4j]),4.99) == []`);
});

test('전체 거리 범위에서 잔차와 오짝, 좌표 실수 네 가지 및 지도 방향', options, () => {
  run(`import runpy
import numpy as np
m = runpy.run_path('${base}.py')
study = m['study']
for r in [0,1,4,20,100]:
    a,b,pairs,hits,chance,s,t = study(True,r,'정상')
    # B의 축별 기록 간격은 10⁻⁶ nm이므로 평면 반올림 오차는 10⁻⁹ µm 미만이다.
    np.testing.assert_allclose(abs(a[:7]-b[:7]),[.5,.9,1.5,2,2.5,3,8],rtol=0,atol=1e-9)
    assert hits == {0:0,1:2,4:6,20:6,100:6}[r]
    assert len(pairs)-hits == (r>8)
    assert np.isclose(chance,8*(9/144)*np.pi*(r/1000)**2,rtol=1e-15,atol=0)
    if r == 4:
        assert m['wafer_map'](a,b,pairs)[1] == 'C C . C C .'
assert not study(False,20,'정상')[2]
for mode in ('노치','원점','단위','Y축'):
    assert not study(True,4,mode)[2]`);
});
