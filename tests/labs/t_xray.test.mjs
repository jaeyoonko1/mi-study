import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, controls, defaults } from '../../web/src/contract.js';
import { register, chord, transmission, scan, poisson, ramp } from '../../web/src/labs/t_xray.js';

const lab = register({});
const edges = controls(lab).flatMap(c => [c.min, c.max].map(v => ({ [c.k]: v })));
const cases = [{}, ...lab.presets.map(([, q]) => q), ...edges];
const pass = q => { const {p,m} = run(q); return lab.goal.ok(m,p); };
const run = (q,seed=7,opts) => scan({...defaults(lab), ...q},seed,opts);
const uniform = {noise:false,voids:false};

test('균일 원판의 투영은 2μ√(R²−s²)이고 접선과 바깥은 0이다', () => {
  assert.equal(chord(.12,.12),0);
  assert.equal(chord(.13,.12),0);
  for (const q of cases) {
    const {p,lines,ds} = run({...q,spread:0},7,uniform);
    for (const row of lines) row.forEach((v,i)=>{
      const s=(i-48)*ds;
      const expected=2*p.mu*Math.sqrt(Math.max(0,.12**2-s**2));
      assert.ok(Math.abs(expected-v)<2e-14);
    });
  }
});

test('기본·프리셋·끝값의 두 에너지 합과 이산 램프 필터를 독립 합산한다', () => {
  for (const q of cases) {
    const {p,ds,lines} = run(q,7,{noise:false});
    const row=lines[0], filtered=ramp(row,ds);
    for (let i=0;i<row.length;i++) {
      const x=(i-48)*ds;
      const a=p.mu*(chord(x,.12)-chord(x-.04,.03));
      const expected=a-Math.log(Math.cosh(p.spread*a/100));
      assert.ok(Math.abs(row[i]-expected)<1e-13);
      // 연속 |ν|를 [-1/2,1/2]에서 역변환한 계수. 모든 칸을 순서대로 더한다.
      let sum=0;
      for (let j=0;j<row.length;j++) {
        const k=(i-j)*Math.PI;
        sum+=row[j]*(k===0 ? .25 : (Math.cos(k)-1)/(2*k*k));
      }
      assert.ok(Math.abs(sum/ds-filtered[i])<row.length*Number.EPSILON*p.mu);
    }
  }
  assert.equal(transmission(0,70),1);
});

test('잡음 없는 단색 원판 내부는 μ를 복원한다. 각도 부족은 바깥 줄무늬를 키운다', () => {
  const q={views:120,spread:0};
  const r=run(q,7,uniform);
  // 반지름 24칸 중 안쪽 절반을 사용한다. 지름 48칸에서 경계 위치 한 칸의
  // 길이 불확도에 해당하는 상대 오차 1/48보다 작은지 본다.
  const core=r.image.filter((_,i)=>Math.hypot(i%65-32,Math.floor(i/65)-32)<=12);
  assert.ok(core.every(v=>Math.abs(v/r.p.mu-1)<1/48));
  // 원점은 보간도 각도 의존성도 없다. 반지름 24칸의 유한 합으로
  // 중심 이산화 편향 자체를 검산한다. 양쪽 홀수 표본을 묶었다.
  let center=12;
  for (let k=1;k<24;k+=2) center-=4*Math.sqrt(24**2-k*k)/(Math.PI*k)**2;
  assert.ok(Math.abs(r.image[32*65+32]/r.p.mu-Math.PI*center)<(120+48)*Number.EPSILON);
  const sparse=run({...q,views:6},7,{noise:false});
  assert.ok(sparse.m.streak>run(q,7,{noise:false}).m.streak);
});

test('균일 원판에서 다색 빔의 중심이 가장자리보다 낮아진다', () => {
  const profile=spread=>run({spread,views:120},7,uniform).image.slice(32*65+32,32*65+53);
  const mono=profile(0), poly=profile(60);
  assert.ok(poly[0]<poly[20] && poly[20]-poly[0]>Math.abs(mono[20]-mono[0]));
});

test('보이드의 두 투영 좌표와 역투영 위치를 확인하고 실제 광선에서 가중합을 복원한다',()=>{
  const clean=run({views:120,spread:0},7,{noise:false});
  const disk=run(clean.p,7,uniform);
  for (const [angle,offset] of [[0,8],[60,5]]) {
    const missing=disk.lines[angle].map((v,i)=>v-clean.lines[angle][i]);
    assert.equal(missing.indexOf(Math.max(...missing)),48+offset);
  }
  // 화면의 면적 문턱으로 중심과 상하 대칭인 정상점을 구분해야 한다.
  assert.ok(clean.image[37*65+40]<clean.p.mu/2);
  assert.ok(clean.image[27*65+40]>=clean.p.mu/2);
  for (const q of cases) {
    const {p,lines,ds,image}=run(q);
    for (const [x,y] of [[8,5],[-17,4],[20,-23]]) {
      let value=0, magnitude=0;
      for (const [j,row] of lines.entries()) {
        const angle=Math.PI*j/p.views;
        const u=48+x*Math.cos(angle)+y*Math.sin(angle);
        // 검출기 위치마다 삼각 보간 가중치와 필터 계수를 먼저 결합한다.
        for (const i of [Math.floor(u),Math.floor(u)+1]) {
          const weight=1-Math.abs(u-i);
          for (let k=0;k<row.length;k++) {
            const lag=k-i;
            const h=lag===0 ? .25 : lag%2 ? -1/(Math.PI*lag)**2 : 0;
            const term=weight*h*row[k]*Math.PI/(ds*p.views);
            magnitude+=Math.abs(term);
            value+=term;
          }
        }
      }
      const terms=p.views*2*97;
      assert.ok(Math.abs(value-image[(y+32)*65+x+32])<terms*Number.EPSILON*magnitude);
    }
  }
});

test('포아송 계수의 평균과 분산, 12개 시드에서 광자 수에 따른 재구성 잡음', () => {
  const n=30000;
  for (const mu of [.2,9,10,250,8000]) {
    const draw=poisson(7), samples=Array.from({length:n},()=>draw(mu));
    const mean=samples.reduce((a,b)=>a+b)/n;
    const variance=samples.reduce((s,x)=>s+(x-mean)**2,0)/(n-1);
    assert.ok(Math.abs(mean-mu)<5*Math.sqrt(mu/n));
    assert.ok(Math.abs(variance-mu)<5*Math.sqrt(mu/n+2*mu**2/(n-1)));
  }
  const q={views:72,spread:0};
  const ref=run(q,7,{noise:false}).image;
  const error=(photons,seed)=>run({...q,photons},seed).image.reduce((s,v,i)=>s+(v-ref[i])**2,0);
  for (let seed=1;seed<=12;seed++) assert.ok(error(4000,seed)<error(250,seed));
});

test('단일 투영에는 깊이가 없고 과제에는 예산과 화질이 모두 필요하다',async()=>{
  await checkLab(lab,'t_xray.js');
  const a=run({views:6}), b=run({views:120});
  assert.deepEqual(a.lines[0],b.lines[0]);
  assert.notDeepEqual(a.image,b.image);
  assert.ok(!pass({}) && edges.every(q=>!pass(q)));
  const [,q]=lab.presets.find(([,q])=>pass(q));
  for (let seed=1;seed<=12;seed++) {
    const {m,p}=run(q,seed);
    assert.ok(lab.goal.ok(m,p));
  }
  for (const patch of [{views:6},{photons:8000},{spread:70}]) assert.ok(!pass({...q,...patch}));
});

test('빈 검출 칸은 반 개로만 로그 변환하고, 경계까지 포함한 면적을 원자료로 센다',()=>{
  for (const q of [...cases,{views:120,mu:18,spread:0,photons:250}]) {
    const {image,lines,p,m}=run(q);
    const zeros=lines.reduce((n,row)=>n+row.filter(v=>v===-Math.log(.5/p.photons)).length,0);
    assert.equal(zeros,m.zeros);
    if (p.mu===18 && !p.spread) assert.ok(zeros>0);
    const disk=image.filter((_,i)=>Math.hypot(i%65-32,Math.floor(i/65)-32)<=24);
    assert.equal(m.fraction,disk.filter(v=>v<p.mu/2).length/disk.length);
  }
});
