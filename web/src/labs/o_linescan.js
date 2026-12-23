const well=4096, read=6;
const sinc=t=>t===0?1:Math.sin(Math.PI*t)/(Math.PI*t);

// Center the Poisson recurrence on the mode. Measure deviation from the
// clipped mode so a nearly full well does not subtract two large moments.
export function collected(mu) {
  const mode=Math.floor(mu), center=Math.min(mode,well);
  let mass=1, sum=0, squares=0, full=+(mode>=well);
  function add(k,w) {
    const x=Math.min(k,well)-center;
    mass+=w; sum+=w*x; squares+=w*x*x;
    if(k>=well) full+=w;
  }
  for(let k=mode,w=1;k>0 && w>0;k--) { w*=k/mu; add(k-1,w); }
  for(let k=mode,w=1;w>0;k++) { w*=mu/(k+1); add(k+1,w); }
  const mean=center+sum/mass, variance=Math.max(0,squares/mass-(sum/mass)**2);
  return {mean,variance,full:full/mass,snr:mean/Math.sqrt(variance+read**2)};
}

export function transfer(f,b,e,n) {
  // Sum actual equally weighted stage centers, including the zero-slip case.
  let x=0,y=0;
  for(let k=0;k<n;k++){
    const a=2*Math.PI*f*e*k;
    x+=Math.cos(a); y+=Math.sin(a);
  }
  return Math.abs(sinc(f*b))*Math.hypot(x,y)/n;
}

export function scan(p) {
  const pitch=p.speed/p.rate, step=pitch/p.px, time=1000/p.rate*p.duty/100;
  const slip=step-1+p.error/100, blur=step*p.duty/100;
  const span=Math.abs(slip)*(p.n-1);
  const signal=p.light*time*p.n, stats=collected(signal);
  // Keep at least eight samples per lobe even for large accumulated slips.
  const intervals=Math.max(100,4*Math.ceil(span+blur));
  const curve=Array.from({length:intervals+1},(_,i)=>{
    const f=i/(2*intervals);
    return [f,transfer(f,blur,slip,p.n)];
  });
  const single=curve.map(([f])=>[f,Math.abs(sinc(f*blur))]);
  return {p,step,time,slip,curve,single,stats,m:{
    pitch,stretch:100*(1/step-1),blur,span,mtf:curve[intervals/2][1],signal,
    snr:signal>=well?-1:stats.snr,full:stats.full
  }};
}

function geometry(c,{p,m,step,time,slip,stats}) {
  const w=c.clientWidth || 340, scale=window.devicePixelRatio || 1;
  c.width=w*scale; c.height=182*scale; c.style.height='182px';
  const ctx=c.getContext('2d'), css=getComputedStyle(document.documentElement);
  const color=k=>css.getPropertyValue('--'+k);
  ctx.scale(scale,scale);
  ctx.font='13px "Noto Sans KR",sans-serif';
  ctx.textAlign='center';
  const radius=Math.min(46,46*step,w*.2);
  for(const [j,label] of ['원형 표적','정방 표시'].entries()){
    const x=w*(.25+.5*j);
    ctx.fillStyle=color('ink');
    ctx.fillText(label,x,16);
    ctx.beginPath();
    ctx.ellipse(x,74,radius,radius/(j?step:1),0,0,2*Math.PI);
    ctx.fillStyle=color('acc-soft'); ctx.fill();
    ctx.strokeStyle=color('acc'); ctx.lineWidth=2; ctx.stroke();
  }
  ctx.fillStyle=color('ink2');
  ctx.fillText('노출 '+time.toFixed(2)+' µs/단 · 단간 차이 '+slip.toFixed(4)+' px',w/2,143,w-8);
  ctx.fillStyle=color(m.signal>=well?'bad':'ink');
  ctx.fillText(p.n+'단 평균 저장량 '+stats.mean.toFixed(1)+' / '+well+' e⁻',w/2,169,w-8);
}


const fixed=v=>v.toFixed(2);
export function register({plot}) {
  return {
    id:'o_linescan',version:1,engine:['browser'],slow:false,level:'물리 근사',
    why:'원형 패드의 세로 길이를 맞춘 뒤 전하를 쌓아 보세요. 단수를 늘릴수록 동기 오차와 포화에 민감해집니다.',
    goal:{t:'200 mm/s · 1 µm 정방 · SNR ≥ 50 · 이동 MTF ≥ 90% · 풀웰 도달 ≤ 1%',
      ok:(m,p)=>p.speed===200 && p.px===1 && m.pitch===1 && m.snr>=50 && m.mtf>=.9 && m.full<=.01},
    groups:[{t:'연속 촬영',c:[
      {k:'speed',ko:'이송 속도',min:80,max:320,step:5,d:200,u:'mm/s'},
      {k:'rate',ko:'라인레이트',min:80,max:320,step:5,d:180,u:'kHz'},
      {k:'px',ko:'물체 화소',min:.8,max:2,step:.1,d:1,u:'µm/px'},
      {k:'duty',ko:'라인 노출 비율',min:10,max:100,step:5,d:100,u:'%'}
    ]},{t:'전하 누적',c:[
      {k:'n',ko:'TDI 단수',min:1,max:256,step:1,d:16,u:'단'},
      {k:'error',ko:'추가 동기 오차',min:-2,max:2,step:.1,d:1,u:'%'},
      {k:'light',ko:'광량 · 전자 환산',min:1,max:60,step:1,d:16,u:'e⁻/µs'}
    ]}],
    presets:[['고정 트리거',{}],['단일 라인',{rate:200,n:1,error:0}],
      ['동기 일치',{rate:200,error:0,n:64,duty:60}],
      ['누적 미끄럼',{rate:200,n:256,light:3}],['풀웰 초과',{rate:200,n:64,error:0}]],
    async run(p,seed,signal){signal.throwIfAborted();return scan(p);},
    views:[{t:'형상 왜곡',s:'번짐 전 · 이송은 세로',chart:1,d:geometry}],
    mets:[['pitch','진행 화소','µm/줄',v=>v.toFixed(3),-1],['stretch','세로 왜곡','%',fixed,-1],
      ['blur','한 줄 이동','px',v=>v.toFixed(3),-1],['span','첫 단~끝 단','px',fixed,-1],
      ['mtf','이동 MTF · ¼ 주기/px','%',v=>(100*v).toFixed(1),1],
      ['signal','제한 전 신호','e⁻',v=>v.toFixed(1),1],
      ['snr','저장 신호 SNR','',v=>v<0?'포화':fixed(v),1],
      ['full','풀웰 도달','%',v=>(100*v).toFixed(2),-1]],
    charts:[{t:'이동 MTF',s:'점선 한 줄 · 실선 누적',d(c,r,base){
      plot(c,{x:[0,.5],y:[0,1],xt:[0,.125,.25,.375,.5],yt:[0,.5,1],xl:'공간 주파수 (주기/px)',
        dot:[.25,r.m.mtf],s:[...(base?[{p:base.curve,c:'--ink3'}]:[]),
          {p:r.single,c:'--warn',dash:[4,4]},{p:r.curve,c:'--acc'}]});
    }}],
    code:p=>`import numpy as np

v, rate, px, duty = ${p.speed}, ${p.rate}, ${p.px}, ${p.duty}/100
n, error, light = ${p.n}, ${p.error}/100, ${p.light}
pitch = v/rate
step = pitch/px
b, e = step*duty, step-1+error
f = 0.25
mtf = abs(np.sinc(f*b)*np.mean(np.exp(2j*np.pi*f*e*np.arange(n))))
mu, well = light*(1000/rate*duty)*n, 4096
# 포아송 최빈값을 1로 두고 양쪽으로 상대 확률을 구한다.
k = int(mu)
left, right = [1.], [1.]
while len(left) <= k and left[-1]:
    left.append(left[-1]*((k-len(left)+1)/mu))
while right[-1]:
    right.append(right[-1]*(mu/(k+len(right))))
weights = np.array(left[:0:-1]+right)
prob = weights/weights.sum()
charge = np.minimum(np.arange(len(prob))+k-len(left)+1, well)
mean = sum(prob*charge)
sd = np.sqrt(np.sum(prob*(charge-mean)**2)+6**2)
print(f"합성 데이터 · 진행 화소 {pitch:.3f} µm/줄, 세로 왜곡 {100*(1/step-1):.2f}%")
print(f"한 줄 이동 {b:.3f} px, 첫 단~끝 단 {(n-1)*abs(e):.2f} px")
print(f"이동 MTF · ¼ 주기/px {mtf:.1%}, 제한 전 신호 {mu:.1f} e⁻")
print("저장 신호 SNR", "포화" if mu >= well else f"{mean/sd:.2f}")
print(f"풀웰 도달 {prob[charge == well].sum():.2%}")`,
    limits:[
      '물체 화소는 가로 간격과 공칭 단 간격입니다. 실제 전하 이동 간격을 공칭의 (1 − 추가 동기 오차)배로 둡니다. 일정한 속도와 오차입니다.',
      '이동 MTF는 포화와 표본화 전의 값입니다. 한 줄 이동은 연속 상자 평균, 단 사이는 이산 합입니다. 렌즈와 수광부의 MTF는 제외합니다.',
      '균일광의 독립 포아송 전하를 합쳐 4096 e⁻에서 자르고 한 번 읽습니다. 읽기 잡음은 6 e⁻입니다. ADC, 전하 손실과 암전류는 생략했습니다.',
      '제한 전 평균이 풀웰 이상이면 SNR을 숨깁니다. 그 전에도 잘리면 산포가 줄어 SNR이 커질 수 있습니다. 풀웰 도달 확률을 함께 보세요.'
    ]
  };
}
