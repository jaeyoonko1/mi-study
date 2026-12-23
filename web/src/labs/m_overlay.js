function normal(seed) {
  let state = seed >>> 0;
  function uniform() {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  }
  for (let i = 0; i < 8; i++) uniform();
  return () => Math.sqrt(-2*Math.log(1-uniform())) * Math.cos(2*Math.PI*uniform());
}

export function pair(zero,turn) {
  return { tis:zero.map((v,j)=>(v+turn[j])/2), wafer:zero.map((v,j)=>(v-turn[j])/2) };
}

// Each pair of columns represents isotropic dilation and CCW rotation, then stretch and shear.
function columns({X,Y,x,y}) {
  return [[1,0],[0,1],[X,Y],[-Y,X],[x,y],[-y,x],[X,-Y],[Y,X],[x,-y],[y,x]];
}

export function predict(coef,r) {
  const out=[0,0];
  columns(r).forEach(([x,y],i)=>{ out[0]+=x*coef[i]; out[1]+=y*coef[i]; });
  return out;
}

function design(sites,radius) {
  const points=[];
  for (const Y of [-60,0,60]) for (const X of [-60,0,60]) for (let i=0;i<sites;i++) {
    const t=2*Math.PI*i/sites;
    points.push({X,Y,x:radius*Math.cos(t),y:radius*Math.sin(t)});
  }
  return points;
}

export function overlay(p,seed=7) {
  const real=[3,-2,p.inter,.06,-.3,p.intra,0,0,0,0], bias=[p.bias,-2];
  const draw=normal(seed), paired=p.method==='pair';
  const rows=design(p.sites,6), held=design(4,8);
  const num=Array(10).fill(0), den=Array(10).fill(0), mean=[0,0];
  for (const r of rows) {
    r.truth=predict(real,r);
    r.zero=r.truth.map((v,j)=>v+bias[j]+p.noise*draw());
    r.turn=r.truth.map((v,j)=>-v+bias[j]+p.noise*draw());
    Object.assign(r,pair(r.zero,r.turn));
    r.data=paired?r.wafer:r.zero;
    if (paired) r.tis.forEach((v,j)=>mean[j]+=v/rows.length);
    // Complete circular sets at every field centre make the ten columns mutually orthogonal.
    columns(r).forEach(([a,b],j)=>{
      num[j]+=a*r.data[0]+b*r.data[1];
      den[j]+=a*a+b*b;
    });
  }
  const coef=num.map((v,j)=>j<+p.model?v/den[j]:0);
  function score(points) {
    let sum=0;
    for (const r of points) {
      if (!r.truth) r.truth=predict(real,r);
      const fit=predict(coef,r);
      r.err=(r.data??r.truth).map((v,j)=>v-fit[j]);
      sum+=r.err[0]**2+r.err[1]**2;
    }
    return Math.sqrt(sum/points.length);
  }
  return { p,rows,held,coef,real,m:{train:score(rows),test:score(held),
    reads:rows.length*(paired?2:1),tx:mean[0],ty:mean[1],
    biasError:Math.hypot(mean[0]-bias[0],mean[1]-bias[1])} };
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

function arrows(c,r,key) {
  const size=Math.min(c.clientWidth||320,330), {ctx,w,color}=frame(c,size+26);
  const cell=size/3, radius=.26*cell;
  const peak=Math.max(...r.rows.map(row=>Math.hypot(...row[key])));
  const scale=Math.max(1,Math.ceil(peak));
  ctx.save();
  for (const row of r.rows) {
    const cx=w/2+cell*row.X/60, cy=size/2-cell*row.Y/60;
    if (row.x===6) {
      ctx.strokeStyle=color('line2');
      ctx.strokeRect(cx-.48*cell,cy-.48*cell,.96*cell,.96*cell);
    }
    const x=cx+radius*row.x/6, y=cy-radius*row.y/6;
    const [u,v]=row[key], len=.19*cell*Math.hypot(u,v)/scale;
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(Math.atan2(-v,u));
    ctx.fillStyle=color(key==='err'?'warn':'acc');
    ctx.beginPath(); ctx.arc(0,0,1.6,0,7); ctx.fill();
    if (len>1) {
      const head=Math.min(5,len*.6);
      ctx.strokeStyle=ctx.fillStyle; ctx.lineWidth=1.6;
      ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(len,0); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(len,0); ctx.lineTo(len-head,-head*.6);
      ctx.lineTo(len-head,head*.6); ctx.fill();
    }
    ctx.restore();
  }
  ctx.fillStyle=color('ink');
  ctx.fillRect(w/2-52,size+12,.19*cell,2);
  ctx.fillText(scale+' nm',w/2-20,size+13);
  ctx.restore();
}

const labels=['이동 X','이동 Y','간 배율','간 회전','내 배율','내 회전','간 차등','간 전단','내 차등','내 전단'];
function estimates(c,{p,coef,real}) {
  const {ctx,w,color}=frame(c,26*(+p.model+1));
  ctx.fillStyle=color('ink3');
  ctx.fillText('성분',4,13);
  ctx.textAlign='right';
  ctx.fillText('참값',w*.56,13);
  ctx.fillText('추정값',w-5,13);
  coef.slice(0,+p.model).forEach((v,i)=>{
    const y=39+26*i, unit=i<2?'nm':i===3||i===5?'µrad':'ppm';
    ctx.textAlign='left'; ctx.fillStyle=color('ink');
    ctx.fillText(labels[i],4,y);
    ctx.textAlign='right';
    ctx.fillText(real[i].toFixed(3),w*.56,y);
    ctx.fillStyle=color('acc-t');
    ctx.fillText(v.toFixed(3)+' '+unit,w-5,y,w*.41);
  });
}

export function register() {
  return {
    id:'m_overlay',version:1,level:'개념 실험',engine:['browser'],slow:false,
    why:'같은 타깃을 반 바퀴 돌리면 어느 화살표가 뒤집힐까요? 보정한 값으로 측정에서 뺀 위치까지 예측하세요.',
    goal:{t:'기본 시료 144회 이내, 뺀 점 RMS ≤ 0.25 nm, TIS 오차 ≤ 0.1 nm',
      ok:(m,p)=>p.inter===.1 && p.intra===.5 && p.bias===3 && p.noise===1 &&
        m.reads<=144 && m.test<=.25 && m.biasError<=.1},
    groups:[{t:'측정 설계',c:[
      {k:'method',ko:'장비 편향 보정',seg:[['raw','0°만'],['pair','0°와 180°']],d:'raw'},
      {k:'sites',ko:'필드당 표본',min:4,max:12,step:4,d:4,u:'점'},
      {k:'model',ko:'피팅 계수 수',seg:[['4','4개'],['6','6개'],['10','10개']],d:'4'}
    ]},{t:'합성 시료와 장비',c:[
      {k:'inter',ko:'필드 간 배율차',min:-.3,max:.3,step:.01,d:.1,u:'ppm'},
      {k:'intra',ko:'필드 내 회전',min:-1,max:1,step:.1,d:.5,u:'µrad'},
      {k:'bias',ko:'장비 X 편향',min:-5,max:5,step:.5,d:3,u:'nm'},
      {k:'noise',ko:'축별 측정 잡음 σ',min:0,max:3,step:.1,d:1,u:'nm'}
    ]}],
    presets:[['한 방향',{}],['양방향 6개',{method:'pair',model:'6',sites:8}],
      ['양방향 10개',{method:'pair',model:'10',sites:8}],['잡음 제거',{method:'pair',model:'6',noise:0}]],
    async run(p,seed,signal){signal.throwIfAborted(); return overlay(p,seed);},
    views:[{t:'피팅 입력',s:'필드 9개',chart:1,d:(c,r)=>arrows(c,r,'data')},
      {t:'피팅 잔차',s:'눈금 별도',chart:1,d:(c,r)=>arrows(c,r,'err')}],
    charts:[{t:'계수 분리',s:'간은 필드 간 · 내는 필드 내',d:estimates}],
    mets:[['train','학습 RMS','nm',x=>x.toFixed(3),-1],['test','뺀 점 RMS','nm',x=>x.toFixed(3),-1],
      ['reads','측정 수','회',x=>x,-1],['tx','적용 TIS X','nm',x=>x.toFixed(2),-1],
      ['ty','적용 TIS Y','nm',x=>x.toFixed(2),-1],['biasError','TIS 벡터 오차','nm',x=>x.toFixed(2),-1]],
    code:p=>`import numpy as np

N, k, paired = ${p.sites}, ${p.model}, ${p.method==='pair'?'True':'False'}
truth = np.array([3,-2,${p.inter},.06,-.3,${p.intra},0,0,0,0])
bias, sigma = np.array([${p.bias},-2]), ${p.noise}
state = 7
def uniform():
    global state
    state = (1664525*state + 1013904223) % 2**32
    return state / 2**32

for _ in range(8):
    uniform()

def normal():
    return np.sqrt(-2*np.log(1-uniform()))*np.cos(2*np.pi*uniform())

def design(n, radius):
    rows = []
    for Y in [-60,0,60]:
        for X in [-60,0,60]:
            for t in 2*np.pi*np.arange(n)/n:
                x,y = radius*np.cos(t), radius*np.sin(t)
                rows.extend([[1,0,X,-Y,x,-y,X,Y,x,y],
                             [0,1,Y,X,y,x,-Y,X,-y,x]])
    return np.array(rows)

A, H = design(N,6), design(4,8)
d = (A @ truth).reshape(-1,2)
noise = sigma*np.array([[normal() for _ in range(4)] for _ in d])
zero, turn = d+bias+noise[:,:2], -d+bias+noise[:,2:]
tis = ((zero+turn)/2).mean(axis=0) if paired else np.zeros(2)
obs = ((zero-turn)/2 if paired else zero).ravel()
coef = np.linalg.lstsq(A[:,:k],obs,rcond=None)[0]
def rms(e):
    return np.sqrt(e@e/(len(e)/2))

print("합성 데이터 · 계수 (nm, nm, 이후 ppm 또는 µrad)", coef)
print(f"적용 TIS X {tis[0]:.2f} nm, 적용 TIS Y {tis[1]:.2f} nm")
print(f"TIS 벡터 오차 {np.linalg.norm(tis-bias):.2f} nm, 측정 수 {len(d)*(1+paired)} 회")
print(f"학습 RMS {rms(obs-A[:,:k]@coef):.3f} nm")
print(f"뺀 점 RMS {rms(H@truth-H[:,:k]@coef):.3f} nm")`,
    limits:[
      '장비 축은 고정합니다. 180°에서 시료 벡터만 반전합니다. TIS는 위치에 무관하고 두 방향의 잡음은 독립입니다. 한 방향이면 보정량은 0 nm입니다.',
      '균형 배치에서만 열별로 따로 맞춥니다. 회전은 선형 변위장의 반대칭 계수입니다. 유한 회전각과는 구분하세요.',
      '학습은 반경 6 mm의 측정값, 뺀 점은 반경 8 mm의 합성 참값입니다. 타깃 비대칭과 장비 드리프트는 넣지 않았습니다.'
    ]
  };
}
