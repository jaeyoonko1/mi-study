const versions = {
  recipe: [2,2,14], model: [1,3,9], hardware: [6,1,18]
};
const verdicts = ['되돌리기','보류','합격'];

export function mcnemar(lost,gained) {
  const d = lost+gained, k = Math.min(lost,gained);
  if (2*k+1>=d) return 1;
  let term = 2**(-d), tail = term;
  for (let j=1;j<=k;j++) {
    term = term*(d-j+1)/j;
    tail += term;
  }
  return 2*tail;
}

// Invert P(X <= k) for each endpoint. With these data k is small relative to n.
function root(n,k,target) {
  if (k<0) return 0;
  if (k===n) return 1;
  let lo=0, hi=1;
  for (let i=0;i<55;i++) {
    const p=(lo+hi)/2;
    let term=n*Math.log1p(-p), total=term;
    for (let j=1;j<=k;j++) {
      term += Math.log((n-j+1)/j*p/(1-p));
      total = Math.max(total,term)+Math.log1p(Math.exp(-Math.abs(total-term)));
    }
    if (total>Math.log(target)) lo=p;
    else hi=p;
  }
  return hi;
}

export function pairedInterval(n,lost,gained) {
  const lower = k=>root(n,k-1,.9875), upper = k=>root(n,k,.0125);
  return [lower(gained)-upper(lost),upper(gained)-lower(lost)];
}

export function decide(lower,upper,critical,margin,fp) {
  if (critical || upper < -margin) return 0;
  return lower > -margin && fp<=12 ? 2 : 1;
}

export function compare(p,seed=7) {
  const [loss,gain,baseFP] = versions[p.change];
  const u = () => ((seed=(Math.imul(1664525,seed)+1013904223)>>>0)+.5)/2**32;
  const table=[0,0,0,0], cases=[];
  // The old outcome is fixed by the first uniform, independent of the version.
  for (let id=1;id<=p.n;id++) {
    const before = u()<.9, score = u();
    const after = before ? score>=(loss+p.cut)/90 : score<(gain-p.cut)/10;
    const cell = 2*Number(!before)+Number(!after);
    table[cell]++;
    cases.push({id,before,after,cell});
  }
  const [both,lost,gained] = table;
  const [lo,hi] = pairedInterval(p.n,lost,gained);
  // A separate mandatory challenge set is not part of the random sample.
  const critical = +(p.change==='hardware' || p.cut===1);
  const fp = baseFP-5*p.cut;
  const verdict = decide(100*lo,100*hi,critical,p.margin,fp);
  return {p,cases,table,m:{lost,gained,old:(both+lost)/p.n,current:(both+gained)/p.n,
    delta:100*(gained-lost)/p.n,low:100*lo,high:100*hi,prob:mcnemar(lost,gained),critical,fp,verdict}};
}

function frame(c,h) {
  const w=c.clientWidth||340,scale=window.devicePixelRatio||1;
  c.width=w*scale;c.height=h*scale;c.style.height=h+'px';
  const ctx=c.getContext('2d'),css=getComputedStyle(document.documentElement);
  ctx.scale(scale,scale);
  ctx.font='13px "Noto Sans KR",sans-serif';
  ctx.textBaseline='middle';
  return {ctx,w,color:k=>css.getPropertyValue('--'+k).trim()};
}

function transitions(c,{p,cases,table,m}) {
  const {ctx,w,color}=frame(c,270);
  const left=62, col=(w-left)/2;
  ctx.textAlign='center';
  ctx.fillStyle=color('ink2');
  ctx.fillText('전 / 후',30,13);
  for (let j=0;j<2;j++) {
    ctx.fillText(['후 검출','후 미검'][j],left+(j+.5)*col,13);
    ctx.fillText(['전 검출','전 미검'][j],29,54+j*60);
  }
  table.forEach((v,i)=>{
    const x=left+i%2*col,y=26+60*Math.floor(i/2);
    ctx.fillStyle=color('fill');ctx.fillRect(x,y,col-4,56);
    ctx.fillStyle=color(['ink','bad','ok','ink2'][i]);
    ctx.fillText(['둘 다 검출','새로 놓침','새로 잡음','둘 다 미검'][i],x+col/2-2,y+16,col-8);
    ctx.fillText(v+'건',x+col/2-2,y+38);
  });
  ctx.textAlign='left';
  for (const i of [1,2]) {
    const ids=cases.filter(r=>r.cell===i).map(r=>'#'+r.id);
    ctx.fillStyle=color(i===1?'bad':'ok');
    ctx.fillText((i===1?'놓침  ':'잡음  ')+(ids.slice(0,5).join('  ')||'없음')+(ids.length>5?' …':''),3,141+26*i,w-6);
  }
  ctx.fillStyle=color('line2');ctx.fillRect(2,210,w-4,1);
  ctx.fillStyle=color(['bad','warn','ok'][m.verdict]);
  ctx.fillText(verdicts[m.verdict]+'  ·  '+(m.critical?'치명 결함 누락':m.high < -p.margin?'성능 저하':
    m.fp>12?'과검 예산 초과':m.verdict===1?'비열등성 미확인':'세 조건 충족'),3,229,w-6);
  ctx.fillStyle=color('ink2');
  ctx.fillText('별도 시험   치명 미검 '+m.critical+'건 · 정상 1만 건 중 과검 '+m.fp+'건',3,254,w-6);
}

function interval(c,r,base) {
  const {ctx,w,color}=frame(c,base?192:134);
  const min=Math.floor(Math.min(-r.p.margin,r.m.low,base?.m.low??0))-1;
  const max=Math.ceil(Math.max(0,r.m.high,base?.m.high??0))+1;
  const X=x=>8+(w-16)*(x-min)/(max-min);
  const bottom=base?153:95;
  ctx.fillStyle=color('warn');
  ctx.fillText('비열등 경계 −'+r.p.margin+'%p',2,12);
  for (const [i,row] of (base?[r,base]:[r]).entries()) {
    const {low,high,delta}=row.m,y=68+58*i;
    ctx.fillStyle=color('warn');ctx.fillRect(X(-r.p.margin),y-12,2,24);
    ctx.fillStyle=color('ink3');ctx.fillRect(X(0),y-12,1,24);
    ctx.fillStyle=color(i?'ink3':'acc-t');
    ctx.fillText((i?'기준  ':'현재  ')+low.toFixed(2)+' ~ '+high.toFixed(2)+' %p',2,y-25,w-4);
    ctx.fillRect(X(low),y-1.5,X(high)-X(low),3);
    for(const v of [low,high]) ctx.fillRect(X(v)-1,y-6,2,12);
    ctx.beginPath();ctx.arc(X(delta),y,5,0,7);ctx.fill();
  }
  ctx.fillStyle=color('ink2');
  ctx.fillText(min+'%p',2,bottom+18);
  ctx.textAlign='right';ctx.fillText(max+'%p',w-2,bottom+18);
}

function code(p) {
  return `from math import comb
from scipy.special import betaincinv

n, cut, margin = ${p.n}, ${p.cut}, ${p.margin}
version = "${p.change}"
loss, gain, base_fp = ${versions[p.change].join(', ')}
state = 7
def u():
    global state
    state = (1664525*state+1013904223) % 2**32
    return (state+.5)/2**32

lost, gained = [], []
both = 0
for i in range(1,n+1):
    old, score = u()<.9, u()
    new = score>=(loss+cut)/90 if old else score<(gain-cut)/10
    both += old and new
    if old and not new:
        lost.append(i)
    if new and not old:
        gained.append(i)
b, c = len(lost), len(gained)
d = b+c
pval = min(1,2*sum(comb(d,j) for j in range(min(b,c)+1))/2**d)
def lower(k):
    return betaincinv(k,n-k+1,.0125) if k else 0
def upper(k):
    return betaincinv(k+1,n-k,.9875) if k<n else 1
lo, hi = 100*(lower(c)-upper(b)), 100*(upper(c)-lower(b))
critical = int(version=="hardware" or cut==1)
fp = base_fp-5*cut
result = "보류"
if critical or hi < -margin:
    result = "되돌리기"
elif lo > -margin and fp<=12:
    result = "합격"
print(f"합성 데이터 · 변경 전 {(both+b)/n:.2%} · 변경 후 {(both+c)/n:.2%}")
print("새로 놓침",b,"건",lost,"새로 잡음",c,"건",gained)
print(f"맥니마 p값 {pval:.6g} · Capture 차이 {100*(c-b)/n:.2f} %p")
print(f"95% 하한 {lo:.2f} %p · 95% 상한 {hi:.2f} %p")
print(f"치명 미검 {critical}건 · 정상 1만 건당 과검 {fp}건 · 판정 {result}")`;
}

export function register() {
  const pct=x=>(100*x).toFixed(2), fmt=x=>x.toFixed(2), count=x=>x;
  return {
    id:'p_change',version:1,level:'개념 실험',engine:['browser'],slow:false,
    why:'같은 시료에서 바뀐 판정을 찾으세요. 시험 전 정한 치명 미검 0건과 과검 12건 이하를 함께 지킵니다.',
    goal:{t:'한계 1%p · 1000쌍 이내로 비열등성 확인 후 합격',
      ok:(m,p)=>p.margin===1 && p.n<=1000 && m.verdict===2},
    groups:[{t:'시험 전에 고정',c:[
      {k:'margin',ko:'비열등성 한계',min:.5,max:3,step:.5,d:1,u:'%p'},
      {k:'n',ko:'독립 결함 쌍',min:50,max:2000,step:50,d:100,u:'쌍'}]},
    {t:'변경 후보',c:[
      {k:'change',ko:'변경 대상',seg:[['recipe','레시피'],['model','모델'],['hardware','HW']],d:'recipe'},
      {k:'cut',ko:'문턱 조정',min:-1,max:1,step:1,d:0,u:'단계'}]}],
    presets:[['소표본',{}],['같은 평균',{n:150}],['모델 시험',{change:'model',n:1000}],
      ['완화한 문턱',{change:'model',cut:-1,n:1000}],
      ['치명 미검',{change:'hardware',n:1000}],['엄격한 문턱',{change:'model',cut:1,n:1000}]],
    async run(p,seed,signal){signal.throwIfAborted();return compare(p,seed);},
    views:[{t:'같은 결함의 전후 판정',s:'합성 데이터 · 불일치 ID는 앞 5건씩',chart:1,d:transitions}],
    charts:[{t:'Capture 차이 · 변경 후 − 전',s:'점은 관측값 · 막대는 보수적 95% 구간',d:interval}],
    mets:[['verdict','판정','',v=>verdicts[v],1],['lost','새로 놓침','건',count,-1],['gained','새로 잡음','건',count,1],
      ['old','변경 전','%',pct,1],['current','변경 후','%',pct,1],['delta','Capture 차이','%p',fmt,1],
      ['low','95% 하한','%p',fmt,1],['high','95% 상한','%p',fmt,1],['prob','맥니마 p값','',v=>+v.toPrecision(4),-1],
      ['critical','치명 미검','건',count,-1],['fp','정상 1만 건당 과검','건',count,-1]],
    code,limits:[
      '합성 데이터입니다. 독립 결함마다 전후 결과를 짝짓고 같은 ID와 난수를 유지합니다. 실제 장비의 성능 수치가 아닙니다.',
      '맥니마 양측 정확검정은 불일치 방향이 반반인지 봅니다. 불일치 0건은 p=1입니다. 유의하지 않다는 이유로 합격시키지 않습니다.',
      '두 불일치 비율 각각에 양측 97.5% Clopper–Pearson 구간을 씁니다. 네 꼬리의 오류 확률 합은 5%입니다. 차이 구간은 보수적입니다.',
      '사전 규칙은 별도 치명 시료 미검 또는 차이 상한이 −한계 미만이면 되돌리기입니다. 하한이 −한계를 넘고 정상 1만 건 중 과검 ≤12건이면 합격입니다. 나머지는 보류입니다.',
      '별도 시험은 고정 사례입니다. 정상 과검의 모집단 상한은 평가하지 않습니다. 여러 안을 고른 뒤에는 새 로트로 확인합니다.']
  };
}
