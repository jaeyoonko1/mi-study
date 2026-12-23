const mean = a => a.reduce((s,x)=>s+x,0)/a.length;
const variance = a => { const b=mean(a); return mean(a.map(x=>(x-b)**2)); };
const pitch = 2;
const unresolved = 1e6; // Finite sentinel ranked after valid roughness in pinned comparisons.

function normal(seed) {
  let state = seed >>> 0;
  function uniform() {
    state = (Math.imul(1664525,state)+1013904223) >>> 0;
    return (state+.5)/4294967296;
  }
  return () => Math.sqrt(-2*Math.log(uniform()))*Math.cos(2*Math.PI*uniform());
}

// Local edge windows, with positive distance pointing into the line.
export function intensity(d) { return 1/(1+Math.exp(-d/1.5)); }
export function offset(method, threshold) {
  return method==='gradient' ? 0 : 1.5*Math.log(threshold/(100-threshold));
}

export function spectrum(a, noise) {
  const n=a.length, b=mean(a), df=1/(n*pitch);
  const bins=[];
  for (let k=1;k<=n/2;k++) {
    let re=0, im=0;
    for (let i=0;i<n;i++) {
      const phase=2*Math.PI*i*k/n;
      re+=(a[i]-b)*Math.cos(phase);
      im-=(a[i]-b)*Math.sin(phase);
    }
    const factor=(k===n/2 ? 1 : 2)*pitch/n;
    const power=factor*(re*re+im*im), floor=factor*n*noise**2;
    bins.push([k*df,power,floor,power-floor]);
  }
  return bins;
}

export function roughness(left,right,noise) {
  const widths=right.map((x,i)=>x-left[i]);
  const raw=(variance(left)+variance(right))/2, width=variance(widths);
  const floor=(1-1/left.length)*noise**2;
  return {raw,width,corrected:raw-floor,correctedWidth:width-2*floor,cd:mean(widths)};
}

export function measure(p,seed=7) {
  const n=p.length/pitch, noise=p.noise/Math.sqrt(p.reads);
  const rand=normal(seed), rho=Math.exp(-pitch/p.corr);
  const trace = () => {
    let x=rand();
    return Array.from({length:n},(_,i)=>{
      if (i) x=rho*x+Math.sqrt(1-rho**2)*rand();
      return x;
    });
  };
  const a=trace(), b=trace(), shift=offset(p.method,p.threshold);
  const left=a.map(v=>-20+v+noise*rand()+shift);
  const right=b.map(v=>20+v+noise*rand()-shift);
  const stats=roughness(left,right,noise);
  const psd=spectrum(left,noise), other=spectrum(right,noise);
  for (let i=0;i<psd.length;i++) for (const k of [1,3]) psd[i][k]=(psd[i][k]+other[i][k])/2;
  const three = v => v<0 ? unresolved : 3*Math.sqrt(v);
  const cd=stats.cd+2*shift;
  return {p,left,right,a,b,psd,shift,stats,m:{
    raw:stats.cd,cd,delta:Math.abs(2*offset('level',p.threshold)),
    ler:three(stats.raw),clean:three(stats.corrected),
    lwr:three(stats.width),width:three(stats.correctedWidth),
    floor:2*pitch*noise**2,cost:n*p.reads
  }};
}

const nm = x=>x===unresolved?'미정':x.toFixed(2);
export function register({ plot }) {
  return {
    id:'m_cd',version:1,engine:['browser'],slow:false,level:'개념 실험',
    why:'같은 배선도 경계를 고르는 법과 판독 잡음에 따라 폭과 거칠기가 달라집니다. 두 편향을 따로 확인하세요.',
    groups:[{t:'경계 정의',c:[
      {k:'method',ko:'에지 기준',seg:[['level','문턱'],['gradient','미분 최대']],d:'level'},
      {k:'threshold',ko:'문턱 밝기',min:20,max:80,step:5,d:75,u:'%'},
      {k:'noise',ko:'위치 잡음 σ · 과제 1 nm',min:0,max:2,step:.1,d:1,u:'nm'}
    ]},{t:'배선 표본',c:[
      {k:'corr',ko:'상관 길이 · 과제 16 nm',min:4,max:48,step:2,d:16,u:'nm'},
      {k:'length',ko:'측정 길이',min:64,max:1024,step:64,d:128,u:'nm'},
      {k:'reads',ko:'행당 판독',min:1,max:8,step:1,d:1,u:'회'}
    ]}],
    presets:[['짧은 구간',{}],['긴 구간 · 미분',{length:768,method:'gradient',reads:3}],
      ['거친 판독',{length:768,threshold:50,noise:2}],['같은 선 · 무잡음',{length:768,threshold:50,noise:0}]],
    goal:{t:'≥ 640 nm · ≤ 1200회 · 기준 편향 ≤ 0.3 nm · 바닥 ≤ 1.5 nm³',
      ok:(m,p)=>p.length>=640 && p.noise===1 && p.corr===16 && Math.abs(m.raw-m.cd)<=.3 && m.floor<=1.5 && m.cost<=1200},
    async run(p,seed,signal){signal.throwIfAborted();return measure(p,seed);},
    views:[{t:'첫 행의 양쪽 에지',s:'점선 문턱 · 점은 선택 위치',chart:1,d(c,r){
      const l=r.left[0]-r.shift, h=r.right[0]+r.shift;
      const line=Array.from({length:301},(_,i)=>{
        const x=i/5-30; return [x,100*intensity(Math.min(x-l,h-x))];
      });
      plot(c,{x:[-30,30],xt:[-30,-15,0,15,30],y:[0,105],yt:[0,50,100],yf:x=>x+'%',xl:'법선 위치 (nm)',
        s:[{p:line,c:'--acc'}, {p:[[-30,r.p.threshold],[30,r.p.threshold]],c:'--ink3',dash:[4,3]},
          ...[r.left[0],r.right[0]].map(x=>({p:[[x,0],[x,100]],c:'--warn',w:1.3}))],
        dot:[r.left[0],100*intensity(r.shift)]});
    }}],
    charts:[{t:'두 에지의 변위 (nm)',s:'왼쪽 · 주황은 오른쪽',d(c,r){
      const series=[r.left.map((x,i)=>[2*i,x+20]),r.right.map((x,i)=>[2*i,x-20])];
      const top=Math.ceil(Math.max(4,...series.flat().map(([,v])=>Math.abs(v))));
      const length=r.p.length;
      plot(c,{x:[0,length],xt:[0,length/4,length/2,3*length/4],y:[-top,top],yt:[-top,0,top],xl:'선 방향 (nm)',
        s:[{p:series[0],c:'--acc',w:1.4},{p:series[1],c:'--warn',w:1.4}]});
    }},{t:'에지 자기상관',s:'점선 모형 · 실선 관측',d(c,r){
      const n=r.left.length, traces=[r.left,r.right].map(a=>{
        const b=mean(a);
        return a.map(v=>v-b);
      });
      const end=Math.min(96,r.p.length/2);
      const acf=Array.from({length:end/2+1},(_,k)=>{
        let sum=0;
        for (const a of traces) for (let i=k;i<n;i++) sum+=a[i]*a[i-k];
        return [2*k,sum/(2*n*r.stats.raw)];
      });
      plot(c,{x:[0,end],xt:[0,end/4,end/2,3*end/4,end],y:[-1,1],yt:[-1,0,.5,1],xl:'간격 (nm)',
        s:[{p:acf.map(([d])=>[d,Math.exp(-d/r.p.corr)]),c:'--ink3',dash:[4,3]},
          {p:acf,c:'--acc'}],dot:r.p.corr<=end?[r.p.corr,1/Math.E]:null});
    }},{t:'에지 PSD (nm³)',s:'점선 잡음 · 주황은 차감 후',d(c,r,base){
      const data=(v,k)=>v.psd.map(([f,...a])=>[f*1000,a[k-1]]);
      const top=Math.ceil(Math.max(...r.psd.map(t=>t[1]),...(base?.psd.map(t=>t[1])??[]),r.m.floor,1));
      const low=-Math.ceil(r.m.floor);
      plot(c,{x:[0,250],xt:[0,50,100,150,200,250],y:[low,top],yt:[0,Math.ceil(top/2),top],xl:'공간 주파수 (주기/µm)',
        s:[...(base?[{p:data(base,1),c:'--ink3',dash:[2,3]}]:[]),
          {p:data(r,1),c:'--acc',w:1.6},{p:data(r,3),c:'--warn',w:1.2},{p:data(r,2),c:'--ink2',dash:[4,4]}]});
    }}],
    mets:[['raw','측정 CD','nm',nm,-1],['cd','보정 CD','nm',nm,-1],['delta','두 기준 차이','nm',nm,-1],
      ['ler','측정 LER','nm',nm,-1],['clean','보정 LER','nm',nm,-1],
      ['lwr','측정 LWR','nm',nm,-1],['width','보정 LWR','nm',nm,-1],
      ['floor','잡음 바닥','nm³',nm,-1],['cost','총 판독','회',x=>x,-1]],
    code:p=>`import numpy as np

n, reads = ${p.length}//2, ${p.reads}
rho, noise = np.exp(-2/${p.corr}), ${p.noise}/np.sqrt(reads)
t = ${p.threshold}/100
shift = 0 if "${p.method}" == "gradient" else 1.5*np.log(t/(1-t))
state = 7
def uniform():
    global state
    state = (1664525*state+1013904223) % 2**32
    return (state+.5)/2**32
def normal():
    return np.sqrt(-2*np.log(uniform()))*np.cos(2*np.pi*uniform())
def edge():
    x = np.array([normal() for _ in range(n)])
    for i in range(1,n):
        x[i] = rho*x[i-1]+np.sqrt(1-rho*rho)*x[i]
    return x
a, b = edge(), edge()
left = -20+a+noise*np.array([normal() for _ in a])+shift
right = 20+b+noise*np.array([normal() for _ in b])-shift
w = right-left
factor = np.full(n//2, 4.)
factor[-1] = 2
psd = factor*np.mean(abs(np.fft.rfft([left,right])[:,1:])**2,axis=0)/n
floor = factor*noise**2
def three(v):
    return "미정" if v<0 else f"{3*np.sqrt(v):.2f} nm"
print(f"합성 데이터 · 측정 CD {w.mean():.2f} nm, 보정 CD {w.mean()+2*shift:.2f} nm")
print(f"두 기준 차이 {3*abs(np.log(t/(1-t))):.2f} nm")
print("측정 LER", three(psd.sum()/(2*n)), "보정 LER", three((psd-floor).sum()/(2*n)))
print("측정 LWR", three(w.var()), "보정 LWR", three(w.var()-2*(1-1/n)*noise**2))
print(f"잡음 바닥 {floor[0]:.2f} nm³, 총 판독 {n*reads} 회")`,
    limits:['합성 데이터입니다. 공칭 CD 40 nm, 양쪽 독립, 각각 σ 1 nm의 지수 상관입니다. 과제는 상관 길이 16 nm와 위치 잡음 σ 1 nm를 유지합니다.',
      '로지스틱 에지가 통째로 흔들립니다. 문턱과 미분 최대의 위치는 연속 모형의 해입니다. 두 기준 차이는 같은 행들에 두 방법을 쓴 CD 차이의 절댓값입니다.',
      '2 nm 간격으로 평균만 뺍니다. LER은 두 분산의 평균에서, LWR은 폭의 분산에서 3σ를 구합니다. 양쪽을 한 번에 판독합니다.',
      '알려진 독립 백색잡음 바닥을 뺍니다. 마지막 주파수는 절반입니다. 음수인 구간도 그대로 더하고 합이 음수면 미정입니다.']
  };
}
