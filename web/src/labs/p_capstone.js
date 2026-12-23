// Standalone lab bundle. The tests compare the stages with the source labs.
export function phi(x) {
  if (Math.abs(x)>3) {
    // Laplace's continued fraction for the normal tail avoids cancellation.
    const a=Math.abs(x);
    let f=0;
    for (let k=80;k>=1;k--) f=k/(a+f);
    const tail=Math.exp(-a*a/2)/(Math.sqrt(2*Math.PI)*(a+f));
    return x<0 ? tail : 1-tail;
  }
  let term=x,sum=x;
  for(let j=1;j<=48;j++) {
    term*=x*x/(2*j+1);
    sum+=term;
  }
  return .5+Math.exp(-x*x/2)*sum/Math.sqrt(2*Math.PI);
}

export function optics({size,px,na,time}) {
  const margin=500/px-1000/size;
  const mp=Math.ceil(1200000/px)**2/1e6;
  const expo=1000*time*(px/100)**2, bg=.6*expo;
  const width=Math.hypot(.21*436/na,size/4);
  const f=2*phi(px/(2*width))-1;
  const fill=Math.min(1,Math.PI*size**2*f*f/(4*px**2));
  const sd=Math.sqrt(bg+36+1/(12*.12**2));
  return {margin,mp,expo,bg,width,fill,sd,snr:bg/sd,cnr:.27*expo*fill/sd};
}

export function classify(cnr,k,ai) {
  const rule=phi(cnr-k), nuisance=9900*phi(-k);
  const capture=rule*(ai ? .98 : 1), fp=nuisance*(ai ? .1 : 1);
  return {rule,nuisance,capture,fp,review:100*capture+fp,extra:ai ? .02*(100*rule+nuisance) : 0};
}

// One-sided Clopper–Pearson. Start at the observed count and sum downwards.
export function missUpper(n,k) {
  if (k===n) return 1;
  if (!k) return -Math.expm1(Math.log(.05)/n);
  let logChoose=0;
  for(let i=1;i<=k;i++) logChoose+=Math.log((n-i+1)/i);
  let lo=k/n,hi=1;
  for(let j=0;j<55;j++) {
    const p=(lo+hi)/2;
    let term=Math.exp(logChoose+k*Math.log(p)+(n-k)*Math.log1p(-p)),sum=term;
    for(let i=k;i>0;i--) {
      term*=i/(n-i+1)*(1-p)/p;
      sum+=term;
    }
    if (sum>.05) lo=p;
    else hi=p;
  }
  return hi;
}

function captureText(rate) {
  return rate>=.99995 ? '99.99…' : (100*rate).toFixed(2);
}

export function design(p,seed=7) {
  const hw=optics(p), decision=classify(hw.cnr,p.k,p.ai==='on');
  const {capture,fp,review,extra}=decision;
  const ms=p.time+hw.mp/5+extra;
  let missed=0;
  for(let i=0;i<p.n;i++) {
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    if ((seed+.5)/2**32>=capture) missed++;
  }
  const lower=1-missUpper(p.n,missed);
  const checks=[
    ['표본화',hw.margin>0,hw.margin.toFixed(3)+' 주기/µm (양수)'],
    ['예상 Capture',p.target<100 && 100*capture>=p.target,captureText(capture)+'% / ≥'+p.target+'%'],
    ['과검',fp<=p.maxFP,fp.toFixed(2)+' / ≤'+p.maxFP+'건'],
    ['처리 시간',ms<=p.maxTime,ms.toFixed(2)+' / ≤'+p.maxTime+' ms'],
    ['리뷰',review<=p.budget,review.toFixed(2)+' / ≤'+p.budget+'건'],
    ['독립 시험',100*lower>=p.target,(100*lower).toFixed(2)+'% / ≥'+p.target+'%']
  ];
  const blocked=checks.filter(([,ok])=>!ok).map(([label])=>label);
  return {p,hw,decision,checks,blocked,m:{mp:hw.mp,snr:hw.snr,cnr:hw.cnr,capture,fp,review,
    ms,rate:1000/ms,missed,lower,pass:+!blocked.length}};
}

function report(c,{p,m,checks,blocked,decision}) {
  const w=c.clientWidth||340,scale=window.devicePixelRatio||1;
  c.width=w*scale;c.height=362*scale;c.style.height='362px';
  const ctx=c.getContext('2d'),css=getComputedStyle(document.documentElement);
  ctx.scale(scale,scale);
  ctx.font='13px "Noto Sans KR",sans-serif';
  ctx.textBaseline='middle';
  const text=(s,y,key='ink',x=2,width=w-4)=>{
    ctx.fillStyle=css.getPropertyValue('--'+key).trim();
    ctx.fillText(s,x,y,width);
  };
  text(p.size+' nm 검사  ·  '+p.px+' nm/px  ·  NA '+p.na+'  ·  '+p.time+' ms',13);
  text('문턱 '+p.k+'점  ·  '+(p.ai==='on'?'룰 + AI':'룰 단독')+'  ·  결함 시험 '+p.n+'건',37,'ink2');
  text('룰 단독   Capture '+captureText(decision.rule)+'%  ·  과검 '+decision.nuisance.toFixed(2)+'건',65,'acc-t');
  checks.forEach(([label,ok,value],i)=>{
    const y=99+32*i;
    ctx.fillStyle=css.getPropertyValue('--line');ctx.fillRect(2,y-16,w-4,1);
    text(label,y,'ink',2,w*.33-4);
    text(value,y,'ink2',w*.33,w*.52-4);
    text(ok?'충족':'미달',y,ok?'ok':'bad',w*.85,w*.15-2);
  });
  text(blocked.length?'보류  ·  '+blocked.join(' / '):'합성 시험 합격  ·  실측 검증 필요',293,blocked.length?'bad':'ok');
  text('위험   중심 정렬 가정 · 로트별 꼬리 미검증',321,'ink2');
  text('다음 시험   새 로트에서 위치·과검·시간 재측정',345,'ink2');
}

function code(p) {
  return `from math import sqrt, hypot, pi, ceil, erfc
from scipy.special import betaincinv

d, px, na, t = ${p.size}, ${p.px}, ${p.na}, ${p.time}
k, ai, n = ${p.k}, ${p.ai==='on'?'True':'False'}, ${p.n}
target, fp_max, deadline, budget = ${p.target}, ${p.maxFP}, ${p.maxTime}, ${p.budget}
def phi(x):
    return erfc(-x/sqrt(2))/2

margin = 500/px-1000/d
mp = ceil(1200000/px)**2/1e6
E = 1000*t*(px/100)**2
B = .6*E
s = hypot(.21*436/na,d/4)
f = 2*phi(px/(2*s))-1
F = min(1,pi*d*d*f*f/(4*px*px))
sd = sqrt(B+36+1/(12*.12**2))
cnr = .27*E*F/sd
rule, nuisance = phi(cnr-k), 9900*phi(-k)
capture = rule*(.98 if ai else 1)
fp = nuisance*(.1 if ai else 1)
review = 100*capture+fp
ms = t+mp/5+(.02*(100*rule+nuisance) if ai else 0)
state, missed = 7, 0
for i in range(n):
    state = (1664525*state+1013904223) % 2**32
    missed += (state+.5)/2**32 >= capture
lower = 1-betaincinv(missed+1,n-missed,.95) if missed<n else 0
checks = {"표본화":margin>0, "예상 Capture":target<100 and 100*capture>=target,
          "과검":fp<=fp_max, "처리 시간":ms<=deadline,
          "리뷰":review<=budget, "독립 시험":100*lower>=target}
print(f"합성 데이터 · 사양 {d} nm · Capture ≥{target}% · 과검 ≤{fp_max}건")
print(f"1만 곳당 처리 ≤{deadline} ms · 리뷰 ≤{budget}건")
print(f"선택 {px} nm/px · NA {na} · {t} ms · 문턱 {k}점 · AI {ai} · {n}건")
print(f"화소 수 {mp:.2f} MP · 배경 SNR {B/sd:.2f} · 중심 CNR {cnr:.2f}")
def pct(rate):
    return "99.99…%" if rate>=.99995 else f"{rate:.2%}"
print(f"룰 단독 {pct(rule)} · 과검 {nuisance:.2f}건")
print(f"예상 Capture {pct(capture)} · 과검 {fp:.2f}건 · 리뷰 {review:.2f}건")
print(f"처리 시간 {ms:.2f} ms · 처리량 {1000/ms:.2f} 묶음/s")
print(f"시험 미검 {missed}건 · Capture 하한 {lower:.2%}")
print("판정", "합격" if all(checks.values()) else "보류", [x for x in checks if not checks[x]])
print("남은 위험 · 위치, 로트별 꼬리, 과검과 시간은 현장 검증 필요")`;
}

export function register({plot}) {
  const fmt=x=>x.toFixed(2),pct=x=>fmt(100*x);
  return {
    id:'p_capstone',version:1,engine:['browser'],slow:false,level:'개념 실험',
    why:'1.2 mm 정사각형에서 1만 곳을 검사합니다. 같은 사양으로 룰과 AI를 비교하고 독립 시험까지 설계하세요.',
    goal:{t:'기본 사양 5개를 유지하고 합성 시험 합격',
      ok:(m,p)=>p.size===200 && p.target===95 && p.maxFP===5 && p.maxTime===50 && p.budget===105 && m.pass===1},
    groups:[{t:'요구 사양 · 1만 곳당',c:[
      {k:'size',ko:'최소 결함 지름',min:100,max:260,step:10,d:200,u:'nm'},
      {k:'target',ko:'Capture 하한',min:90,max:100,step:1,d:95,u:'%'},
      {k:'maxFP',ko:'과검 상한',min:0,max:20,step:1,d:5,u:'건'},
      {k:'maxTime',ko:'처리 시간 상한',min:5,max:100,step:5,d:50,u:'ms'},
      {k:'budget',ko:'리뷰 예산',min:80,max:150,step:5,d:105,u:'건'}]},
    {t:'명시야 · 436 nm',c:[
      {k:'px',ko:'웨이퍼 기준 화소',min:60,max:140,step:10,d:120,u:'nm/px'},
      {k:'na',ko:'NA',min:.4,max:.8,step:.05,d:.5},
      {k:'time',ko:'노출',min:2,max:12,step:1,d:4,u:'ms'}]},
    {t:'운영점과 독립 시험',c:[
      {k:'k',ko:'룰 임계값',min:2,max:4,step:.1,d:2.5,u:'점'},
      {k:'ai',ko:'후보 재심사',seg:[['off','룰 단독'],['on','AI 추가']],d:'off'},
      {k:'n',ko:'독립 결함 수',min:20,max:1000,step:20,d:40,u:'건'}]}],
    presets:[['첫 설계',{}],['룰 단독',{px:90,na:.8,time:9,k:3.4,n:300}],
      ['AI 재심사',{px:90,na:.8,time:8,k:2.7,ai:'on',n:600}],
      ['표본 부족',{px:90,na:.8,time:9,k:3.4,n:40}],
      ['시간 초과',{px:70,na:.8,time:12,k:3.4,n:300}]],
    async run(p,seed,signal){signal.throwIfAborted();return design(p,seed);},
    views:[{t:'설계 보고서',s:'합성 데이터 · 결과 / 사양',chart:1,d:report}],
    mets:[['pass','판정','',v=>v?'합격':'보류',1],['mp','화소 수','MP',fmt,-1],['snr','배경 SNR','',fmt,1],
      ['cnr','중심 CNR','',fmt,1],['capture','예상 Capture','%',captureText,1],['fp','과검','건',fmt,-1],
      ['review','리뷰','건',fmt,-1],['ms','처리 시간','ms',fmt,-1],['rate','처리량','묶음/s',fmt,1],
      ['missed','시험 미검','건',x=>x,-1],['lower','Capture 하한','%',pct,1]],
    charts:[{t:'같은 광학계의 운영점 · 예상 Capture',s:'실선 룰 · 파선 AI · 점은 선택값',d(c,r){
      const curve=ai=>Array.from({length:81},(_,i)=>{
        const {fp,capture}=classify(r.m.cnr,4-i/40,ai);
        return [Math.log10(fp),capture];
      });
      plot(c,{x:[-2,2.5],xt:[-2,-1,0,1,2],y:[0,1],yt:[0,.5,1],yf:v=>v*100+'%',
        xl:'log₁₀(1만 곳당 과검 건수)',dot:[Math.log10(r.m.fp),r.m.capture],
        s:[{p:curve(false),c:'--acc'},{p:curve(true),c:'--warn',dash:[5,3]},
          {p:[[-2,r.p.target/100],[2.5,r.p.target/100]],c:'--ink3',dash:[2,4]}]});
    }}],
    code,limits:[
      '최소 지름과 같은 피치의 가로 정현파를 별도 시험합니다. 두 화소 초과가 설계 조건입니다. 입자 검출의 물리적 하한은 아닙니다.',
      '명시야 중심 정렬 가우스 표적과 가우스 번짐을 가정합니다. 광량은 화소 면적과 노출에 비례합니다. 12 bit, 0.12 DN/e⁻, 읽기 6 e⁻입니다. 포화와 낮은 잡음을 피한 범위에서만 균일 양자화 분산을 씁니다.',
      '점수는 정상과 결함에서 각각 평균 0과 중심 CNR, 표준편차 1인 정규분포로 정의합니다. 원시 DN의 꼬리를 예측하지 않습니다. AI는 룰 후보 중 결함 98%, 정상 10%를 남긴다는 가정입니다.',
      '정상 9900곳과 결함 100곳의 평균입니다. 남은 후보를 모두 리뷰합니다. 처리 시간은 노출과 5 MP/ms 판독, AI 후보당 0.02 ms의 합입니다. 리뷰 인력 시간은 별도입니다.',
      '시드 7의 독립 결함 시험에만 단측 95% Clopper–Pearson 하한을 씁니다. 과검·시간·리뷰는 평균 설계값입니다. 반올림 전 판정하며 합성 시험으로 출하를 승인할 수 없습니다.']
  };
}
