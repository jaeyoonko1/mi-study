const N = 36, tau = 2*Math.PI;
const seq = (n, f) => Array.from({ length:n }, (_,i) => f(i));
const grid = (n, f) => seq(n*n, i => f(i%n, Math.floor(i/n)));
const at = (x,y) => ((y+N)%N)*N+(x+N)%N;

function normalize(a) {
  const mean = a.reduce((s,x) => s+x,0)/a.length;
  const b = a.map(x => x-mean);
  const norm = Math.sqrt(b.reduce((s,x) => s+x*x,0));
  return norm ? b.map(x => x/norm) : null;
}

export function ncc(a,b) {
  const u = normalize(a), v = normalize(b);
  return u && v ? u.reduce((s,x,i) => s+x*v[i],0) : null;
}

function images(p,seed) {
  const t = p.angle*Math.PI/180, c = Math.cos(t), s = Math.sin(t);
  // Squared Dirichlet ratio has harmonics only up to order 11.
  function spot(x) {
    const a = Math.PI*x/N;
    return Math.abs(Math.sin(a)) < 1e-12 ? 1 : (Math.sin(12*a)/(12*Math.sin(a)))**2;
  }
  function key(x,y) {
    return 80+17*(Math.cos(tau*x/p.pitch)+Math.cos(tau*y/p.pitch))+
      p.key*(spot(x)*spot(y)+.6*spot(x-5)*spot(y+3));
  }
  const ref = grid(N,(x,y) => key(x-18,y-18));
  const img = grid(N,(x,y) => {
    const u=x-18-p.dx, v=y-18-p.dy;
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return p.gain*key(c*u+s*v,c*v-s*u)+p.offset+p.noise*(2*seed/2**32-1);
  });
  return { ref,img };
}

function spatial(ref,img,shape) {
  const gradients = a => grid(N,(x,y) => {
    const u=a[at(x+1,y)]-a[at(x-1,y)], v=a[at(x,y+1)]-a[at(x,y-1)];
    const h=Math.hypot(u,v);
    return h>1e-9 ? [u/h,v/h] : [0,0];
  });
  const a=shape ? gradients(ref) : normalize(ref), b=shape ? gradients(img) : normalize(img);
  const active=shape ? a.filter(([x,y]) => x || y).length : 1;
  return (dx,dy) => {
    let sum=0;
    for (let y=0,i=0;y<N;y++) for (let x=0;x<N;x++,i++) {
      const j=at(x+dx,y+dy);
      sum+=shape ? a[i][0]*b[j][0]+a[i][1]*b[j][1] : a[i]*b[j];
    }
    return sum/active;
  };
}

// Evaluate the finite Fourier sum on arbitrary axes, in two separable passes.
function transform(re,im,xs,ys) {
  const basis = axis => axis.map(x => seq(N,k => {
    const t=tau*x*(k<N/2 ? k : k-N)/N;
    return [Math.cos(t),Math.sin(t)];
  }));
  const bx=basis(xs), by=basis(ys);
  function dot(weights,a,b,start,step) {
    let u=0,v=0;
    for (let k=0,i=start;k<N;k++,i+=step) {
      const [c,s]=weights[k];
      u+=a[i]*c-b[i]*s;
      v+=a[i]*s+b[i]*c;
    }
    return [u,v];
  }
  const rows=seq(N*xs.length,i => dot(bx[i%xs.length],re,im,Math.floor(i/xs.length)*N,1));
  const a=rows.map(z=>z[0]), b=rows.map(z=>z[1]);
  return by.flatMap(w => xs.map((_,i) => dot(w,a,b,i,xs.length)));
}

function phaseMap(ref,img) {
  const axis=seq(N,i=>-i), zero=ref.map(()=>0);
  const a=transform(ref,zero,axis,axis), b=transform(img,zero,axis,axis);
  let count=0;
  const cross=a.map(([u,v],i) => {
    const [x,y]=b[i], h=Math.hypot(u,v)*Math.hypot(x,y);
    if (!i || Math.hypot(u,v)<1e-7 || Math.hypot(x,y)<1e-7) return [0,0];
    count++;
    return [(u*x+v*y)/h,(u*y-v*x)/h];
  });
  return (xs,ys) => transform(cross.map(z=>z[0]),cross.map(z=>z[1]),xs,ys).map(z=>z[0]/count);
}

export function align(p,seed=7) {
  const { ref,img }=images(p,seed), r=p.radius, n=2*r+1;
  const axis=seq(n,i=>i-r);
  const phase=p.method==='phase' && phaseMap(ref,img);
  const score=!phase && spatial(ref,img,p.method==='shape');
  const map=phase ? phase(axis,axis) : grid(n,(x,y)=>score(x-r,y-r));
  const peaks=[];
  for (let i=0;i<map.length;i++) {
    const x=i%n,y=Math.floor(i/n);
    let peak=true;
    for (let v=Math.max(0,y-1);v<=Math.min(n-1,y+1);v++)
      for (let u=Math.max(0,x-1);u<=Math.min(n-1,x+1);u++)
        if (map[v*n+u]>map[i]+1e-12) peak=false;
    if (peak) peaks.push({ x:x-r,y:y-r,score:map[i] });
  }
  peaks.sort((a,b)=>Math.round(b.score*1e12)-Math.round(a.score*1e12));
  const [first,second]=peaks;
  let {x,y}=first;
  if (phase) {
    const near=u=>seq(31,i=>u+(i-15)/20).filter(v=>Math.abs(v)<=r);
    const xs=near(x), ys=near(y), fine=phase(xs,ys);
    const i=fine.indexOf(Math.max(...fine));
    x=xs[i%xs.length];
    y=ys[Math.floor(i/xs.length)];
  }
  const gap=second ? first.score-second.score : -1;
  return { p,ref,img,map,first,second,x,y,m:{ peak:first.score,gap:Math.abs(gap)<1e-12 ? 0 : gap,
    error:Math.hypot(x-p.dx,y-p.dy), candidates:n*n } };
}

function code(p) {
  return `import numpy as np
N, R, method = 36, ${p.radius}, "${p.method}"
dx, dy, theta = ${p.dx}, ${p.dy}, np.deg2rad(${p.angle})
y, x = np.indices((N,N))-18
def key(x,y):
    def spot(u):
        return (np.sinc(12*u/N)/np.sinc(u/N))**2
    k = 2*np.pi/${p.pitch}
    return 80+17*(np.cos(k*x)+np.cos(k*y))+${p.key}*(
        spot(x)*spot(y)+.6*spot(x-5)*spot(y+3))
state, noise = 7, []
for _ in range(N*N):
    state = (1664525*state+1013904223) % 2**32
    noise.append(2*state/2**32-1)
u,v,c,s = x-dx,y-dy,np.cos(theta),np.sin(theta)
a = key(x,y)
b = ${p.gain}*key(c*u+s*v,c*v-s*u)+${p.offset}+${p.noise}*np.reshape(noise,a.shape)

def features(z):
    if method == 'ncc':
        return (z-z.mean())/np.linalg.norm(z-z.mean())
    g = np.array([np.roll(z,-1,i)-np.roll(z,1,i) for i in (0,1)])
    h = np.linalg.norm(g,axis=0)
    return np.divide(g,h,out=np.zeros_like(g),where=h>1e-9)
axis = np.arange(-R,R+1)
if method == 'phase':
    A,B = np.fft.fft2(a),np.fft.fft2(b)
    use = (abs(A)>1e-7)&(abs(B)>1e-7)
    use[0,0] = False
    z = B*A.conj()
    z = np.divide(z,abs(z),out=np.zeros_like(z),where=use)
    def phase(xs,ys):
        def basis(t):
            return np.exp(2j*np.pi*np.outer(t,np.fft.fftfreq(N)))
        return (basis(ys)@z@basis(xs).T).real/use.sum()
    scores = phase(axis,axis)
else:
    f,g = features(a),features(b)
    size = 1 if method=='ncc' else (np.linalg.norm(f,axis=0)>0).sum()
    scores = np.array([[np.sum(f*np.roll(g,(-j,-i),(-2,-1)))/size
                        for i in axis] for j in axis])
peaks = [(scores[j,i],i-R,j-R) for j,i in np.ndindex(scores.shape)
         if scores[j,i]+1e-12 >= scores[max(0,j-1):j+2,max(0,i-1):i+2].max()]
peaks.sort(key=lambda t: -round(t[0],12))
peak,X,Y = peaks[0]
gap = max(0,peak-peaks[1][0]) if len(peaks)>1 else -1
if method=='phase':
    def near(t):
        a = t+np.arange(-15,16)/20
        return a[abs(a)<=R]
    xs,ys = near(X),near(Y)
    fine = phase(xs,ys)
    j,i = np.unravel_index(fine.argmax(),fine.shape)
    X,Y = xs[i],ys[j]
print(f"합성 데이터 · 추정 X {X:.2f} px · 추정 Y {Y:.2f} px")
print(f"추정 오차 {np.hypot(X-dx,Y-dy):.3f} px · 정수 후보 {scores.size}개")
print(f"최고 점수 {peak:.4f} · 피크 차이", f"{gap:.4f}" if gap>=0 else "2등 없음")`;
}

export function register({paint,gray,plot}) {
  return {
    id:'a_align', version:1, level:'개념 실험', engine:['browser'], slow:false,
    why:'같은 배선이 반복될 때 가장 높은 점수가 진짜 위치를 가리킬까요? 합성 데이터의 두 피크를 비교하세요.',
    goal:{t:'정수 후보 225개 이하 · 오차 ≤ 0.1 px · 피크 차이 ≥ 0.2',
      ok:m=>m.candidates<=225 && m.error<=.1 && m.gap>=.2},
    groups:[{t:'정합',c:[
      {k:'method',ko:'방법',seg:[['ncc','NCC'],['shape','에지 방향'],['phase','위상상관']],d:'ncc'},
      {k:'radius',ko:'탐색 반경',min:2,max:15,step:1,d:12,u:'px'},
      {k:'pitch',ko:'격자 피치',seg:[['6','6 px'],['9','9 px'],['12','12 px']],d:'9'},
      {k:'key',ko:'비대칭 키 대비',min:0,max:100,step:5,d:40,u:'DN'}]},
    {t:'실제 이동과 회전',c:[
      {k:'dx',ko:'가로 이동',min:-6,max:6,step:.05,d:4.35,u:'px'},
      {k:'dy',ko:'세로 이동',min:-6,max:6,step:.05,d:-2.2,u:'px'},
      {k:'angle',ko:'회전',min:-12,max:12,step:1,d:2,u:'°'}]},
    {t:'관측 영상',c:[
      {k:'gain',ko:'밝기 이득',min:.5,max:1.5,step:.1,d:1,u:'×'},
      {k:'offset',ko:'밝기 오프셋',min:-20,max:20,step:1,d:10,u:'DN'},
      {k:'noise',ko:'균일 잡음 반폭',min:0,max:20,step:1,d:5,u:'DN'}]}],
    presets:[['반복 배선',{}],['동점 격자',{key:0,angle:0,noise:0,dx:4,dy:-2}],
      ['회전한 키',{method:'shape',key:100,angle:9}],
      ['미세 이동',{method:'phase',key:100,angle:0,noise:1,radius:6}]],
    async run(p,seed,signal){signal.throwIfAborted();return align(p,seed);},
    views:[{t:'기준 패치',s:'36 × 36 px',d(c,r){paint(c,N,N,i=>gray(r.ref[i]));}},
      {t:'관측 영상',s:'표시만 0~255 DN',d(c,r){paint(c,N,N,i=>gray(r.img[i]));}},
      {t:'점수 지도',s:'빨강 1등 · 청록 2등',d(c,r){
        const n=2*r.p.radius+1, lo=Math.min(...r.map), hi=Math.max(...r.map);
        const index=q=>q && (q.y+r.p.radius)*n+q.x+r.p.radius;
        paint(c,n,n,i=>i===index(r.first)?[255,89,70]:i===index(r.second)?[5,213,192]:
          gray(15+225*(r.map[i]-lo)/(hi-lo||1)));
      }}],
    mets:[['peak','최고 점수','',v=>v.toFixed(4),1],['gap','피크 차이','',v=>v<0?'2등 없음':v.toFixed(4),1],
      ['error','추정 오차','px',v=>v.toFixed(3),-1],['candidates','정수 후보','개',v=>v,-1]],
    charts:[{t:'최고점이 있는 행의 점수',s:'점은 정수 1등 · 점선은 고정한 기준',d(c,r,base){
      const row=v=>{const h=v.p.radius;return seq(2*h+1,i=>[i-h,v.map[(v.first.y+h)*(2*h+1)+i]]);};
      const h=Math.max(r.p.radius,base?.p.radius||0);
      plot(c,{x:[-h,h],y:[-1,1],xt:[-h,0,h],yt:[-1,-.5,0,.5,1],
        xl:'가로 이동 (px)    ·    추정 (X, Y) = ('+r.x.toFixed(2)+', '+r.y.toFixed(2)+') px',
        dot:[r.first.x,r.m.peak],s:[...(base?[{p:row(base),c:'--ink3',dash:[4,4]}]:[]),{p:row(r),c:'--acc'}]});
    }}],
    code,limits:[
      '합성 패치를 순환 이동합니다. 오른쪽과 아래가 양수입니다. 회전은 영상 중심을 기준으로 주며 보정하지 않습니다. 잡음은 독립 균일분포입니다.',
      'NCC와 에지는 정수 후보만 봅니다. 위상상관은 직류와 크기 10⁻⁷ 미만인 주파수를 빼고 남은 항으로 나눕니다. 1등 주변 ±0.75 px 안에서 0.05 px 간격으로 다시 합산합니다.',
      '지도와 피크 차이는 정수 격자의 8방향 국소 최댓값 기준입니다. 동점은 위에서 아래, 왼쪽부터 택합니다. 두 번째 봉우리가 없으면 차이를 판정하지 않습니다.',
      '방법마다 점수 척도가 다릅니다. 후보 수는 정수 탐색 면적이며 연산 시간이나 미세 탐색 비용을 뜻하지 않습니다.']
  };
}
