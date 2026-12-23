const ds=.005, side=65, bins=97;
const logFact=[0];
for (let k=1;k<=10000;k++) logFact.push(logFact[k-1]+Math.log(k));

export function poisson(seed) {
  let state=seed>>>0;
  function uniform() {
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    return (state+.5)/4294967296;
  }
  return mu=>{
    if (mu<10) {
      let k=0;
      const limit=Math.exp(-mu);
      for (let u=uniform();u>limit;u*=uniform()) k++;
      return k;
    }
    // Hörmann PTRS. The acceptance test uses the Poisson mass, not a normal draw.
    const b=.931+2.53*Math.sqrt(mu), a=-.059+.02483*b;
    const inv=1.1239+1.1328/(b-3.4), fast=.9277-3.6224/(b-2);
    for (;;) {
      const u=uniform()-.5, v=uniform(), s=.5-Math.abs(u);
      const k=Math.floor((2*a/s+b)*u+mu+.43);
      if (s>=.07 && v<=fast) return k;
      if (k<0 || (s<.013 && v>s)) continue;
      // Huge proposals cannot pass: v >= 2^-33, mu <= 8000.
      if (k>=logFact.length) continue;
      if (Math.log(v*inv/(a/(s*s)+b))<=-mu+k*Math.log(mu)-logFact[k]) return k;
    }
  };
}

export function chord(s,r) {
  return 2*Math.sqrt(Math.max(0,r*r-s*s));
}

export function transmission(a,spread) {
  const h=spread/100;
  return (Math.exp(-a*(1-h))+Math.exp(-a*(1+h)))/2;
}

// Discrete Ram-Lak, linear convolution with zero extension.
export function ramp(row,step) {
  const out=new Float64Array(row.length);
  for (let i=0;i<row.length;i++) {
    let sum=row[i]/4;
    for (let k=1;k<row.length;k+=2)
      sum-=((row[i-k]??0)+(row[i+k]??0))/(Math.PI*k)**2;
    out[i]=sum/step;
  }
  return out;
}

export function scan(p,seed=7,{noise=true,voids=true}={}) {
  const lines=[], image=new Float64Array(side*side), draw=poisson(seed);
  let zeros=0;
  for (let j=0;j<p.views;j++) {
    const theta=Math.PI*j/p.views, c=Math.cos(theta), s=Math.sin(theta);
    const row=new Float64Array(bins);
    for (let i=0;i<bins;i++) {
      const u=(i-48)*ds;
      const length=chord(u,.12)-(voids?chord(u-(.04*c+.025*s),.03):0);
      const t=transmission(p.mu*length,p.spread);
      const count=noise?draw(p.photons*t):p.photons*t;
      if (!count) zeros++;
      row[i]=-Math.log(count?count/p.photons:.5/p.photons);
    }
    lines.push(row);
    const f=ramp(row,ds);
    for (let y=-32;y<=32;y++) for (let x=-32;x<=32;x++) {
      const u=48+x*c+y*s, k=Math.floor(u);
      image[(y+32)*side+x+32]+=(f[k]+(u-k)*(f[k+1]-f[k]))*Math.PI/p.views;
    }
  }

  const truth=new Float64Array(image.length);
  let inner=0, outer=0, count=0, air=0, area=0, total=0;
  for (let i=0;i<image.length;i++) {
    const x=i%side-32, y=Math.floor(i/side)-32;
    const r=Math.hypot(x,y), d=Math.hypot(x-8,y-5);
    truth[i]=r<=24 && (!voids || d>6)?p.mu:0;
    const v=image[i]/p.mu;
    if (r>=27) { outer+=v*v; air++; }
    if (r<=21 && (!voids || d>=9)) { inner+=(v-1)**2; count++; }
    if (r<=24) {
      total++;
      if (v<.5) area++;
    }
  }
  const profile=Array.from(image.slice(37*side,38*side),(v,i)=>[(i-32)*5,v/p.mu]);
  return {p,ds,lines,truth,image,profile,m:{
    rms:Math.sqrt(inner/count), streak:Math.sqrt(outer/air), fraction:area/total,
    budget:p.views*p.photons, zeros
  }};
}

const percent=v=>(v*100).toFixed(1);
export function register({paint,gray,plot}) {
  return {
    id:'t_xray',version:1,engine:['browser'],slow:false,level:'개념 실험',
    why:'솔더 범프를 여러 각도에서 봅니다. 줄무늬와 빔 경화가 보이드 면적에 얼마나 섞일까요?',
    goal:{t:'칸당 33.6만 광자 이내 · 내부 RMS ≤ 8% · 외부 RMS ≤ 5%',
      ok:m=>m.budget<=336000 && m.rms<=.08 && m.streak<=.05},
    groups:[
      {t:'촬영 예산',c:[
        {k:'views',ko:'투영 수',min:6,max:120,step:6,d:12,u:'장'},
        {k:'photons',ko:'칸당 입사 광자',min:250,max:8000,step:250,d:500,u:'개/장'}
      ]},
      {t:'선질 · 합성 감쇠',c:[
        {k:'mu',ko:'기준 감쇠계수 μ',min:4,max:18,step:1,d:10,u:'mm⁻¹'},
        {k:'spread',ko:'두 성분의 μ 편차',min:0,max:70,step:5,d:60,u:'%'}
      ]}
    ],
    presets:[['성긴 투영',{}],['광자 부족',{views:96,photons:250,spread:0}],
      ['빔 경화',{views:96,photons:3500}],['예산 내 복원',{views:96,photons:3500,spread:0}]],
    async run(p,seed,signal) { signal.throwIfAborted(); return scan(p,seed); },
    views:[
      {t:'실제 단면',s:'한 칸 5 µm',d(c,r) { paint(c,side,side,i=>gray(35+180*r.truth[i]/r.p.mu)); }},
      {t:'필터 역투영',s:'같은 회색 눈금',d(c,r) { paint(c,side,side,i=>gray(35+180*r.image[i]/r.p.mu)); }}
    ],
    mets:[['rms','내부 RMS','%',percent,-1],['streak','외부 RMS','%',percent,-1],
      ['fraction','보이드 면적률','%',percent,-1],['budget','칸당 총광자','개',v=>v.toLocaleString('ko-KR'),-1],
      ['zeros','광자 0인 광선','개',v=>v,-1]],
    charts:[
      {t:'단일 투영 · 0°',s:'음의 로그 투과율',d(c,r,base) {
        const line=a=>Array.from(a.lines[0],(v,i)=>[(i-48)*5,v]);
        const top=Math.ceil(Math.max(...r.lines[0],...(base?base.lines[0]:[]),1));
        plot(c,{x:[-240,240],y:[-1,top],xt:[-200,-100,0,100,200],yt:[-1,0,top/2,top],
          xl:'검출 위치 (µm)',s:[...(base?[{p:line(base),c:'--ink3',dash:[4,4]}]:[]),
            {p:line(r),c:'--acc'}]});
      }},
      {t:'보이드 중심 행',s:'복원값 / μ · 주황은 참값',d(c,r,base) {
        const exact=r.profile.map(([x],i)=>[x,r.truth[37*side+i]/r.p.mu]);
        const values=[...r.profile,...(base?.profile??[])].map(a=>a[1]);
        const lo=Math.min(-.2,...values), hi=Math.max(1.2,...values);
        plot(c,{x:[-160,160],y:[lo,hi],xt:[-150,-75,0,75,150],yt:[0,.5,1],
          xl:'가로 위치 (µm)',s:[{p:exact,c:'--warn'},
            ...(base?[{p:base.profile,c:'--ink3',dash:[4,4]}]:[]),{p:r.profile,c:'--acc'}]});
      }}
    ],
    code:python,
    limits:[
      '평행빔 2D 합성 단면입니다. 5 µm 간격의 점 검출기와 선형 보간을 씁니다. 유한한 각도와 표본 때문에 경계에는 오차가 남습니다.',
      'μ는 관전압 효과를 대신하는 가정값입니다. 같은 광자 수의 두 에너지 성분과 독립 포아송 계수를 씁니다. 산란과 초점 크기는 제외했습니다.',
      '광자 0개는 로그 계산에만 0.5개를 넣습니다. 이런 광선이 많으면 편향이 큽니다. 광자 예산은 흡수 선량이 아닙니다.',
      'RMS는 경계에서 3칸 이상 떨어진 영역에서 μ로 정규화합니다. 알려진 범프 안에서 μ의 절반 미만을 모두 보이드로 셉니다. 면적률이 낮아도 미검일 수 있습니다.'
    ]
  };
}

function python(p) {
  return `import math
import numpy as np

views, photons, mu, h = ${p.views}, ${p.photons}, ${p.mu}, ${p.spread}/100
state = 7
def uniform():
    global state
    state = (1664525*state + 1013904223) % 2**32
    return (state+.5)/2**32

def poisson(m):
    if m < 10:
        k, u = 0, uniform()
        while u > math.exp(-m):
            k, u = k+1, u*uniform()
        return k
    b = .931 + 2.53*math.sqrt(m)
    a = -.059 + .02483*b
    while True:
        u, v = uniform()-.5, uniform()
        s = .5-abs(u)
        k = math.floor((2*a/s+b)*u+m+.43)
        if s >= .07 and v <= .9277-3.6224/(b-2):
            return k
        if k < 0 or (s < .013 and v > s):
            continue
        ratio = v*(1.1239+1.1328/(b-3.4))/(a/s**2+b)
        if math.log(ratio) <= -m+k*math.log(m)-math.lgamma(k+1):
            return k

def chord(u, r):
    return 2*np.sqrt(np.maximum(0, r*r-u*u))

y, x = np.mgrid[-32:33, -32:33]
s = np.arange(-48, 49)
k = np.arange(-96, 97)
kernel = np.zeros(193)
kernel[96] = .25
kernel[1::2] = -1/(np.pi*k[1::2])**2
img, zeros = np.zeros_like(x, float), 0
for j in range(views):
    t = np.pi*j/views
    c, b = math.cos(t), math.sin(t)
    L = chord(s*.005, .12)-chord(s*.005-(.04*c+.025*b), .03)
    T = (np.exp(-mu*L*(1-h))+np.exp(-mu*L*(1+h)))/2
    N = np.array([poisson(float(photons*v)) for v in T])
    zeros += (N == 0).sum()
    row = -np.log(np.maximum(N, .5)/photons)
    f = np.convolve(row, kernel)[96:193]/.005
    img += np.interp(x*c+y*b, s, f)*np.pi/views
v = img/mu
r, d = np.hypot(x, y), np.hypot(x-8, y-5)
rms = lambda a: np.sqrt(np.mean(a*a))
print(f"합성 데이터 · 내부 RMS {rms(v[(r<=21)&(d>=9)]-1):.1%}")
print(f"외부 RMS {rms(v[r>=27]):.1%}")
print(f"보이드 면적률 {np.mean(v[r<=24]<.5):.1%}")
print(f"칸당 총광자 {views*photons:,} 개, 광자 0인 광선 {zeros} 개")`;
}
