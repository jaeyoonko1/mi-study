function stream(seed) {
  let state=seed>>>0;
  return ()=>{
    state=(Math.imul(1664525,state)+1013904223)>>>0;
    return (state+.5)/4294967296;
  };
}

export function arrivals(n,gap,kind,seed) {
  const random=stream(seed), times=[0];
  for(let i=1;i<n;i++) times.push(times[i-1]+(kind==='poisson' ? -gap*Math.log(random()) : gap));
  return times;
}

// FCFS input. Results stay indexed by the original job, even after overtaking.
export function station(input,duration,servers) {
  const free=Array(servers).fill(0);
  return input.map((t,i)=>{
    let k=0;
    for(let j=1;j<servers;j++) if(free[j]<free[k]) k=j;
    free[k]=Math.max(t,free[k])+duration(i);
    return free[k];
  });
}

const quantile=(ordered,q)=>ordered[Math.ceil(q*ordered.length)-1];
const order=(a,b)=>a-b;
const stages=['촬상','전송','전처리','추론','저장'];

export function pipeline(p,seed=7) {
  const n=4096, b=+p.batch, random=stream(seed^0x9e3779b9);
  const times=arrivals(n,p.gap,p.kind,seed);
  const rows=[], work=Array(n).fill(0);
  function stage(input,ms,batch=1,servers=1,ids=null) {
    const durations=input.map(()=>ms*(1+(random()<.5 ? -1 : 1)*p.jitter/100));
    const done=station(input,i=>durations[i],servers);
    for(let i=0;i<n;i++) work[ids ? ids[i] : i]+=durations[Math.floor(i/batch)];
    durations.sort(order);
    rows.push({cycle:ms/(batch*servers),p50:quantile(durations,.5),p99:quantile(durations,.99)});
    return done;
  }
  const ready=stage(stage(stage(times,p.camera),p.transfer),p.pre);
  const batches=stage(ready.filter((_,i)=>(i+1)%b===0),p.infer*(3+2*b)/5,b,p.parallel);
  const release=i=>batches[Math.floor(i/b)];
  const ids=times.map((_,i)=>i).sort((i,j)=>release(i)-release(j));
  const saved=stage(ids.map(release),p.save,1,1,ids), ends=[];
  ids.forEach((id,i)=>{ends[id]=saved[i];});
  const span=saved.at(-1), delays=ends.map((t,i)=>t-times[i]);
  const ordered=delays.slice().sort(order);
  const total=delays.reduce((a,b)=>a+b), busy=work.reduce((a,b)=>a+b);
  const waits=delays.map((v,i)=>Math.max(0,v-work[i]));
  const cycle=Math.max(...rows.map(r=>r.cycle)), capacity=1000/cycle;
  return {p,rows,times,ends,span,busy,delays,waits,m:{
    capacity, rate:Math.min(capacity,1000/p.gap), rho:cycle/p.gap,
    p50:quantile(ordered,.5),p99:quantile(ordered,.99),mean:total/n,
    queue:waits.reduce((a,b)=>a+b)/span,load:total/span
  }};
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

function bottleneck(canvas,{rows,m}) {
  const {ctx,w,color}=frame(canvas,227);
  const peak=Math.max(...rows.map(r=>r.cycle));
  const cols=[3,w*.51,w*.75,w-3];
  ['단계','ms/장','p50','p99'].forEach((v,i)=>{
    ctx.textAlign=i?'right':'left';
    ctx.fillStyle=color('ink2');
    ctx.fillText(v,cols[i],12);
  });
  rows.forEach(({cycle,p50,p99},i)=>{
    const y=43+34*i, slow=cycle===peak;
    ctx.textAlign='left';
    ctx.fillStyle=color(slow?'warn':'ink');
    ctx.fillText(stages[i]+(slow?' ◆':''),3,y);
    ctx.textAlign='right';
    [cycle,p50,p99].forEach((v,j)=>ctx.fillText(v.toFixed(2),cols[j+1],y));
    ctx.fillStyle=color(slow?'warn':'acc');
    ctx.fillRect(3,y+12,(w-6)*cycle/peak,3);
  });
  ctx.textAlign='left';
  ctx.fillStyle=color(m.rho>=1?'bad':'ok');
  ctx.fillText('병목 부하 '+(100*m.rho).toFixed(1)+'%  ·  '+(m.rho>=1?'밀림 · 유한 기록만 표시':'용량 이내'),3,212,w-6);
}

function history(canvas,{waits,delays}) {
  const {ctx,w,color}=frame(canvas,190);
  const top=Math.ceil(Math.max(...delays));
  ctx.fillStyle=color('ink2');
  ctx.fillText(top+' ms',3,12);
  ctx.fillText('0 ms',3,163);
  ctx.textAlign='right';
  ctx.fillText('도착 순서  1 → 4096장',w-3,177);
  for(const [values,key,name,pos] of [[delays,'acc','총지연',w-75],[waits,'warn','대기',w-4]]) {
    ctx.fillStyle=color(key);
    ctx.fillText(name,pos,12);
    for(let i=0;i<128;i++) {
      const v=Math.max(...values.slice(i*32,i*32+32)), h=120*v/top;
      ctx.fillRect(3+(w-6)*i/128,147-h,(w-6)/128,h);
    }
  }
}

const fmt=v=>v.toFixed(2);
export function register() {
  const steps=[['camera',2],['transfer',3],['pre',2],['infer',12],['save',1]];
  return {
    id:'p_takt',version:1,level:'개념 실험',engine:['browser'],slow:false,
    why:'추론을 묶으면 장당 부담은 줄지만 먼저 온 영상은 기다립니다. 병목과 늦은 1%를 함께 보세요.',
    goal:{t:'기본 입력·시간 유지 · 추론 ≤2대 · 밀림 없이 p99 ≤35 ms',
      ok:(m,p)=>steps.every(([k,v])=>p[k]===v) && p.kind==='fixed' && p.gap===5 && p.jitter===20 &&
        p.parallel<=2 && m.rho<1 && m.p99<=35},
    groups:[{t:'평균 시간 · 추론은 한 장 기준',c:steps.map(([k,d],i)=>({
      k,ko:stages[i],d,min:1,max:20,step:1,u:'ms'
    }))},{t:'추론과 유입',c:[
      {k:'batch',ko:'배치 크기',seg:['1','2','4','8'].map(v=>[v,v+'장']),d:'1'},
      {k:'parallel',ko:'추론 병렬도',min:1,max:4,step:1,d:1,u:'대'},
      {k:'kind',ko:'도착 방식',seg:[['fixed','일정'],['poisson','포아송']],d:'fixed'},
      {k:'gap',ko:'평균 도착 간격',min:1,max:20,step:1,d:5,u:'ms'},
      {k:'jitter',ko:'단계 시간 변동 ±',min:0,max:80,step:5,d:20,u:'%'}
    ]}],
    presets:[['추론 밀림',{}],['두 장씩 두 대',{batch:'2',parallel:2}],
      ['긴 배치',{batch:'8',parallel:2}],['불규칙 도착',{batch:'2',parallel:2,kind:'poisson'}],
      ['일정한 시간',{jitter:0,gap:15}]],
    async run(p,seed,signal) { signal.throwIfAborted(); return pipeline(p,seed); },
    views:[{t:'◆ 병목과 단계별 작업 시간',s:'막대는 용량 기준 장당 시간 · p50·p99는 작업당 ms',chart:1,d:bottleneck}],
    charts:[{t:'4096장 유한 기록 · 대기와 총지연',s:'32장씩 각 최대값 · 대기에 배치 조립 포함',d:history}],
    mets:[['rho','병목 부하','',v=>v>=1?'밀림':v.toFixed(3),-1],
      ['capacity','처리 용량','장/s',fmt,1],['rate','장기 처리량','장/s',fmt,1],
      ['p50','기록 p50','ms',fmt,-1],['p99','기록 p99','ms',fmt,-1],
      ['mean','평균 지연','ms',fmt,-1],['queue','평균 대기열','장',fmt,-1],['load','평균 체류량','장',fmt,-1]],
    code:p=>`from math import ceil, log

n, b, k = 4096, ${p.batch}, ${p.parallel}
gap, jitter, kind = ${p.gap}, ${p.jitter}/100, "${p.kind}"
camera, transfer, pre, infer, save = ${steps.map(([k])=>p[k]).join(', ')}
def stream(state):
    while True:
        state = (1664525*state+1013904223) % 2**32
        yield (state+.5)/2**32

arrival, service = stream(7), stream(7 ^ 0x9e3779b9)
times = [0]
for _ in range(n-1):
    times.append(times[-1]+(gap if kind=="fixed" else -gap*log(next(arrival))))

work = [0]*n
def stage(inputs, ms, batch=1, servers=1, ids=range(n)):
    free, done = [0]*servers, []
    for i, t in enumerate(inputs):
        dt = ms*(1+(-jitter if next(service)<.5 else jitter))
        j = min(range(servers), key=free.__getitem__)
        free[j] = max(t, free[j])+dt
        done.append(free[j])
        for h in range(i*batch, (i+1)*batch):
            work[ids[h]] += dt
    return done

ready = stage(stage(stage(times, camera), transfer), pre)
gpu = infer*(3+2*b)/5
finish = stage(ready[b-1::b], gpu, b, k)
ids = sorted(range(n), key=lambda i: finish[i//b])
ends = stage([finish[i//b] for i in ids], save, ids=ids)
delay = [t-times[i] for i,t in zip(ids,ends)]
wait = sum(max(0,v-work[i]) for i,v in zip(ids,delay))
delay.sort()
cycle = max(camera, transfer, pre, gpu/(b*k), save)
rho = cycle/gap
print("합성 데이터 · 병목 부하", "밀림" if rho>=1 else f"{rho:.3f}")
print(f"처리 용량 {1000/cycle:.2f}장/s, 장기 처리량 {1000/max(cycle,gap):.2f}장/s")
print(f"기록 p50 {delay[n//2-1]:.2f} ms, 기록 p99 {delay[ceil(.99*n)-1]:.2f} ms")
print(f"평균 지연 {sum(delay)/n:.2f} ms, 평균 대기열 {wait/ends[-1]:.2f}장")
print(f"평균 체류량 {sum(delay)/ends[-1]:.2f}장")`,
    limits:[
      '합성 데이터 4096장을 빈 설비에서 시작해 끝까지 저장합니다. 시드 7입니다. 부하 1 이상은 밀림으로 표시합니다. 이때 기록의 지연과 대기열은 정상 상태 예측에 쓸 수 없습니다.',
      '포아송 도착은 지수 간격입니다. 작업 시간은 평균의 ±변동률 두 값 중 하나입니다. 단계마다 전용 자원과 무제한 선입선출 대기열을 둡니다.',
      '추론은 B장을 모두 모아 빈 장치에 보냅니다. 배치 시간은 한 장 시간의 (0.6 + 0.4 B)배로 가정합니다. 먼저 끝난 배치부터 저장합니다. 실제 가속 배수는 측정해야 합니다.',
      '처리 용량은 평균 작업량 기준입니다. 장기 처리량은 유입과 용량 중 작은 값입니다. 평균 대기열은 각 단계의 대기 장수를 합쳐 전체 기록 시간으로 평균합니다.'
    ]
  };
}
