function normal(seed) {
  let state = seed >>> 0;
  function uniform() {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  }
  for (let i = 0; i < 8; i++) uniform();
  return () => Math.sqrt(-2*Math.log(1-uniform())) * Math.cos(2*Math.PI*uniform());
}

const n = 25, gain = 4;

// Project one axis onto linear hats. Only neighbouring hats overlap, so BᵀB is tridiagonal.
function axis(data,h) {
  const k = 24/h+1, diag = new Float64Array(k), upper = new Float64Array(k);
  const basis = Array.from({length:n},(_,x)=>{
    const j = Math.min(k-2,Math.floor(x/h)), t = x/h-j;
    diag[j] += (1-t)**2;
    diag[j+1] += t*t;
    upper[j] += t*(1-t);
    return [j,t];
  });
  const out = new Float64Array(n*n);
  for (let j=1;j<k;j++) diag[j] -= upper[j-1]**2/diag[j-1];
  for (let y=0;y<n;y++) {
    const c = new Float64Array(k);
    basis.forEach(([j,t],x)=>{
      c[j] += (1-t)*data[y*n+x];
      c[j+1] += t*data[y*n+x];
    });
    for (let j=1;j<k;j++) c[j] -= upper[j-1]*c[j-1]/diag[j-1];
    c[k-1] /= diag[k-1];
    for (let j=k-2;j>=0;j--) c[j] = (c[j]-upper[j]*c[j+1])/diag[j];
    basis.forEach(([j,t],x)=>out[x*n+y]=(1-t)*c[j]+t*c[j+1]);
  }
  return out;
}

export function projectGrid(data,h,lambda) {
  const mean = data.reduce((s,v)=>s+v,0)/data.length;
  return axis(axis(data,h),h).map(v=>mean+(v-mean)/(1+lambda));
}

export function deform(p,seed=7) {
  const draw=normal(seed), x=[], y=[], mask=[], plain=[];
  for (let j=-12;j<=12;j++) for (let i=-12;i<=12;i++) {
    const inside = i*i+j*j<=p.radius**2;
    const a=Math.PI*i/12, b=Math.PI*j/12;
    // Two linear intensity ramps. Displacement is in px, brightness and read noise in DN.
    const dx = p.shift+p.bend*Math.sin(b)*Math.cos(a/2)+p.noise*draw()/gain;
    plain.push(dx);
    x.push(dx+(inside?p.contrast/gain:0));
    y.push(p.bend*.6*Math.sin(a)*Math.cos(b/2)+p.noise*draw()/gain);
    mask.push(inside);
  }
  const fit = d=>projectGrid(d,+p.step,p.lambda);
  const u=fit(x), v=fit(y), other=fit(plain);
  let sum=0, signal=0, count=0;
  const before=[], after=[];
  for (let i=0;i<x.length;i++) {
    const dx=x[i]-u[i], dy=y[i]-v[i];
    before.push(gain*Math.hypot(x[i],y[i]));
    after.push(gain*Math.hypot(dx,dy));
    if (mask[i]) {
      count++;
      signal += gain*(dx-(plain[i]-other[i]));
    } else sum += after[i]**2;
  }
  return { p,x,y,u,v,mask,before,after, m:{
    clean:Math.sqrt(sum/(x.length-count)), signal:Math.max(0,signal/count),
    nodes:(24/+p.step+1)**2, peak:Math.max(...after)
  }};
}

function frame(c, h) {
  const w = c.clientWidth || 320, ratio = window.devicePixelRatio || 1;
  c.width = w*ratio;
  c.height = h*ratio;
  c.style.height = h+'px';
  const ctx = c.getContext('2d'), css = getComputedStyle(document.documentElement);
  ctx.scale(ratio,ratio);
  ctx.font = '13px "Noto Sans KR",sans-serif';
  ctx.textBaseline = 'middle';
  return { ctx, w, color: key => css.getPropertyValue('--'+key).trim() };
}

function mesh(c,r) {
  const side=Math.min(272,(c.clientWidth||320)-24);
  const {ctx,w,color}=frame(c,side+24);
  const h=+r.p.step, k=side/24;
  const point=(i,j)=>[w/2+(i-12+r.u[j*n+i])*k,12+(j+r.v[j*n+i])*k];
  ctx.save();
  ctx.beginPath(); ctx.rect(0,0,w,side+24); ctx.clip();
  ctx.strokeStyle=color('line2');
  ctx.strokeRect(w/2-side/2,12,side,side);
  ctx.strokeStyle=color('acc');
  ctx.lineWidth=1.3;
  for(let i=0;i<n;i+=h) for(const row of [true,false]) {
    ctx.beginPath();
    for(let j=0;j<n;j+=h) ctx.lineTo(...(row?point(j,i):point(i,j)));
    ctx.stroke();
  }
  ctx.strokeStyle=color('warn');
  ctx.lineWidth=2;
  ctx.beginPath(); ctx.arc(w/2,12+side/2,k*r.p.radius,0,7); ctx.stroke();
  ctx.restore();
}

export function register({ paint,plot }) {
  const map = key=>(c,r)=>paint(c,n,n,i=>{
    const v=Math.min(1,r[key][i]/12);
    return [14+241*v,26+164*v,52+70*v];
  });
  return {
    id:'a_deform',version:1,engine:['browser'],slow:false,level:'개념 실험',
    why:'정상 배선의 잔상과 국소 결함을 나눠 보세요. 격자가 결함까지 따라가면 차영상이 지나치게 깨끗해집니다.',
    goal:{t:'기본 시료에서 정상 RMS ≤ 0.8 DN, 결함 신호 ≥ 4.5 DN',
      ok:(m,p)=>p.bend===1 && p.shift===.5 && p.radius===2 && p.contrast===8 && p.noise===.2 &&
        m.clean<=.8 && m.signal>=4.5},
    groups:[{t:'변위장 피팅',c:[
      {k:'step',ko:'격자 간격 (px)',seg:['1','2','4','6','12'].map(v=>[v,v]),d:'2'},
      {k:'lambda',ko:'정규화 λ',min:0,max:10,step:.05,d:1}
    ]},{t:'합성 시료',c:[
      {k:'shift',ko:'가로 이동',min:-2,max:2,step:.25,d:.5,u:'px'},
      {k:'bend',ko:'왜곡 진폭',min:0,max:2,step:.1,d:1,u:'px'},
      {k:'radius',ko:'결함 반지름',min:1,max:5,step:1,d:2,u:'px'},
      {k:'contrast',ko:'결함 대비',min:0,max:16,step:1,d:8,u:'DN'},
      {k:'noise',ko:'판독 잡음 σ',min:0,max:1,step:.1,d:.2,u:'DN'}
    ]}],
    presets:[['기본 시료',{}],['결함까지 정합',{step:'1',lambda:0}],
      ['격자 절충',{step:'6',lambda:.2}],['강한 정규화',{step:'6',lambda:10}]],
    async run(p,seed,signal){signal.throwIfAborted(); return deform(p,seed);},
    views:[{t:'정합 전',s:'0~12 DN',d:map('before')},{t:'정합 후',s:'같은 눈금',d:map('after')},
      {t:'추정 격자',s:'원은 결함 위치',chart:1,d:mesh}],
    mets:[['clean','정상 RMS','DN',x=>x.toFixed(2),-1],['signal','결함 신호','DN',x=>x.toFixed(2),1],
      ['nodes','제어점','개',x=>x,-1],['peak','최대 잔차','DN',x=>x.toFixed(2),-1]],
    charts:[{t:'중앙 행 잔차 (DN)',s:'실선은 정합 후 · 점선은 전',d(c,r,base){
      const row=a=>a.slice(300,325).map((v,i)=>[i-12,v]);
      const series=[{p:row(r.before),c:'--warn',dash:[4,4]},
        ...(base?[{p:row(base.after),c:'--ink3',dash:[2,3]}]:[]),{p:row(r.after),c:'--acc'}];
      const top=2*Math.ceil(Math.max(1,...series.flatMap(s=>s.p.map(a=>a[1])))/2);
      plot(c,{x:[-12,12],y:[0,top],xt:[-12,-6,0,6,12],yt:[0,top/2,top],xl:'가로 위치 (px)',s:series});
    }}],
    code:p=>`import numpy as np

h, lam = ${p.step}, ${p.lambda}
shift, bend, radius = ${p.shift}, ${p.bend}, ${p.radius}
contrast, noise = ${p.contrast}, ${p.noise}
state = 7
def uniform():
    global state
    state = (1664525*state + 1013904223) % 2**32
    return state / 2**32

for _ in range(8):
    uniform()

def normal():
    return np.sqrt(-2*np.log(1-uniform()))*np.cos(2*np.pi*uniform())

j,i = np.mgrid[-12:13,-12:13]
mask = i*i+j*j <= radius**2
a,b = np.pi*i/12, np.pi*j/12
ex,ey = np.array([[normal(),normal()] for _ in i.flat]).T.reshape(2,25,25)*noise/4
plain = shift+bend*np.sin(b)*np.cos(a/2)+ex
x = plain+mask*contrast/4
y = .6*bend*np.sin(a)*np.cos(b/2)+ey
B = np.maximum(0,1-abs(np.arange(25)[:,None]-np.arange(0,25,h))/h)
P = B @ np.linalg.pinv(B)
def residual(d):
    fit = d.mean()+(P @ d @ P.T-d.mean())/(1+lam)
    return 4*(d-fit)

diff = np.hypot(residual(x),residual(y))
signal = (residual(x)-residual(plain))[mask].mean()
print("합성 데이터 · 제어점", B.shape[1]**2, "개")
print(f"정상 RMS {np.sqrt(np.mean(diff[~mask]**2)):.2f} DN")
print(f"결함 신호 {max(0,signal):.2f} DN, 최대 잔차 {diff.max():.2f} DN")`,
    limits:[
      '두 기준 영상은 각각 가로·세로 기울기가 4 DN/px인 연속 평면입니다. 밝기 차를 변위로 정확히 바꿀 수 있는 특수한 경우입니다.',
      '회전은 미리 제거했습니다. 정규화는 평균 이동에서 벗어난 변위를 억제합니다. 격자 접힘을 막는 제약은 없습니다.',
      '결함은 가로 영상에만 더합니다. 같은 잡음으로 결함을 뺀 경우와 비교합니다. 지도는 두 잔차의 길이이며 12 DN부터 같은 색입니다.'
    ]
  };
}
