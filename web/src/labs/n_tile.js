export function starts(side,width,overlap) {
  const step=width-overlap, last=side-width;
  return Array.from({length:1+Math.ceil(last/step)},(_,i)=>Math.min(i*step,last));
}

// Longest intersection with a reduction bin. After the first bin, the next
// one either contains the rest or is full.
export function peak(x,size,f) {
  const first=Math.min(size,f-x%f);
  return Math.max(first,Math.min(f,size-first));
}

export function tile(p) {
  const {side,width,size,overlap}=p, f=+p.scale;
  const origins=starts(side,width,overlap), n=side-size+1;
  const count=new Uint8Array(n);
  for(const a of origins) for(let i=a;i<=a+width-size;i++) count[i]++;
  // All tile origins are multiples of f. Group by peak width so both
  // axes can be combined exactly without allocating a side² image.
  const sites=Array(f+1).fill(0), copies=Array(f+1).fill(0);
  for(let i=0;i<n;i++) {
    const k=peak(i,size,f);
    if(count[i]) sites[k]++;
    copies[k]+=count[i];
  }
  let hits=0, raw=0;
  for(let a=1;a<=f;a++) for(let b=1;b<=f;b++) {
    if(6*a*b/f<5) continue;
    hits+=sites[a]*sites[b];
    raw+=copies[a]*copies[b];
  }
  const x=width+p.offset, delta=24*(peak(x,size,f)/f)**2, sd=4/f;
  const cut=n*n-sites.reduce((a,b)=>a+b)**2;
  const tiles=origins.length**2, local=delta/sd>=5 ? count[x]**2 : 0;
  return {p,origins,x,local,full:count[x]**2,m:{
    hits:hits/n**2, cut:cut/n**2, copies:raw/n**2, tiles,
    work:tiles*(width/f)**2/1e6, delta, sd, cnr:delta/sd
  }};
}

function frame(canvas,h) {
  const w=canvas.clientWidth||340, d=window.devicePixelRatio||1;
  canvas.width=w*d;
  canvas.height=h*d;
  canvas.style.height=h+'px';
  const ctx=canvas.getContext('2d'), css=getComputedStyle(document.documentElement);
  ctx.scale(d,d);
  ctx.font='13px "Noto Sans KR",sans-serif';
  ctx.textBaseline='middle';
  return {ctx,w,color:k=>css.getPropertyValue('--'+k).trim()};
}

function seam(canvas,{p,x,origins,full,local}) {
  const {ctx,w,color}=frame(canvas,170), t=p.width;
  const span=Math.max(36,p.overlap+8), X=v=>6+(v-t+span)*(w-12)/(span+40);
  ctx.fillStyle=color('ink');
  ctx.fillText('첫 경계 주변  ·  한 축 단면 (원본 px)',4,12);
  for(const [i,a] of origins.slice(0,2).entries()) {
    const left=Math.max(6,X(a)), right=Math.min(w-6,X(a+t));
    ctx.fillStyle=color(i?'ok':'acc');
    ctx.fillRect(left,38+i*27,right-left,12);
  }
  ctx.fillStyle=color(full?'ink':'bad');
  ctx.fillRect(X(x),28,X(x+p.size)-X(x),59);
  ctx.fillText('결함 시작 '+x+' px  ·  경계 '+t+' px',4,103,w-8);
  ctx.fillStyle=color('ink2');
  ctx.fillText('온전한 타일 '+full+'장  ·  두 축 같은 위치',4,129,w-8);
  ctx.fillStyle=color(local?'ok':'bad');
  ctx.fillText('검출 '+local+'건  →  병합 후 '+Number(local>0)+'건',4,155);
}

function pixels(canvas,{p,x,m}) {
  const {ctx,w,color}=frame(canvas,206), f=+p.scale;
  const n=Math.ceil((x%f+p.size)/f)+2, pitch=Math.min(38,150/n);
  const left=(w-n*pitch)/2, start=Math.floor(x/f)*f-f;
  const length=i=>Math.max(0,Math.min(x+p.size,start+(i+1)*f)-Math.max(x,start+i*f));
  for(let i=0;i<n;i++) for(let j=0;j<n;j++) {
    const a=left+i*pitch,b=8+j*pitch;
    ctx.globalAlpha=1;
    ctx.fillStyle=color('fill');
    ctx.fillRect(a,b,pitch-1,pitch-1);
    ctx.globalAlpha=length(i)*length(j)/f**2;
    ctx.fillStyle=color('acc');
    ctx.fillRect(a,b,pitch-1,pitch-1);
  }
  ctx.globalAlpha=1;
  ctx.strokeStyle=color('warn');
  ctx.strokeRect(left+(x-start)*pitch/f,8+(x-start)*pitch/f,p.size*pitch/f,p.size*pitch/f);
  ctx.textAlign='center';
  ctx.fillStyle=color('ink');
  ctx.fillText('최대 차이 '+m.delta.toFixed(3)+' DN  ·  CNR '+m.cnr.toFixed(2),w/2,177,w-8);
  ctx.fillText('원본 24 DN  ·  CNR 6',w/2,197);
}

const pct=v=>(100*v).toFixed(3), fmt=v=>v.toFixed(3);
export function register() {
  return {
    id:'n_tile',version:1,level:'개념 실험',engine:['browser'],slow:false,
    why:'경계에서 자른 결함과 축소로 흐려진 결함을 구분하고 입력 화소 예산을 맞춰 보세요.',
    goal:{t:'4096 px · 결함 4 px 전 위치 검출 · 입력 ≤5.4 Mpx',
      ok:(m,p)=>p.side===4096 && p.size===4 && m.hits===1 && m.work<=5.4},
    groups:[{t:'정사각 영상과 결함',c:[
      {k:'side',ko:'영상 한 변',min:1024,max:8192,step:512,d:4096,u:'px'},
      {k:'size',ko:'결함 한 변',min:1,max:24,step:1,d:4,u:'px'},
      {k:'offset',ko:'첫 경계에서 시작점',min:-16,max:8,step:1,d:-2,u:'px'}
    ]},{t:'자른 뒤 면적 평균',c:[
      {k:'width',ko:'타일 한 변',min:256,max:768,step:128,d:512,u:'px'},
      {k:'overlap',ko:'겹침',min:0,max:128,step:8,d:0,u:'px'},
      {k:'scale',ko:'축소 배율',seg:[['1','원본'],['2','1/2'],['4','1/4'],['8','1/8']],d:'8'}
    ]}],
    presets:[['네 칸에 분산',{}],['한 칸에 집중',{offset:0}],['경계 잘림',{scale:'1'}],
      ['원본 중복',{scale:'1',overlap:64,offset:-8}],['입력 절약',{scale:'2',overlap:8}]],
    async run(p,seed,signal) { signal.throwIfAborted(); return tile(p); },
    views:[{t:'타일 두 장과 결함',s:'세로 띠가 결함 · 가로 막대가 타일',chart:1,d:seam}],
    charts:[{t:'선택 위치의 면적 평균',s:'잘림 제외 · 윤곽은 원본 · 채움은 24 DN 대비 비율',d:pixels}],
    mets:[['hits','전 위치 검출률','%',pct,1],['cut','잘림 비율','%',pct,-1],
      ['copies','병합 전 검출','건/결함',fmt,-1],['tiles','타일 수','장',v=>v,-1],
      ['work','입력 화소','Mpx',fmt,-1],['delta','최대 차이','DN',fmt,1],
      ['sd','평균 후 잡음','DN',fmt,-1],['cnr','선택 위치 CNR','',fmt,1]],
    code:p=>`from collections import Counter
from math import ceil

side, d, t, o = ${p.side}, ${p.size}, ${p.width}, ${p.overlap}
f, x = ${p.scale}, t + (${p.offset})
n = side-d+1
starts = [min(i*(t-o), side-t) for i in range(1+ceil((side-t)/(t-o)))]

def peak(z):
    return max(min(z+d, a+f)-max(z, a)
               for a in range(z//f*f, z+d, f))

hist = Counter((peak(i), sum(a <= i <= a+t-d for a in starts))
               for i in range(n))
hits = copies = cut = 0
for (a, k), u in hist.items():
    for (b, l), v in hist.items():
        if not k*l:
            cut += u*v
        elif 6*a*b/f >= 5:
            hits += u*v
            copies += u*v*k*l
tiles = len(starts)**2
delta, sd = 24*(peak(x)/f)**2, 4/f
print(f"합성 데이터 · 전 위치 검출률 {hits/n**2:.3%}, 잘림 비율 {cut/n**2:.3%}")
print(f"병합 전 검출 {copies/n**2:.3f}건/결함, 타일 수 {tiles}장")
print(f"입력 화소 {tiles*(t/f)**2/1e6:.3f} Mpx")
print(f"최대 차이 {delta:.3f} DN, 평균 후 잡음 {sd:.3f} DN")
print(f"선택 위치 CNR {delta/sd:.3f}")`,
    limits:[
      '합성 데이터입니다. 정사각 결함 하나의 정수 시작점을 전수 조사합니다. 선택한 위치는 가로와 세로가 같고 전 위치 통계에는 영향을 주지 않습니다.',
      '모든 타일의 평균 격자가 일치합니다. 끝 타일은 영상 끝에 맞춰 당깁니다. 원본 차이 24 DN, 독립 잡음 표준편차 4 DN입니다. 반올림과 포화는 없습니다.',
      '온전한 타일에서 기대 신호의 최대 CNR이 5 이상이면 검출합니다. 같은 원본 좌표는 한 건으로 합칩니다. 실제 잡음 추첨이나 CNN의 검출 확률은 아닙니다.',
      '입력 화소는 중복을 포함한 축소 후 합계입니다. 메모리 복사, 연산 종류와 실제 처리 시간은 따로 재세요.'
    ]
  };
}
