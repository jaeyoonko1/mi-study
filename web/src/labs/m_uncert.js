const seq=(n,f)=>Array.from({length:n},(_,i)=>f(i));
const sum=a=>a.reduce((s,v)=>s+v,0);
const mean=a=>a[0]+sum(a.map(v=>v-a[0]))/a.length;
const squares=(a,center)=>sum(a.map(v=>(v-center)**2));
const critical=2.262157162854099;

export function components(ms,n) {
  return {
    part:Math.max(0,(ms.part-ms.cross)/(3*n)),
    operator:Math.max(0,(ms.operator-ms.cross)/(10*n)),
    cross:Math.max(0,(ms.cross-ms.repeat)/n),
    repeat:ms.repeat
  };
}

export function agreement([a,b,c,d]) {
  const n=a+b+c+d, observed=(a+d)/n;
  const expected=((a+b)*(a+c)+(c+d)*(b+d))/(n*n);
  return {rate:100*observed,kappa:expected===1 ? null : (observed-expected)/(1-expected)};
}

export function study(p,seed=7) {
  const uniform=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)+.5)/2**32;
  const draw=v=>Math.sqrt(-2*v*Math.log(uniform()))*Math.cos(2*Math.PI*uniform());
  const n=p.reps, repeat=p.repeat/p.reads;
  const truth=seq(10,()=>draw(p.part)), ops=seq(3,()=>draw(p.operator));
  const interaction=seq(30,()=>draw(p.cross));
  const standard=seq(10,()=>p.bias+draw(repeat));
  const table=[0,0,0,0];
  const cells=interaction.map((u,i)=>{
    const x=truth[Math.floor(i/3)];
    return seq(n,()=>{
      const y=x+p.bias+ops[i%3]+u+draw(repeat);
      table[2*+(Math.abs(x)>p.tolerance/2) + +(Math.abs(y)>p.tolerance/2)]++;
      return y;
    });
  });
  const means=cells.map(mean);
  const part=truth.map((_,i)=>mean(means.slice(i*3,i*3+3)));
  // Center within part first. Identical readings then have exactly zero residual.
  const centered=means.map((x,i)=>x-part[Math.floor(i/3)]);
  const op=ops.map((_,j)=>mean(centered.filter((_,i)=>i%3===j)));
  const ms={
    part:3*n*squares(part,mean(part))/9,
    operator:10*n*squares(op,0)/2,
    cross:n*sum(centered.map((v,i)=>(v-op[i%3])**2))/18,
    repeat:sum(cells.map((a,i)=>squares(a,means[i])))/(30*(n-1))
  };
  const v=components(ms,n), grr=Math.sqrt(v.repeat+v.operator+v.cross);
  const pv=Math.sqrt(v.part), total=Math.hypot(grr,pv);
  const bias=mean(standard), half=critical*Math.sqrt(squares(standard,bias)/90);
  const {rate,kappa}=agreement(table);
  return {p,truth,means,data:cells.flat(),ms,v,table,standard,bias,m:{
    grr,study:total ? 100*grr/total : -1,pv:total ? 100*pv/total : -1,
    tol:600*grr/p.tolerance,ndc:grr ? 1.41*pv/grr : -1,
    bias:Math.abs(bias),half,rate,kappa:kappa??-2,count:30*n*p.reads
  }};
}

function varianceBars(c,r,base) {
  const w=c.clientWidth||320,ratio=window.devicePixelRatio||1;
  c.width=w*ratio;c.height=254*ratio;c.style.height='254px';
  const ctx=c.getContext('2d'),css=getComputedStyle(document.documentElement);
  const color=k=>css.getPropertyValue('--'+k).trim();
  ctx.scale(ratio,ratio);
  ctx.font='13px "Noto Sans KR",sans-serif';
  const names={repeat:'반복',operator:'측정자',cross:'교호',part:'부품'};
  Object.entries(names).forEach(([k,label],i)=>{
    const y=17+44*i;
    const setting=k==='repeat' ? r.p.repeat/r.p.reads : r.p[k];
    const max=Math.max(.01,setting,r.v[k],base?.v[k]||0);
    ctx.fillStyle=color('ink');ctx.textAlign='left';
    ctx.fillText(label,2,y);
    ctx.textAlign='right';
    ctx.fillText(setting.toFixed(3)+' → '+r.v[k].toFixed(3)+' nm²',w-2,y,w-75);
    ctx.fillStyle=color('fill');ctx.fillRect(2,y+9,w-4,9);
    ctx.fillStyle=color(k==='part'?'ok':'acc');ctx.fillRect(2,y+9,(w-4)*r.v[k]/max,9);
    ctx.fillStyle=color('warn');ctx.fillRect(1+(w-4)*setting/max,y+6,2,15);
    if(base) {
      ctx.strokeStyle=color('ink3');
      ctx.strokeRect(2,y+8,(w-4)*base.v[k]/max,11);
    }
  });
  ctx.fillStyle=color('ink');ctx.textAlign='left';
  ctx.fillText('표준 편향 '+r.bias.toFixed(3)+' nm',2,192);
  ctx.fillText('95% 구간 '+(r.bias-r.m.half).toFixed(3)+'  ~  '+(r.bias+r.m.half).toFixed(3)+' nm',2,213);
  const [pass,reject,escape,fail]=r.table;
  ctx.fillStyle=color('ink2');
  ctx.fillText('기준 합격 '+(pass+reject)+'회 중 오판 '+reject+'회',2,239,w/2-6);
  ctx.fillText('기준 불합격 '+(escape+fail)+'회 중 오판 '+escape+'회',w/2+2,239,w/2-6);
}

function code(p) {
  return `import numpy as np
from math import sqrt, log, cos, pi
P,O,I,E = ${p.part},${p.operator},${p.cross},${p.repeat}  # nm²
n,b,T = ${p.reps},${p.bias},${p.tolerance}
reads = ${p.reads}
E /= reads
state = 7
def u():
    global state
    state = (1664525*state+1013904223) % 2**32
    return (state+.5)/2**32
def draw(v,count):
    return np.array([sqrt(-2*v*log(u()))*cos(2*pi*u()) for _ in range(count)])
x,o = draw(P,10),draw(O,3)
interaction = draw(I,30).reshape(10,3)
standard = b+draw(E,10)
y = (x[:,None]+b+o+interaction)[:,:,None]+draw(E,30*n).reshape(10,3,n)
def avg(a):
    return a[...,0]+(a-a[...,:1]).mean(-1)
cell = avg(y)
part = avg(cell)
centered = cell-part[:,None]
op = avg(centered.T)
mp,mo = 3*n*np.sum((part-avg(part))**2)/9,10*n*np.sum(op**2)/2
mi = n*np.sum((centered-op)**2)/18
me = np.sum((y-cell[:,:,None])**2)/(30*(n-1))
vp,vo,vi = np.maximum(0,[(mp-mi)/(3*n),(mo-mi)/(10*n),(mi-me)/n])
g = sqrt(me+vo+vi)
pv = sqrt(vp)
total = np.hypot(g,pv)
print(f"합성 데이터 · 부품 판독 {30*n*reads}회 · GRR {g:.3f} nm · 공차 대비 {600*g/T:.2f}%")
if total:
    print(f"연구 %GRR {100*g/total:.2f}% · 연구 %PV {100*pv/total:.2f}%")
else:
    print("연구 %GRR, 연구 %PV 정의 불가")
print("ndc 원값",f"{1.41*pv/g:.2f}" if g else "정의 불가")
half = 2.262157162854099*standard.std(ddof=1)/sqrt(10)
print(f"표준 편향 {standard.mean():.3f} nm · 절대 편향 {abs(standard.mean()):.3f} nm · 95% 반폭 {half:.3f} nm")
a,d = abs(x[:,None,None])>T/2,abs(y)>T/2
po = (a==d).mean()
pe = a.mean()*d.mean()+(1-a.mean())*(1-d.mean())
print(f"기준 일치율 {po:.2%} · 카파",f"{(po-pe)/(1-pe):.3f}" if pe<1 else "정의 불가")`;
}

export function register({plot}) {
  const pct=x=>x<0?'미정':x.toFixed(2), nm=x=>x.toFixed(3);
  return {
    id:'m_uncert',version:1,level:'개념 실험',engine:['browser'],slow:false,
    why:'합성 데이터에서 측정자 차이와 편향을 구분하세요. 과제는 부품 분산 25 nm², 판독 분산 1 nm², 공차 20 nm를 유지합니다.',
    goal:{t:'부품 판독 ≤ 360회 · 공차 대비 ≤ 22% · 편향 구간 ±0.5 nm 안',
      ok:(m,p)=>p.part===25 && p.tolerance===20 && p.repeat===1 && m.count<=360 &&
        m.tol<=22 && m.bias+m.half<=.5},
    groups:[{t:'모집단 분산',c:[
      {k:'part',ko:'부품',min:0,max:100,step:1,d:25,u:'nm²'},
      {k:'repeat',ko:'반복 · 한 번 판독',min:0,max:4,step:.05,d:1,u:'nm²'},
      {k:'operator',ko:'측정자',min:0,max:4,step:.05,d:1,u:'nm²'},
      {k:'cross',ko:'부품 × 측정자',min:0,max:4,step:.05,d:.5,u:'nm²'}]},
    {t:'10개 부품 × 3명',c:[
      {k:'reps',ko:'조합별 반복',min:2,max:6,step:1,d:3,u:'회'},
      {k:'reads',ko:'평균할 판독 수',min:1,max:8,step:1,d:1,u:'회'},
      {k:'bias',ko:'공통 편향',min:-3,max:3,step:.1,d:1.5,u:'nm'},
      {k:'tolerance',ko:'공차 전체 폭',min:4,max:80,step:2,d:20,u:'nm'}]}],
    presets:[['교차 측정',{}],['비슷한 부품',{part:1}],['경계 시료',{tolerance:8}],
      ['교정 전',{reads:4,operator:.05,cross:.05}],
      ['교정 후',{reads:4,operator:.05,cross:.05,bias:0}]],
    async run(p,seed,signal){signal.throwIfAborted();return study(p,seed);},
    views:[{t:'분산 설정 → 추정',s:'행별 축 · 세로선 설정 · 윤곽 기준',chart:1,d:varianceBars}],
    mets:[['grr','GRR','nm',nm,-1],['study','연구 %GRR','%',pct,-1],['pv','연구 %PV','%',pct,1],
      ['tol','공차 대비','%',pct,-1],['ndc','ndc 원값','',pct,1],['bias','절대 편향','nm',nm,-1],
      ['half','95% 반폭','nm',nm,-1],['rate','기준 일치율','%',pct,1],['kappa','카파','',v=>v===-2?'미정':nm(v),1],
      ['count','부품 판독','회',v=>v,-1]],
    charts:[{t:'측정자별 평균 − 부품 참값 (nm)',s:'A 파랑 · B 주황 · C 초록 · 점선은 공통 편향',d(c,r){
      const diff=r.means.map((x,i)=>x-r.truth[Math.floor(i/3)]);
      const h=Math.ceil(Math.max(1,Math.abs(r.p.bias),...diff.map(Math.abs)));
      plot(c,{x:[1,10],y:[-h,h],xt:[1,3,5,7,10],yt:[-h,0,h],xl:'부품 번호',
        s:[{p:[[1,r.p.bias],[10,r.p.bias]],c:'--ink3',dash:[4,4]},
          ...['--acc','--warn','--ok'].map((c,j)=>({c,p:seq(10,i=>[i+1,diff[i*3+j]])}))]});
    }}],
    code,limits:[
      '과제는 부품 분산 25 nm², 한 번 판독 분산 1 nm², 공차 20 nm에서 풉니다. 독립 판독 K회를 평균하면 반복 분산만 K로 나뉩니다. 부품 판독 예산은 표준 시료를 제외한 30 × 조합별 반복 × K회입니다.',
      '균형 교차 랜덤 효과 모형입니다. 모든 효과는 독립 정규분포입니다. 교호를 합치지 않고 평균제곱의 차이로 추정한 각 음수 분산을 0으로 자릅니다.',
      '연구 기준은 전체 표준편차, 공차 기준은 전체 허용 폭 대비 6 GRR입니다. ndc는 정수화 전 비율입니다. 분모가 0이면 미정입니다. 10%·30%는 관례이며 과제 한계는 별도입니다.',
      '표준 시료 10회는 별도 기준 조건에서 공통 편향과 반복 오차만 포함합니다. 95% 구간은 이 편향의 t 구간입니다. GRR이나 개별 치수의 불확도 구간이 아닙니다.',
      '공칭값에서 ±공차/2 이내를 합격으로 둡니다. 각 측정과 부품 참값의 이진 판정을 대조합니다. 한 종류로만 완전히 일치하면 카파를 정의할 수 없습니다.']
  };
}
