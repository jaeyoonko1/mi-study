const w = 72, h = 44;
// x, y, width, height, physical defect ID (0 = dust in the mask).
const boxes = [
  [7,7,8,2,1], [17,7,8,2,1], [27,7,8,2,1],
  [45,8,5,5,2], [53,8,5,5,3],
  [16,26,3,3,4], [19,29,3,3,4], [48,28,2,2,5],
  [7,20,1,1,0], [35,31,2,1,0], [63,21,1,1,0], [32,19,1,2,0]
];

export function morph(mask, width, op, side, shape = 'square') {
  if (op === 'none' || side === 1) return mask.slice();
  const rx = shape === 'vertical' ? 0 : (side-1)/2, ry = shape === 'horizontal' ? 0 : (side-1)/2;
  const height = mask.length/width;
  // Outside the image the neutral value is 1 for erosion, 0 for dilation.
  const pass = (src, dilation) => Uint8Array.from(src, (_,i) => {
    const x = i%width, y = Math.floor(i/width);
    for (let v = Math.max(0,y-ry); v <= Math.min(height-1,y+ry); v++) {
      for (let u = Math.max(0,x-rx); u <= Math.min(width-1,x+rx); u++) {
        if (src[v*width+u] === +dilation) return +dilation;
      }
    }
    return +!dilation;
  });
  return pass(pass(mask, op === 'close'), op === 'open');
}

export function components(mask,width,connect) {
  const seen = new Uint8Array(mask.length), parts = [];
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] || seen[i]) continue;
    const part = [i];
    seen[i] = 1;
    for (const j of part) {
      for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
        if ((connect === 4 && x*y) || j%width+x < 0 || j%width+x >= width) continue;
        const k = j+y*width+x;
        if (mask[k] && !seen[k]) { seen[k] = 1; part.push(k); }
      }
    }
    parts.push(part);
  }
  return parts;
}

export function merge(parts,width,distance) {
  const parent = parts.map((_,i) => i);
  function root(i) {
    while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; }
    return i;
  }
  const near = (a,b) => (a%width-b%width)**2 + (Math.floor(a/width)-Math.floor(b/width))**2 <= distance**2;
  for (let i = 0; i < parts.length; i++) for (let j = 0; j < i; j++) {
    if (parts[i].some(a => parts[j].some(b => near(a,b)))) parent[root(i)] = root(j);
  }
  const groups = new Map();
  parts.forEach((part,i) => {
    const id = root(i);
    if (!groups.has(id)) groups.set(id,[]);
    groups.get(id).push(...part);
  });
  return [...groups.values()];
}

export function blobs(p) {
  const raw = new Uint8Array(w*h), truth = raw.slice(), labels = raw.slice();
  for (const [x,y,b,d,id] of boxes) for (let v = y; v < y+d; v++) {
    raw.fill(1,v*w+x,v*w+x+b);
    truth.fill(id,v*w+x,v*w+x+b);
  }
  const mask = morph(raw,w,p.op,p.side,p.shape);
  const parts = components(mask,w,Number(p.connect));
  const groups = merge(parts,w,p.distance);
  const kept = groups.filter(g => g.length >= p.area);
  kept.forEach((g,i) => { for (const j of g) labels[j] = i+1; });
  let correct = 0;
  for (let id = 1; id <= 5; id++) {
    const label = labels[truth.indexOf(id)];
    if (label && truth.every((v,i) => !raw[i] || (v === id) === (labels[i] === label))) correct++;
  }
  const counts = Array.from({length:11},(_,d) => [d,merge(parts,w,d).filter(g=>g.length>=p.area).length]);
  return { p, raw, truth, mask, labels, counts, m: {
    initial:components(raw,w,Number(p.connect)).length, parts:parts.length, merged:groups.length,
    kept:kept.length, correct, delta:Math.abs(kept.length-5)
  } };
}

const palette = [[15,22,34],[73,193,255],[252,162,70],[123,219,147],[226,123,188],[254,220,110],[161,141,255]];
const color = id => palette[id ? 1+(id-1)%6 : 0];

export function register({ paint,gray,plot }) {
  return {
    id:'i_blob', version:1, engine:['browser'], level:'개념 실험', slow:false,
    why:'끊어진 긁힘은 한 건으로 묶고, 가까운 두 입자는 따로 남기세요. 개수가 맞아도 위치가 틀릴 수 있습니다.',
    goal:{ t:'정답 5개를 각각 온전히 묶고 잡점은 모두 제외하기', ok:m=>m.correct===5 && m.kept===5 },
    groups:[{ t:'모양 다듬기', c:[
      { k:'op', ko:'연산', seg:[['none','없음'],['open','열림'],['close','닫힘']], d:'open' },
      { k:'shape', ko:'구조 요소', seg:[['square','정사각'],['horizontal','가로'],['vertical','세로']], d:'square' },
      { k:'side', ko:'구조 요소 길이', min:1, max:9, step:2, d:3, u:'px' }
    ] },{ t:'묶고 거르기', c:[
      { k:'connect', ko:'연결성', seg:[['4','4연결'],['8','8연결']], d:'4' },
      { k:'distance', ko:'병합 거리', min:0, max:10, step:1, d:0, u:'px' },
      { k:'area', ko:'최소 면적', min:1, max:30, step:1, d:1, u:'px²' }
    ] }],
    presets:[['정사각 열림',{}],['대각선 접촉',{ op:'none', connect:'8' }],
      ['거리로 묶기',{ op:'none', distance:3, area:3 }],['틈 메우기',{ op:'close', shape:'horizontal', connect:'8', area:3 }],
      ['과도한 병합',{ op:'none', distance:4, area:3 }]],
    async run(p,seed,signal) { signal.throwIfAborted(); return blobs(p); },
    views:[
      { t:'정답 5개', s:'회색은 잡점 · 같은 색은 한 결함', d(c,r) {
        paint(c,w,h,i=>r.raw[i] && !r.truth[i] ? gray(158) : color(r.truth[i]));
      } },
      { t:'형태 처리 후', s:'흰색이 남은 전경', d(c,r) { paint(c,w,h,i=>gray(16+228*r.mask[i])); } },
      { t:'최종 그룹', s:'같은 번호가 한 건 · 색은 반복', d(c,r) {
        // Render labels above the pixel grid at a readable raster resolution.
        const scale = 5;
        const ctx = paint(c,w*scale,h*scale,i=>{
          const x = Math.floor(i%(w*scale)/scale), y = Math.floor(i/(w*scale*scale));
          return color(r.labels[y*w+x]);
        });
        ctx.fillStyle = 'white';
        ctx.font = 'bold 18px sans-serif';
        for (let id = 1; id <= r.m.kept; id++) {
          const i = r.labels.indexOf(id);
          ctx.fillText(id,(i%w)*scale,Math.floor(i/w)*scale-3);
        }
      } }
    ],
    mets:[['initial','처음 성분','개',v=>v,-1],['parts','형태 처리 후','개',v=>v,-1],
      ['merged','병합 후','개',v=>v,-1],['kept','최종 개수','개',v=>v,-1],
      ['correct','온전한 대응','/5개',v=>v,1],['delta','개수 차이','개',v=>v,-1]],
    charts:[{ t:'병합 거리별 최종 개수', s:'정수 거리에서 계산 · 주황은 정답 5개 · 점선은 기준', d(c,r,base) {
      plot(c,{ x:[0,10], y:[0,12], xt:[0,2,4,6,8,10], yt:[0,3,5,8,12], xl:'병합 거리 (px)',
        dot:[r.p.distance,r.m.kept], s:[{ p:[[0,5],[10,5]], c:'--warn' },
          ...(base ? [{ p:base.counts, c:'--ink3', dash:[5,4] }] : []),{ p:r.counts, c:'--acc' }] });
    } }],
    code:p=>`import numpy as np
import cv2

raw = np.zeros((44,72),np.uint8)
truth = raw.copy()
for x,y,w,h,j in ${JSON.stringify(boxes)}:
    raw[y:y+h,x:x+w] = 1
    truth[y:y+h,x:x+w] = j
op, side, shape = "${p.op}", ${p.side}, "${p.shape}"
kernel = np.ones((1 if shape=="horizontal" else side,
                  1 if shape=="vertical" else side),np.uint8)
def ccl(a):
    return cv2.connectedComponents(a,connectivity=${p.connect})
mask = raw
if op != "none":
    method = cv2.MORPH_OPEN if op=="open" else cv2.MORPH_CLOSE
    mask = cv2.morphologyEx(raw,method,kernel)
n, labels = ccl(mask)
parts = [np.argwhere(labels==i) for i in range(1,n)]
ids = np.arange(n-1)
for i,a in enumerate(parts):
    for j,b in enumerate(parts[:i]):
        d2 = ((a[:,None]-b)**2).sum(axis=2)
        if d2.min() <= ${p.distance}**2:
            ids[ids==ids[i]] = ids[j]
groups = [np.isin(labels,np.where(ids==k)[0]+1) for k in np.unique(ids)]
kept = [g for g in groups if g.sum() >= ${p.area}]
correct = sum(np.array_equal(g & (raw>0),truth==k)
              for g in kept for k in range(1,6))
print("합성 데이터 · 처음 성분",ccl(raw)[0]-1,"개 · 형태 처리 후",n-1,"개")
print("병합 후",len(groups),"개 · 최종 개수",len(kept),"개")
print("온전한 대응",correct,"/5개 · 개수 차이",abs(len(kept)-5),"개")`,
    limits:[
      '72 × 44 px 합성 마스크입니다. 5개 결함의 조각과 잡점 위치는 고정했습니다. 구조 요소는 중심 대칭이며 화면 밖은 비교에서 뺍니다.',
      '병합 거리는 두 성분에서 가장 가까운 픽셀 중심 사이 거리입니다. 단일 연결로 묶고 면적을 나중에 거릅니다. 거리 병합은 틈을 채우지 않습니다.',
      '원래 전경 중 한 결함 전체만 들어 있어야 온전한 대응입니다. 닫힘으로 생긴 새 픽셀은 면적에만 넣습니다. 개수 차이는 절댓값입니다.'
    ]
  };
}
