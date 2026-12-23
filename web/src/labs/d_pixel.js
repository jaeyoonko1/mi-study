// The projected camera aperture is a rotated square of side A in camera px.
const A=.7, W=97, H=65;
function clip(poly,axis,bound,sign) {
  const out=[];
  for(let i=0;i<poly.length;i++) {
    const a=poly[i], b=poly[(i+1)%poly.length];
    const inA=sign*(a[axis]-bound)>=0, inB=sign*(b[axis]-bound)>=0;
    if(inA) out.push(a);
    if(inA!==inB) {
      const t=(bound-a[axis])/(b[axis]-a[axis]);
      out.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]);
    }
  }
  return out;
}
export function overlap(x,y,c,s,w,h) {
  let poly=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>
    [x+A*(i*c+j*s)/2,y+A*(j*c-i*s)/2]);
  for(const sign of [-1,1]) {
    poly=clip(poly,0,-sign*w/2,sign);
    poly=clip(poly,1,-sign*h/2,sign);
  }
  let area=0;
  poly.forEach(([u,v],i)=>{
    const [a,b]=poly[(i+1)%poly.length];
    area+=u*b-v*a;
  });
  return Math.max(0,Math.min(1,area/(2*A*A)));
}

// CDF of the sum of two uniform projections. Handles the unrotated limit.
function cdf(t,a,b) {
  const z=t+(a+b)/2;
  if(z<=0) return 0;
  if(z>=a+b) return 1;
  if(z<b) return z*z/(2*a*b);
  if(z<=a) return (z-b/2)/a;
  return 1-(a+b-z)**2/(2*a*b);
}
export function stripes(x,c,s,pitch,w) {
  const d=x-pitch*Math.round(x/pitch), a=A*c,b=A*Math.abs(s);
  let f=0;
  for(let k=-1;k<=1;k++) {
    const t=k*pitch-d;
    f+=cdf(t+w/2,a,b)-cdf(t-w/2,a,b);
  }
  return f;
}
export function beat(m,angle) {
  const t=angle*Math.PI/180;
  const fx=3*Math.cos(t)/m-1, fy=3*Math.sin(t)/m;
  return {fx,fy,period:fx || fy ? 1/Math.hypot(fx,fy) : 0};
}
function smooth(a,n) {
  for(let k=0;k<n;k++) for(const stride of [1,W]) {
    const b=a.slice();
    for(let i=0;i<a.length;i++) {
      const x=stride===1 ? i%W : i/W|0, end=stride===1 ? W-1 : H-1;
      a[i]=(b[x?i-stride:i]+2*b[i]+b[x===end?i:i+stride])/4;
    }
  }
}

export function panel(p) {
  const t=p.angle*Math.PI/180, c=Math.cos(t),s=Math.sin(t);
  const pitch=p.mag/3, w=pitch*p.fill/100;
  const normal=new Float64Array(W*H), image=new Float64Array(W*H);
  for(let i=0;i<image.length;i++) {
    const x=i%W-48,y=(i/W|0)-32, u=c*x+s*y, v=c*y-s*x;
    normal[i]=128*stripes(u,c,s,pitch,w);
    image[i]=normal[i];
    for(const sign of [-1,1]) {
      const d=u-sign*4*p.mag;
      if(Math.abs(d)<1.5 && Math.abs(v)<2.5)
        image[i]+=sign*128*overlap(d,v,c,s,w,p.mag);
    }
  }
  smooth(normal,p.blur);
  smooth(image,p.blur);
  const mean=normal.reduce((sum,x)=>sum+x,0)/normal.length;
  const rms=Math.sqrt(normal.reduce((sum,x)=>sum+(x-mean)**2,0)/normal.length);
  const sample=sign=>(32+Math.round(sign*4*p.mag*s))*W+48+Math.round(sign*4*p.mag*c);
  const dark=mean-image[sample(-1)], bright=image[sample(1)]-mean;
  const fp=normal.reduce((n,x)=>n+ +(Math.abs(x-mean)>=p.cut),0);
  const {fx,fy,period}=beat(p.mag,p.angle);
  return {p,image,normal,mean,fx,fy,m:{period,rms,dark,bright,
    hits:+(dark>=p.cut)+ +(bright>=p.cut),fp}};
}

function python(p) {
  return `import numpy as np
m, angle, fill, blur, cut = ${p.mag}, ${p.angle}, ${p.fill}, ${p.blur}, ${p.cut}
c,s = np.cos(np.deg2rad(angle)), np.sin(np.deg2rad(angle))
A, pitch, w = .7, m/3, m/3*fill/100
y,x = np.indices((65,97))-np.array([32,48])[:,None,None]
u,v = c*x+s*y, c*y-s*x

def cdf(t):
    a,b = A*c,A*abs(s)
    z = np.clip(t+(a+b)/2,0,a+b)
    if b==0:
        return z/a
    return np.where(z<b,z*z/(2*a*b),np.where(z>a,1-(a+b-z)**2/(2*a*b),(z-b/2)/a))

d = u-pitch*np.rint(u/pitch)
normal = 128*sum(cdf(k*pitch-d+w/2)-cdf(k*pitch-d-w/2) for k in (-1,0,1))
image = normal.copy()

def fraction(dx,dy):
    poly = [np.array([dx+A*(i*c+j*s)/2,dy+A*(j*c-i*s)/2])
            for i,j in [(-1,-1),(1,-1),(1,1),(-1,1)]]
    for axis,size in enumerate([w,m]):
        for sign in [-1,1]:
            out = []
            for a,b in zip(poly,poly[1:]+poly[:1]):
                f,g = sign*a[axis]+size/2, sign*b[axis]+size/2
                if f>=0:
                    out.append(a)
                if (f>=0)!=(g>=0):
                    out.append(a+f/(f-g)*(b-a))
            poly = out
    return sum(a[0]*b[1]-a[1]*b[0] for a,b in zip(poly,poly[1:]+poly[:1]))/(2*A*A)

for sign in [-1,1]:
    dx = u-sign*4*m
    for j,i in zip(*np.where((abs(dx)<1.5)&(abs(v)<2.5))):
        image[j,i] += sign*128*fraction(dx[j,i],v[j,i])

for arr in (normal,image):
    for _ in range(blur):
        for axis in [1,0]:
            a = np.moveaxis(arr,axis,0)
            b = np.pad(a,((1,1),(0,0)),mode="edge")
            a[:] = (b[:-2]+2*b[1:-1]+b[2:])/4

f = np.hypot(3*c/m-1,3*s/m)
scores = [k*(image[32+round(k*4*m*s),48+round(k*4*m*c)]-normal.mean()) for k in [-1,1]]
print("합성 데이터 · 맥놀이 주기", f"{1/f:.2f} px" if f else "직류")
print(f"격자 RMS {normal.std():.2f} DN · 암점 차 {scores[0]:.2f} DN · 명점 차 {scores[1]:.2f} DN")
print(f"점 검출 {sum(v>=cut for v in scores)} 개 · 정상 과검 {np.sum(abs(normal-normal.mean())>=cut)} px")`;
}

export function register({paint,gray,plot}) {
  const two=x=>x.toFixed(2);
  return {
    id:'d_pixel',version:1,engine:['browser'],slow:false,level:'개념 실험',
    why:'합성 RGB 패널의 녹색 부화소 두 곳이 어둡거나 밝습니다. 정상 격자까지 점으로 잡지 않도록 촬영 조건을 정하세요.',
    groups:[{t:'격자와 카메라',c:[
      {k:'mag',ko:'표시 화소당 배율',min:2.5,max:3.5,step:.05,d:3.15,u:'px'},
      {k:'angle',ko:'회전',min:0,max:10,step:1,d:3,u:'°'},
      {k:'fill',ko:'발광 개구율',min:40,max:100,step:5,d:70,u:'%'}
    ]},{t:'판정',c:[
      {k:'blur',ko:'흐림 횟수',min:0,max:4,step:1,d:2,u:'회'},
      {k:'cut',ko:'점 문턱',min:10,max:120,step:5,d:75,u:'DN'}
    ]}],
    presets:[['회전과 흐림',{}],['격자 정렬',{mag:3,angle:0,blur:0}],['과도한 흐림',{mag:3,angle:0,blur:4}]],
    goal:{t:'개구율 70% · 격자 RMS ≤ 2 DN, 두 점 검출, 정상 과검 0 px',
      ok:(m,p)=>p.fill===70 && m.rms<=2 && m.hits===2 && m.fp===0},
    async run(p,seed,signal){signal.throwIfAborted();return panel(p);},
    views:[{t:'점등 영상',s:'왼쪽 암점 · 오른쪽 명점',d(c,r){paint(c,W,H,i=>gray(r.image[i]));}},
      {t:'문턱 판정',s:'파랑 암점 · 주황 명점',d(c,r){
        paint(c,W,H,i=>{
          const d=r.image[i]-r.mean;
          return Math.abs(d)<r.p.cut ? gray(85+d) : d<0?[49,155,255]:[255,138,51];
        });
      }}],
    charts:[{t:'중앙 행 (DN)',s:'주황은 정상 격자',d(c,r,base){
      const row=a=>Array.from(a.slice(32*W,33*W),(v,i)=>[i-48,v]);
      plot(c,{x:[-48,48],y:[0,256],xt:[-40,-20,0,20,40],yt:[0,64,128,192,256],xl:'중심에서 가로 거리 (px)',
        s:[...(base?[{p:row(base.image),c:'--ink3',dash:[4,4]}]:[]),{p:row(r.normal),c:'--warn',w:4},{p:row(r.image),c:'--acc'}]});
    }}],
    mets:[['period','맥놀이 주기','px',x=>x?two(x):'직류',1],['rms','격자 RMS','DN',two,-1],
      ['dark','암점 차','DN',two,1],['bright','명점 차','DN',two,1],
      ['hits','점 검출','개',x=>x,1],['fp','정상 과검','px',x=>x,-1]],
    code:python,
    limits:['합성 데이터 · RGB 세로 줄의 중간 계조를 같은 밝기로 가정합니다. 세로 틈은 없고 카메라 개구는 한 변 0.7 px입니다. 흑백 선형 판독이며 포화와 잡음은 없습니다.',
      '주기는 부화소 기본파의 접힘입니다. 직류이거나 발광 개구율 100%로 진폭이 사라지면 띠가 없습니다. 흐림은 촬영 뒤 이항 필터입니다.',
      '정상 영상 평균에서 부호별로 문턱 이상인 두 등록 중심의 최근접 픽셀을 검사합니다. 과검은 별도 정상 영상 전체에서 셉니다. 회전하면 중앙 행이 점을 비껴갑니다.']
  };
}
