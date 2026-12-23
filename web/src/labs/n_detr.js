// [cx, cy, width, height] on a 100 × 100 px field. Last probability mass is background.
const targets = [[30,45,32,20], [42,45,32,20], [80,65,20,20]];
const classes = [0,1,0];
const queries = [[35,45,32,20], [23,45,32,20], [42,45,32,20], [80,65,20,20]];
const scores = [[.55,.43], [.50,.02], [.63,.04], [.92,.03]];

export function overlap(a,b) {
  let hit = 1, hull = 1;
  for (let k=0;k<2;k++) {
    const l = a[k]-a[k+2]/2, r = a[k]+a[k+2]/2;
    const u = b[k]-b[k+2]/2, v = b[k]+b[k+2]/2;
    hit *= Math.max(0,Math.min(r,v)-Math.max(l,u));
    hull *= Math.max(r,v)-Math.min(l,u);
  }
  const union = a[2]*a[3]+b[2]*b[3]-hit;
  const iou = hit/union;
  return { iou, giou:iou-(hull-union)/hull };
}

// At most 4 queries and 3 targets: enumerate every maximum-cardinality matching.
export function assign(cost) {
  const count = Math.min(cost.length, cost[0]?.length ?? 0);
  let best = {sum:Infinity, pairs:[]};
  function visit(i, pairs, sum) {
    if (pairs.length === count) {
      if (sum < best.sum) best = {sum, pairs};
      return;
    }
    // Visit in query and target order so ties keep the first assignment.
    for (const [j,v] of cost[i].entries()) {
      if (!pairs.some(([,t]) => t === j)) visit(i+1, [...pairs,[i,j]], sum+v);
    }
    if (cost.length-i > count-pairs.length) visit(i+1, pairs, sum);
  }
  visit(0, [], 0);
  return best;
}

export function greedy(cost) {
  const pairs = [];
  let sum = 0;
  const edges = cost.flatMap((row,i)=>row.map((v,j)=>[v,i,j])).sort((a,b)=>a[0]-b[0]);
  for (const [v,i,j] of edges) {
    if (pairs.some(([x,y])=>x===i || y===j)) continue;
    pairs.push([i,j]);
    sum += v;
  }
  return {sum,pairs};
}

export function compare(p) {
  const cells = queries.slice(0,p.queries).map((a,i) => targets.slice(0,p.objects).map((b,j) => {
    const {iou,giou} = overlap(a,b);
    const prob = scores[i][classes[j]];
    const l1 = a.reduce((s,v,k)=>s+Math.abs(v-b[k]),0)/100;
    const cost = p.cls*(1-prob) + p.l1*l1 + p.giou*(1-giou);
    return {iou,giou,prob,l1,cost};
  }));
  const cost = cells.map(row=>row.map(c=>c.cost));
  const optimal = assign(cost), local = greedy(cost);
  const good = path => path.pairs.filter(([i,j])=>cells[i][j].iou>=.5 && cells[i][j].prob>=.4).length;
  return {p,cells,optimal,local,m:{
    missing:p.objects-optimal.pairs.length, good:good(optimal), greedy:good(local),
    minimum:optimal.sum, local:local.sum
  }};
}

function frame(canvas,height) {
  const w = canvas.clientWidth || 340, ratio = window.devicePixelRatio || 1;
  canvas.width = w*ratio;
  canvas.height = height*ratio;
  canvas.style.height = height+'px';
  const ctx = canvas.getContext('2d'), css = getComputedStyle(document.documentElement);
  ctx.scale(ratio,ratio);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.font = '13px "Noto Sans KR",sans-serif';
  return {ctx,w,color:k=>css.getPropertyValue('--'+k).trim()};
}

function matrix(c,r) {
  const {ctx,w,color} = frame(c, 64+r.cells.length*52);
  const left = Math.min(104,w*.32), dx = (w-left)/r.p.objects;
  ctx.fillStyle = color('ink2');
  ctx.fillText('종류별 점수',left/2,13,left-6);
  for (let j=0;j<r.p.objects;j++)
    ctx.fillText(['A 입자','B 흠집','C 입자'][j],left+(j+.5)*dx,13,dx-4);
  r.cells.forEach((row,i)=>{
    const y = 30+52*i;
    ctx.fillStyle = color('ink');
    ctx.fillText('Q'+(i+1),left/2,y+12);
    ctx.fillText(scores[i].map(v=>v.toFixed(2)).join(' / '),left/2,y+32,left-5);
    row.forEach(({cost,iou},j)=>{
      const x = left+dx*j;
      const match = path => path.pairs.some(([a,b])=>a===i && b===j);
      ctx.fillStyle = color(match(r.optimal)?'acc-soft':'fill');
      ctx.fillRect(x+2,y,dx-4,47);
      if (match(r.local)) {
        ctx.strokeStyle = color('warn');
        ctx.strokeRect(x+3,y+1,dx-6,45);
      }
      ctx.fillStyle = color(match(r.optimal)?'acc-t':'ink');
      ctx.fillText(cost.toFixed(2),x+dx/2,y+13,dx-8);
      ctx.fillStyle = color('ink3');
      ctx.fillText('IoU '+iou.toFixed(2),x+dx/2,y+33,dx-7);
    });
  });
  ctx.fillStyle = color('ink2');
  ctx.fillText('점수 순서  입자 / 흠집     ·     칸 위는 비용',w/2,48+52*r.cells.length,w-4);
}

function links(c,r) {
  const {ctx,w,color} = frame(c, 248);
  for (const [k,path] of [r.optimal,r.local].entries()) {
    const top = 38+124*k, x = (i,n) => (i+.5)*w/n;
    ctx.fillStyle = color('ink');
    ctx.fillText((k?'탐욕':'최소 합')+'   '+path.sum.toFixed(2),w/2,top-25);
    path.pairs.forEach(([i,j])=>{
      const cell = r.cells[i][j];
      ctx.strokeStyle = color(cell.iou>=.5 && cell.prob>=.4 ? 'ok':'bad');
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x(i,r.p.queries),top+10);
      ctx.lineTo(x(j,r.p.objects),top+56);
      ctx.stroke();
    });
    for (let i=0;i<r.p.queries;i++) ctx.fillText('Q'+(i+1),x(i,r.p.queries),top);
    for (let j=0;j<r.p.objects;j++) ctx.fillText('ABC'[j],x(j,r.p.objects),top+68);
  }
}

export function register() {
  return {
    id:'n_detr', version:1, level:'개념 실험', engine:['browser'], slow:false,
    why:'가장 싼 한 쌍을 먼저 정하면 다른 입자를 맡을 쿼리가 사라질 수 있습니다.',
    goal:{t:'최소 합은 양호 3쌍, 탐욕은 2쌍 이하로 만들기',ok:m=>m.good===3 && m.greedy<=2 && m.local>m.minimum},
    groups:[{t:'합성 장면',c:[
      {k:'queries',ko:'쿼리 수',min:1,max:4,step:1,d:2,u:'개'},
      {k:'objects',ko:'정답 수',min:1,max:3,step:1,d:3,u:'개'}]},
      {t:'비용 가중치',c:[
        {k:'cls',ko:'분류',min:0,max:5,step:.5,d:.5},
        {k:'l1',ko:'L1',min:0,max:8,step:.5,d:5},
        {k:'giou',ko:'GIoU',min:0,max:4,step:.5,d:2}]}],
    presets:[['쿼리 부족',{}],['위치 위주',{queries:4}],['분류 위주',{queries:4,cls:5,l1:0,giou:0}],
      ['세 쌍 배정',{queries:4,cls:2,l1:2,giou:1}]],
    async run(p,seed,signal) { signal.throwIfAborted(); return compare(p); },
    views:[{t:'비용 행렬',s:'파랑 최소 합 · 테두리 탐욕',chart:1,d:matrix},
      {t:'일대일 연결',s:'초록 양호 · 빨강 미달',chart:1,d:links}],
    charts:[],
    mets:[['missing','미배정 정답','개',x=>x,-1],['good','최소 합 양호','쌍',x=>x,1],
      ['greedy','탐욕 양호','쌍',x=>x,1],['minimum','최소 비용','',x=>x.toFixed(2),-1],
      ['local','탐욕 비용','',x=>x.toFixed(2),-1]],
    code:p=>`from itertools import permutations
q = ${JSON.stringify(queries.slice(0,p.queries))}
t = ${JSON.stringify(targets.slice(0,p.objects))}
scores = ${JSON.stringify(scores)}
def cost(i, j):
    a, b = q[i], t[j]
    hit = hull = 1
    for k in range(2):
        l, r = a[k]-a[k+2]/2, a[k]+a[k+2]/2
        u, v = b[k]-b[k+2]/2, b[k]+b[k+2]/2
        hit *= max(0, min(r,v)-max(l,u))
        hull *= max(r,v)-min(l,u)
    union = a[2]*a[3]+b[2]*b[3]-hit
    iou = hit/union
    giou = iou-(hull-union)/hull
    prob = scores[i][[0,1,0][j]]
    l1 = sum(abs(x-y) for x,y in zip(a,b))/100
    return ${p.cls}*(1-prob)+${p.l1}*l1+${p.giou}*(1-giou), iou >= .5 and prob >= .4

n = min(len(q), len(t))
edges = {(i,j):cost(i,j) for i in range(len(q)) for j in range(len(t))}
paths = [sorted(zip(a,b)) for a in permutations(range(len(q)),n)
         for b in permutations(range(len(t)),n)]
def total(path):
    return sum(edges[e][0] for e in path)
def good(path):
    return sum(edges[e][1] for e in path)
best = min(paths, key=lambda a:(total(a), a))
local = []
for i,j in sorted(edges, key=lambda e:edges[e][0]):
    if all(i!=x and j!=y for x,y in local):
        local.append((i,j))
print(f"합성 데이터 · 미배정 정답 {len(t)-n}개")
print(f"최소 합 양호 {good(best)}쌍 · 최소 비용 {total(best):.2f}")
print(f"탐욕 양호 {good(local)}쌍 · 탐욕 비용 {total(local):.2f}")`,
    limits:['한 쿼리당 상자 하나입니다. 가능한 쌍 수부터 채웁니다. 남는 정답은 비용에 넣지 않습니다.',
      '100×100 px 영상의 중심과 크기를 정규화합니다. IoU 0.5 이상이고 해당 종류 점수가 0.4 이상이면 양호입니다. 최종 분류 정확도는 아닙니다.',
      '고정된 합성 예측입니다. 가중치가 다르면 비용 크기를 직접 비교할 수 없습니다. 같은 비용에 여러 배정이 가능할 수 있습니다.']
  };
}
