// Evaluate the normal survival function without subtracting nearly equal numbers.
// The central series integrates the density. The tail uses Laplace's continued fraction.
export function tail(z) {
  if(z<0) return 1-tail(-z);
  if(z===Infinity) return 0;
  const density=Math.exp(-z*z/2)/Math.sqrt(2*Math.PI);
  if(z<2) {
    let term=z, sum=z;
    for(let i=3;term>Number.EPSILON*sum;i+=2) {
      term*=z*z/i;
      sum+=term;
    }
    return .5-density*sum;
  }
  let fraction=0;
  for(let k=128;k>=1;k--) fraction=k/(z+fraction);
  return density/(z+fraction);
}

export function operating(p,cut) {
  const pi=p.rate/100, fpr=tail(cut), capture=tail(cut-p.d);
  const hits=pi*capture, falseHits=(1-pi)*fpr, missed=pi*tail(p.d-cut);
  return {capture,fpr,precision:hits+falseHits ? hits/(hits+falseHits) : null,
    accuracy:hits+(1-pi)*tail(-cut),cost:1000*(p.fn*missed+p.fp*falseHits)};
}

export function evaluate(p) {
  const pi=p.rate/100, shift=Math.log(p.weight)/p.d, cut=p.t-shift;
  const best=p.d/2+Math.log(p.fp*(1-pi)/(p.fn*pi))/p.d;
  const prior=Math.log(pi/(1-pi)), logit=prior+Math.log(p.weight);
  const roc=[], pr=[], costs=[], density=[];
  for(let i=0;i<=400;i++) {
    const z=12-i/20;
    const {fpr,capture,precision}=operating(p,z);
    roc.push([fpr,capture]);
    pr.push([capture,precision]);
  }
  const lo=Math.floor(Math.min(-2,cut,best)), hi=Math.ceil(Math.max(7,best,p.d+3));
  const normal=z=>Math.exp(-z*z/2)/Math.sqrt(2*Math.PI);
  for(let i=0;i<=300;i++) {
    const z=lo+(hi-lo)*i/300;
    costs.push([z,Math.log10(operating(p,z).cost)]);
    density.push([z,normal(z),normal(z-p.d)]);
  }
  const current=operating(p,cut);
  return {p,cut,best,logit,roc,pr,costs,density,lo,hi,
    weighted:1/(1+Math.exp(-logit)),calibrated:1/(1+Math.exp(Math.log(p.weight)-logit)),
    rejectAll:operating(p,Infinity),m:{
    ...current,minimum:operating(p,best).cost,
    nuisance:1-current.precision,optimal:best+shift
  }};
}

const percent=v=>v===0 ? '0' : v<.00001 ? '<0.001' : v<1 && v>.99999 ? '>99.999' : (100*v).toFixed(3);
const fixed=v=>v.toFixed(3);
const ticks=[0,.25,.5,.75,1];
const axis=(r)=>({x:[r.lo,r.hi],xt:[r.lo,0,Math.floor(r.hi/2),r.hi],xl:'원점수 z (σ)'});
const marker=(x,low,high,c)=>({p:[[x,low],[x,high]],c,dash:[4,3],w:1.5});

function calibration(canvas,r) {
  const w=canvas.clientWidth||340, scale=window.devicePixelRatio||1;
  canvas.width=w*scale;
  canvas.height=146*scale;
  canvas.style.height='146px';
  const ctx=canvas.getContext('2d'), css=getComputedStyle(document.documentElement);
  ctx.scale(scale,scale);
  ctx.font='14px Inter,"Noto Sans KR",sans-serif';
  const rows=[
    ['가중 학습 출력',percent(r.weighted)+'%','--warn'],
    ['로그 오즈 보정 후',percent(r.calibrated)+'%','--acc-t'],
    ['전부 정상 판정 시 정확도',percent(r.rejectAll.accuracy)+'%','--ink'],
    ['전부 정상 판정 시 Capture',percent(r.rejectAll.capture)+'%','--bad']
  ];
  rows.forEach(([name,value,color],i)=>{
    const y=23+36*i;
    ctx.textAlign='left';
    ctx.fillStyle=css.getPropertyValue('--ink2');
    ctx.fillText(name,2,y,w-100);
    ctx.textAlign='right';
    ctx.fillStyle=css.getPropertyValue(color);
    ctx.fillText(value,w-2,y);
    ctx.fillStyle=css.getPropertyValue('--line');
    ctx.fillRect(0,y+10,w,1);
  });
}

export function register({plot}) {
  function rates(key,title,xl) {
    return {t:title,s:'점은 운영점 · 점선은 고정 기준',chart:1,d(c,r,base){
      plot(c,{x:[0,1],y:[0,1],xt:ticks,yt:ticks,yf:v=>v*100+'%',xl,
        dot:key==='pr'?[r.m.capture,r.m.precision]:[r.m.fpr,r.m.capture],
        s:[...(base?[{p:base[key],c:'--ink3',dash:[4,3]}]:[]),{p:r[key],c:'--acc'}]});
    }};
  }
  return {
    id:'l_imbalance',version:1,engine:['browser'],slow:false,level:'개념 실험',
    why:'정상 수십만 곳에 낮은 과검률을 곱해 보세요. 검출 목록의 구성과 비용은 결함률에 따라 달라집니다.',
    goal:{t:'기본 공정·비용에서 가중 10배로 Capture ≥ 90%, 비용 ≤ 13원/천 곳',
      ok:(m,p)=>p.rate===.1 && p.d===4 && p.fn===100 && p.fp===1 && p.weight===10 && m.capture>=.9 && m.cost<=13},
    groups:[
      {t:'공정과 분류기',c:[
        {k:'rate',ko:'결함률 π',min:.01,max:5,step:.01,d:.1,u:'%'},
        {k:'d',ko:'분리도 d',min:1,max:5,step:.1,d:4,u:'σ'},
        {k:'weight',ko:'결함 클래스 가중',min:1,max:20,step:1,d:1,u:'배'},
        {k:'t',ko:'가중 점수 임계값',min:-2,max:7,step:.05,d:2,u:'σ'}]},
      {t:'오류 한 건의 손실',c:[
        {k:'fn',ko:'미검 비용',min:10,max:500,step:10,d:100,u:'원/건'},
        {k:'fp',ko:'과검 비용',min:1,max:20,step:1,d:1,u:'원/건'}]}],
    presets:[['희소 결함',{}],['결함률 1%',{rate:1}],['가중만 적용',{weight:10}],
      ['비용에 맞춘 판정',{weight:10,t:3.15}]],
    async run(p,seed,signal){signal.throwIfAborted();return evaluate(p);},
    views:[rates('pr','PR · Precision','Capture (비율)'),rates('roc','ROC · Capture','정상 과검률 (비율)')],
    mets:[['capture','Capture','%',percent,1],['precision','Precision','%',percent,1],
      ['fpr','정상 과검률','%',percent,-1],['nuisance','검출 중 과검','%',percent,-1],
      ['accuracy','정확도','%',percent,1],['cost','기대 비용','원/천 곳',fixed,-1],
      ['minimum','최소 비용','원/천 곳',fixed,-1],['optimal','최적 가중 임계값','σ',fixed,-1]],
    charts:[{t:'클래스별 점수 밀도 (1/σ)',s:'실선 정상 · 파선 결함 · 세로선 판정',d(c,r){
      plot(c,{...axis(r),y:[0,.4],yt:[0,.2,.4],s:[
        {p:r.density,c:'--ink2'},{p:r.density.map(([x,,y])=>[x,y]),c:'--warn',dash:[6,3]},
        marker(r.cut,0,.4,'--acc')]});
    }},{t:'기대 비용 (원/천 곳)',s:'로그 눈금 · 점은 현재 · 세로선 최소',d(c,r){
      const low=Math.floor(Math.log10(r.m.minimum)),high=Math.ceil(Math.max(...r.costs.map(a=>a[1])));
      const yt=Array.from({length:high-low+1},(_,i)=>i+low);
      plot(c,{...axis(r),y:[low,high],yt,yf:y=>'1e'+y,dot:[r.cut,Math.log10(r.m.cost)],
        s:[{p:r.costs,c:'--acc'},marker(r.best,low,high,'--warn')]});
    }},{t:'확률 보정과 무검출 비교',s:'위 두 값은 원점수 d/2에서 계산',d:calibration}],
    code:python,
    limits:[
      '합성 모집단의 해석 확률입니다. 정상과 결함의 원점수는 표준편차가 1로 같고 평균이 0과 d인 정규분포입니다. 두 곡선은 같은 원점수 범위를 훑습니다.',
      '결함 가중만 바꾸면 이상적인 가중 교차엔트로피의 로그 오즈가 ln(가중비)만큼 이동합니다. 실제 모델에서는 순위도 바뀔 수 있습니다.',
      '최적 가중 임계값은 연속값이라 조절 범위 밖일 수도 있습니다. 비용은 오류에만 부과합니다. 처리량과 리뷰 한도는 따로 확인하세요.',
      '과제의 기본값은 결함률 0.1%, 분리도 4σ, 미검 100원/건, 과검 1원/건입니다. 확률은 반올림 전 값으로 판정합니다.'
    ]
  };
}

function python(p) {
  return `from math import erfc, sqrt, log

pi, d = ${p.rate}/100, ${p.d}
fn, fp, weight, t = ${p.fn}, ${p.fp}, ${p.weight}, ${p.t}
shift = log(weight)/d
z = t-shift
best = d/2 + log(fp*(1-pi)/(fn*pi))/d

def tail(x):
    return erfc(x/sqrt(2))/2

def cost(cut):
    return 1000*(fn*pi*tail(d-cut) + fp*(1-pi)*tail(cut))

capture, fpr = tail(z-d), tail(z)
precision = pi*capture/(pi*capture+(1-pi)*fpr)
accuracy = pi*capture + (1-pi)*tail(-z)
print(f"합성 데이터 · 원점수 기준 {z:.3f} σ")
print(f"Capture {capture:.3%}, Precision {precision:.3%}")
print(f"정상 과검률 {fpr:.3%}, 검출 중 과검 {1-precision:.3%}")
print(f"정확도 {accuracy:.3%}, 기대 비용 {cost(z):.3f} 원/천 곳")
print(f"최소 비용 {cost(best):.3f} 원/천 곳")
print(f"최적 가중 임계값 {best+shift:.3f} σ")
q = weight*pi/(weight*pi+1-pi)  # 두 밀도가 같은 원점수 d/2
print(f"가중 학습 출력 {q:.3%}, 로그 오즈 보정 후 {q/(q+weight*(1-q)):.3%}")
print(f"전부 정상 판정 시 정확도 {1-pi:.3%}, Capture 0%")`;
}
