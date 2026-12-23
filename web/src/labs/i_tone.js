const W = 96, H = 64;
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

export function histogram(a) {
  const h = Array(256).fill(0);
  for (const v of a) h[v]++;
  return h;
}

export function equalize(h, clip = 256) {
  const n = h.reduce((a,b) => a+b), cap = n*clip/256;
  const share = h.reduce((s,v) => s+Math.max(0,v-cap),0)/256;
  let sum = 0;
  return h.map(v => 255*(sum += Math.min(cap,v)+share)/n);
}

function mapping(a, p) {
  const h = histogram(a);
  if (p.mode === 'he') {
    const table = equalize(h);
    return () => i => table[i];
  }
  if (p.mode === 'clahe') {
    const n = +p.tiles, w = W/n, height = H/n;
    const bins = Array.from({length:n*n}, () => histogram([]));
    a.forEach((v,i) => bins[Math.floor(i/W/height)*n+Math.floor(i%W/w)][v]++);
    const tables = bins.map(b => equalize(b,2**p.clipPower));
    const clamp = v => Math.min(n-1,Math.max(0,v));
    return (x,y) => {
      const u = clamp((x+.5)/w-.5), v = clamp((y+.5)/height-.5);
      const l = Math.floor(u), t = Math.floor(v), dx = u-l, dy = v-t;
      const row = (j,i) => (1-dx)*tables[j*n+l][i]+dx*tables[j*n+Math.ceil(u)][i];
      return i => (1-dy)*row(t,i)+dy*row(Math.ceil(v),i);
    };
  }
  if (p.mode === 'stretch') {
    function quantile(q) {
      let sum = 0;
      return h.findIndex(v => (sum += v) >= q*a.length);
    }
    const lo = quantile(.02), hi = quantile(.98);
    if (lo < hi) return () => i => 255*Math.max(0,Math.min(1,(i-lo)/(hi-lo)));
  }
  return () => i => i;
}

export function stats(a) {
  const bg = [], defect = [];
  a.forEach((v,i) => {
    const d = Math.max(Math.abs(i%W-48), Math.abs(Math.floor(i/W)-32));
    if (d <= 2) defect.push(v);
    if (d >= 6 && d <= 10) bg.push(v);
  });
  const mean = b => b.reduce((x,y) => x+y)/b.length;
  const b = mean(bg);
  return { delta: Math.abs(b-mean(defect)), sd: Math.sqrt(mean(bg.map(v => (v-b)**2))) };
}

export function tone(p, seed = 7) {
  const scene = Float64Array.from({length:W*H}, (_,i) => {
    const x = i%W, y = Math.floor(i/W);
    if (Math.abs(x-48)<=3 && Math.abs(y-32)<=3) return 60;
    if (x>=34 && x<=62) return 74;
    return (x<34 ? 36 : 122) + (x%12<6 ? 32 : 0);
  });
  const random = noiseStream(seed);
  const raw = camera(scene).map(v => Math.round(Math.min(255,Math.max(0,v+4*random()))));
  const lut = mapping(raw,p);
  const gamma = v => Math.round(255*(v/255)**p.gamma);
  const center = lut(48,32);
  const curve = Array.from({length:256},(_,i) => gamma(center(i)));
  const out = raw.map((v,i) => p.mode === 'clahe' ? gamma(lut(i%W,Math.floor(i/W))(v)) : curve[v]);
  const a = stats(raw), b = stats(out);
  return { p, raw, out, curve, m: { contrast:b.delta/a.delta, noise:b.sd/a.sd, delta:b.delta, sd:b.sd } };
}

const two = v => v.toFixed(2);
const points = a => a.map((v,i) => [i,v]);
export function register({ paint, gray, plot }) {
  return {
    id:'i_tone', version:1, level:'개념 실험', engine:['browser'], slow:false,
    why:'가운데 배선의 공극이 잘 보일수록 바탕도 거칠어질까요?',
    goal:{ t:'CLAHE 2×2 이상 · 대비 ≥ 3배 · 잡음 ≤ 5배', ok:(m,p) => p.mode==='clahe' && +p.tiles>=2 && m.contrast>=3 && m.noise<=5 },
    groups:[{ t:'밝기 변환', c:[
      {k:'mode',ko:'감마 전 처리',seg:[['gamma','없음'],['stretch','늘림'],['he','전역'],['clahe','CLAHE']],d:'gamma'},
      {k:'gamma',ko:'감마 지수',min:.4,max:2,step:.1,d:1}
    ]},{ t:'CLAHE 전용', c:[
      {k:'tiles',ko:'타일 수',seg:['1','2','4','8'].map(n => [n,n+'×'+n]),d:'2'},
      {k:'clipPower',ko:'클립 한도',min:0,max:8,step:1,d:0,u:'배',pow:1}
    ]}],
    presets:[['원본',{}],['양끝 2% 늘림',{mode:'stretch'}],['전역 평활화',{mode:'he'}],
      ['국소 대비',{mode:'clahe',tiles:'8',clipPower:2}],['제한 해제',{mode:'clahe',tiles:'8',clipPower:8}]],
    async run(p,seed,signal) { signal.throwIfAborted(); return tone(p,seed); },
    views:[['raw','ADC 원본'],['out','변환 결과']].map(([key,t]) => ({
      t, s:'중앙 공극 · 0~255 DN', d(c,r) { paint(c,W,H,i => gray(r[key][i])); }
    })),
    mets:[['contrast','대비 배율','배',two,1],['noise','잡음 배율','배',two,-1],
      ['delta','결함 대비','DN',two,1],['sd','배경 표준편차','DN',two,-1]],
    charts:[{t:'히스토그램 · 픽셀 수',s:'회색 원본 · 실선 출력',d(c,r) {
      const a = histogram(r.raw), b = histogram(r.out), top = Math.ceil(Math.max(...a,...b)/20)*20;
      plot(c,{x:[0,255],y:[0,top],xt:[0,64,128,192,255],yt:[0,top/2,top],xl:'밝기 (DN)',
        s:[{p:points(a),c:'--ink3'},{p:points(b),c:'--acc',w:1.5}]});
    }},{t:'중앙 픽셀의 변환 곡선 · 출력 DN',s:'대각선은 원본 · 점선은 고정 기준',d(c,r,base) {
      plot(c,{x:[0,255],y:[0,255],xt:[0,64,128,192,255],yt:[0,128,255],xl:'입력 (DN)',
        s:[{p:[[0,0],[255,255]],c:'--line2'},...(base?[{p:points(base.curve),c:'--ink3',dash:[4,4]}]:[]),
          {p:points(r.curve),c:'--acc'}],dot:[74,r.curve[74]]});
    }}],
    limits:['합성 배선에 2배 격자의 이산 광학 커널과 픽셀 평균을 적용합니다. 판독 잡음 σ 4 DN만 더한 뒤 8비트로 변환합니다.',
      '중앙 5×5 px와 주변 사각 띠에서 잰 한 장의 값입니다. 배율은 원본 대비이며 국소 변환에 따른 배경 기복도 잡음에 포함합니다.',
      '클립 초과량은 256구간에 실수로 한 번 나눕니다. OpenCV의 정수 재분배와 다릅니다. 감마는 마지막에 적용합니다.'],
    code:p => `import numpy as np

mode, gamma, n, clip = "${p.mode}", ${p.gamma}, ${p.tiles}, ${2**p.clipPower}
h, w = 64, 96
y, x = np.indices((h,w))
d = np.maximum(abs(x-48), abs(y-32))
wire = np.where(x<34, 36, 122) + 32*(x%12<6)
scene = np.where(d<=3, 60, np.where(abs(x-48)<=14, 74, wire))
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
raw = np.floor(np.clip(mean+4*z,0,255)+.5).astype(int)

def cdf(a, limit):
    bins = np.minimum(np.bincount(a.ravel(), minlength=256), a.size*limit/256)
    return 255*np.cumsum(bins+(a.size-bins.sum())/256)/a.size

vout = raw
if mode == 'he':
    vout = cdf(raw,256)[raw]
elif mode == 'stretch':
    lo, hi = np.percentile(raw,[2,98],method='inverted_cdf')
    if hi > lo:
        vout = 255*np.clip((raw-lo)/(hi-lo),0,1)
elif mode == 'clahe':
    blocks = raw.reshape(n,h//n,n,w//n).transpose(0,2,1,3)
    lut = np.array([[cdf(b,clip) for b in row] for row in blocks])
    u = np.clip((x+.5)*n/w-.5,0,n-1)
    v = np.clip((y+.5)*n/h-.5,0,n-1)
    i, j = u.astype(int), v.astype(int)
    dx, dy = u-i, v-j
    def row(k):
        return (1-dx)*lut[k,i,raw]+dx*lut[k,np.ceil(u).astype(int),raw]
    vout = (1-dy)*row(j)+dy*row(np.ceil(v).astype(int))
out = np.floor(255*(vout/255)**gamma+.5)

def measure(a):
    b = a[(d>=6)&(d<=10)]
    return abs(a[d<=2].mean()-b.mean()), b.std()

a, b = measure(raw)
c, s = measure(out)
print(f"합성 데이터 · 대비 배율 {c/a:.2f}배 · 잡음 배율 {s/b:.2f}배")
print(f"결함 대비 {c:.2f} DN · 배경 표준편차 {s:.2f} DN")`
  };
}
