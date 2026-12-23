const onset = 144, end = 720;
const mean = a => a.reduce((s,x) => s+x,0)/a.length;

export function normalStream(seed) {
  const u = () => ((seed = (Math.imul(1664525,seed)+1013904223)>>>0)+.5)/2**32;
  return () => Math.sqrt(-2*Math.log(u()))*Math.cos(2*Math.PI*u());
}

export function reference(p,h) {
  const age = Math.max(0,h-onset)/(end-onset);
  const a = 1-(age*p.loss+(h>=onset ? p.step : 0))/100;
  const z = age*p.focus;
  const sharp = 2**(-((2*z/2.2)**2));
  const contrast = 100*a*Math.sqrt(sharp);
  // The 100 calibrated sites have distinct minimum detectable contrast levels.
  let hits = 0;
  for (let i=0;i<100;i++) if (contrast>=80.1+.2*i) hits++;
  return {h, a, z, sharp, contrast, hits, signal:10000*a, shot:Math.sqrt(10000*a)};
}

export function ewVariance(lambda,i) {
  return lambda/(2-lambda)*(1-(1-lambda)**(2*i));
}

export function update(previous,x,lambda,i) {
  const ew = lambda*x+(1-lambda)*previous;
  const bound = 3*Math.sqrt(ewVariance(lambda,i));
  return {ew,bound,sAlarm:Math.abs(x)>3,eAlarm:Math.abs(ew)>bound};
}

export function matchTools(pairs,correction) {
  const diff = pairs.map(([a,b])=>b-a);
  const bias = mean(diff);
  const half = 2.262157162854099*Math.sqrt(diff.reduce((s,x)=>s+(x-bias)**2,0)/90);
  return {bias,half,residual:bias-correction};
}

export function monitor(p,seed=7) {
  const draw = normalStream(seed);
  const pairs = Array.from({length:10},(_,i)=>[980+4*i+draw(),984+4*i+draw()]);
  const {bias,half,residual} = matchTools(pairs,p.correction);
  // Draw every hour even for sparse schedules so coincident measurements agree.
  const rows = [];
  for (let h=1;h<=end;h++) {
    const noise = 2*draw();
    if (h%p.interval) continue;
    const point = reference(p,h);
    rows.push({...point,value:point.contrast+noise});
  }
  const mixed = p.baseline==='mixed';
  const center = mixed ? mean(rows.map(r=>r.contrast)) : 100;
  const sd = Math.sqrt(4+(mixed ? mean(rows.map(r=>(r.contrast-center)**2)) : 0));
  let last = 0;
  rows.forEach((r,j)=>{
    r.x = (r.value-center)/sd;
    Object.assign(r,update(last,r.x,p.lambda,j+1));
    last = r.ew;
  });
  const first = key => rows.find(r=>r[key])?.h ?? 0;
  const final = rows.at(-1);
  return {p,rows,center,sd,pairs,m:{
    shewhart:first('sAlarm'),ewma:first('eAlarm'),minutes:5*rows.length,
    bias,half,residual,hits:final.hits,signal:final.signal,shot:final.shot
  }};
}

function controlPlot(plot,c,r,ew) {
  const key = ew ? 'ew' : 'x', alarm = ew ? 'eAlarm' : 'sAlarm';
  const points = r.rows.map(row=>[row.h/24,row[key]]);
  const hit = r.rows.findIndex(row=>row[alarm]);
  const limit = sign => ({p:r.rows.map(row=>[row.h/24,sign*(ew ? row.bound : 3)]),
    c:'--warn',dash:[5,3]});
  const peak = Math.max(ew ? r.rows.at(-1).bound : 3,...points.map(([,v])=>Math.abs(v)));
  const max = Math.ceil(peak*2)/2;
  plot(c,{x:[0,30],xt:[0,6,12,18,24,30],y:[-max,max],yt:[-max,0,max],xl:'경과 시간 (일)',
    dot:hit<0 ? null : points[hit],s:[limit(1),limit(-1),
      {p:[[6,-max],[6,max]],c:'--ink3',dash:[2,4]},{p:points,c:'--acc'}]});
}

function matching(c,{m,p,center,sd,pairs}) {
  const w=c.clientWidth||340,scale=window.devicePixelRatio||1;
  c.width=w*scale;c.height=230*scale;c.style.height='230px';
  const ctx=c.getContext('2d'),css=getComputedStyle(document.documentElement);
  const color=k=>css.getPropertyValue('--'+k).trim();
  ctx.scale(scale,scale);
  ctx.font='13px "Noto Sans KR",sans-serif';
  ctx.textBaseline='middle';
  const limit=Math.ceil(Math.max(2,Math.abs(m.bias)+m.half,Math.abs(m.residual)+m.half,
    ...pairs.flatMap(([a,b])=>[Math.abs(b-a),Math.abs(b-a-p.correction)])));
  const x=v=>w/2+v*(w-24)/(2*limit);
  for(const [i,value] of [m.bias,m.residual].entries()) {
    const y=48+78*i,lo=value-m.half,hi=value+m.half;
    ctx.fillStyle=color('fill');ctx.fillRect(x(-1.5),y-18,x(1.5)-x(-1.5),42);
    for(const v of [-1.5,0,1.5]) {
      ctx.fillStyle=color(v?'warn':'ink3');ctx.fillRect(x(v),y-18,1,42);
    }
    ctx.fillStyle=color('ink');
    ctx.fillText((i?'보정 후':'보정 전')+'   '+value.toFixed(2)+' DN   ['+lo.toFixed(2)+', '+hi.toFixed(2)+']',3,y-35,w-6);
    ctx.fillStyle=color('ink3');
    for(const [a,b] of pairs) ctx.fillRect(x(b-a-i*p.correction)-1,y+10,2,8);
    ctx.fillStyle=color(i && Math.abs(value)+m.half<=1.5?'ok':'acc');
    ctx.fillRect(x(lo),y-1.5,x(hi)-x(lo),3);
    ctx.beginPath();ctx.arc(x(value),y,5,0,7);ctx.fill();
  }
  ctx.fillStyle=color('ink2');
  ctx.fillText('−'+limit+' DN',2,174);
  ctx.textAlign='center';ctx.fillText('허용 ±1.5 DN',w/2,174);
  ctx.textAlign='right';ctx.fillText(limit+' DN',w-2,174);
  ctx.fillStyle=color('line2');ctx.fillRect(2,191,w-4,1);
  ctx.textAlign='left';ctx.fillStyle=color('ink');
  ctx.fillText('관리도 기준   중심 '+center.toFixed(2)+' DN  ·  σ '+sd.toFixed(2)+' DN',2,212,w-4);
}

function code(p) {
  return `from math import log, sqrt, cos, pi
from statistics import mean, stdev

loss, focus, step = ${p.loss}, ${p.focus}, ${p.step}
dt, lam, correction = ${p.interval}, ${p.lambda}, ${p.correction}
state = 7
def uniform():
    global state
    state = (1664525*state+1013904223) % 2**32
    return (state+.5)/2**32

def noise():
    return sqrt(-2*log(uniform()))*cos(2*pi*uniform())

pairs = [(980+4*i+noise(),984+4*i+noise()) for i in range(10)]
diff = [b-a for a,b in pairs]
bias = mean(diff)
half = 2.262157162854099*stdev(diff)/sqrt(10)
rows = []
for h in range(1,721):
    e = 2*noise()
    if h % dt:
        continue
    age = max(0,h-144)/576
    a = 1-(age*loss+step*(h>=144))/100
    sharp = 2**(-((2*age*focus/2.2)**2))
    contrast = 100*a*sqrt(sharp)
    rows.append((h,contrast,e))
mu, sd = 100, 2
if "${p.baseline}" == "mixed":
    mu = mean(v for h,v,e in rows)
    sd = sqrt(4+mean((v-mu)**2 for h,v,e in rows))
z = 0
s = w = None
for i,(h,v,e) in enumerate(rows,1):
    x = (v+e-mu)/sd
    z = lam*x+(1-lam)*z
    limit = 3*sqrt(lam/(2-lam)*(1-(1-lam)**(2*i)))
    if abs(x)>3 and s is None:
        s = h
    if abs(z)>limit and w is None:
        w = h
def alarm(h):
    return f"{h} h" if h else "없음"
print(f"합성 데이터 · Shewhart 첫 경보 {alarm(s)}, EWMA 첫 경보 {alarm(w)}")
print(f"점검 시간 {len(rows)*5}분 · 기준 중심 {mu:.2f} DN · σ {sd:.2f} DN")
print(f"B−A 평균 {bias:.2f} DN · 95% 반폭 {half:.2f} DN · 보정 잔차 {bias-correction:.2f} DN")
print(f"보정 구간 [{bias-correction-half:.2f}, {bias-correction+half:.2f}] DN")
print(f"마지막 신호 {10000*a:.1f} e⁻ · 광자 잡음 {sqrt(10000*a):.2f} e⁻")
print("마지막 검출",sum(contrast>=80.1+.2*i for i in range(100)),"개")`;
}

export function register({plot}) {
  const alarm = h=>h ? h+' h' : '없음', fmt = v=>v.toFixed(2);
  const chart = ew=>({t:ew?'EWMA 점수':'Shewhart 점수',
    s:'점선은 한계 · 점은 첫 경보',chart:1,d(c,r){controlPlot(plot,c,r,ew);}});
  return {
    id:'p_drift',version:1,engine:['browser'],level:'개념 실험',slow:false,
    why:'합성 기준 웨이퍼를 30일간 점검합니다. 기본 변화에서 6일째 이후 첫 경보와 설비 보정 구간을 맞추세요.',
    goal:{t:'기본 변화 · EWMA 14일 이내 · 점검 ≤150분 · 보정 구간 ±1.5 DN',
      ok:(m,p)=>p.loss===8 && p.focus===.6 && !p.step && p.baseline==='clean' &&
        m.ewma>=onset && m.ewma<=336 && m.minutes<=150 && Math.abs(m.residual)+m.half<=1.5},
    groups:[{t:'6일째부터의 변화',c:[
      {k:'loss',ko:'점진 광량 감소',min:0,max:20,step:1,d:8,u:'%'},
      {k:'focus',ko:'초점 이동',min:0,max:1.2,step:.1,d:.6,u:'µm'},
      {k:'step',ko:'즉시 광량 단차',min:0,max:12,step:1,d:0,u:'%'}]},
    {t:'관리도와 매칭',c:[
      {k:'interval',ko:'표본 간격',min:6,max:36,step:6,d:36,u:'h'},
      {k:'lambda',ko:'EWMA 가중치',min:.05,max:1,step:.05,d:.8},
      {k:'baseline',ko:'관리 기준',seg:[['clean','정상기'],['mixed','변화 혼입']],d:'clean'},
      {k:'correction',ko:'B에서 뺄 값',min:0,max:8,step:.5,d:0,u:'DN'}]}],
    presets:[['느린 변화',{}],['정상 유지',{loss:0,focus:0}],['갑작스러운 단차',{loss:0,focus:0,step:10,interval:12}],
      ['변화까지 학습',{baseline:'mixed',interval:24,lambda:.4}],['하루 한 번',{interval:24,lambda:.4,correction:4.5}]],
    async run(p,seed,signal){signal.throwIfAborted();return monitor(p,seed);},
    views:[chart(false),chart(true)],
    mets:[['shewhart','Shewhart 첫 경보','',alarm,-1],['ewma','EWMA 첫 경보','',alarm,-1],
      ['minutes','점검 시간','분',v=>v,-1],['hits','마지막 검출','개',v=>v,1],
      ['signal','마지막 신호','e⁻',v=>v.toFixed(1),1],['shot','광자 잡음','e⁻',fmt,-1],
      ['bias','B−A 평균','DN',fmt,-1],['half','95% 반폭','DN',fmt,-1],['residual','보정 잔차','DN',fmt,-1]],
    charts:[{t:'기준 웨이퍼 · 시작값 대비',s:'파랑 광량 · 주황 선명도 · 초록 검출 수',d(c,r){
      const series = (c,fn,dash)=>({p:r.rows.map(v=>[v.h/24,fn(v)]),c,dash});
      plot(c,{x:[0,30],xt:[0,6,12,18,24,30],y:[0,1.1],yt:[0,.5,1],yf:v=>v*100+'%',xl:'경과 시간 (일)',
        s:[series('--acc',v=>v.a),series('--warn',v=>v.sharp,[6,3]),series('--ok',v=>v.hits/100,[2,3])]});
    }},{t:'설비 매칭 · B−A (DN)',s:'눈금 10쌍 · 점은 평균 · 막대는 95% 구간',d:matching}],
    code,limits:[
      '6일째부터 광량 단차와 선형 감소를 시작합니다. 초점도 선형으로 움직입니다. 밝기는 1000 DN, 전자는 10000 e⁻에서 시작합니다. 광자 잡음은 포아송 표준편차입니다.',
      '선명도는 반치폭 2.2 µm의 합성 응답입니다. 대비는 100 DN × 광량비 × √선명도입니다. 기준 100개의 필요 대비는 80.1~99.9 DN입니다. 검출 수는 잡음 없는 비교입니다.',
      '관리도는 별도의 대비 측정값을 씁니다. 독립 정규 반복 오차 σ=2 DN, 양측 3σ, EWMA 초기값 0입니다. 변화 혼입은 같은 기간의 기대 평균과 혼합 분산으로 한계를 잡은 반례입니다.',
      '경보는 시작부터의 시간입니다. 144 h 전은 오경보이며 미발생은 없음입니다. 점검당 5분이며 매칭 시험은 별도입니다. 과제는 정상기 기준을 씁니다.',
      '별도 시료 10쌍의 차이는 독립 정규입니다. 고정 보정량을 뺀 평균의 t 구간입니다. 이 자료로 보정량을 골랐다면 새 시료로 다시 검증하세요.']
  };
}
