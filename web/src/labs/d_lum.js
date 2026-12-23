const white=[.3127,.329,100];

export function xyz([x,y,Y]) {
  if(y<=0) throw new RangeError('색도 y가 양수여야 합니다');
  return [x*Y/y,Y,(1-x-y)*Y/y];
}
export function xyY([X,Y,Z]) {
  const sum=X+Y+Z;
  return sum>0 ? [X/sum,Y/sum,Y] : null;
}
export function uv([x,y]) {
  const d=3-2*x+12*y;
  return [4*x/d,9*y/d];
}
export function fromUV([u,v]) {
  const d=6*u-16*v+12;
  return [9*u/d,4*v/d];
}
export function labColor(value) {
  const ref=xyz(white);
  const [x,y,z]=xyz(value).map((v,i)=>{
    const t=v/ref[i], d=6/29;
    return t>d**3 ? Math.cbrt(t) : t/(3*d*d)+4/29;
  });
  return [116*y-16,500*(x-y),200*(y-z)];
}

export function fit(rows,offset) {
  const span=rows.at(-1)[1]-offset;
  let num=0,den=0;
  for(const [g,y] of rows) if(g>0 && g<1 && y>offset) {
    num+=Math.log(g)*Math.log((y-offset)/span);
    den+=Math.log(g)**2;
  }
  if(!den) throw new RangeError('피팅할 중간 계조가 없습니다');
  return num/den;
}
export function uniform(values) {
  return 100*Math.min(...values)/Math.max(...values);
}

function patch(x,y) {
  return Math.exp(-((x-.75)**2+(y-.25)**2)/.018);
}
export function measure(p) {
  const offset=p.method==='black'?p.black:0;
  const rows=Array.from({length:p.steps},(_,i)=>{
    const g=i/(p.steps-1);
    return [g,p.black+200*g**p.gamma];
  });
  const gamma=fit(rows,offset), n=Number(p.grid);
  const fitted=Array.from({length:101},(_,i)=>[i/100,offset+(rows.at(-1)[1]-offset)*(i/100)**gamma]);
  const Y=a=>p.black+200*(1-.16*a);
  const sample=Array.from({length:n*n},(_,i)=>patch((i%n)/(n-1),Math.floor(i/n)/(n-1)));
  const map=Float64Array.from({length:97*97},(_,i)=>Y(patch(i%97/96,(i/97|0)/96)));
  const a=Math.max(...sample);
  const color=[white[0]+a*p.tint/1000,white[1]-a*p.tint/2000,Y(a)];
  const [u,v]=uv(color), [L,A,B]=labColor(color);
  const ref=labColor([white[0],white[1],Y(0)]);
  const U=uniform(sample.map(Y));
  return {p,map,rows,fitted,n,m:{gamma,err:Math.abs(gamma-p.gamma),U,gap:U-uniform(map),
    reads:n*n+p.steps,x:color[0],y:color[1],Y:color[2],u,v,de:Math.hypot(L-ref[0],A-ref[1],B-ref[2])}};
}

function python(p) {
  return `import numpy as np
black, gamma, count, n, tint = ${p.black}, ${p.gamma}, ${p.steps}, ${p.grid}, ${p.tint}
g = np.linspace(0,1,count)
ramp = black+200*g**gamma
b = ramp[0] if "${p.method}"=="black" else 0
t = np.log(g[1:-1])
fit = t @ np.log((ramp[1:-1]-b)/(ramp[-1]-b))/(t @ t)

def panel(size):
    y,x = np.indices((size,size))/(size-1)
    a = np.exp(-((x-.75)**2+(y-.25)**2)/.018)
    Y = black+200*(1-.16*a)
    return 100*Y.min()/Y.max(), a.max(), Y.min()

U,a,Y = panel(n)
x,y = .3127+a*tint/1000, .329-a*tint/2000
d = 3-2*x+12*y
def xyz(x,y,Y):
    return np.array([x, y, 1-x-y])*Y/y

def lab(x,y,Y):
    t = xyz(x,y,Y)/xyz(.3127,.329,100)
    h = 6/29
    X,Y,Z = np.where(t>h**3,np.cbrt(t),t/(3*h*h)+4/29)
    return np.array([116*Y-16,500*(X-Y),200*(Y-Z)])

de = np.linalg.norm(lab(x,y,Y)-lab(.3127,.329,black+200))
print(f"합성 데이터 · 피팅 감마 {fit:.3f} · 감마 오차 {abs(fit-gamma):.3f}")
print(f"균일도 {U:.2f} % · 균일도 오차 {U-panel(97)[0]:.2f} %p · 측정 수 {count+n*n} 회")
print(f"x {x:.5f} · y {y:.5f} · 최저 휘도 {Y:.2f} cd/m²")
print(f"u′ {4*x/d:.5f} · v′ {9*y/d:.5f} · ΔE76 {de:.2f}")`;
}

// Use identical spacing on both axes for chromaticity differences.
function chromaticity(canvas,r) {
  const w=canvas.clientWidth || 320, ratio=window.devicePixelRatio || 1;
  canvas.width=canvas.height=Math.round(w*ratio);
  canvas.style.height=w+'px';
  const ctx=canvas.getContext('2d'), style=getComputedStyle(document.documentElement);
  const color=k=>style.getPropertyValue('--'+k).trim();
  const [u0,v0]=uv(white), mid=w/2, scale=(w-60)/.05;
  const x=mid+(r.m.u-u0)*scale, y=mid-(r.m.v-v0)*scale;
  ctx.save();
  ctx.scale(ratio,ratio);
  ctx.font='12px "Noto Sans KR",sans-serif';
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  for(let i=-2;i<=2;i++) {
    const d=scale*i/100;
    ctx.strokeStyle=color(i?'line':'ink3');
    ctx.beginPath();
    ctx.moveTo(mid+d,24);ctx.lineTo(mid+d,w-24);
    ctx.moveTo(24,mid-d);ctx.lineTo(w-24,mid-d);
    ctx.stroke();
    ctx.fillStyle=color('ink2');
    ctx.fillText(String(i*10),mid+d,w-11);
    ctx.fillText(String(i*10),12,mid-d);
  }
  ctx.fillText('Δv′',22,11);
  ctx.fillText('Δu′',w-17,w-11);
  ctx.strokeStyle=color('acc');
  ctx.lineWidth=2;
  ctx.beginPath();ctx.moveTo(mid,mid);ctx.lineTo(x,y);ctx.stroke();
  ctx.fillStyle=color('acc');
  ctx.beginPath();ctx.arc(x,y,4,0,2*Math.PI);ctx.fill();
  ctx.strokeStyle=color('warn');
  ctx.beginPath();ctx.arc(mid,mid,7,0,2*Math.PI);ctx.stroke();
  ctx.restore();
}

export function register({paint,plot}) {
  const two=x=>x.toFixed(2), three=x=>x.toFixed(3), five=x=>x.toFixed(5);
  return {
    id:'d_lum',version:1,engine:['browser'],slow:false,level:'개념 실험',
    why:'검은 화면에서도 빛이 납니다. 계조 곡선과 백색면의 어두운 부분을 제한된 측정으로 확인하세요.',
    groups:[{t:'합성 패널',c:[
      {k:'gamma',ko:'실제 감마',min:1.6,max:2.8,step:.1,d:2.2},
      {k:'black',ko:'흑색 휘도',min:0,max:10,step:.5,d:4,u:'cd/m²'},
      {k:'tint',ko:'국소 x 변화',min:-20,max:20,step:2,d:12,u:'×10⁻³'}
    ]},{t:'측정 계획',c:[
      {k:'method',ko:'암부 처리',seg:[['zero','0 가정'],['black','흑색 차감']],d:'zero'},
      {k:'steps',ko:'계조 점 수',min:5,max:17,step:2,d:9,u:'점'},
      {k:'grid',ko:'백색면 격자',seg:[['3','3×3'],['5','5×5'],['9','9×9']],d:'3'}
    ]}],
    presets:[['성긴 격자',{}],['암부 보정과 25점',{grid:'5',method:'black'}],['촘촘한 측정',{grid:'9',method:'black'}]],
    goal:{t:'기본 패널 · 34회 이내, 감마 오차 ≤ 0.02, 균일도 오차 ≤ 1%p',
      ok:(m,p)=>p.black===4 && p.gamma===2.2 && p.tint===12 && m.reads<=34 && m.err<=.02 && m.gap<=1},
    async run(p,seed,signal){signal.throwIfAborted();return measure(p);},
    views:[{t:'백색면 휘도',s:'어두울수록 낮음 · 십자 표본',d(c,r){
      const step=96/(r.n-1);
      paint(c,97,97,i=>{
        const x=i%97,y=i/97|0;
        const dx=Math.abs(x-step*Math.round(x/step)),dy=Math.abs(y-step*Math.round(y/step));
        if(!dx && dy<=2 || !dy && dx<=2) return [255,136,44];
        const t=(r.map[i]-160)/50;
        return [20+168*t,38+185*t,60+180*t];
      });
    }},{t:'D65에서의 이동',s:'색도 차 × 1000',chart:1,d:chromaticity}],
    charts:[{t:'계조와 휘도',s:'주황 측정 · 강조색 피팅',d(c,r,base){
      plot(c,{x:[0,1],y:[0,220],xt:[0,.25,.5,.75,1],yt:[0,50,100,150,200],xl:'입력 비율 → 휘도 (cd/m²)',
        s:[...(base?[{p:base.fitted,c:'--ink3',dash:[4,4]}]:[]),{p:r.rows,c:'--warn',w:4},{p:r.fitted,c:'--acc'}]});
    }}],
    mets:[['gamma','피팅 감마','',three,1],['err','감마 오차','',three,-1],
      ['U','균일도','%',two,1],['gap','균일도 오차','%p',two,-1],['reads','측정 수','회',x=>x,-1],
      ['x','x','',five,1],['y','y','',five,1],['Y','최저 휘도','cd/m²',two,1],
      ['u','u′','',five,1],['v','v′','',five,1],['de','ΔE76','',two,-1]],
    code:python,
    limits:['합성 데이터 · 정상 위치에서 잡음 없는 단일 멱함수를 측정합니다. 양 끝은 정규화에 쓰고 중간 계조의 로그 기울기를 맞춥니다.',
      '별도 백색면 격자에서 최저/최고를 구합니다. 오차 기준은 같은 97×97점 전체입니다. 계조와 격자의 측정은 중복해도 각각 셉니다.',
      '색도와 ΔE76은 표본 중 가장 어두운 곳 기준입니다. D65 기준백 Yₙ=100 cd/m²로 두 위치를 Lab으로 바꿔 정상 백색과 비교합니다. 화면은 휘도만 강조합니다.']
  };
}
