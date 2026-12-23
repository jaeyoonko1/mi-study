const W=112,H=64;
const modes=[[7,2,1.6],[3,-6,1.2],[2,1,.65]];

// Continuous scene on the full plane. Evaluate the convolution before sampling.
export function spot(r2,w,s) {
  const v=w*w+s*s;
  return w*w/v*Math.exp(-r2/(2*v));
}
export function response(w,s) {
  return spot(0,w,s)-spot(0,w,2*s);
}
function gain(k,l,s) {
  return Math.exp(-2*Math.PI**2*s*s*(k*k+l*l)/64**2);
}
export function ripple(s) {
  return Math.sqrt(modes.reduce((sum,[k,l,a])=>sum+(a*gain(k,l,s))**2/2,0));
}
export function field(p,s,slope=.04) {
  const out=new Float64Array(W*H);
  const waves=modes.map(([k,l,a])=>[k,l,a*gain(k,l,s)]);
  for(let y=0,i=0;y<H;y++) for(let x=0;x<W;x++,i++) {
    const v=y-32;
    let z=128+slope*(x-56)-p.depth*spot((x-29)**2+v*v,p.width,s)
      -p.shade*spot((x-85)**2+v*v,21,s);
    for(const [k,l,a] of waves) z+=p.noise*a*Math.sin(2*Math.PI*(k*(x-29)+l*v)/64);
    out[i]=z;
  }
  return out;
}
export function mura(p) {
  const raw=field(p,0), small=field(p,p.s), bg=field(p,2*p.s);
  const diff=bg.map((v,i)=>v-small[i]);
  let fp=0;
  diff.forEach((v,i)=>{
    if(v>=p.cut && (i%W-29)**2+((i/W|0)-32)**2>4*p.width**2) fp++;
  });
  const curve=Array.from({length:12},(_,i)=>[i+1,p.depth*response(p.width,i+1)]);
  const best=curve.reduce((a,b)=>a[1]>=b[1]?a:b);
  return {p,raw,bg,diff,curve,m:{signal:curve[p.s-1][1],center:diff[32*W+29],
    hit:+(diff[32*W+29]>=p.cut),fp,peak:best[0],rms:p.noise*ripple(p.s)}};
}
function python(p) {
  return `import numpy as np
s, w, cut = ${p.s}, ${p.width}, ${p.cut}
depth, shade, noise, slope = ${p.depth}, ${p.shade}, ${p.noise}, 0.04
y,x = np.indices((64,112))
x,y = x-29,y-32
modes = ${JSON.stringify(modes)}

def spot(r2, width, t):
    v = width**2+t**2
    return width**2/v*np.exp(-r2/(2*v))

def gain(k,l,t):
    return np.exp(-2*np.pi**2*t**2*(k*k+l*l)/64**2)

def field(t):
    z = 128+slope*(x-27)-depth*spot(x*x+y*y,w,t)-shade*spot((x-56)**2+y*y,21,t)
    for k,l,a in modes:
        z += noise*a*gain(k,l,t)*np.sin(2*np.pi*(k*x+l*y)/64)
    return z

d = field(2*s)-field(s)
scales = np.arange(1,13)
curve = depth*(spot(0,w,scales)-spot(0,w,2*scales))
rms = noise*np.sqrt(sum((a*gain(k,l,s))**2/2 for k,l,a in modes))
fp = np.count_nonzero((d>=cut) & (x*x+y*y>4*w*w))
print(f"합성 데이터 · 얼룩 응답 {curve[s-1]:.3f} DN · 중심 차분 {d[32,29]:.3f} DN")
print(f"중심 검출 {int(d[32,29]>=cut)} 개 · 바깥 과검 {fp} px")
print(f"최대 응답 σ {1+curve.argmax()} px · 평활 잡음 {rms:.3f} DN")`;
}
export function register({paint,gray,plot}) {
  const dn=x=>x.toFixed(3);
  return {
    id:'d_mura',version:1,engine:['browser'],slow:false,level:'개념 실험',
    why:'왼쪽의 약한 패널 얼룩을 찾고 오른쪽의 넓은 조명 그늘은 제외합니다. 합성 데이터입니다.',
    groups:[{t:'패널과 조명',c:[
      {k:'width',ko:'얼룩 σ',min:3,max:12,step:1,d:7,u:'px'},
      {k:'depth',ko:'중심 감쇠',min:1,max:5,step:.5,d:3,u:'DN'},
      {k:'shade',ko:'조명 그늘',min:0,max:8,step:1,d:6,u:'DN'},
      {k:'noise',ko:'주기 잡음 배수',min:0,max:2,step:.25,d:1,u:'×'}
    ]},{t:'크기 선택',c:[
      {k:'s',ko:'평활 σ · 배경은 두 배',min:1,max:12,step:1,d:1,u:'px'},
      {k:'cut',ko:'검출 문턱',min:.1,max:2,step:.05,d:.25,u:'DN'}
    ]}],
    presets:[['배경에 흡수',{}],['크기 분리',{s:4,cut:.9}],['넓은 그늘까지',{s:12,cut:.9}]],
    goal:{t:'기본 패널 · 응답 ≥ 0.95 DN, 중심 검출, 바깥 과검 0 px',ok:(m,p)=>
      p.width===7 && p.depth===3 && p.shade===6 && p.noise===1 &&
      m.signal>=.95 && m.hit===1 && m.fp===0},
    async run(p,seed,signal){signal.throwIfAborted();return mura(p);},
    views:[{t:'패널',s:'128 DN 기준 · 12배',d(c,r){paint(c,W,H,i=>gray(150+12*(r.raw[i]-128)));}},
      {t:'배경 추정',s:'같은 밝기 눈금',d(c,r){paint(c,W,H,i=>gray(150+12*(r.bg[i]-128)));}},
      {t:'차분',s:'주황은 문턱 이상',d(c,r){
        paint(c,W,H,i=>r.diff[i]>=r.p.cut?[255,130,50]:gray(108+70*r.diff[i]));
      }}],
    charts:[{t:'얼룩만의 응답',s:'세로 DN · 점은 선택',d(c,r,base){
      plot(c,{x:[1,12],y:[0,1.8],xt:[1,3,6,9,12],yt:[0,.5,1,1.5],xl:'평활 σ (px)',
        s:[...(base?[{p:base.curve,c:'--ink3',dash:[4,4]}]:[]),{p:r.curve,c:'--acc'}],dot:[r.p.s,r.m.signal]});
    }}],
    mets:[['signal','얼룩 응답','DN',dn,1],['center','중심 차분','DN',dn,1],
      ['hit','중심 검출','개',v=>v,1],['fp','바깥 과검','px',v=>v,-1],
      ['peak','최대 응답 σ','px',v=>v,1],['rms','평활 잡음','DN',dn,-1]],
    code:python,
    limits:['합성 데이터 · 무한 평면 위 원형 가우스 두 개와 평면, 정현파 세 개를 연속 가우스로 적분한 뒤 표본화합니다. 영상 끝 잘림과 양자화는 없습니다.',
      '평활 잡음은 64×64 px 한 주기에서의 RMS입니다. 얼룩 응답과 최대 응답 σ는 그늘과 잡음을 뺀 모형값입니다.',
      '중심 한 점과 반경 2σ 밖의 픽셀을 따로 셉니다. 임계값은 실습용이며 사람의 인지 한계가 아닙니다.']
  };
}
