// Uniform amplitude per unit cos(theta). Distances are in µm.
const wavelength=.55, truth=.837;
const missing=9999; // Outside the scan, worse than every valid absolute error.
const sinc=x=>x===0?1:Math.sin(x)/x;

function gauss(n) {
  const nodes=[];
  for (let i=1;i<=n;i++) {
    let x=Math.cos(Math.PI*(i-.25)/(n+.5)), derivative;
    for (let j=0;j<10;j++) {
      let a=1,b=x;
      for (let k=2;k<=n;k++) [a,b]=[b,((2*k-1)*x*b-(k-1)*a)/k];
      derivative=n*(a-x*b)/(1-x*x);
      const step=b/derivative;
      x-=step;
      if (Math.abs(step)<2e-16) break;
    }
    nodes.push([(x+1)/2,1/((1-x*x)*derivative**2)]);
  }
  return nodes;
}

function j0(x) {
  let term=1,sum=1;
  for (let k=1;k<=24;k++) {
    term*=-x*x/(4*k*k);
    sum+=term;
  }
  return sum;
}

export function pupil(na,pin) {
  const u=Math.sqrt(1-na*na), span=1-u, rate=Math.PI*span/wavelength;
  const axial=z=>sinc(rate*z)**2;
  if (!pin || pin===Infinity) return {peak:pin?1:0, shape:z=>axial(z)**(pin?1:2)};
  const angles=gauss(36), radius=3.8317059702075125*pin;
  const disk=gauss(20).map(([s,w])=>{
    const row=angles.map(([t,v])=>v*j0(radius*s*Math.sqrt(1-(u+span*t)**2)/na));
    return {row,weight:w*s*radius**2};
  });
  const re=new Float64Array(angles.length), im=new Float64Array(angles.length);
  function energy(z) {
    for (let i=0;i<angles.length;i++) {
      const phase=rate*z*(2*angles[i][0]-1);
      re[i]=Math.cos(phase); im[i]=Math.sin(phase);
    }
    let sum=0;
    for (const {row,weight} of disk) {
      let a=0,b=0;
      for (let i=0;i<row.length;i++) {a+=row[i]*re[i]; b+=row[i]*im[i];}
      sum+=weight*(a*a+b*b);
    }
    return sum;
  }
  const zero=energy(0);
  // Hankel Parseval: integrate the entire detection plane analytically.
  const total=-na*na*Math.log(u)/(span*span);
  return {peak:zero/total,shape:z=>axial(z)*energy(z)/zero};
}

export function fwhm(na,shape) {
  let a=0,b=wavelength/(1-Math.sqrt(1-na*na));
  for (let i=0;i<46;i++) {
    const mid=(a+b)/2;
    if (shape(mid)>.5) a=mid; else b=mid;
  }
  return a+b;
}

export function fit(data) {
  let k=0;
  for (let i=1;i<data.length;i++) if (data[i][1]>data[k][1]) k=i;
  if (!k || k===data.length-1) return null;
  const [z,b]=data[k], [prev,a]=data[k-1], c=data[k+1][1];
  return z+.5*(z-prev)*(c-a)/(2*b-a-c);
}

export function stack(p,seed=7) {
  const {peak,shape}=pupil(p.na,p.pin);
  const width=fwhm(p.na,shape);
  const light=600*peak*Math.max(0,1-p.tilt*Math.PI/180/Math.asin(p.na));
  let state=seed>>>0;
  function random() {
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    return (state+.5)/4294967296;
  }
  const n=Math.floor(3200/p.step), samples=[];
  for (let i=-n;i<=n;i++) {
    const z=i*p.step/1000, mu=light*shape(z-truth);
    const noise=p.noise*Math.sqrt(-2*Math.log(random()))*Math.cos(2*Math.PI*random());
    samples.push([z,mu+noise,mu]);
  }
  const coarse=samples.reduce((a,b)=>a[1]>=b[1]?a:b)[0];
  const estimate=light<=5*p.noise || p.step*2>1000*width?null:fit(samples);
  const curve=Array.from({length:321},(_,i)=>[i*.02-3.2,shape(i*.02-3.2)]);
  return {p,curve,samples,estimate,m:{width,light,count:samples.length,
    coarse:estimate===null?missing:1000*coarse,height:estimate===null?missing:1000*estimate,
    error:estimate===null?missing:1000*Math.abs(estimate-truth)}};
}

const position=x=>x===missing?'결측':x.toFixed(1);
export function register({plot}) {
  return {
    id:'m_confocal',version:1,engine:['browser'],level:'물리 근사',slow:false,
    why:'핀홀을 닫으면 초점 밖 빛과 필요한 빛이 함께 줄어듭니다. 봉우리 폭과 판독 잡음을 같이 보세요.',
    groups:[{t:'광학 단면',c:[
      {k:'na',ko:'개구수 NA',min:.3,max:.95,step:.05,d:.55},
      {k:'pin',ko:'핀홀 지름',min:.1,max:2,step:.1,d:1.6,u:'AU'},
      {k:'tilt',ko:'표면 경사 · 과제 20°',min:0,max:80,step:5,d:20,u:'°'}
    ]},{t:'Z 스택',c:[
      {k:'step',ko:'Z 간격',min:40,max:400,step:20,d:320,u:'nm'},
      {k:'noise',ko:'판독 잡음 σ · 과제 5 DN',min:0,max:20,step:1,d:5,u:'DN'}
    ]}],
    presets:[['넓은 핀홀',{}],['피크 맞춤',{na:.9,pin:.6,step:120}],
      ['빛 부족',{na:.9,pin:.1,step:120}],['급경사',{na:.9,pin:.6,step:120,tilt:70}]],
    goal:{t:'60점 안에 폭 ≤ 0.7 µm · 피크 ≥ 200 DN · 오차 ≤ 20 nm',
      ok:(m,p)=>p.noise===5 && p.tilt===20 && m.count<=60 && m.light>=200 && m.width<=.7 && m.error>=0 && m.error<=20},
    async run(p,seed,signal){signal.throwIfAborted();return stack(p,seed);},
    views:[{t:'축 응답',s:'정규화 · 점선은 반값',chart:1,d(c,r,base){
      plot(c,{x:[-3.2,3.2],xt:[-3,-2,-1,0,1,2,3],y:[0,1],yt:[0,.5,1],xl:'초점 이탈 (µm)',
        s:[{p:[[-3.2,.5],[3.2,.5]],c:'--ink3',dash:[3,4]},
          ...(base?[{p:base.curve,c:'--ok',dash:[6,4]}]:[]),{p:r.curve,c:'--acc'}]});
    }}],
    charts:[{t:'Z 스택 (DN)',s:'주황 관측 · 세로선은 피팅',d(c,r){
      const top=Math.ceil(Math.max(50,r.m.light,...r.samples.map(t=>t[1]))/50)*50;
      const low=Math.floor(Math.min(0,...r.samples.map(t=>t[1]))/20)*20;
      plot(c,{x:[-3.2,3.2],xt:[-3,-2,-1,0,1,2,3],y:[low,top],yt:[0,top/2,top],xl:'Z (µm)',
        s:[{p:r.samples.map(([z,,v])=>[z,v]),c:'--acc'}, {p:r.samples,c:'--warn',w:1.4},
          ...(r.estimate===null?[]:[{p:[[r.estimate,low],[r.estimate,top]],c:'--ink2',dash:[3,3]}])]});
    }}],
    mets:[['width','축 FWHM','µm',x=>x.toFixed(3),-1],['light','기대 피크','DN',x=>x.toFixed(1),1],
      ['count','Z 표본','점',x=>x,-1],['coarse','최대 표본','nm',position,-1],
      ['height','피팅 높이','nm',position,-1],['error','높이 오차','nm',position,-1]],
    code:p=>`import numpy as np
from numpy.polynomial.legendre import leggauss

na, pin, tilt = ${p.na}, ${p.pin}, ${p.tilt}
step, noise = ${p.step}, ${p.noise}
u = np.sqrt(1-na**2)
t, w = leggauss(36)
r, v = leggauss(20)
radius = 3.8317059702075125*pin
s = (r+1)*radius/2
x = s[:,None]*np.sqrt(1-(u+(1-u)*(t+1)/2)**2)/na
j = term = np.ones_like(x)
for k in range(1,25):
    term = -term*x*x/(4*k*k)
    j = j+term
def energy(z):
    phase = np.pi*z*(1-u)/.55
    a = j @ (w/2*np.exp(1j*phase*t))
    return np.sum(v*s*radius/2*abs(a)**2)
zero = energy(0)
def shape(z):
    return np.sinc(z*(1-u)/.55)**2*energy(z)/zero
a, b = 0, .55/(1-u)
for _ in range(46):
    mid = (a+b)/2
    if shape(mid)>.5:
        a = mid
    else:
        b = mid
width = a+b
peak = 600*zero*(1-u)**2/(-na**2*np.log(u))
peak *= max(0, 1-np.deg2rad(tilt)/np.arcsin(na))
state = 7
def random():
    global state
    state = (1664525*state+1013904223) % 2**32
    return (state+.5)/2**32
n = 3200//step
z = np.arange(-n,n+1)*step
y = [peak*shape(q/1000-.837)+noise*np.sqrt(-2*np.log(random()))*
     np.cos(2*np.pi*random()) for q in z]
k = np.argmax(y)
print(f"합성 데이터 · 축 FWHM {width:.3f} µm, 기대 피크 {peak:.1f} DN, Z 표본 {len(z)} 점")
if peak <= 5*noise or 2*step > width*1000 or k in (0,len(y)-1):
    print("최대 표본 결측, 피팅 높이 결측, 높이 오차 결측")
else:
    l, m, r = y[k-1:k+2]
    h = z[k]+step*(r-l)/(2*(2*m-l-r))
    print(f"최대 표본 {z[k]:.1f} nm, 피팅 높이 {h:.1f} nm, 높이 오차 {abs(h-837):.1f} nm")`,
    limits:['합성 데이터입니다. 과제는 경사 20°, 판독 잡음 σ 5 DN을 유지합니다. 참높이는 837 nm입니다.',
      '공기 중 550 nm, 등방 점 산란체와 cos θ에 균일한 스칼라 동공입니다. 원형 핀홀 적분이며 벡터 편광과 수차는 제외합니다.',
      '경사는 1차원 각도 겹침으로 광량만 줄입니다. 정규화 응답은 광량이 0이어도 보입니다. 독립 정규 판독 잡음만 더합니다.',
      '기대 피크가 잡음 σ의 5배 이하이거나 Z 간격이 반치폭의 절반을 넘거나 끝점이 최대면 결측입니다. 세 점 포물선은 국소 추정입니다.']
  };
}
