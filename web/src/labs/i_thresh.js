const w = 80, h = 50, size = w*h;
const radius2 = i => (i%w-39.5)**2 + (Math.floor(i/w)-24.5)**2;
const order = Array.from({length:size}, (_,i) => i).sort((a,b) => radius2(a)-radius2(b));

export function otsu(hist) {
  const count = hist.reduce((a,b) => a+b,0), total = hist.reduce((s,v,i) => s+i*v,0);
  let n = 0, sum = 0, threshold = -1, best = -1n, denom = 1n;
  for (let t = 0; t < hist.length-1; t++) {
    n += hist[t];
    sum += t*hist[t];
    if (!n || n === count) continue;
    // Compare the rational scores exactly. A plateau keeps its lowest threshold.
    const a = BigInt(total*n-sum*count)**2n, b = BigInt(n*(count-n));
    if (a*denom > best*b) {
      threshold = t;
      best = a;
      denom = b;
    }
  }
  return threshold;
}

function means(image, block) {
  const stride = w+1, table = new Int32Array(stride*(h+1)), r = (block-1)/2;
  for (let y = 0; y < h; y++) {
    let sum = 0;
    for (let x = 0; x < w; x++) {
      sum += image[y*w+x];
      table[(y+1)*stride+x+1] = table[y*stride+x+1]+sum;
    }
  }
  return Float64Array.from(image, (_,i) => {
    const x = i%w, y = Math.floor(i/w);
    const l = Math.max(0,x-r), u = Math.max(0,y-r), right = Math.min(w,x+r+1), d = Math.min(h,y+r+1);
    const sum = table[d*stride+right]-table[u*stride+right]-table[d*stride+l]+table[u*stride+l];
    return sum/((right-l)*(d-u));
  });
}

export function segment(p, seed = 7) {
  const truth = new Uint8Array(size), hist = new Uint16Array(256);
  const area = Math.round(size*p.area/100);
  for (let i = 0; i < area; i++) truth[order[i]] = 1;
  const image = Uint8Array.from(truth, (hit,i) => {
    seed = (Math.imul(1664525,seed)+1013904223) >>> 0;
    const noise = Math.floor(seed*(2*p.noise+1)/4294967296)-p.noise;
    const v = Math.round(150+p.slope*(i%w/(w-1)-.5))-44*hit+noise;
    hist[v]++;
    return v;
  });
  const auto = otsu(hist), cut = p.mode === 'otsu' ? auto : p.cut;
  const local = p.mode === 'mean' ? means(image,p.block) : null;
  const columns = new Float64Array(w);
  for (let i = 0; i < 5*w; i++) columns[i%w] += image[i]+image[size-5*w+i];
  const threshold = Float64Array.from(image, (_,i) => local ? local[i]-p.c
    : p.mode === 'bg' ? columns[i%w]/10-p.c : cut);
  let tp = 0, fp = 0;
  const mask = Uint8Array.from(image, (v,i) => {
    const hit = local || p.mode === 'bg' ? v < threshold[i] : v <= threshold[i];
    if (hit) truth[i] ? tp++ : fp++;
    return +hit;
  });
  return { p, image, mask, truth, threshold, hist, m: { iou: tp/(area+fp), fp, misses:area-tp, auto } };
}

export function register({ paint, gray, plot }) {
  return {
    id:'i_thresh', version:1, engine:['browser'], level:'개념 실험', slow:false,
    why:'기울어진 조명 아래에서 어두운 얼룩을 찾습니다. 왼쪽 그림자까지 결함으로 잡는지 정답과 대조하세요.',
    goal:{ t:'기본 조명·면적·잡음에서 IoU ≥ 95%, 과검 ≤ 5 px',
      ok:(m,p)=>p.slope===90 && p.area===3 && p.noise===16 && m.iou>=.95 && m.fp<=5 },
    groups:[{ t:'합성 시야', c:[
      { k:'slope', ko:'조명 기울기 · 양끝 차', min:0, max:120, step:5, d:90, u:'DN' },
      { k:'area', ko:'결함 면적 비율', min:.1, max:10, step:.1, d:3, u:'%' },
      { k:'noise', ko:'잡음 반폭', min:0, max:24, step:1, d:16, u:'DN' }
    ] },{ t:'어두운 픽셀 판정', c:[
      { k:'mode', ko:'방식', seg:[['global','전역'],['otsu','Otsu'],['mean','국소'],['bg','배경 빼기']], d:'global' },
      { k:'cut', ko:'전역 임계값', min:70, max:200, step:1, d:128, u:'DN' },
      { k:'block', ko:'국소 평균 블록', min:3, max:49, step:2, d:9, u:'px' },
      { k:'c', ko:'C · 국소와 배경 빼기', min:0, max:48, step:1, d:8, u:'DN' }
    ] }],
    presets:[['기울어진 조명',{}],['평탄한 조명',{ slope:0 }],['작은 얼룩',{ mode:'otsu', area:.1 }],
      ['좁은 블록',{ mode:'mean', c:20 }],['열별 배경',{ mode:'bg', c:24 }]],
    async run(p,seed,signal) { signal.throwIfAborted(); return segment(p,seed); },
    views:[
      { t:'입력 밝기', s:'0~255 DN', d(c,r) { paint(c,w,h,i=>gray(r.image[i])); } },
      { t:'이진 결과', s:'흰색이 검출', d(c,r) { paint(c,w,h,i=>gray(255*r.mask[i])); } },
      { t:'정답 대조', s:'주황 과검 · 하늘 미검', d(c,r) {
        paint(c,w,h,i=>r.mask[i] ? (r.truth[i] ? gray(255) : [255,133,50]) : r.truth[i] ? [72,198,255] : gray(18));
      } }
    ],
    charts:[{ t:'중앙 행의 밝기와 판정선', s:'주황은 임계값 · 점선은 기준 임계값 · 세로축 DN', d(c,r,base) {
      const row = a => Array.from(a.subarray(25*w,26*w),(v,x)=>[x,v]);
      plot(c,{ x:[0,79], y:[-40,260], xt:[0,20,40,60,79], yt:[-40,0,60,120,180,240], xl:'가로 위치 (px)',
        s:[...(base ? [{ p:row(base.threshold), c:'--ink3', dash:[4,4] }] : []),
          { p:row(r.image), c:'--acc' },{ p:row(r.threshold), c:'--warn' }] });
    } }],
    mets:[['iou','결함 IoU','%',v=>(100*v).toFixed(2),1],['fp','과검','px',v=>v,-1],
      ['misses','미검','px',v=>v,-1],['auto','Otsu 경계','DN',v=>v,1]],
    code:p=>`import numpy as np

mode, block, C = "${p.mode}", ${p.block}, ${p.c}
y,x = np.indices((50,80))
order = np.argsort(((x-39.5)**2+(y-24.5)**2).ravel(), kind="stable")
truth = np.zeros_like(x, bool)
truth.flat[order[:round(40*${p.area})]] = True
state, a, noise = 7, ${p.noise}, []
for i in range(x.size):
    state = (1664525*state+1013904223) % 2**32
    noise.append(state*(2*a+1)//2**32-a)
I = np.floor(150.5+${p.slope}*(x/79-.5)).astype(int)
I += np.reshape(noise,x.shape)-44*truth
hist = np.bincount(I.ravel(), minlength=256)
n = np.cumsum(hist).tolist()
s = np.cumsum(hist*np.arange(256)).tolist()
def score(t):
    return (s[-1]*n[t]-s[t]*n[-1])**2/(n[t]*(n[-1]-n[t]))
T = max(range(I.min(),I.max()), key=score)
if mode == "mean":
    r = block//2
    table = np.pad(I,((1,0),(1,0))).cumsum(0).cumsum(1)
    u, d = np.maximum(0,y-r), np.minimum(50,y+r+1)
    l, b = np.maximum(0,x-r), np.minimum(80,x+r+1)
    mean = (table[d,b]-table[u,b]-table[d,l]+table[u,l])/((d-u)*(b-l))
    mask = I < mean-C
elif mode == "bg":
    mask = I < np.vstack((I[:5],I[-5:])).mean(0)-C
else:
    mask = I <= (T if mode=="otsu" else ${p.cut})
iou = (mask & truth).sum()/(mask | truth).sum()
print(f"합성 데이터 · 결함 IoU {iou:.2%}, 과검 {(mask & ~truth).sum()} px")
print(f"미검 {(~mask & truth).sum()} px, Otsu 경계 {T} DN")`,
    limits:[
      '80 × 50 px 합성 데이터입니다. 배경은 가로로만 변합니다. 중앙 결함은 44 DN 어둡고 잡음은 지정한 양끝을 포함하는 균일 정수입니다.',
      '전역과 Otsu는 경계 이하, 국소와 배경 빼기는 배경보다 C를 초과해 어두운 곳입니다. 블록은 화면 안에서만 평균합니다.',
      '배경 빼기는 위아래 5행씩 결함이 없다고 가정합니다. Otsu 경계는 비교용이며 높을수록 좋은 값은 아닙니다. 정답은 픽셀 단위입니다.'
    ]
  };
}
