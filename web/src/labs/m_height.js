// The first four points are at the rim. The last point is the centre.
const sites = [[1,0],[0,1],[-1,0],[0,-1],[.5,.5],[-.5,.5],[-.5,-.5],[.5,-.5],[0,0]];
const span = values=>Math.max(...values)-Math.min(...values);
const value = ([a,b,c],x,y)=>a*x+b*y+c;
export function residuals(rows,fit) {
  return rows.map(([x,y,z])=>z-value(fit,x,y));
}

function through([x,y,z],[u,v,w],[s,t,h]) {
  const det=(u-x)*(t-y)-(s-x)*(v-y);
  if (!det) return null;
  const a=((w-z)*(t-y)-(h-z)*(v-y))/det, b=((u-x)*(h-z)-(s-x)*(w-z))/det;
  return [a,b,z-a*x-b*y];
}

export function plane(rows,method) {
  if (method==='ls') {
    const [x,y,z]=[0,1,2].map(j=>rows.reduce((s,r)=>s+r[j],0)/rows.length);
    let xx=0, yy=0, xy=0, xz=0, yz=0;
    for (const [u,v,w] of rows) {
      xx+=(u-x)**2; yy+=(v-y)**2; xy+=(u-x)*(v-y);
      xz+=(u-x)*(w-z); yz+=(v-y)*(w-z);
    }
    const det=xx*yy-xy*xy;
    if (!(det>0)) throw new RangeError('기준점이 한 직선에 있습니다.');
    const a=(xz*yy-yz*xy)/det, b=(yz*xx-xz*xy)/det;
    return [a,b,z-a*x-b*y];
  }
  if (method==='three') {
    const fit=through(...rows.slice(0,3));
    if (!fit) throw new RangeError('지정한 세 점이 한 직선에 있습니다.');
    return fit;
  }
  // Lowest upper support at the projected load. The load lies strictly inside both sample layouts.
  let best=null;
  for(let i=0;i<rows.length;i++) for(let j=0;j<i;j++) for(let k=0;k<j;k++) {
    const fit=through(rows[k],rows[j],rows[i]);
    if (!fit || rows.some(([x,y,z])=>z>value(fit,x,y)+1e-11)) continue;
    if (!best || value(fit,.13,.07)<value(best,.13,.07)) best=fit;
  }
  if (!best) throw new RangeError('세 접점을 갖는 안착면이 없습니다.');
  return best;
}

const methods=['ls','three','seat'];
function measure([tips,rim,mid],metal,method) {
  const e=residuals(tips,plane(tips,method));
  const base=plane(rim,method)[2];
  return { e, gap:span(e), dishing:base-metal, span:span(residuals(mid,plane(mid,method))) };
}

export function height(p) {
  const tips=[], rim=[], mid=[], thickness=[];
  sites.forEach(([x,y],i)=>{
    const tilt=2*x-y, z=p.bow*(1-x*x-y*y);
    const top=50+(i===8?6-p.trim:0)+(i===0?p.burr:0);
    tips.push([x,y,tilt+z/4+top]);
    if (i!==8) rim.push([x,y,tilt+z/20]);
    const t=700+p.thickness*x/2;
    const front=tilt+z+t/2, back=tilt+z-t/2;
    thickness.push(front-back);
    mid.push([x,y,(front+back)/2]);
  });
  const clouds=[tips,rim,mid], metal=p.bow/20-p.dish;
  const all=methods.map(method=>measure(clouds,metal,method));
  const {e,gap,dishing,span:range}=all[methods.indexOf(p.method)];
  return { p,clouds,all,e,metal,m:{
    gap,dishing,span:range,center:tips[8][2]-p.bow/4,
    bow:residuals(mid,plane(mid,'three'))[8],warp:all[0].span,ttv:span(thickness)
  }};
}

function frame(c, h) {
  const w = c.clientWidth || 320, ratio = window.devicePixelRatio || 1;
  c.width = w*ratio;
  c.height = h*ratio;
  c.style.height = h+'px';
  const ctx = c.getContext('2d'), css = getComputedStyle(document.documentElement);
  ctx.scale(ratio,ratio);
  ctx.font = '13px "Noto Sans KR",sans-serif';
  ctx.textBaseline = 'middle';
  return { ctx, w, color: key => css.getPropertyValue('--'+key).trim() };
}

function tips(c,{e,p}) {
  const {ctx,w,color}=frame(c,268);
  const radius=Math.min((w-62)/2,96);
  ctx.textAlign='center';
  ctx.lineWidth=1.5;
  ctx.beginPath(); ctx.arc(w/2,118,radius,0,7);
  ctx.strokeStyle=color('line2'); ctx.stroke();
  sites.forEach(([x,y],i)=>{
    const X=w/2+radius*x, Y=118-radius*y;
    const key=Math.abs(e[i])<1e-10?'ok':e[i]>0?'warn':'acc';
    ctx.fillStyle=color('bg');
    ctx.fillRect(X-23,Y-14,46,28);
    ctx.strokeStyle=color(key);
    ctx.strokeRect(X-23,Y-14,46,28);
    ctx.fillStyle=color('ink');
    ctx.fillText((Math.abs(e[i])<.005?0:e[i]).toFixed(2),X,Y,42);
  });
  ctx.fillStyle=color('ink2');
  ctx.fillText(p.method==='seat'?'초록은 접점 · 음수는 틈':'초록은 기준면 위의 점',w/2,250,w-10);
}

function compare(c,{all,p}) {
  const {ctx,w,color}=frame(c,180);
  ctx.textAlign='center';
  const x=i=>w*(i+.5)/4;
  ['기준','공면도','디싱','휨 범위'].forEach((label,j)=>{
    ctx.fillStyle=color('ink3'); ctx.fillText(label,x(j),15,w/4-5);
  });
  all.forEach(({gap,dishing,span},i)=>{
    const y=50+36*i;
    if (p.method===methods[i]) {ctx.fillStyle=color('acc-soft');ctx.fillRect(0,y-16,w,32);}
    ctx.fillStyle=color('ink');
    ctx.fillText(['최소제곱','3점','안착면'][i],x(0),y,w/4-6);
    ctx.fillStyle=color(gap<=4?'ok':'bad');
    ctx.fillText(gap.toFixed(2)+(gap<=4?' 통과':' 초과'),x(1),y,w/4-4);
    ctx.fillStyle=color('ink');
    ctx.fillText(dishing.toFixed(2),x(2),y,w/4-6);
    ctx.fillText(span.toFixed(2),x(3),y,w/4-6);
  });
  ctx.fillStyle=color('ink3');
  ctx.fillText('공면도만 4 µm 이하인지 비교',w/2,161,w-8);
}

export function register() {
  return {
    id:'m_height',version:1,level:'개념 실험',engine:['browser'],slow:false,
    why:'같은 범프 아홉 개를 놓고 판정이 갈립니다. 실제로 어느 점에 닿고, 가장 큰 틈이 어디인지 확인하세요.',
    goal:{t:'기본 휨·버에서 안착 틈 ≤ 4 µm, 중앙 높이 ≥ 50 µm',
      ok:(m,p)=>p.bow===4 && p.burr===1 && p.method==='seat' && m.gap<=4 && m.center>=50},
    groups:[{t:'기준과 가공',c:[
      {k:'method',ko:'기준면',seg:[['ls','최소제곱'],['three','3점'],['seat','안착면']],d:'ls'},
      {k:'trim',ko:'중앙 범프 제거량',min:0,max:8,step:.5,d:3,u:'µm'},
      {k:'burr',ko:'오른쪽 버 높이',min:0,max:10,step:.5,d:1,u:'µm'}
    ]},{t:'휨과 두께',c:[
      {k:'bow',ko:'중앙 휨',min:-12,max:12,step:1,d:4,u:'µm'},
      {k:'dish',ko:'CMP 중앙 함몰',min:0,max:1,step:.05,d:.4,u:'µm'},
      {k:'thickness',ko:'양끝 두께차',min:0,max:6,step:.5,d:2,u:'µm'}
    ]}],
    presets:[['같은 시료',{}],['접점 확인',{method:'seat'}],['중앙 다듬기',{method:'seat',trim:6}],
      ['과다 제거',{method:'seat',trim:8}],['가장자리 버',{burr:9,trim:6,bow:0}]],
    async run(p,seed,signal){signal.throwIfAborted(); return height(p);},
    views:[{t:'범프 잔차 (µm)',s:'측정 높이 − 기준면',chart:1,d:tips}],
    charts:[{t:'같은 자료의 판정 (µm)',s:'강조한 줄은 현재 기준',d:compare}],
    mets:[['gap','공면도 범위','µm',x=>x.toFixed(2),-1],['center','중앙 높이','µm',x=>x.toFixed(1),1],
      ['dishing','디싱','µm',x=>x.toFixed(3),-1],['span','휨 범위','µm',x=>x.toFixed(2),-1],
      ['bow','Bow','µm',x=>x.toFixed(1),-1],['warp','Warp','µm',x=>x.toFixed(1),-1],
      ['ttv','TTV','µm',x=>x.toFixed(1),-1]],
    code:p=>`import numpy as np
from itertools import combinations

mode, trim, burr = "${p.method}", ${p.trim}, ${p.burr}
bow, dish, dt = ${p.bow}, ${p.dish}, ${p.thickness}
x,y = np.array([(1,0),(0,1),(-1,0),(0,-1),(.5,.5),(-.5,.5),(-.5,-.5),(.5,-.5),(0,0)]).T
A = np.c_[x,y,np.ones(len(x))]
z, tilt = bow*(1-x*x-y*y), 2*x-y
tips = tilt+z/4+50
tips[[0,8]] += [burr,6-trim]
rim = (tilt+z/20)[:8]
front, back = tilt+z+(700+dt*x/2)/2, tilt+z-(700+dt*x/2)/2
mid = (front+back)/2

def plane(v, method):
    B = A[:len(v)]
    if method == "ls":
        return np.linalg.lstsq(B,v,rcond=None)[0]
    if method == "three":
        return np.linalg.solve(B[:3],v[:3])
    candidates = []
    for idx in combinations(range(len(v)),3):
        M = B[list(idx)]
        if abs(np.linalg.det(M)) < 1e-12:
            continue
        f = np.linalg.solve(M,v[list(idx)])
        if np.all(B@f >= v-1e-11):
            candidates.append(f)
    return min(candidates,key=lambda f: np.dot([.13,.07,1],f))

def span(v, method):
    return np.ptp(v-A@plane(v,method))

depth = plane(rim,mode)[2]-(bow/20-dish)
print(f"합성 데이터 · 공면도 범위 {span(tips,mode):.2f} µm, 중앙 높이 {tips[8]-bow/4:.1f} µm")
print(f"디싱 {depth:.3f} µm, 휨 범위 {span(mid,mode):.2f} µm")
print(f"Bow {mid[8]-plane(mid,'three')[2]:.1f} µm, Warp {span(mid,'ls'):.1f} µm")
print(f"TTV {np.ptp(front-back):.1f} µm")`,
    limits:[
      '세 자료는 서로 다른 영역의 합성 표본입니다. 공면도와 휨 범위는 세로 잔차의 최대−최소입니다. 과제의 4 µm는 설명용입니다.',
      '버는 실제 돌기입니다. 안착면은 위에서 닿는 단단한 평면이며 하중점은 정규화 좌표 (0.13, 0.07)입니다. 눌림과 중력 변형은 없습니다.',
      '디싱은 절연막으로 맞춘 면에서 금속 중심을 뺍니다. 음수면 그 면보다 높습니다. Bow는 외곽 3점, Warp는 최소제곱 중간면 기준으로 고정합니다.'
    ]
  };
}
