const seq = (n,f) => Array.from({length:n},(_,i)=>f(i));
const mean = a => a.reduce((s,x)=>s+x,0)/a.length;
const positions = seq(11,i=>i-5);
const trials = 64;

// Integral of Φ(t/σ). The positive-term series avoids cancellation in erf.
function primitive(t,s) {
  const z=t/s;
  if (Math.abs(z)>8) return Math.max(0,t);
  const phi=Math.exp(-z*z/2)/Math.sqrt(2*Math.PI);
  let term=z, sum=z;
  for(let k=1;k<160;k++) {
    term*=z*z/(2*k+1);
    sum+=term;
    if(Math.abs(term)<=Number.EPSILON*Math.abs(sum)) break;
  }
  return t*(.5+phi*sum)+s*phi;
}

export function pixel(x,s) {
  return primitive(x+.5,s)-primitive(x-.5,s);
}

export function lineFit(points) {
  const x=mean(points.map(p=>p[0])), y=mean(points.map(p=>p[1]));
  const xx=mean(points.map(([u])=>(u-x)**2));
  if(!xx) return null;
  const slope=mean(points.map(([u,v])=>(u-x)*(v-y)))/xx, intercept=y-slope*x;
  const rms=Math.sqrt(mean(points.map(([u,v])=>(v-slope*u-intercept)**2)));
  return {slope,intercept,rms};
}

export function circleFit(points) {
  const cx=mean(points.map(p=>p[0])), cy=mean(points.map(p=>p[1]));
  let xx=0,xy=0,yy=0,xq=0,yq=0;
  for(const [u,v] of points) {
    const x=u-cx,y=v-cy,q=(x*x+y*y)/2;
    xx+=x*x; xy+=x*y; yy+=y*y; xq+=x*q; yq+=y*q;
  }
  const det=xx*yy-xy*xy;
  if(det<=Number.EPSILON*(xx+yy)**2) return null;
  const x=cx+(yy*xq-xy*yq)/det, y=cy+(xx*yq-xy*xq)/det;
  const distances=points.map(([u,v])=>Math.hypot(u-x,v-y));
  const r=Math.sqrt(mean(distances.map(d=>d*d)));
  return {x,y,r,rms:Math.sqrt(mean(distances.map(d=>(d-r)**2)))};
}

function estimator(method,sigma) {
  if(method==='half') return a=>{
    const i=a.findIndex(v=>v>=50);
    return i-6+(50-a[i-1])/(a[i]-a[i-1]);
  };
  if(method==='centroid') return a=>{
    let moment=0;
    for(let i=1;i<a.length;i++) moment+=(i-5.5)*(a[i]-a[i-1]);
    return moment/(a[10]-a[0]);
  };
  // Exhaustive discrete least squares. All test phases are on this grid.
  const models=seq(1001,k=>positions.map(x=>100*pixel(x-(k-500)/500,sigma)));
  return a=>{
    let best=Infinity, index=0;
    for(let k=0;k<models.length;k++) {
      let loss=0;
      for(let i=0;i<11;i++) loss+=(a[i]-models[k][i])**2;
      if(loss<best) {best=loss;index=k;}
    }
    return (index-500)/500;
  };
}

export function gauge(p,seed=7) {
  const noise=p.noise/Math.sqrt(p.lines), estimate=estimator(p.method,p.sigma);
  const selected=Math.round(20*p.phase);
  const uniform=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)+.5)/2**32;
  const normal=()=>Math.sqrt(-2*Math.log(uniform()))*Math.cos(2*Math.PI*uniform());
  const bias=[], spread=[];
  let sample, errors;
  for(let j=-10;j<=10;j++) {
    const t=j/20, clean=positions.map(x=>100*pixel(x-t,p.sigma));
    const e=seq(trials,i=>{
      const observed=clean.map(v=>v+noise*normal());
      if(j===selected && !i) sample=observed;
      return estimate(observed)-t;
    });
    const b=mean(e);
    bias.push([t,b]);
    spread.push([t,Math.sqrt(e.reduce((s,x)=>s+(x-b)**2,0)/(trials-1))]);
    if(j===selected) errors=e;
  }
  const points=errors.slice(0,32).map((e,i)=>{
    const t=i*Math.PI/16;
    return p.shape==='circle' ? [(20+e)*Math.cos(t),(20+e)*Math.sin(t)] : [i-15.5,e];
  });
  const fit=p.shape==='circle' ? circleFit(points) : lineFit(points);
  return { p,bias,spread,sample,points,fit,m:{
    bias:Math.max(...bias.map(([,b])=>Math.abs(b))),sd:Math.max(...spread.map(([,v])=>v)),
    local:Math.abs(bias[selected+10][1]), noise, rms:fit.rms,
    size:Math.abs(p.shape==='circle' ? fit.r-20 : fit.intercept)
  }};
}

function code(p) {
  return `import numpy as np
from math import erf
sigma, M, phase = ${p.sigma}, ${p.lines}, ${p.phase}
method, shape = "${p.method}", "${p.shape}"
noise = ${p.noise}/np.sqrt(M)
x = np.arange(-5,6)
def primitive(t):
    z = t/sigma
    return t*(1+np.vectorize(erf)(z/np.sqrt(2)))/2 + sigma*np.exp(-z*z/2)/np.sqrt(2*np.pi)
def profile(t):
    u = x-t[:,None]
    return 100*(primitive(u+.5)-primitive(u-.5))

state = 7
def uniform():
    global state
    state = (1664525*state+1013904223) % 2**32
    return (state+.5)/2**32
u,v = np.array([(uniform(),uniform()) for _ in range(21*64*11)]).T
z = np.sqrt(-2*np.log(u))*np.cos(2*np.pi*v)
t = np.arange(-10,11)/20
a = np.repeat(profile(t),64,axis=0)+noise*z.reshape(-1,11)
if method == 'half':
    i,j = np.arange(len(a)),(a>=50).argmax(axis=1)
    pos = j-6+(50-a[i,j-1])/(a[i,j]-a[i,j-1])
elif method == 'centroid':
    pos = (np.diff(a)* (x[1:]-.5)).sum(1)/(a[:,-1]-a[:,0])
else:
    grid = np.arange(-500,501)/500
    f = profile(grid)
    loss = (f*f).sum(1)-2*np.einsum('ij,kj->ik',a,f)
    pos = grid[loss.argmin(axis=1)]
errors = pos.reshape(21,64)-t[:,None]
b, sd = errors.mean(1), errors.std(1,ddof=1)
j = round(20*phase)+10
e = errors[j,:32]
i = np.arange(32)
if shape == 'circle':
    X,Y = (20+e)*np.array([np.cos(i*np.pi/16),np.sin(i*np.pi/16)])
    A = np.column_stack([2*X,2*Y,np.ones(32)])
    h,k,q = np.linalg.lstsq(A,X**2+Y**2,rcond=None)[0]
    radius = np.sqrt(q+h*h+k*k)
    size, residual = radius-20, np.hypot(X-h,Y-k)-radius
else:
    slope,size = np.polyfit(i-15.5,e,1)
    residual = e-slope*(i-15.5)-size
print(f"합성 데이터 · 평균 후 잡음 {noise:.4f} DN")
print(f"최대 절대 치우침 {max(abs(b)):.4f} px · 최대 반복 σ {max(sd):.4f} px")
print(f"선택 위상 |치우침| {abs(b[j]):.4f} px · 절대 치수 오차 {abs(size):.4f} px")
print(f"부호 포함 · 치우침 {b[j]:+.4f} px · 치수 오차 {size:+.4f} px")
print(f"잔차 RMS {np.sqrt(np.mean(residual**2)):.4f} px")`;
}

function geometry(c,{p,points,fit}) {
  const w=c.clientWidth||320, scale=window.devicePixelRatio||1;
  c.width=w*scale;c.height=210*scale;c.style.height='210px';
  const ctx=c.getContext('2d'), css=getComputedStyle(document.documentElement);
  const color=k=>css.getPropertyValue('--'+k).trim();
  ctx.scale(scale,scale);
  const circle=p.shape==='circle', sx=Math.min((w-24)/46,3.7);
  ctx.translate(w/2,97);
  ctx.strokeStyle=color('acc');ctx.lineWidth=2;
  ctx.beginPath();
  if(circle) ctx.arc(sx*fit.x,-sx*fit.y,sx*fit.r,0,2*Math.PI);
  else for(const x of [-16,16]) ctx.lineTo(x*(w-24)/32,-sx*(fit.intercept+fit.slope*x));
  ctx.stroke();
  const magnify=Math.min(100,(circle?4:12)/Math.max(.001,...points.map(([x,y])=>Math.abs(circle?Math.hypot(x,y)-20:y))));
  ctx.fillStyle=color('warn');
  for(const [x,y] of points) {
    const d=Math.hypot(x,y), k=circle?(20+(d-20)*magnify)/d:1;
    ctx.beginPath();
    ctx.arc(circle?x*k*sx:x*(w-24)/32,-y*sx*(circle?k:magnify),2.5,0,2*Math.PI);
    ctx.fill();
  }
  ctx.textAlign='center';ctx.font='13px "Noto Sans KR",sans-serif';
  ctx.fillStyle=color('ink');
  const size=circle ? fit.r-20 : fit.intercept;
  ctx.fillText((circle?'반지름':'절편')+' 오차 '+size.toFixed(4)+' px · 점 오차 ×'+magnify.toFixed(1),0,104,w-6);
}

export function register({plot}) {
  const fmt=v=>v.toFixed(4);
  return {
    id:'m_subpixel',version:1,level:'개념 실험',engine:['browser'],slow:false,
    why:'같은 에지를 픽셀 안에서 옮겨 보세요. 반복해서 잘 맞는 위치에도 치우침이 남을 수 있습니다. 합성 데이터입니다.',
    goal:{t:'4 DN · 12줄 이내 · 최대 |치우침| ≤ 0.006 px · 최대 σ ≤ 0.02 px',
      ok:(m,p)=>p.noise===4 && p.lines<=12 && m.bias<=.006 && m.sd<=.02},
    groups:[{t:'에지와 캘리퍼',c:[
      {k:'sigma',ko:'흐림 σ',min:.2,max:1.5,step:.05,d:.35,u:'px'},
      {k:'noise',ko:'한 줄 잡음 σ',min:0,max:6,step:.5,d:4,u:'DN'},
      {k:'lines',ko:'캘리퍼 줄 수',min:1,max:32,step:1,d:2,u:'줄'},
      {k:'phase',ko:'선택 위상',min:-.5,max:.5,step:.05,d:.25,u:'px'}]},
    {t:'위치와 도형',c:[
      {k:'method',ko:'추정법',seg:[['half','반값 보간'],['centroid','기울기 중심'],['fit','오차함수 피팅']],d:'half'},
      {k:'shape',ko:'도형 피팅',seg:[['line','직선'],['circle','원']],d:'line'}]}],
    presets:[['날카로운 에지',{}],['무잡음 보간',{sigma:.2,noise:0}],
      ['기울기 중심',{method:'centroid',lines:12}],['홀 계측',{method:'fit',sigma:.45,lines:12,shape:'circle'}]],
    async run(p,seed,signal){signal.throwIfAborted();return gauge(p,seed);},
    views:[{t:'첫 프로파일 (DN)',s:'점선은 실제 경계',chart:1,d(c,r){
      const y=Math.max(20,Math.ceil(Math.max(...r.sample.map(v=>Math.abs(v-50)))-50));
      plot(c,{x:[-5,5],y:[-y,100+y],xt:[-5,0,5],yt:[0,50,100],xl:'법선 위치 (px)',
        s:[{p:[[r.p.phase,-y],[r.p.phase,100+y]],c:'--warn',dash:[4,4]},
          {p:positions.map((x,i)=>[x,r.sample[i]]),c:'--acc'}]});
    }},{t:'32점 피팅',s:'선은 실제 배율 · 점 오차만 확대',chart:1,d:geometry}],
    mets:[['bias','최대 절대 치우침','px',fmt,-1],['sd','최대 반복 σ','px',fmt,-1],
      ['local','선택 위상 |치우침|','px',fmt,-1],['noise','평균 후 잡음','DN',fmt,-1],
      ['size','절대 치수 오차','px',fmt,-1],['rms','잔차 RMS','px',fmt,-1]],
    charts:[{t:'위상별 오차 (px) · 각 64회',s:'파랑 치우침 · 주황 반복 σ · 점선은 기준',d(c,r,base){
      const h=Math.ceil(1000*Math.max(.002,r.m.bias,r.m.sd,base?.m.bias||0,base?.m.sd||0))/1000;
      const curves=(v,dash)=>[{p:v.bias,c:'--acc',dash},{p:v.spread,c:'--warn',dash}];
      const dot=r.bias[Math.round(20*r.p.phase)+10];
      plot(c,{x:[-.5,.5],y:[-h,h],xt:[-.5,-.25,0,.25,.5],yt:[-h,0,h],
        xl:'위상 (px)    ·    선택점 치우침 '+fmt(dot[1])+' px',
        yf:v=>String(v).replace(/^(-?)0\./,'$1.'),
        dot,s:[...(base?curves(base,[4,4]):[]),...curves(r)]});
    }}],
    code,limits:[
      '단일 상승 에지의 양쪽 밝기 0·100 DN과 가우스 흐림 σ를 압니다. 폭 1 px 적분 뒤 독립 정규 잡음을 더합니다. 줄 평균의 잡음 σ는 정확히 한 줄의 1/√M입니다.',
      '피팅은 ±1 px에서 0.002 px 간격으로 잔차 제곱합을 비교합니다. 참위상이 격자에 놓인 합성 결과입니다. 반값은 첫 상승 교차, 기울기는 부호 있는 차분을 씁니다.',
      '위상마다 64회 표본입니다. 선택 위상의 앞 32개 오차를 직선의 세로 방향이나 원의 반지름 방향으로 옮깁니다. 치수 오차는 절편 또는 반지름의 추정값에서 참값을 뺀 값입니다.',
      '직선은 세로 최소제곱, 원은 대수적 최소제곱입니다. RMS는 세로 또는 반지름 잔차입니다. 곡률에 따른 프로파일 변화, 오염과 줄 사이 상관은 제외합니다.']
  };
}
