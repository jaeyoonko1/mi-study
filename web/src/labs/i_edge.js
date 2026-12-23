const W = 80, H = 48;
const truth = [13,29,50,55];

function noiseStream(seed) {
  let state = seed >>> 0;
  const next = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) + .5) / 2**32;
  return () => Math.sqrt(-2*Math.log(next())) * Math.cos(2*Math.PI*next());
}

function kernel(sigma,r) {
  const a = Array.from({length:2*r+1},(_,i) => Math.exp(-.5*((i-r)/sigma)**2));
  const sum = a.reduce((s,v) => s+v);
  return a.map(v => v/sum);
}

// A boundary through the centre of pixel x separates subcells 2x and 2x+1.
export function profile(w,blur,wires) {
  const g = kernel(2*blur,12);
  const optical = u => g.reduce((s,v,j) => {
    const x = u+j-12;
    const wire = wires.find(([l,r]) => x>2*l && x<=2*r);
    return s+v*(wire ? wire[2] : 0);
  },0);
  return Array.from({length:w},(_,x) => 62+(optical(2*x)+optical(2*x+1))/2);
}

function smooth(a,w,sigma) {
  if (!sigma) return a;
  const r = Math.ceil(3*sigma), g = kernel(sigma,r);
  const pass = (src,stride) => src.map((v,i) => {
    const x = stride===1 ? i%w : Math.floor(i/w), n = stride===1 ? w : a.length/w;
    let sum = v;
    for (let j=-r; j<=r; j++) {
      const t = Math.max(0,Math.min(n-1,x+j));
      sum += (src[i+(t-x)*stride]-v)*g[j+r];
    }
    return sum;
  });
  return pass(pass(a,1),w);
}

export function detect(raw,w,p) {
  const a = smooth(raw,w,p.sigma), n = a.length;
  const mag = new Float64Array(n), lap = new Float64Array(n), step = new Int32Array(n);
  const visit = f => {
    for (let i=w+1; i<n-w-1; i++) if (i%w && i%w!==w-1) f(i);
  };
  visit(i => {
    const dx = j => a[j+1]-a[j-1], dy = j => a[j+w]-a[j-w];
    const gx = (dx(i-w)+2*dx(i)+dx(i+w))/8, gy = (dy(i-1)+2*dy(i)+dy(i+1))/8;
    mag[i] = Math.sqrt(gx*gx+gy*gy);
    lap[i] = (a[i-1]-a[i])+(a[i+1]-a[i])+(a[i-w]-a[i])+(a[i+w]-a[i]);
    const t = Math.SQRT2-1;
    step[i] = Math.abs(gy)<=t*Math.abs(gx) ? 1 : Math.abs(gx)<=t*Math.abs(gy) ? w : gx*gy>0 ? w+1 : w-1;
  });
  const map = new Uint8Array(n), weak = new Uint8Array(n), stack = [];
  visit(i => {
    if (mag[i]<p.low) return;
    const d = step[i];
    if (p.mode==='canny' && !(mag[i]>mag[i-d] && mag[i]>=mag[i+d])) return;
    if (p.mode==='log') {
      const l = lap[i-d], c = lap[i], r = lap[i+d];
      if (!(c===0 && l*r<0 || c*l<0 && Math.abs(c)<Math.abs(l) ||
            c*r<0 && Math.abs(c)<=Math.abs(r))) return;
    }
    weak[i] = 1;
    if (mag[i]>=p.high) { map[i] = 1; stack.push(i); }
  });
  while (stack.length) {
    const i = stack.pop();
    for (let y=-1; y<=1; y++) for (let x=-1; x<=1; x++) {
      const j = i+y*w+x;
      if (weak[j] && !map[j]) { map[j] = 1; stack.push(j); }
    }
  }
  return { mag,lap,map };
}

export function edge(p,seed=7) {
  const row = profile(W,p.blur,[[13,29,108],[50,55,52]]);
  const random = noiseStream(seed);
  const raw = Float64Array.from({length:W*H},(_,i) =>
    Math.round(Math.max(0,Math.min(255,row[i%W]+p.noise*random()))));
  const {mag,lap,map} = detect(raw,W,p);
  const labels = new Uint8Array(map.length);
  let hits = 0, fp = 0, sum = 0;
  for (let y=2; y<H-2; y++) {
    const start = y*W;
    for (let x=2; x<W-2; x++) if (map[start+x]) { labels[start+x] = 2; fp++; }
    for (const x of truth) {
      const d = [0,-1,1,-2,2].find(dx => map[start+x+dx]);
      if (d===undefined) labels[start+x] = 3;
      else { labels[start+x+d] = 1; hits++; fp--; sum += Math.abs(d); }
    }
  }
  const miss = truth.length*(H-4)-hits;
  // The lab contract needs finite numbers. 3 exceeds the ±2 px matching window.
  return {p,raw,mag,lap,map,labels,m:{error:hits ? sum/hits : 3,miss,fp,hits}};
}

export function register({paint,gray,plot}) {
  return {
    id:'i_edge',version:1,level:'개념 실험',engine:['browser'],slow:false,
    why:'넓은 배선 옆에 가는 잔류 배선이 있습니다. 잡음은 지우고 양쪽 경계는 제자리에 남겨 보세요.',
    goal:{t:'잡음 9 DN · 흐림 1 px · 미검 ≤ 5 px · 가짜 ≤ 8 px · 오차 ≤ 0.3 px',
      ok:(m,p) => p.noise===9 && p.blur===1 && m.miss<=5 && m.fp<=8 && m.error<=.3},
    groups:[{t:'합성 배선',c:[
      {k:'blur',ko:'광학 흐림 σ',min:.5,max:2,step:.25,u:'px',d:1},
      {k:'noise',ko:'판독 잡음 σ',min:0,max:18,step:1,u:'DN',d:9}
    ]},{t:'후보와 연결',c:[
      {k:'mode',ko:'에지 후보',seg:[['sobel','Sobel'],['log','LoG'],['canny','Canny']],d:'sobel'},
      {k:'sigma',ko:'평활 σ',min:0,max:3,step:.25,u:'px',d:0},
      {k:'low',ko:'낮은 임계값',min:1,max:10,step:1,u:'DN/px',d:6},
      {k:'high',ko:'높은 임계값',min:11,max:36,step:1,u:'DN/px',d:14}
    ]}],
    presets:[['두꺼운 응답',{}],['영교차',{mode:'log',sigma:1,low:7}],
      ['약한 선 연결',{mode:'canny',sigma:1,low:7,high:13}],['과한 평활',{mode:'canny',sigma:3,low:7,high:13}]],
    async run(p,seed,signal) { signal.throwIfAborted(); return edge(p,seed); },
    views:[{t:'입력 영상',s:'오른쪽은 잔류 배선',d(c,r) { paint(c,W,H,i => gray(r.raw[i])); }},
      {t:'에지 지도',s:'청록 일치 · 빨강 가짜 · 노랑 미검',d(c,r) {
        const colors = [[19,25,34],[61,220,198],[255,91,97],[255,211,74]];
        paint(c,W,H,i => colors[r.labels[i]]);
      }}],
    mets:[['error','평균 위치 오차','px',v => v>2?'없음':v.toFixed(3),-1],
      ['miss','놓친 에지','px',v => v,-1],['fp','가짜 에지','px',v => v,-1],['hits','일치','px',v => v,1]],
    charts:[{t:'중앙 행 기울기 크기 (DN/px)',s:'점선은 두 문턱 · 세로선은 참 위치',d(c,r,base) {
      const line = a => Array.from(a.mag.slice(24*W,25*W),(v,i) => [i,v]);
      const top = Math.ceil(Math.max(36,...line(r).map(a=>a[1]),...(base?line(base).map(a=>a[1]):[]))/10)*10;
      plot(c,{x:[0,79],y:[0,top],xt:[0,13,29,50,65,79],yt:[0,top/2,top],xl:'가로 위치 (px)',
        s:[...truth.map(x => ({p:[[x,0],[x,top]],c:'--line2'})),
          ...[r.p.low,r.p.high].map(v => ({p:[[0,v],[79,v]],c:'--warn',dash:[4,4]})),
          ...(base?[{p:line(base),c:'--ink3'}]:[]),{p:line(r),c:'--acc'}]});
    }}],
    limits:['수직 배선의 가로 단면만 광학적으로 번집니다. 반 픽셀 격자 ±6 px의 이산 분포와 두 칸 평균 뒤 정규 잡음과 8비트 ADC를 적용합니다.',
      '평활은 반경 ⌈3σ⌉ px인 이산 커널입니다. Sobel은 전체 응답, LoG는 4이웃 라플라시안 영교차, Canny는 네 방향 국소 최대가 후보입니다. 모두 Sobel 크기로 두 문턱과 8이웃 연결을 적용합니다.',
      '바깥 2 px를 빼고 행마다 참 위치 ±2 px에서 가장 가까운 한 점만 인정합니다. 나머지는 가짜입니다. 일치가 없으면 오차는 없음으로 표시합니다.'],
    code:p => `import numpy as np

mode, blur, noise = "${p.mode}", ${p.blur}, ${p.noise}
sigma, low, high = ${p.sigma}, ${p.low}, ${p.high}
h, w = 48, 80
def kernel(s, r):
    g = np.exp(-.5*(np.arange(-r,r+1)/s)**2)
    return g/g.sum()

x = np.arange(2*w)
scene = 108*((x>26)&(x<=58)) + 52*((x>100)&(x<=110))
row = 62+np.convolve(scene,kernel(2*blur,12),'same').reshape(w,2).mean(1)
state = 7
def uniform():
    global state
    state = (1664525*state + 1013904223) % 2**32
    return (state+.5)/2**32

u, v = np.array([(uniform(), uniform()) for _ in range(h*w)]).T
z = (np.sqrt(-2*np.log(u))*np.cos(2*np.pi*v)).reshape(h,w)
a = np.floor(np.clip(row+noise*z,0,255)+.5)
if sigma:
    r = int(np.ceil(3*sigma))
    for axis in (1,0):
        t = np.pad(a, r, 'edge')
        a = sum(v*np.roll(t,-j,axis)[r:-r,r:-r] for j,v in enumerate(kernel(sigma,r),-r))

def shift(t, x, y):
    return np.roll(t, (-y,-x), (0,1))

dx = shift(a,1,0)-shift(a,-1,0)
dy = shift(a,0,1)-shift(a,0,-1)
gx = (shift(dx,0,-1)+2*dx+shift(dx,0,1))/8
gy = (shift(dy,-1,0)+2*dy+shift(dy,1,0))/8
mag = np.hypot(gx,gy)
lap = sum(shift(a,i,j)-a for i,j in [(1,0),(-1,0),(0,1),(0,-1)])
for t in (mag,lap):
    t[[0,-1],:] = 0
    t[:,[0,-1]] = 0
y, x = np.indices(a.shape)
q = np.sqrt(2)-1
sx = np.where(abs(gx)<=q*abs(gy),0,np.where(gx*gy<0,-1,1))
sy = np.where(abs(gy)<=q*abs(gx),0,1)
sx = np.where(sy==0,1,sx)
f = lap if mode=='log' else mag
l, r = f[(y-sy)%h,(x-sx)%w], f[(y+sy)%h,(x+sx)%w]
weak = mag>=low
if mode=='canny':
    weak &= (mag>l)&(mag>=r)
if mode=='log':
    weak &= ((f==0)&(l*r<0))|((f*l<0)&(abs(f)<abs(l)))|((f*r<0)&(abs(f)<=abs(r)))
edges = weak & (mag>=high)
stack = list(zip(*np.where(edges)))
while stack:
    j,i = stack.pop()
    for b in range(j-1,j+2):
        for c in range(i-1,i+2):
            if weak[b,c] and not edges[b,c]:
                edges[b,c] = True
                stack.append((b,c))
errors = []
for line in edges[2:-2]:
    for center in (13,29,50,55):
        offsets = np.flatnonzero(line[center-2:center+3])-2
        if offsets.size:
            errors.append(min(abs(offsets)))
hits = len(errors)
err = f"{np.mean(errors):.3f} px" if hits else "없음"
print(f"합성 데이터 · 평균 위치 오차 {err} · 일치 {hits} px")
print(f"놓친 에지 {176-hits} px · 가짜 에지 {edges[2:-2,2:-2].sum()-hits} px")`
  };
}
