const W=192, H=32, center=W/2;

// Normalize only the overlapping samples at each lag.
export function estimate(line,rule) {
  const corr=[];
  for(let k=0;k<=36;k++){
    let x=0,y=0,xx=0,yy=0,xy=0;
    const n=line.length-k;
    for(let i=0;i<n;i++){
      const a=line[i], b=line[i+k];
      x+=a; y+=b; xx+=a*a; yy+=b*b; xy+=a*b;
    }
    const den=Math.sqrt(Math.max(0,n*xx-x*x)*Math.max(0,n*yy-y*y));
    corr.push(den ? (n*xy-x*y)/den : 0);
  }
  const peaks=[];
  for(let k=6;k<36;k++){
    if(corr[k]>corr[k-1] && corr[k]>=corr[k+1] && corr[k]>.5) peaks.push(k);
  }
  if(!peaks.length) return {corr,pitch:null};
  const k=rule==='first'?peaks[0]:peaks.reduce((a,b)=>corr[b]>corr[a]?b:a);
  const [l,m,r]=corr.slice(k-1,k+2);
  return {corr,k,pitch:k+.5*(l-r)/(l-2*m+r)};
}

export function glcm(image,w,levels=8) {
  const h=Array(levels**2).fill(0);
  const bin=v=>Math.max(0,Math.min(levels-1,Math.floor(v*levels/256)));
  let count=0;
  for(let i=0;i<image.length;i++) if(i%w){
    h[levels*bin(image[i-1])+bin(image[i])]++;
    count++;
  }
  return h.map(n=>n/count);
}

export function lbp(image,w) {
  const h=Array(256).fill(0), offsets=[1,w+1,w,w-1,-1,-w-1,-w,-w+1];
  let count=0;
  for(let i=w;i<image.length-w;i++) if(i%w && i%w<w-1){
    let code=0;
    for(let j=0;j<8;j++) if(image[i+offsets[j]]>=image[i]) code|=1<<j;
    h[code]++;
    count++;
  }
  return h.map(n=>n/count);
}

function texture(raw,clean,feature) {
  const tile=image=>image.filter((_,i)=>i%W>=88 && i%W<104 && i>=12*W && i<20*W);
  const a=feature(tile(raw),16), b=feature(tile(clean),16);
  const changes=a.map((v,i)=>({i,from:b[i],to:v,delta:v-b[i]}));
  const distance=changes.reduce((s,x)=>s+Math.abs(x.delta),0)/2;
  changes.sort((x,y)=>Math.abs(y.delta)-Math.abs(x.delta));
  return {distance,top:changes.slice(0,3)};
}

function textureChanges(c,{pairs,codes}) {
  const w=c.clientWidth || 340, scale=window.devicePixelRatio || 1;
  c.width=w*scale; c.height=224*scale; c.style.height='224px';
  const ctx=c.getContext('2d'), css=getComputedStyle(document.documentElement);
  const color=k=>css.getPropertyValue('--'+k);
  ctx.scale(scale,scale);
  ctx.font='13px "Noto Sans KR",sans-serif';
  ctx.textBaseline='middle';
  for(const [j,{top,distance}] of [pairs,codes].entries()){
    const y=112*j+13;
    ctx.textAlign='left';
    ctx.fillStyle=color('ink');
    ctx.fillText(j?'LBP 코드 · 84곳':'GLCM 단계 쌍 · 120쌍',4,y);
    ctx.textAlign='right';
    ctx.fillText('거리 '+pct(distance)+'%',w-4,y);
    if(!distance){
      ctx.textAlign='center';
      ctx.fillStyle=color('ink3');
      ctx.fillText('정상과 같은 분포',w/2,y+49);
      continue;
    }
    top.forEach(({i,from,to,delta},k)=>{
      const row=y+27+26*k;
      const label=j?i.toString(2).padStart(8,'0'):Math.floor(i/8)+' → '+i%8;
      ctx.textAlign='left';
      ctx.fillStyle=color('ink2');
      ctx.fillText(label,4,row,74);
      const left=86, span=w-left-120;
      ctx.fillStyle=color('fill');
      ctx.fillRect(left,row-5,span,10);
      ctx.fillStyle=color(delta>0?'acc':'warn');
      ctx.fillRect(left+span/2,row-5,span/2*delta/Math.abs(top[0].delta),10);
      ctx.fillStyle=color('ink');
      ctx.textAlign='right';
      ctx.fillText(pct(from)+' → '+pct(to)+'%',w-4,row,108);
    });
  }
}

export function periodic(p,seed=7) {
  let state=seed>>>0;
  const raw=new Float64Array(W*H), clean=new Float64Array(W*H);
  const line=Array(W).fill(0);
  for(let y=0;y<H;y++) for(let x=0;x<W;x++){
    const i=y*W+x, dx=x-center;
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    const noise=(state/2**32-.5)*Math.sqrt(12)*p.noise;
    // Reduce the phase first so repeated crests and symmetric slopes tie exactly.
    const residue=Math.abs(dx)%p.pitch;
    const phase=Math.min(residue,p.pitch-residue)/p.pitch;
    const wire=60*(1+Math.cos(2*Math.PI*phase));
    const inside=y>=12 && y<20 && Math.abs(dx)<p.pitch/2;
    clean[i]=50+wire+noise;
    raw[i]=clean[i]-(inside?wire*p.loss/100:0);
    if(Math.abs(y-15.5)<p.rows/2) line[x]+=raw[i]/p.rows;
  }
  const {corr,pitch,k}=estimate(line,p.rule);
  const ref=[], residual=[], detections=[];
  const at=x=>{
    const i=Math.floor(x);
    return line[i]+(x-i)*((line[i+1]??line[i])-line[i]);
  };
  let sum=0;
  if(pitch!==null) for(let x=Math.ceil(pitch);x<=W-1-pitch;x++){
    const value=Math.min(at(x-pitch),at(x+pitch));
    const delta=value-line[x];
    ref.push([x,value]); residual.push([x,delta]); sum+=delta*delta;
    if(delta<=p.cut) continue;
    const last=detections.at(-1);
    if(!last || last.end!==x-1) detections.push({x,end:x,delta});
    else {
      last.end=x;
      if(delta>last.delta) { last.delta=delta; last.x=x; }
    }
  }
  const hit=+(p.loss>0 && detections.some(d=>Math.abs(d.x-center)<p.pitch/2));
  const pairs=texture(raw,clean,glcm), codes=texture(raw,clean,lbp);
  return {p,raw,line,corr,k,pitch,ref,residual,detections,pairs,codes,m:{
    pitch:pitch??-1,error:pitch===null?-1:Math.abs(pitch-p.pitch),
    rms:residual.length?Math.sqrt(sum/residual.length):-1,hit,fp:detections.length-hit,
    glcm:pairs.distance,lbp:codes.distance
  }};
}

const fmt=v=>v<0?'실패':v.toFixed(2);
const position=v=>v<0?'실패':v.toFixed(3);
const pct=v=>(v*100).toFixed(1);
export function register({paint,gray,plot}) {
  return {
    id:'r_periodic',version:1,engine:['browser'],slow:false,level:'개념 실험',
    why:'옆 배선을 기준으로 어두워진 한 곳을 찾습니다. 투영하는 줄 수가 늘면 잡음과 짧은 결손이 함께 줄어듭니다.',
    goal:{t:'12.5 px · 40% 결손 · 잡음 12 DN에서 오차 ≤ 0.1 px, 검출 1건·과검 0건',
      ok:(m,p)=>p.pitch===12.5 && p.loss===40 && p.noise===12 && m.error>=0 && m.error<=.1 && m.hit===1 && !m.fp},
    groups:[{t:'반복 배선',c:[
      {k:'pitch',ko:'참피치',min:8,max:16,step:.25,d:12.5,u:'px'},
      {k:'loss',ko:'결손 깊이',min:0,max:100,step:5,d:40,u:'%'},
      {k:'noise',ko:'잡음 표준편차',min:0,max:20,step:1,d:12,u:'DN'}
    ]},{t:'피치와 판정',c:[
      {k:'rows',ko:'투영 줄 수',min:2,max:32,step:2,d:32,u:'줄'},
      {k:'rule',ko:'상관 봉우리',seg:[['best','가장 높은 곳'],['first','첫 봉우리']],d:'best'},
      {k:'cut',ko:'결손 임계값',min:0,max:60,step:1,d:25,u:'DN'}
    ]}],
    presets:[['전체 투영',{}],['두 배 피치',{loss:0,noise:0}],['한 주기 비교',{rule:'first',rows:8,cut:19}],
      ['과검 증가',{rule:'first',rows:2,cut:5}],['정상 배선',{loss:0,rule:'first',rows:8}]],
    async run(p,seed,signal){signal.throwIfAborted();return periodic(p,seed);},
    views:[{t:'배선과 검출 위치',s:'중앙부 평균 · 아래는 검출',d(c,r){
      const marked=new Set(r.detections.map(d=>d.x));
      paint(c,W,H+6,i=>{
        const x=i%W,y=Math.floor(i/W);
        if(y>=H) return marked.has(x)?[255,148,60]:gray(28);
        if((y===15-r.p.rows/2 || y===16+r.p.rows/2) && x%6<3) return gray(255);
        return gray(r.raw[i]);
      });
    }}],
    mets:[['pitch','추정 피치','px',position,-1],['error','피치 오차','px',position,-1],
      ['rms','잔차 RMS','DN',fmt,-1],['hit','결손 검출','건',String,1],['fp','과검','건',String,-1],
      ['glcm','GLCM 거리','%',pct,1],['lbp','LBP 거리','%',pct,1]],
    charts:[{t:'자기상관',s:'점은 선택한 정수 봉우리',d(c,r,base){
      const points=a=>a.corr.map((v,i)=>[i,v]);
      plot(c,{x:[0,36],y:[-1,1],xt:[0,8,16,24,32],yt:[-1,0,1],xl:'이동 (px)',
        dot:r.k?[r.k,r.corr[r.k]]:null,s:[...(base?[{p:points(base),c:'--ink3',dash:[3,4]}]:[]),{p:points(r),c:'--acc'}]});
    }},{t:'투영 밝기 (DN)',s:'실선 관측 · 점선 이웃 기준',d(c,r){
      plot(c,{x:[0,191],y:[0,220],xt:[0,48,96,144,191],yt:[0,100,200],xl:'가로 위치 (px)',
        s:[{p:r.line.map((v,i)=>[i,v]),c:'--acc'},{p:r.ref,c:'--warn',dash:[4,3]}]});
    }},{t:'결손 잔차 (DN)',s:'점선보다 높은 구간을 검출',d(c,r,base){
      const top=Math.ceil(Math.max(60,...r.residual.map(v=>v[1]),...(base?.residual.map(v=>v[1])??[]))/20)*20;
      const low=Math.floor(Math.min(-20,...r.residual.map(v=>v[1]),...(base?.residual.map(v=>v[1])??[]))/20)*20;
      plot(c,{x:[0,191],y:[low,top],xt:[0,48,96,144,191],yt:[low,0,top],xl:'가로 위치 (px)',
        s:[...(base?[{p:base.residual,c:'--ink3'}]:[]),{p:r.residual,c:'--acc'},
          {p:[[0,r.p.cut],[191,r.p.cut]],c:'--warn',dash:[5,3]}]});
    }},{t:'질감 변화 상위 3개',s:'정상 → 관측 빈도 (%)',d:textureChanges}],
    code:p=>`import numpy as np

pitch, loss, noise = ${p.pitch}, ${p.loss}/100, ${p.noise}
rows, rule, cut = ${p.rows}, "${p.rule}", ${p.cut}
y, x = np.indices((32, 192))
state, samples = 7, []
for _ in range(x.size):
    state = (1664525*state + 1013904223) % 2**32
    samples.append((state/2**32-.5)*np.sqrt(12)*noise)
r = abs(x-96) % pitch
wire = 60*(1+np.cos(2*np.pi*(np.minimum(r,pitch-r)/pitch)))
clean = 50+wire+np.reshape(samples, x.shape)
bad = (abs(y-15.5)<4) & (abs(x-96)<pitch/2)
raw = clean-wire*loss*bad
line = raw[16-rows//2:16+rows//2].mean(axis=0)
c = [1]+[np.corrcoef(line[k:], line[:-k])[0,1] for k in range(1,37)]
peaks = [k for k in range(6,36) if c[k]>c[k-1] and c[k]>=c[k+1] and c[k]>.5]
print("합성 데이터 · 이웃 두 곳과 비교")
if peaks:
    k = peaks[0] if rule == "first" else max(peaks, key=c.__getitem__)
    a,b,d = c[k-1:k+2]
    step = k + .5*(a-d)/(a-2*b+d)
    i = np.arange(192)
    j = i[(i>=step) & (i<=191-step)]
    delta = np.minimum(np.interp(j-step,i,line), np.interp(j+step,i,line))-line[j]
    mask = np.r_[False,delta>cut,False].astype(int)
    starts, ends = [np.flatnonzero(np.diff(mask)==s) for s in (1,-1)]
    found = [j[u+np.argmax(delta[u:v])] for u,v in zip(starts,ends)]
    hit = int(loss>0 and any(abs(z-96)<pitch/2 for z in found))
    print(f"추정 피치 {step:.3f} px, 피치 오차 {abs(step-pitch):.3f} px")
    print(f"잔차 RMS {np.sqrt(np.mean(delta**2)):.2f} DN")
    print(f"결손 검출 {hit}건, 과검 {len(found)-hit}건")
else:
    print("추정 피치 실패")

def features(image):
    tile = image[12:20,88:104]
    g = (tile//32).astype(int)
    pairs = 8*g[:,:-1]+g[:,1:]
    bits = np.zeros((6,14), int)
    for k,(dy,dx) in enumerate([(0,1),(1,1),(1,0),(1,-1),(0,-1),(-1,-1),(-1,0),(-1,1)]):
        bits += (tile[1+dy:7+dy,1+dx:15+dx]>=tile[1:7,1:15]) * 2**k
    return [np.bincount(z.ravel(),minlength=n)/z.size for z,n in [(pairs,64),(bits,256)]]

for name,a,b in zip(["GLCM","LBP"],features(raw),features(clean)):
    print(f"{name} 거리 {np.abs(a-b).sum()/2:.1%}")`,
    limits:[
      '192 × 32 px에 정현파 배선을 놓고 중앙 8줄에만 결손을 넣습니다. 독립 균일 잡음, 시드 7입니다. 투영 줄이 많으면 짧은 결손도 희석됩니다.',
      '6~35 px에서 상관 0.5 초과 봉우리를 찾고 세 점 포물선으로 보간합니다. 고립된 매끈한 봉우리용입니다. 배수 선택과 잡음 오차는 참피치와 대조하세요.',
      '양쪽 이웃을 선형 보간해 더 어두운 값에서 관측값을 뺍니다. 양쪽이 다 있는 구간만 검사합니다. 어두워진 결손 한 곳을 가정합니다.',
      '질감 거리는 중앙 16 × 8 px에서 같은 잡음을 넣은 정상과 비교한 분포 차이입니다. 결손 위치를 알고 비교하며 검출 판정에는 쓰지 않습니다.'
    ]
  };
}
