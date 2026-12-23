const points={strict:[.94,.01],normal:[.98,.03],wide:[.99,.08]};
const modes=[['rule','룰'],['ai','AI'],['serial','직렬'],['or','OR'],['and','AND']];

// A mixture of independent ranks and a shared rank preserves both marginals.
// corr=1 reaches the upper Fréchet bound, even for unequal error rates.
export function joint(a,b,corr) {
  return a*b+corr*(Math.min(a,b)-a*b);
}

export function hybrid(p) {
  const [r,f]=points[p.point], [a,g]=points.normal;
  const both=joint(r,a,p.corr), falseBoth=joint(f,g,p.corr);
  function row(capture,rate,ai,ruleTime,parallel=false) {
    const fp=9900*rate, aiTime=.04*ai;
    return {capture,fp,fn:100*(1-capture),review:100*capture+fp,ai,aiTime,
      time:parallel ? Math.max(ruleTime,aiTime) : ruleTime+aiTime};
  }
  const rule=row(r,f,0,20);
  const rows={
    rule, ai:row(a,g,10000,0), serial:row(both,falseBoth,rule.review,20),
    or:row(r+(a-both),f+(g-falseBoth),10000,20,true),
    and:row(both,falseBoth,10000,20,true)
  };
  return {p,rows,m:rows[p.mode]};
}

function frame(canvas,h) {
  const w=canvas.clientWidth||340, d=window.devicePixelRatio||1;
  canvas.width=w*d;
  canvas.height=h*d;
  canvas.style.height=h+'px';
  const ctx=canvas.getContext('2d'), css=getComputedStyle(document.documentElement);
  ctx.scale(d,d);
  ctx.font='13px "Noto Sans KR",sans-serif';
  ctx.textBaseline='middle';
  return {ctx,w,color:k=>css.getPropertyValue('--'+k).trim()};
}

function compare(canvas,{p,rows}) {
  const {ctx,w,color}=frame(canvas,230);
  const cols=[['capture','검출 %',100,97],['fp','과검 건',1,25],['time','시간 ms',1,60],['review','리뷰 건',1]];
  const col=(w-44)/4;
  ctx.textAlign='right';
  cols.forEach(([,title],j)=>{
    ctx.fillStyle=color('ink2');
    ctx.fillText(title,40+col*(j+1),14,col-5);
  });
  modes.forEach(([key,label],i)=>{
    const y=48+40*i;
    if(key===p.mode) {
      ctx.fillStyle=color('acc-soft');
      ctx.fillRect(0,y-18,w,36);
    }
    ctx.textAlign='left';
    ctx.fillStyle=color(key===p.mode?'acc-t':'ink');
    ctx.fillText(label,4,y);
    ctx.textAlign='right';
    cols.forEach(([k,,scale,limit],j)=>{
      const x=40+col*(j+1), value=rows[key][k]*scale;
      const ok=j===0 ? value>=limit : value<=limit;
      ctx.fillStyle=color(limit && !ok?'bad':'ink');
      ctx.fillText(value.toFixed(2),x,y-3,col-5);
      ctx.fillStyle=color(!limit?'ink3':ok?'ok':'bad');
      ctx.fillRect(x-col+6,y+10,(col-6)*value/[100,1100,400,1200][j],2);
    });
  });
}

function overlap(canvas,{rows}) {
  const {ctx,w,color}=frame(canvas,166);
  for(const [i,k,n,title] of [[0,'fn',100,'미검'],[1,'fp',9900,'과검']]) {
    const a=rows.rule[k], b=rows.ai[k], both=rows[i?'and':'or'][k];
    const y=i*84+12, values=[a-both,both,b-both], total=a+b-both;
    ctx.fillStyle=color('ink');
    ctx.textAlign='left';
    ctx.fillText(title+' · '+n+'건 중 한쪽 이상 오류 '+total.toFixed(2)+'건',3,y,w-6);
    let x=3;
    values.forEach((v,j)=>{
      const dx=(w-6)*v/total;
      ctx.fillStyle=color(['acc','warn','ok'][j]);
      ctx.fillRect(x,y+17,dx,11);
      x+=dx;
      ctx.textAlign='center';
      ctx.fillText(['룰만','공통','AI만'][j]+' '+v.toFixed(2),(j+.5)*w/3,y+49,w/3-4);
    });
  }
}

const fmt=v=>v.toFixed(2);
export function register() {
  return {
    id:'p_hybrid',version:1,level:'개념 실험',engine:['browser'],slow:false,
    why:'같은 오류를 내는 두 검사를 합치면 무엇이 달라질까요? 리뷰 후보와 AI가 실제로 본 패치를 구분하세요.',
    goal:{t:'Capture ≥97% · 과검 ≤25건 · 처리 ≤60 ms',
      ok:m=>m.capture>=.97 && m.fp<=25 && m.time<=60},
    groups:[{t:'검사 1만 곳당',c:[
      {k:'mode',ko:'검사 구성',seg:modes,d:'or'},
      {k:'point',ko:'룰 후보 범위',seg:[['strict','좁게'],['normal','보통'],['wide','넓게']],d:'normal'},
      {k:'corr',ko:'오류 상관 강도',min:0,max:1,step:.05,d:0}
    ]}],
    presets:[['병렬 합집합',{}],['오류 일치',{corr:1}],['후보 부족',{mode:'serial',point:'strict'}],
      ['직렬 재검사',{mode:'serial',point:'wide'}],['전수 교집합',{mode:'and',point:'wide'}]],
    async run(p,seed,signal) { signal.throwIfAborted(); return hybrid(p); },
    views:[{t:'다섯 구성 비교 · 1만 곳당',s:'선택 행 강조 · 빨간 값은 과제 미달',chart:1,d:compare}],
    charts:[{t:'룰과 AI가 틀린 곳',s:'두 검사를 전수 실행할 때 · 각 막대는 오류 합집합의 100%',d:overlap}],
    mets:[['capture','Capture','%',v=>fmt(100*v),1],['fp','과검','건',fmt,-1],
      ['time','처리 시간','ms',fmt,-1],['review','리뷰량','건',fmt,-1],
      ['fn','미검','건',fmt,-1],['ai','AI 입력','곳',fmt,-1],['aiTime','AI 시간','ms',fmt,-1]],
    code:p=>`mode, corr = "${p.mode}", ${p.corr}
r, f = ${points[p.point].join(', ')}  # 결함과 정상에서 룰이 표시할 확률
a, g = .98, .03  # AI
def joint(x, y):
    return x*y + corr*(min(x, y)-x*y)

h, j = joint(r, a), joint(f, g)
cap, false = {"rule": (r,f), "ai": (a,g), "serial": (h,j),
              "and": (h,j), "or": (r+(a-h),f+(g-j))}[mode]
fp = 9900*false
inputs = {"rule": 0, "serial": 100*r+9900*f}.get(mode, 10000)
rule_ms, ai_ms = (0 if mode=="ai" else 20), .04*inputs
ms = max(rule_ms, ai_ms) if mode in ("or","and") else rule_ms+ai_ms
print(f"합성 데이터 · 1만 곳당 Capture {cap:.2%}, 과검 {fp:.2f}건")
print(f"처리 시간 {ms:.2f} ms, 리뷰량 {100*cap+fp:.2f}건")
print(f"미검 {100*(1-cap):.2f}건, AI 입력 {inputs:.2f}곳, AI 시간 {ai_ms:.2f} ms")`,
    limits:[
      '합성 데이터 1만 곳당 결함 100곳, 정상 9900곳입니다. 리뷰 전 표시한 정상은 과검입니다. 모든 표시를 한 번씩 리뷰하며 건수는 기댓값입니다.',
      '결함·정상별로 독립 순위와 공통 순위를 섞습니다. 강도 1은 최대 양의 상관입니다. 오류율이 같을 때만 이때의 피어슨 상관이 1입니다.',
      '직렬에서도 같은 패치에 대한 AI 판정은 같습니다. AI만 고르면 룰 설정은 비교 행에만 적용됩니다. 상관 강도는 단독 성능을 바꾸지 않습니다.',
      '룰 전수 20 ms, AI 한 곳당 0.04 ms로 둡니다. 병렬은 전용 자원에서 동시에 시작합니다. 전송·대기·리뷰 시간과 장비별 성능은 포함하지 않습니다.'
    ]
  };
}
