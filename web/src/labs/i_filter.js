const W = 80, H = 56, B = 90;
function noiseStream(seed) {
  let state = seed >>> 0;
  const next = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) + .5) / 2**32;
  return () => Math.sqrt(-2*Math.log(next())) * Math.cos(2*Math.PI*next());
}

// Two equal subcells per axis, [1,2,1]/4 optical spreading, then pixel integration.
function camera(scene) {
  const pass = (a, stride) => a.map((v,i) => {
    const x = stride === 1 ? i%W : Math.floor(i/W);
    const n = stride === 1 ? W : H;
    return (a[x ? i-stride : i] + 6*v + a[x < n-1 ? i+stride : i])/8;
  });
  return pass(pass(scene, 1), W);
}

export function weights(mode,k) {
  const r = k>>1;
  const a = Array.from({length:k},(_,i) => mode==='box' ? 1 : Math.exp(-2*((i-r)/r)**2));
  const sum = a.reduce((s,v) => s+v);
  return a.map(v => v/sum);
}

export function filterImage(a,w,{mode,k,range}) {
  const h = a.length/w, r = k>>1, g = weights(mode,k);
  const mirror = (i,n) => i<0 ? -i : i<n ? i : 2*n-2-i;
  const median = mode==='median', bilateral = mode==='bilateral';
  const window = new Float64Array(k*k);
  const out = new Float64Array(a.length);
  for (let i=0; i<a.length; i++) {
    const x = i%w, y = Math.floor(i/w);
    let s = 0, sum = 0;
    for (let j=0; j<k; j++) {
      const row = mirror(y+j-r,h)*w;
      for (let l=0; l<k; l++) {
        const v = a[row+mirror(x+l-r,w)];
        if (median) window[j*k+l] = v;
        else {
          const weight = g[l]*g[j]*(bilateral ? Math.exp(-.5*((v-a[i])/range)**2) : 1);
          s += weight*v;
          sum += weight;
        }
      }
    }
    out[i] = median ? window.sort()[k*k>>1] : s/sum;
  }
  return out;
}

export function filter(p,seed=7) {
  const scene = Float64Array.from({length:W*H},(_,i) => {
    const x = i%W, y = Math.floor(i/W);
    if (Math.max(Math.abs(x-40),Math.abs(y-28)) <= (p.size>>1)) return B+48;
    return x<11 || x>=69 ? 146 : B;
  });
  const mean = camera(scene), random = noiseStream(seed);
  const adc = v => Math.min(255,Math.max(0,Math.round(v)));
  const clean = mean.map(adc);
  const raw = mean.map(v => {
    const z = random();
    if (p.noise==='gauss') return adc(v+9*z);
    return adc(Math.abs(z)>1.96 ? (z>0 ? 255 : 0) : v+2*z);
  });
  const out = filterImage(raw,W,p), reference = filterImage(clean,W,p);
  const bg = [], line = [];
  let peak = 0;
  for (let i=0; i<raw.length; i++) {
    const x = i%W, y = Math.floor(i/W);
    if (x>=17 && x<=62 && y>=5 && y<=50 && Math.max(Math.abs(x-40),Math.abs(y-28))>10) bg.push(out[i]);
    if (y===28 && x>=26 && x<=54) line.push([x-40,clean[i]-B,reference[i]-B]);
    if (Math.abs(x-40)<=8 && Math.abs(y-28)<=8) peak = Math.max(peak,reference[i]-B);
  }
  const avg = bg.reduce((a,b) => a+b)/bg.length;
  const sd = Math.sqrt(bg.reduce((s,v) => s+(v-avg)**2,0)/bg.length);
  return {p,raw,out,line,m:{sd,peak,keep:100*peak/(clean[28*W+40]-B),cnr:peak/sd}};
}

const two = v => v.toFixed(2);
export function register({paint,gray,plot}) {
  return {
    id:'i_filter',version:1,level:'개념 실험',engine:['browser'],slow:false,
    why:'배선 사이의 작은 입자와 튀는 센서 값을 구별하세요. 가장 매끈한 영상에서 입자도 사라질 수 있습니다.',
    goal:{t:'3 px 입자 · 임펄스에서 보존 ≥ 80% · 잡음 ≤ 1 DN',ok:(m,p) =>
      p.noise==='impulse' && p.size===3 && m.keep>=80 && m.sd<=1},
    groups:[{t:'검사 시야',c:[
      {k:'noise',ko:'잡음 종류',seg:[['gauss','가우시안'],['impulse','임펄스']],d:'gauss'},
      {k:'size',ko:'결함 한 변',min:1,max:9,step:2,u:'px',d:3}
    ]},{t:'공간 필터',c:[
      {k:'mode',ko:'필터',seg:[['box','평균'],['gauss','가우시안'],['median','중앙값'],['bilateral','양방향']],d:'box'},
      {k:'k',ko:'커널 한 변',min:3,max:11,step:2,u:'px',d:7},
      {k:'range',ko:'밝기 폭 · 양방향만',min:4,max:80,step:2,u:'DN',d:18}
    ]}],
    presets:[['넓은 평균',{}],['가우시안 점검',{mode:'gauss',k:5}],
      ['점 잡음 제거',{noise:'impulse',mode:'median',k:3}],['윤곽 보존',{mode:'bilateral',k:7}]],
    async run(p,seed,signal) { signal.throwIfAborted(); return filter(p,seed); },
    views:[['raw','센서 영상'],['out','필터 출력']].map(([key,t]) => ({
      t,s:'표시 범위 55~165 DN',d(c,r) { paint(c,W,H,i => gray((r[key][i]-55)*255/110)); }
    })),
    mets:[['sd','잡음 표준편차','DN',two,-1],['keep','최대값 보존율','%',two,1],
      ['peak','결함 최대값','DN',two,1],['cnr','CNR','',two,1]],
    charts:[{t:'무잡음 입자 단면 · 배경과의 차이 (DN)',s:'회색 입력 · 실선 출력 · 점선 기준',d(c,r,base) {
      const line = (data,j) => data.line.map(a => [a[0],a[j]]);
      plot(c,{x:[-14,14],y:[0,50],xt:[-14,-7,0,7,14],yt:[0,12,24,36,48],xl:'중심에서 거리 (px)',
        s:[{p:line(r,1),c:'--ink3'},...(base?[{p:line(base,2),c:'--warn',dash:[5,4]}]:[]),{p:line(r,2),c:'--acc'}]});
    }}],
    limits:['2배 격자에서 광학 번짐과 픽셀 평균을 적용한 뒤 잡음과 8비트 ADC를 거칩니다. 광자 잡음은 생략했습니다.',
      '가우시안은 σ 9 DN입니다. 임펄스는 표준정규 표본의 절댓값이 1.96을 넘으면 흑백 끝값, 나머지는 표본의 2배(DN)를 더합니다.',
      '무잡음 영상의 최대 높이를 잡음 영상의 평탄부 표준편차로 나눕니다. 비선형 필터의 잡음 속 평균 응답이나 검출률은 아닙니다.',
      '커널 밖 가중치는 0이고 영상 끝은 반사합니다. 가우시안과 양방향의 공간 σ는 (한 변−1)/4 px입니다.'],
    code:p => `import numpy as np

mode, noise = "${p.mode}", "${p.noise}"
k, size, scale = ${p.k}, ${p.size}, ${p.range}
h, w = 56, 80
y, x = np.indices((h,w))
d = np.maximum(abs(x-40),abs(y-28))
scene = np.where(d<=size//2, 138, np.where((x<11)|(x>=69),146,90))
# 픽셀 안에서 일정한 물체를 2배 격자로 펴고 광학 번짐 후 면적 평균
a = scene.repeat(2,0).repeat(2,1)
for axis in (0,1):
    a = np.apply_along_axis(lambda t: np.convolve(np.pad(t,1,'edge'), [.25,.5,.25], 'valid'), axis, a)
mean = a.reshape(h,2,w,2).mean((1,3))
state = 7
def uniform():
    global state
    state = (1664525*state + 1013904223) % 2**32
    return (state+.5)/2**32

u, v = np.array([(uniform(), uniform()) for _ in range(h*w)]).T
z = (np.sqrt(-2*np.log(u))*np.cos(2*np.pi*v)).reshape(h,w)
v = mean+9*z if noise=='gauss' else np.where(abs(z)>1.96,255*(z>0),mean+2*z)
raw = np.floor(np.clip(v,0,255)+.5)
clean = np.floor(mean+.5)

def smooth(a):
    r = k//2
    blocks = np.lib.stride_tricks.sliding_window_view(np.pad(a,r,'reflect'), (k,k))
    if mode == 'median':
        return np.median(blocks,axis=(-2,-1))
    if mode == 'box':
        return blocks.mean((-2,-1))
    g = np.exp(-2*(np.arange(-r,r+1)/r)**2)
    weights = np.outer(g,g)
    if mode == 'bilateral':
        weights = weights*np.exp(-.5*((blocks-a[:,:,None,None])/scale)**2)
    return (blocks*weights).sum((-2,-1))/weights.sum((-2,-1))

bg = (x>=17)&(x<=62)&(y>=5)&(y<=50)&(d>10)
sd = smooth(raw)[bg].std()
peak = smooth(clean)[d<=8].max()-90
keep = 100*peak/(clean[28,40]-90)
print(f"합성 데이터 · 잡음 표준편차 {sd:.2f} DN · 최대값 보존율 {keep:.2f}%")
print(f"결함 최대값 {peak:.2f} DN · CNR {peak/sd:.2f}")`
  };
}
