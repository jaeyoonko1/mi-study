const period = 300; // nm, half the central wavelength
const missing=1e6; // Above any valid width or height in the scan.
const reason = ['유효','표본 부족','폭 미확인','약한 무늬'];
export function packet(z,p) {
  const d=z-p.height, b=p.band*1e-6;
  const envelope=p.visibility/100*Math.exp(-((Math.PI*b*d)**2)/Math.log(2));
  const angle=2*Math.PI*d/period;
  return [0,1,2,3].map(j=>1+envelope*Math.cos(angle+j*Math.PI/2));
}

export function decode(frames) {
  const [a,b,c,d]=frames;
  return [Math.hypot(a-c,d-b)/2,Math.atan2(d-b,a-c)];
}

export function scan(p) {
  const half=Math.floor(3600/p.step), samples=[];
  for (let i=-half;i<=half;i++) {
    const z=i*p.step, values=packet(z,p);
    const [env,phase]=decode(values);
    samples.push([z,values[0],env,phase]);
  }
  const peak=samples.reduce((a,b)=>a[2]>=b[2]?a:b);
  const limit=1/(4*(1/600+4*p.band*1e-6/Math.sqrt(8*Math.log(2))));
  const width=p.band?2*Math.log(2)*1e6/(Math.PI*p.band):missing;
  const status=p.step>=limit?1:peak[2]<.1?3:
    Math.max(samples[0][2],samples.at(-1)[2])>peak[2]/2?2:0;
  const coarse=status?missing:peak[0];
  const height=status?missing:coarse+period*(p.order-peak[3]/(2*Math.PI));
  return {p,samples,peak,limit,m:{width,coarse,height,error:status?missing:Math.abs(height-p.height),
    count:samples.length,status}};
}

const value = x => x===missing?'결측':x.toFixed(1);
export function register({plot}) {
  return {
    id:'m_wli',version:1,engine:['browser'],level:'물리 근사',slow:false,
    why:'밝기가 가장 높은 한 장만 고르면 무늬 한 주기를 잘못 셀 수 있습니다. 포락선으로 위치를 잡고 위상으로 좁히세요.',
    groups:[{t:'광원과 표면',c:[
      {k:'band',ko:'파수 대역폭',min:0,max:400,step:20,d:100,u:'mm⁻¹'},
      {k:'height',ko:'표면 높이',min:400,max:1500,step:1,d:737,u:'nm'},
      {k:'visibility',ko:'최대 가시도',min:0,max:100,step:5,d:80,u:'%'}
    ]},{t:'Z 주사',c:[
      {k:'step',ko:'Z 간격',min:20,max:200,step:10,d:160,u:'nm'},
      {k:'order',ko:'차수 오차',min:-1,max:1,step:1,d:0,u:'주기'}
    ]}],
    presets:[['성긴 주사',{}],['대역과 간격',{band:340,step:100}],['차수 착오',{band:340,step:100,order:1}],
      ['좁은 대역',{band:20,step:60}],['약한 반사',{band:340,step:100,visibility:5}]],
    goal:{t:'81점 안에 Z 폭 ≤ 1400 nm · 높이 오차 ≤ 5 nm',
      ok:m=>m.status===0 && m.width>0 && m.width<=1400 && m.count<=81 && m.error<=5},
    async run(p,seed,signal){signal.throwIfAborted();return scan(p);},
    views:[{t:'무늬와 포락선',s:'회색 연속 · 주황 표본',chart:1,d(c,r){
      const fine=Array.from({length:721},(_,i)=>{const z=10*i-3600;return [z,packet(z,r.p)[0]];});
      plot(c,{x:[-3600,3600],xt:[-3000,-1500,0,1500,3000],y:[0,2],yt:[0,.5,1,1.5,2],xl:'Z (nm) · 상대 세기',
        s:[{p:fine,c:'--ink3',w:1},{p:r.samples,c:'--warn',w:1.5},
          ...[-1,1].map(sign=>({p:r.samples.map(([z,,a])=>[z,1+sign*a]),c:'--acc',w:2}))]});
    }}],
    charts:[{t:'가시도와 높이',s:'점은 최대 · 세로선은 추정',d(c,r,base){
      const line=q=>q.samples.map(([z,,a])=>[z,a]);
      plot(c,{x:[-3600,3600],xt:[-3000,-1500,0,1500,3000],y:[0,1],yt:[0,.25,.5,.75,1],
        yf:v=>v*100+'%',xl:'Z (nm)',s:[...(base?[{p:line(base),c:'--ink3',dash:[4,3]}]:[]),
          {p:line(r),c:'--acc'},...(r.m.status?[]:[{p:[[r.m.height,0],[r.m.height,1]],c:'--warn',dash:[3,3]}])],
        dot:r.m.status?null:[r.peak[0],r.peak[2]]});
    }}],
    mets:[['status','판정','',x=>reason[x],-1],['width','Z 포락선 폭','nm',x=>x===missing?'무한':x.toFixed(0),-1],
      ['coarse','최대 위치','nm',value,-1],['height','위상 높이','nm',value,-1],
      ['error','높이 오차','nm',value,-1],['count','Z 표본','점',x=>x,-1]],
    code:p=>`import numpy as np

h, dz, order = ${p.height}, ${p.step}, ${p.order}
b, v = ${p.band}*1e-6, ${p.visibility}/100
n = 3600//dz
z = np.arange(-n,n+1)*dz
a = v*np.exp(-(np.pi*b*(z-h))**2/np.log(2))
phase = 2*np.pi*(z-h)/300
i = 1+a*np.cos(phase+np.arange(4)[:,None]*np.pi/2)
signal = (i[0]-i[2]+1j*(i[3]-i[1]))/2
env = abs(signal)
k = env.argmax()
limit = 1/(4*(1/600+4*b/np.sqrt(8*np.log(2))))
width = f"{2*np.log(2)/(np.pi*b):.0f} nm" if b else "무한"
print(f"합성 데이터 · Z 포락선 폭 {width}, Z 표본 {len(z)} 점")
if dz >= limit or env[k] < .1 or max(env[0],env[-1]) > env[k]/2:
    reason = "표본 부족" if dz >= limit else "약한 무늬" if env[k] < .1 else "폭 미확인"
    print("판정", reason)
    print("최대 위치 결측, 위상 높이 결측, 높이 오차 결측")
else:
    estimate = z[k]+300*(order-np.angle(signal[k])/(2*np.pi))
    print(f"판정 유효 · 최대 위치 {z[k]:.1f} nm")
    print(f"위상 높이 {estimate:.1f} nm, 높이 오차 {abs(estimate-h):.1f} nm")`,
    limits:['합성 데이터입니다. 공기 중 수직 반사, 중심 파장 600 nm입니다. 대역폭은 파수(1/λ)의 가우스 세기 반치폭입니다. 광로차 폭은 Z 폭의 두 배입니다.',
      '각 Z에서 이상적인 90° 위상 천이 4장을 얻습니다. 표본 수는 Z 위치 수입니다. 잡음과 분산, 반사 위상 변화는 없습니다.',
      '중심에서 높은 쪽 4σ까지 나이퀴스트를 적용합니다. 이 대역 밖 꼬리는 표본 판정에서만 제외합니다. 표본 최대가 10% 미만이거나 양끝이 반값 이하가 아니면 결측입니다.',
      '유효는 신호 검사 통과를 뜻합니다. 일부러 넣은 차수 오차는 검출하지 않습니다. 단일 반사면만 다룹니다.']
  };
}
