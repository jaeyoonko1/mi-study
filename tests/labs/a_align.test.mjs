import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, checkLab } from '../../web/src/contract.js';
import { register, align, ncc } from '../../web/src/labs/a_align.js';

const lab = register({});
const run = patch => align({ ...defaults(lab), ...patch });
const clean = { dx: 3, dy: -2, noise: 0, angle: 0, key: 100, radius: 12 };

test('NCC는 양의 이득과 오프셋에 불변이고 반전은 부호를 바꾼다', () => {
  const a = [4, 7, 1, 9], b = [1, -2, 8, 4];
  for (const gain of [.5, 2, -1])
    assert.ok(Math.abs(ncc(a, b.map(x => x*gain+80))-Math.sign(gain)*ncc(a,b)) < 1e-14);
  assert.equal(ncc(a, [1,1,1,1]), null);
});

test('세 방법의 정수 이동과 탐색 경계, 회전과 잡음에 따른 피크 저하', () => {
  for (const method of ['ncc','shape','phase']) {
    const p = { ...clean, method };
    const r = run(p);
    assert.equal(r.m.error, 0);
    assert.ok(run({ ...p, radius: 2 }).m.error >= 1);
    assert.ok(run({ ...p, angle: 12 }).m.peak < r.m.peak);
    assert.ok(run({ ...p, noise: 10 }).m.peak < r.m.peak);
  }
});

test('키가 없는 완전 격자에서 한 피치 떨어진 두 피크는 동점이다', () => {
  for (const method of ['ncc','shape','phase']) for (const pitch of ['6','9','12']) {
    const r = run({ ...clean, pitch, method, key: 0 });
    const score = x => r.map[(12-2)*25+12+x];
    assert.ok(Math.abs(score(3)-score(3-Number(pitch))) < 1e-12);
    assert.equal(r.m.gap, 0);
  }
});

test('대역 제한 키의 위상상관은 0.05 px 격자 이동을 복원한다', () => {
  for (const dx of [-5.45, -.5, .25, 3.4, 6]) {
    const r = run({ ...clean, method: 'phase', dx, dy: 1.35 });
    assert.ok(r.m.error < 1e-12);
  }
});

test('순환 패치의 실제 점수와 닫힌 형태의 격자 위상 합을 대조한다', () => {
  for (const pitch of ['6','9','12']) for (const radius of [2,15]) {
    const p={...clean, key:0, pitch, radius, dx:-5.25, dy:2.35};
    const r=run({...p,method:'phase'});
    // DC를 제외하면 ±1/피치에 있는 가로·세로 네 성분만 남는다.
    const k=2*Math.PI/Number(pitch), n=2*radius+1;
    r.map.forEach((score,i)=>{
      const x=i%n-radius, y=Math.floor(i/n)-radius;
      const exact=(Math.cos(k*(x-p.dx))+Math.cos(k*(y-p.dy)))/2;
      assert.ok(Math.abs(score-exact)<1e-12);
    });
  }
  const a=run({...clean,gain:.5,offset:-20}), b=run({...clean,gain:1.5,offset:20});
  a.map.forEach((v,i)=>assert.ok(Math.abs(v-b.map[i])<1e-12));
});

test('기본값과 프리셋 및 조절 양 끝에서 지도 크기와 실제 오차를 재계산한다', () => {
  const edges=lab.groups.flatMap(g=>g.c).flatMap(c=>
    (c.seg ? c.seg.map(([v])=>v) : [c.min,c.max]).map(v=>({[c.k]:v})));
  for(const patch of [{},...lab.presets.map(([,p])=>p),...edges]) {
    const {m,p,map,x,y}=run(patch);
    assert.equal(map.length,(2*p.radius+1)**2);
    assert.ok(map.every(v=>Number.isFinite(v) && Math.abs(v)<=1+1e-12));
    assert.ok(Math.abs(m.peak-Math.max(...map))<1e-12);
    assert.ok(Math.abs(x)<=p.radius && Math.abs(y)<=p.radius);
    assert.equal(m.error,Math.hypot(x-p.dx,y-p.dy));
  }
});

test('계약과 과제는 좁은 범위, 넓은 범위, 모호한 피크를 구분한다', async () => {
  await checkLab(lab, 'a_align.js');
  const pass = p => { const r = run(p); return lab.goal.ok(r.m,r.p); };
  for (const p of [{}, { radius: 2 }, { radius: 15 }, { noise: 0 }, { method: 'phase' }, { key: 100 }])
    assert.ok(!pass(p));
  assert.ok(lab.presets.some(([,patch]) => pass(patch)));
});
