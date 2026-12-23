const W=64, H=32;
const inside=x=>x>=24 && x<40;
const clip=x=>Math.max(0,Math.min(255,Math.round(x)));

export function sampler(seed) {
  let state=seed>>>0;
  return mu=>{
    const limit=Math.exp(-mu);
    let count=0, product=1;
    do {
      state=(Math.imul(1664525,state)+1013904223)>>>0;
      product*=(state+.5)/4294967296;
      count++;
    } while(product>limit);
    return count-1;
  };
}

// Accumulate centered moments. All k >= 255 map to the same output code.
export function moments(mu,delta,noise) {
  if(noise==='off') return [clip(clip(mu)-delta),0];
  let prob=Math.exp(-mu), mass=0, first=0, second=0;
  const center=mu-delta;
  for(let k=0;k<255;k++) {
    const x=Math.max(0,k-delta)-center;
    mass+=prob;
    first+=prob*x;
    second+=prob*x*x;
    prob*=mu/(k+1);
  }
  const rest=Math.max(0,1-mass);
  first+=rest*(255-mu);
  second+=rest*(255-mu)**2;
  return [center+first,second-first*first];
}

function exposure(light,delta,r) {
  let line=Array.from({length:W},(_,i)=>inside(i)?light-delta:light);
  for(let j=0;j<r;j++) {
    line=line.map((v,x)=>((line[x-1]??v)+2*v+(line[x+1]??v))/4);
  }
  return line;
}

function width(line,delta) {
  let v=0;
  for(let x=1;x<W/2;x++) v+=(line[x-1]-line[x])*(x-24)**2;
  return Math.sqrt(v/delta);
}

export function split(unit) {
  const train=[], test=[];
  for(let i=0;i<80;i++) {
    const held=unit==='source' ? Math.floor(i/4)%4===3 : i%4===3;
    (held?test:train).push(i);
  }
  return {train,test};
}

const target=exposure(120,48,4).map(v=>moments(v,0,'on'));
function gap(line) {
  return Math.sqrt(line.reduce((s,[m,v],i)=>{
    const [mean,variance]=target[i];
    return s+(m-mean)**2+(Math.sqrt(v)-Math.sqrt(variance))**2;
  },0)/W);
}

export function synth(p,seed=7) {
  const delta=p.light*p.drop/100;
  const mu=exposure(p.light,delta,p.r);
  const sharp=exposure(p.light,delta,0);
  const profile=mu.map(v=>moments(v,0,p.noise));
  const added=sharp.map(v=>moments(p.light,p.light-v,p.noise));
  const draw=sampler(seed), base=sampler(seed^0xab713);
  const physical=new Uint8Array(W*H), paste=new Uint8Array(W*H);
  for(let i=0;i<physical.length;i++) {
    const x=i%W;
    physical[i]=clip(p.noise==='on'?draw(mu[x]):mu[x]);
    const background=clip(p.noise==='on'?base(p.light):p.light);
    paste[i]=clip(background-(inside(x)?delta:0));
  }
  const groups=split(p.unit);
  const ids=a=>new Set(a.map(i=>Math.floor(i/4)));
  const learned=ids(groups.train);
  const leaks=[...ids(groups.test)].filter(i=>learned.has(i)).length;
  const variance=Array.from({length:17},(_,i)=>{
    const b=40+10*i, change=b*p.drop/100;
    return [b,moments(b-change,0,p.noise)[1],moments(b,change,p.noise)[1]];
  });
  return {p,mu,profile,added,target,physical,paste,groups,variance,m:{
    width:width(mu,delta),hard:width(sharp,delta),inside:profile[32][1],added:added[32][1],
    gap:gap(profile),pasteGap:gap(added),leaks
  }};
}

function drawSplit(c,r) {
  const w=c.clientWidth||340, ratio=window.devicePixelRatio||1;
  c.width=w*ratio; c.height=112*ratio; c.style.height='112px';
  const ctx=c.getContext('2d'), css=getComputedStyle(document.documentElement);
  ctx.scale(ratio,ratio);
  const step=w/20, held=new Set(r.groups.test);
  ctx.font='12px Inter,sans-serif';
  ctx.textAlign='center';
  for(let i=0;i<80;i++) {
    const x=Math.floor(i/4), y=i%4;
    ctx.fillStyle=css.getPropertyValue(held.has(i)?'--warn':'--acc');
    ctx.fillRect(x*step+1,y*21,step-3,17);
    if(y===0 && (x===0 || x%5===4)){
      ctx.fillStyle=css.getPropertyValue('--ink2');
      ctx.fillText(x+1,(x+.5)*step,101);
    }
  }
}

const fixed=v=>v.toFixed(2);
export function register({paint,gray,plot}) {
  const image=(key,t)=>({t,s:'64 × 32 px · 같은 8비트 눈금',d(c,r){
    paint(c,W,H,i=>gray(r[key][i]));
  }});
  return {
    id:'g_synth',version:1,engine:['browser'],slow:false,level:'개념 실험',
    why:'같은 어두운 줄을 촬영 전에 만들거나 저장 후에 그립니다. 경계와 내부 잡음 중 무엇이 합성을 드러낼까요?',
    goal:{t:'물리 합성의 기준 갭 ≤ 0.5 DN, 학습·시험 중복 원본 0장',
      ok:m=>m.gap<=.5 && m.leaks===0},
    groups:[{t:'검사 영상',c:[
      {k:'light',ko:'배경 평균 전자 수',min:40,max:200,step:20,d:100,u:'e⁻/px'},
      {k:'drop',ko:'반사율 감소',min:10,max:80,step:10,d:60,u:'%'},
      {k:'r',ko:'광학 흐림 횟수',min:0,max:6,step:1,d:1,u:'회'},
      {k:'noise',ko:'광자 잡음',seg:[['on','켜기'],['off','끄기']],d:'on'}]},
      {t:'평가 자료',c:[{k:'unit',ko:'분할 단위',seg:[['copy','파생본'],['source','원본']],d:'copy'}]}],
    presets:[['날카로운 줄',{}],['흐림·잡음 없음',{r:0,noise:'off'}],
      ['영상만 일치',{light:120,drop:40,r:4}],['원본까지 분리',{light:120,drop:40,r:4,unit:'source'}]],
    async run(p,seed,signal){signal.throwIfAborted();return synth(p,seed);},
    views:[image('physical','물리 순서 합성'),image('paste','완성 영상에 덧붙이기')],
    mets:[['width','물리 경계 폭','px',fixed,-1],['hard','덧붙인 경계 폭','px',fixed,-1],
      ['inside','물리 내부 분산','DN²',fixed,-1],['added','덧붙인 내부 분산','DN²',fixed,-1],
      ['gap','물리 기준 갭','DN',fixed,-1],['pasteGap','덧붙인 기준 갭','DN',fixed,-1],
      ['leaks','중복 원본','장',v=>v,-1]],
    charts:[{t:'가로 평균 밝기 (DN)',s:'실선 물리 · 파선 덧붙이기 · 굵은 회색 기준',d(c,r){
      const line=a=>a.map(([v],i)=>[i,v]);
      plot(c,{x:[0,63],y:[0,210],xt:[0,16,32,48,63],yt:[0,60,120,180],xl:'열 위치 (px)',
        s:[{p:line(r.target),c:'--ink3',w:5},{p:line(r.added),c:'--warn',dash:[5,4]},{p:line(r.profile),c:'--acc'}]});
    }},{t:'결함 중앙의 분산 (DN²)',s:'실선 물리 · 파선 덧붙이기 · 점은 현재',d(c,r,base){
      plot(c,{x:[40,200],y:[0,210],xt:[40,80,120,160,200],yt:[0,50,100,150,200],xl:'배경 평균 전자 수 (e⁻/px)',
        dot:[r.p.light,r.m.inside],s:[...(base?[{p:base.variance,c:'--ink3',dash:[2,3]}]:[]),
          {p:r.variance.map(([x,,v])=>[x,v]),c:'--warn',dash:[5,4]},{p:r.variance,c:'--acc'}]});
    }},{t:'열마다 원본 한 장',s:'파생본 4개씩 · 학습 60개 · 주황은 시험 20개',d:drawSplit}],
    code:python,
    limits:[
      '기준도 합성 데이터입니다. 배경 120 e⁻/px, 반사율 40% 감소, 흐림 4회, 잡음 켜기입니다. 갭은 열별 평균과 표준편차 차이의 제곱합을 열 수로 나눈 뒤 제곱근을 취합니다.',
      '폭 16 px의 긴 줄과 가로 1:2:1 광학 커널을 가정합니다. 폭은 양자화 전 한쪽 경계 기울기의 표준편차입니다. 작은 폭이 항상 좋은 것은 아닙니다.',
      '1 DN/e⁻, 8비트로 반올림하고 범위를 제한합니다. 지표는 포아송 확률을 합한 값이고 영상은 한 번 뽑은 예입니다. 판독 잡음과 막 간섭은 없습니다.',
      '원본 번호로 분할만 비교합니다. 점수 상승량이나 실제 장비와의 차이는 독립 실측 자료로 확인해야 합니다.'
    ]
  };
}

function python(p) {
  return `import numpy as np

light, drop, r = ${p.light}, ${p.drop}, ${p.r}
noise, unit = "${p.noise}" == "on", "${p.unit}"
strip = (np.arange(64) >= 24) & (np.arange(64) < 40)
delta = light*drop//100

def expose(b, change, repeats):
    line = b - change*strip.astype(float)
    for _ in range(repeats):
        line = np.convolve(np.pad(line, 1, mode="edge"), [.25,.5,.25], "valid")
    return line

def moments(mu, subtract, shot):
    # 포화된 꼬리를 마지막 DN에 모은다.
    if not shot:
        return np.floor(mu+.5)-subtract, np.zeros_like(mu)
    prob = np.empty((256, len(mu)))
    prob[0] = np.exp(-mu)
    for k in range(1,255):
        prob[k] = prob[k-1]*mu/k
    prob[255] = np.maximum(0, 1-prob[:255].sum(axis=0))
    dn = np.maximum(0, np.arange(256)[:,None]-subtract)
    mean = (dn*prob).sum(axis=0)
    return mean, ((dn-mean)**2*prob).sum(axis=0)

def width(line):
    return np.sqrt(-np.diff(line[:32]) @ (np.arange(1,32)-24)**2 / delta)

mu = expose(light, delta, r)
physical = moments(mu, 0, noise)
paste = moments(np.full(64, light), delta*strip, noise)
ref, var = moments(expose(120, 48, 4), 0, True)

def gap(mean, v):
    return np.sqrt(np.mean((mean-ref)**2 + (np.sqrt(v)-np.sqrt(var))**2))

ids = np.arange(80)//4
test = (ids if unit == "source" else np.arange(80)) % 4 == 3
leaks = len(set(ids[test]) & set(ids[~test]))
print(f"합성 데이터 · 중복 원본 {leaks} 장")
print(f"물리 경계 폭 {width(mu):.2f} px")
print(f"덧붙인 경계 폭 {width(expose(light,delta,0)):.2f} px")
print(f"물리 내부 분산 {physical[1][32]:.2f} DN²")
print(f"덧붙인 내부 분산 {paste[1][32]:.2f} DN²")
print(f"물리 기준 갭 {gap(*physical):.2f} DN")
print(f"덧붙인 기준 갭 {gap(*paste):.2f} DN")`;
}
