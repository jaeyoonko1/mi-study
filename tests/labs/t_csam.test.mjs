import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLab, controls, defaults } from '../../web/src/contract.js';
import { register, reflection, tof, trace, ultrasound, peak } from '../../web/src/labs/t_csam.js';

const lab = register({});
const edges = controls(lab).flatMap(c => [c.min, c.max].map(v => ({ [c.k]: v })));
const cases = [{}, ...lab.presets.map(([, q]) => q), ...edges];
const pass = q => { const {p,m} = run(q); return lab.goal.ok(m,p); };
const run = q => ultrasound({...defaults(lab), ...q});
const close = (a,b) => assert.ok(Math.abs(a-b)<2e-14,a+' vs '+b);

test('수직 입사 압력 반사 부호와 에너지 보존, 공기와 정합 경계',()=>{
  for (const a of [1.5,3,19.6]) for (const b of [.0004,3,19.6,42]) {
    const r=reflection(a,b), t=2*b/(a+b);
    assert.equal(Math.sign(r),Math.sign(b-a));
    close(r,-reflection(b,a));
    close(r*r+t*t*a/b,1);
  }
  assert.equal(reflection(3,3),0);
  assert.ok(reflection(19.6,.0004)<-.9999);
});

test('왕복 시간과 가우스 포락선 반치폭, 얇은 Si에서 펄스 겹침과 고주파 손실',()=>{
  assert.equal(tof(200,2500),160);
  assert.equal(tof(84,8400),20);
  const a=run({freq:50,band:40}), b=run({freq:100,band:80});
  assert.ok(a.m.width>20 && b.m.width<20);
  close(a.m.width,4*b.m.width);
  assert.ok(a.backAmplitude>b.backAmplitude);
  assert.ok(run({layer:42,freq:100,band:80}).m.width>10);
});

test('기본·프리셋·조절 끝에서 두 펄스의 직접 합과 게이트의 모든 시간 표본을 검산한다',()=>{
  for (const q of [...cases,{freq:200,band:100,layer:42},{freq:30,band:30,layer:168}]) {
    const r=run(q), {p}=r;
    const B=p.freq*p.band/100/1000;
    close(Math.exp(-((Math.PI*B*r.m.width/2)**2)/(4*Math.log(2))),.5);
    for (const offset of [-4,0,4]) for (const air of [false,true]) {
      const row=trace(p,offset,air);
      const first=160+offset, last=first+2*p.layer/8.4;
      const a=16.6/22.6, z=air ? .0004 : 42;
      const b=(z-19.6)/(z+19.6)*(6/22.6)*(39.2/22.6);
      const attenuation=10**(-.2*p.freq*(first*2.5/1000)/20);
      const loss=10**(-.02*p.freq*(2*p.layer/1000)/20);
      const pulse=t=>Math.exp(-((Math.PI*B*t)**2)/(4*Math.log(2)))*Math.cos(2*Math.PI*p.freq*t/1000);
      const gate=[];
      row.forEach((value,i)=>{
        const t=120+i/4;
        const expected=attenuation*(a*pulse(t-first)+b*loss*pulse(t-last));
        assert.ok(Math.abs(value-expected)<1e-13);
        if (2*Math.abs(t-p.center)<=p.gate) gate.push(value);
      });
      assert.equal(peak(row,p),gate.sort((x,y)=>Math.abs(y)-Math.abs(x))[0]);
    }
    assert.equal(r.map[20*65+32],peak(r.air,p));
    assert.ok(r.map.every(Number.isFinite));
  }
});

test('다른 층을 고르면 박리도 양수다. 너무 넓은 창과 과도한 감쇠도 실패한다',async()=>{
  await checkLab(lab,'t_csam.js');
  assert.ok(!pass({}) && edges.every(q=>!pass(q)));
  const [,q]=lab.presets.find(([,q])=>pass(q));
  const r=run(q), early=run({...q,center:160});
  assert.ok(r.map[20*65+32]<0 && r.map[0]>0);
  for (let i=0;i<r.map.length;i++) {
    const x=i%65, y=Math.floor(i/65);
    const air=Math.hypot(x-32,y-20)<=12 || Math.hypot(x-54,y-12)<=5;
    assert.equal(r.map[i]<0,air);
    if (y===20) assert.equal(peak(r.section[x],r.p),r.map[i]);
  }
  assert.ok(early.map.every(v=>v>0));
  assert.equal(run({...q,gate:2}).m.covered,17);
  assert.ok(run({...q,gate:12}).m.leak>.02);
  for (const patch of [{center:160},{gate:2},{gate:60},{freq:200},{band:30},{layer:168}])
    assert.ok(!pass({...q,...patch}));
});
