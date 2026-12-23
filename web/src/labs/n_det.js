// Coordinates are pixel edges (x1, y1, x2, y2). Training and inference are independent.
const truth = [[16,16,32,32], [24,16,40,32], [60,20,68,28]];
const candidates = [
  [16,16,32,32,.96], [24,16,40,32,.87], [17,16,33,32,.81],
  [26,16,42,32,.72], [60,20,68,28,.62], [44,34,54,44,.43]
];

export function iou(a, b) {
  const area = box => (box[2]-box[0]) * (box[3]-box[1]);
  const length = j => Math.max(0, Math.min(a[j+2], b[j+2]) - Math.max(a[j], b[j]));
  const hit = length(0) * length(1);
  return hit / (area(a) + area(b) - hit);
}

export function nms(boxes, cut, limit) {
  const ordered = boxes.filter(b => b[4] >= cut).sort((a,b) =>
    b[4]-a[4] || a[0]-b[0] || a[1]-b[1] || a[2]-b[2] || a[3]-b[3]);
  const kept = [];
  for (const box of ordered) {
    if (!kept.some(other => iou(box, other) > limit)) kept.push(box);
  }
  return kept;
}

export function detect(p) {
  const anchors = [], best = truth.map(() => 0);
  const h = p.side / 2;
  for (let y=8; y<=40; y+=8) for (let x=8; x<=72; x+=8) {
    const box = [x-h,y-h,x+h,y+h];
    const scores = truth.map((t,i) => {
      const value = iou(t, box);
      best[i] = Math.max(best[i], value);
      return value;
    });
    const value = Math.max(...scores);
    if (value >= p.match) anchors.push({box, target:scores.indexOf(value)});
  }
  const covered = new Set(anchors.map(a => a.target)).size;
  const kept = nms(candidates, p.cut, p.nms);
  const used = new Set();
  let duplicates = 0;
  const status = candidates.map(box => {
    if (box[4] < p.cut) return '문턱 미달';
    if (!kept.includes(box)) return 'NMS 제거';
    const scores = truth.map((t,i) => used.has(i) ? 0 : iou(t, box));
    const value = Math.max(...scores);
    if (value >= .5) {
      const target = scores.indexOf(value);
      used.add(target);
      return '검출 ' + 'ABC'[target];
    }
    if (truth.some(t => iou(t,box) >= .5)) {
      duplicates++;
      return '중복';
    }
    return '배경';
  });
  return { p, anchors, best, kept, status, m: {
    covered, positives: anchors.length, hits: used.size, duplicates, fp: kept.length-used.size
  } };
}

function frame(canvas, height) {
  const w = canvas.clientWidth || 340, ratio = window.devicePixelRatio || 1;
  canvas.width = w * ratio;
  canvas.height = height * ratio;
  canvas.style.height = height + 'px';
  const ctx = canvas.getContext('2d'), css = getComputedStyle(document.documentElement);
  ctx.scale(ratio,ratio);
  ctx.textBaseline = 'middle';
  ctx.font = '13px "Noto Sans KR",sans-serif';
  return {ctx, w, color: k => css.getPropertyValue('--'+k).trim()};
}

function scene(canvas, r, training) {
  const unit = Math.min(5, (canvas.clientWidth || 340)/88);
  const {ctx,w,color} = frame(canvas, 52*unit+56);
  const x = v => w/2 + (v-40)*unit, y = v => (v+2)*unit+18;
  function outline([l,t,u,b], key, dash) {
    ctx.save();
    ctx.strokeStyle = color(key);
    ctx.lineWidth = 2;
    if (dash) ctx.setLineDash([4,3]);
    ctx.strokeRect(x(l), y(t), (u-l)*unit, (b-t)*unit);
    ctx.restore();
  }
  ctx.fillStyle = color('fill');
  ctx.fillRect(x(0),y(0),80*unit,48*unit);
  if (training) {
    ctx.fillStyle = color('ink3');
    for (let j=8;j<=40;j+=8) for (let i=8;i<=72;i+=8) ctx.fillRect(x(i)-1,y(j)-1,2,2);
  }
  for (const box of truth) outline(box, 'ink3', true);
  if (training) {
    for (const a of r.anchors) outline(a.box,'acc');
  } else {
    for (const box of r.kept) outline(box,r.status[candidates.findIndex(b => b[4] === box[4])].startsWith('검출') ? 'ok' : 'bad');
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = color('ink');
  for (const [j,cx] of [24,32,64].entries()) ctx.fillText('ABC'[j],x(cx),10);
  ctx.fillText(training ? '최대 IoU   ' + r.best.map((v,i) => 'ABC'[i]+' '+v.toFixed(2)).join('    ')
    : '초록 · 검출     빨강 · 과검',w/2,y(48)+21,w-4);
}

function decisions(canvas, r) {
  const {ctx,w,color} = frame(canvas, 206);
  const columns = [0,.3,.58,.82];
  function row(i, cells, key) {
    ctx.fillStyle = color(key);
    cells.forEach((v,j) => ctx.fillText(v, 4 + columns[j]*w, 13+i*30, w*(j===3?.17:.25)-4));
  }
  row(0,['후보','신뢰도','판정','IoU'],'ink3');
  candidates.forEach((b,i) => {
    const s = r.status[i];
    const prior = r.kept.filter(k => k[4] > b[4]);
    const peak = prior.length ? Math.max(...prior.map(k => iou(k,b))).toFixed(2) : '—';
    row(i+1,['P'+(i+1), b[4].toFixed(2), s, peak],
      s.startsWith('검출') ? 'ok' : ['중복','배경'].includes(s) ? 'bad' : 'ink3');
  });
}

export function register() {
  return {
    id:'n_det', version:1, level:'개념 실험', engine:['browser'], slow:false,
    why:'작은 입자는 학습 후보에서, 붙은 입자는 중복 제거에서 빠질 수 있습니다.',
    goal:{t:'양성 앵커 3개로 세 결함을 덮고, 검출 3개·과검 0건 맞추기',
      ok:m => m.covered===3 && m.positives===3 && m.hits===3 && m.fp===0},
    groups:[
      {t:'학습 후보',c:[
        {k:'side',ko:'앵커 한 변',min:4,max:24,step:2,d:16,u:'px'},
        {k:'match',ko:'매칭 IoU',min:.1,max:.9,step:.05,d:.5}]},
      {t:'고정 예측 후처리',c:[
        {k:'cut',ko:'신뢰도 문턱',min:0,max:1,step:.01,d:.4},
        {k:'nms',ko:'NMS IoU',min:0,max:1,step:.05,d:.2}]}],
    presets:[['작은 입자 누락',{}],['이웃까지 제거',{side:12,match:.4,cut:.5}],
      ['중복 잔류',{side:12,match:.4,cut:.5,nms:.9}],['세 입자 분리',{side:12,match:.4,cut:.5,nms:.5}]],
    async run(p,seed,signal) { signal.throwIfAborted(); return detect(p); },
    views:[{t:'양성 앵커',s:'점선 정답 · 격자 8 px',chart:1,d:(c,r)=>scene(c,r,true)},
      {t:'NMS 뒤',s:'점선 정답 · 실선 예측',chart:1,d:(c,r)=>scene(c,r,false)}],
    charts:[{t:'점수순 처리',s:'IoU는 앞서 남긴 상자와 비교',d:decisions}],
    mets:[['covered','앵커가 덮은 결함','개',x=>x,1],['positives','양성 앵커','개',x=>x,-1],
      ['hits','검출','개',x=>x,1],['duplicates','중복','건',x=>x,-1],['fp','과검','건',x=>x,-1]],
    code:p=>`from itertools import product
truth = ${JSON.stringify(truth)}
boxes = ${JSON.stringify(candidates)}
half, match, cut, limit = ${p.side/2}, ${p.match}, ${p.cut}, ${p.nms}

def iou(a, b):
    def area(t):
        return (t[2]-t[0])*(t[3]-t[1])
    w, h = [max(0, min(a[i+2], b[i+2])-max(a[i], b[i])) for i in (0, 1)]
    return w*h / (area(a)+area(b)-w*h)

positive = []
for x, y in product(range(8, 73, 8), range(8, 41, 8)):
    s = [iou([x-half, y-half, x+half, y+half], t) for t in truth]
    if max(s) >= match:
        positive.append(s.index(max(s)))
kept, used, dup = [], set(), 0
for box in sorted(boxes, key=lambda b: (-b[4], b[:4])):
    if box[4] < cut or any(iou(box, k) > limit for k in kept):
        continue
    kept.append(box)
    s = [0 if i in used else iou(box, t) for i, t in enumerate(truth)]
    if max(s) >= .5:
        used.add(s.index(max(s)))
    elif any(iou(box, t) >= .5 for t in truth):
        dup += 1
print(f"합성 데이터 · 앵커가 덮은 결함 {len(set(positive))}개 · 양성 앵커 {len(positive)}개")
print(f"검출 {len(used)}개 · 중복 {dup}건 · 과검 {len(kept)-len(used)}건")`,
    limits:['앵커는 자르지 않습니다. 최대 IoU가 기준 이상일 때만 배정하며 동점은 A부터 고릅니다. 강제 배정은 없습니다.',
      '예측은 학습과 독립인 고정 합성 상자입니다. 같은 종류에서 신뢰도 이상을 받고 NMS 기준 초과만 지웁니다.',
      '평가는 남은 정답 중 최대 IoU가 0.5 이상일 때 한 번만 인정합니다. 중복과 배경을 모두 과검으로 셉니다.']
  };
}
