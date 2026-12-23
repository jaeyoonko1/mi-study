const epochs = 120;
const truth = a => .5 + 1.6*Math.cos(a) + .8*Math.cos(2*a);
function basis(a, degree) {
  const x = [1];
  for (let j=1;j<=degree;j++) x.push(Math.cos(j*a)/j, Math.sin(j*a)/j);
  return x;
}

function sample(n, p, seed) {
  let state = seed >>> 0;
  return Array.from({length:n}, (_,i) => {
    state = (Math.imul(1664525,state)+1013904223) >>> 0;
    const a = 2*Math.PI*i/n;
    const y = truth(a) + p.noise*Math.sqrt(3)*(2*state/4294967296-1);
    return { a, y, x:basis(a,p.degree) };
  });
}

export function folds(n,k) {
  const groups = Array.from({length:k},()=>({train:[],valid:[]}));
  for (let i=0;i<n;i++) groups.forEach((g,j)=>{
    (Math.floor(i/2)%k === j ? g.valid : g.train).push(i);
  });
  return groups;
}

function augment(data,p) {
  if (p.aug==='none') return data;
  return data.concat(data.map(({a,y})=>{
    const angle = p.aug==='mirror' ? -a : a+Math.PI;
    return { a:angle, y, x:basis(angle,p.degree) };
  }));
}

function dot(x,w) {
  let s=0;
  for(let i=0;i<x.length;i++) s+=x[i]*w[i];
  return s;
}

function mse(rows,w) {
  return rows.reduce((s,{x,y})=>s+(dot(x,w)-y)**2,0)/rows.length;
}

// Folds can break orthogonality. Use the full Gram matrix for each refit.
export function fit(rows,p,steps) {
  const dim=2*p.degree+1, w=Array(dim).fill(0), next=w.slice();
  const gram=w.map(()=>w.slice()), b=w.slice();
  for(const {x,y} of rows) for(let j=0;j<dim;j++) {
    b[j]+=x[j]*y/rows.length;
    for(let k=0;k<dim;k++) gram[j][k]+=x[j]*x[k]/rows.length;
  }
  for(let t=0;t<steps;t++) {
    for(let j=0;j<dim;j++) next[j]=w[j]+.75/(1+p.decay)*(b[j]-dot(gram[j],w)-p.decay*w[j]);
    for(let j=0;j<dim;j++) w[j]=next[j];
  }
  return w;
}

export function study(p,seed=7) {
  const data=sample(p.n,p,seed), holdout=sample(80,p,seed^0xabc123);
  const rows=augment(data,p), train=[], valid=[];
  // Full rotations and reflections permute the angular grid. X'X/N stays diagonal.
  const h=rows[0].x.map((_,j)=>p.decay+(j===0?1:.5/Math.ceil(j/2)**2));
  const solution=h.map((v,j)=>rows.reduce((s,{x,y})=>s+x[j]*y,0)/rows.length/v);
  const path=t=>solution.map((w,j)=>w*(1-(1-.75*h[j]/(1+p.decay))**t));
  let epoch=0;
  for(let t=0;t<=epochs;t++) {
    const w=path(t);
    train.push([t,mse(data,w)]);
    valid.push([t,mse(holdout,w)]);
    if(valid[t][1]<valid[epoch][1]) epoch=t;
  }
  if(p.stop==='full') epoch=epochs;
  const weights=path(epoch);
  const errors=folds(p.n,+p.k).map(group=>{
    const subset=augment(group.train.map(i=>data[i]),p);
    return mse(group.valid.map(i=>data[i]),fit(subset,p,epoch));
  });
  const curve=Array.from({length:181},(_,i)=>{
    const a=i*Math.PI/90;
    return [2*i,dot(basis(a,p.degree),weights),truth(a)];
  });
  return {p,rows,solution,least:mse(data,solution),weights,curve,train,valid,errors,m:{
    train:train[epoch][1],valid:valid[epoch][1],gap:valid[epoch][1]-train[epoch][1],
    cv:errors.reduce((a,b)=>a+b,0)/errors.length,epoch
  }};
}

const fixed=v=>v.toFixed(3);
export function register({plot}) {
  return {
    id:'l_regular',version:1,engine:['browser'],level:'개념 실험',slow:false,
    why:'웨이퍼 둘레의 선폭 편차를 예측합니다. 학습점의 작은 굴곡까지 따라가면 새 로트에서 어떻게 될까요?',
    goal:{t:'40점 이하 · 잡음 1 nm에서 검증·5겹 오차 ≤ 1.2 nm², 간격 ±0.3 nm²',
      ok:(m,p)=>p.n<=40 && p.noise===1 && p.k==='5' && m.valid<=1.2 && m.cv<=1.2 && Math.abs(m.gap)<=.3},
    groups:[
      {t:'측정과 모델',c:[
        {k:'n',ko:'학습 표본 수',min:20,max:100,step:20,d:20,u:'점'},
        {k:'noise',ko:'라벨 잡음 표준편차',min:0,max:2,step:.1,d:1,u:'nm'},
        {k:'degree',ko:'삼각다항식 차수',min:1,max:8,step:1,d:8,u:'차'}]},
      {t:'과적합 제어',c:[
        {k:'decay',ko:'가중치 감쇠 λ',min:0,max:1,step:.01,d:0},
        {k:'aug',ko:'각도 증강',seg:[['none','없음'],['mirror','좌우 반사'],['rotate','180° 회전']],d:'none'},
        {k:'stop',ko:'종료 시점',seg:[['full','120회'],['early','검증 최소']],d:'full'},
        {k:'k',ko:'로트 교차검증',seg:[['2','2겹'],['5','5겹']],d:'5'}]}],
    presets:[['잡음까지 학습',{}],['검증 최소',{stop:'early'}],['대칭 활용',{n:40,degree:2,aug:'mirror',stop:'early'}],
      ['방향 뒤집기',{n:40,degree:2,aug:'rotate',stop:'early'}]],
    async run(p,seed,signal){signal.throwIfAborted();return study(p,seed);},
    views:[{t:'평균제곱오차 (nm²)',s:'실선 검증 · 파선 학습 · 점은 종료',chart:1,d(c,r,base){
      const top=Math.ceil(Math.max(...r.train.concat(r.valid,base?.valid||[]).map(a=>a[1])))||1;
      plot(c,{x:[0,epochs],y:[0,top],xt:[0,30,60,90,120],yt:[0,top/2,top],xl:'학습 횟수 (회)',
        dot:r.valid[r.m.epoch],s:[...(base?[{p:base.valid,c:'--ink3',dash:[2,3]}]:[]),
          {p:r.train,c:'--warn',dash:[6,3]},{p:r.valid,c:'--acc'}]});
    }}],
    mets:[['train','학습 오차','nm²',fixed,-1],['valid','검증 오차','nm²',fixed,-1],
      ['gap','검증 − 학습','nm²',fixed,-1],['cv','교차검증 오차','nm²',fixed,-1],
      ['epoch','종료 시점','회',v=>v,-1]],
    charts:[{t:'각도별 선폭 편차 (nm)',s:'실선 예측 · 파선 참값 · 점은 원본',d(c,r,base){
      const bound=Math.ceil(Math.max(...r.rows.map(o=>Math.abs(o.y)),...r.curve.concat(base?.curve||[]).flatMap(([,v,y])=>[Math.abs(v),Math.abs(y)])));
      plot(c,{x:[0,360],y:[-bound,bound],xt:[0,90,180,270,360],yt:[-bound,0,bound],xl:'둘레 각도 (°)',
        s:[...(base?[{p:base.curve,c:'--ink3',dash:[2,3]}]:[]),
          {p:r.curve.map(([x,,y])=>[x,y]),c:'--warn',dash:[6,3]},{p:r.curve,c:'--acc'}]});
      const ctx=c.getContext('2d');
      ctx.fillStyle=getComputedStyle(document.documentElement).getPropertyValue('--ink2');
      for(const {a,y} of r.rows.slice(0,r.p.n)){
        ctx.beginPath();
        ctx.arc(42+(c.clientWidth-56)*a/(2*Math.PI),91-79*y/bound,2.4,0,2*Math.PI);
        ctx.fill();
      }
    }},{t:'검증 구간별 오차 (nm²)',s:'한 로트의 두 점은 항상 함께 이동',d(c,r){
      const x=r.errors.map((v,i)=>[i+1,v]), top=Math.ceil(Math.max(...r.errors))||1;
      plot(c,{x:[1,x.length],y:[0,top],xt:x.map(([i])=>i),yt:[0,top/2,top],xl:'검증 구간 번호',
        s:[{p:[[1,r.m.cv],[x.length,r.m.cv]],c:'--warn',dash:[5,4]},...x.map(([i,v])=>({p:[[i,0],[i,v]],w:12,c:'--acc'}))]});
    }}],
    code: python,
    limits:[
      '합성 데이터입니다. 원본 2점이 한 로트입니다. 라벨에는 독립 균일 잡음을 더하며 실제 로트별 편향은 생략합니다. 검증은 별도 80점입니다.',
      '균일한 원 위에서 8차 이하의 기저가 직교합니다. 절편도 감쇠합니다. 오차는 증강본과 벌점을 빼고 원본에서 잽니다.',
      '참값은 좌우 대칭이지만 180° 회전 대칭은 아닙니다. 실제 증강은 공정 방향과 라벨 정의를 먼저 확인하세요.',
      '검증 최소는 0~120회 중 가장 이른 최솟값입니다. 같은 시점으로 각 구간을 다시 학습합니다. 선택에 쓴 점수는 낙관적일 수 있어 최종 시험 로트를 남겨야 합니다.'
    ]
  };
}

function python(p) {
  return `import numpy as np

n, degree, noise = ${p.n}, ${p.degree}, ${p.noise}
decay, aug, k = ${p.decay}, "${p.aug}", ${p.k}
early = "${p.stop}" == "early"

def sample(size, state):
    a = 2*np.pi*np.arange(size)/size
    y = .5 + 1.6*np.cos(a) + .8*np.cos(2*a)
    for i in range(size):
        state = (1664525*state + 1013904223) % 2**32
        y[i] += noise*np.sqrt(3)*(2*state/2**32-1)
    return a, y

def basis(a):
    cols = [np.ones_like(a)]
    for j in range(1, degree+1):
        cols.extend([np.cos(j*a)/j, np.sin(j*a)/j])
    return np.column_stack(cols)

def path(a, y):
    if aug != "none":
        a = np.r_[a, -a if aug == "mirror" else a+np.pi]
        y = np.tile(y, 2)
    x = basis(a)
    w = np.zeros(x.shape[1])
    yield w
    for _ in range(120):
        grad = x.T @ (x @ w-y)/len(y) + decay*w
        w = w - .75/(1+decay)*grad
        yield w

def mse(a, y, w):
    return np.mean((basis(a) @ w-y)**2)

a, y = sample(n, 7)
av, yv = sample(80, 7 ^ 0xabc123)
models = list(path(a, y))
valid = [mse(av, yv, w) for w in models]
t = np.argmin(valid) if early else 120
train = mse(a, y, models[t])
errors = []
for j in range(k):
    keep = np.arange(n)//2 % k != j
    w = list(path(a[keep], y[keep]))[t]
    errors.append(mse(a[~keep], y[~keep], w))
print(f"합성 데이터 · 종료 시점 {t} 회")
print(f"학습 오차 {train:.3f} nm², 검증 오차 {valid[t]:.3f} nm²")
print(f"검증 − 학습 {valid[t]-train:.3f} nm²")
print(f"교차검증 오차 {np.mean(errors):.3f} nm²")`;
}
