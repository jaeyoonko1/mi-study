// Pressure relative to the launched pulse in epoxy. Time in ns, length in µm.
export function reflection(z1,z2) {
  return (z2-z1)/(z2+z1);
}

export function tof(d,c) {
  return 2000*d/c;
}

function echoes(p,offset,air) {
  const first=tof(200,2500)+offset;
  const last=first+tof(p.layer,8400);
  const front=reflection(3,19.6);
  const through=1-front*front;
  const loss=10**(-.2*p.freq*first*2.5/1000/20);
  const silicon=10**(-.02*p.freq*2*p.layer/1000/20);
  const back=reflection(19.6,air ? .0004 : 42);
  return {first,last,a:front*loss,b:back*through*loss*silicon};
}

function width(p) {
  return 4000*Math.log(2)/(Math.PI*p.freq*p.band/100);
}

function envelope(t,w) {
  return Math.exp(-4*Math.log(2)*(t/w)**2);
}

export function trace(p,offset,air) {
  const {first,last,a,b}=echoes(p,offset,air);
  const w=width(p), omega=2*Math.PI*p.freq/1000;
  const pulse=t=>envelope(t,w)*Math.cos(omega*t);
  const row=new Float64Array(481);
  for (let i=0;i<row.length;i++) {
    const t=120+i/4;
    row[i]=a*pulse(t-first)+b*pulse(t-last);
  }
  return row;
}

export function peak(row,p) {
  let value=0;
  for (let i=4*(p.center-120-p.gate/2);i<=4*(p.center-120+p.gate/2);i++)
    if (Math.abs(row[i])>Math.abs(value)) value=row[i];
  return value;
}

export function ultrasound(p) {
  const map=new Float64Array(65*41), section=[];
  let normal,air,covered=0,leak=0,weakest=1;
  for (let x=0;x<65;x++) {
    const offset=(x-32)/8;
    const {first,last,a}=echoes(p,offset,true);
    const good=trace(p,offset,false), bad=trace(p,offset,true);
    if (x===32) { normal=good; air=bad; }
    const pos=peak(good,p), neg=peak(bad,p);
    if (Math.abs(last-p.center)<=p.gate/2) covered++;
    const distance=Math.max(0,Math.abs(first-p.center)-p.gate/2);
    leak=Math.max(leak,a*envelope(distance,width(p)));
    weakest=Math.min(weakest,-neg);
    for (let y=0;y<41;y++) {
      const split=(x-32)**2+(y-20)**2<=12**2 || (x-54)**2+(y-12)**2<=5**2;
      map[y*65+x]=split?neg:pos;
      if (y===20) section.push(split?bad:good);
    }
  }
  return {p,normal,air,map,section,backAmplitude:-echoes(p,0,true).b,
    m:{width:width(p),covered,leak,strength:Math.max(0,weakest)}};
}

function polarity(v) {
  const k=Math.min(1,Math.abs(v)/.3);
  return v<0?[24+225*k,28+84*k,38+40*k]:[24+25*k,28+157*k,38+210*k];
}

const percent=v=>(100*v).toFixed(1);
export function register({paint,plot}) {
  return {
    id:'t_csam',version:1,engine:['browser'],slow:false,level:'개념 실험',
    why:'주황은 음압, 파랑은 양압입니다. 실리콘 뒤의 박리가 앞면 반사에 가려지는 조건을 찾아보세요.',
    goal:{t:'Si 84 µm · 65열 포함 · 반전 ≥ 12% · 앞면 유입 ≤ 2%',
      ok:(m,p)=>p.layer===84 && m.covered===65 && m.strength>=.12 && m.leak<=.02},
    groups:[
      {t:'펄스와 시료',c:[
        {k:'freq',ko:'중심 주파수',min:30,max:200,step:5,d:50,u:'MHz'},
        {k:'band',ko:'상대 대역폭',min:30,max:100,step:5,d:40,u:'%'},
        {k:'layer',ko:'Si 두께',min:42,max:168,step:21,d:84,u:'µm'}
      ]},
      {t:'시간 게이트',c:[
        {k:'center',ko:'게이트 중심',min:150,max:210,step:1,d:160,u:'ns'},
        {k:'gate',ko:'게이트 폭',min:2,max:60,step:2,d:20,u:'ns'}
      ]}
    ],
    presets:[['겹친 메아리',{}],['앞면 선택',{freq:100,band:80,gate:10}],
      ['박리 분리',{freq:100,band:80,center:180,gate:10}],
      ['깊이 손실',{freq:200,band:80,center:180,gate:10}]],
    async run(p,seed,signal) { signal.throwIfAborted(); return ultrasound(p); },
    views:[
      {t:'B 스캔 · 중앙 행',s:'아래로 120~240 ns',d(c,r) {
        const ctx=paint(c,780,481,i=>polarity(r.section[Math.floor(i%780/12)][Math.floor(i/780)]));
        ctx.save();
        ctx.fillStyle='white';
        for (const sign of [-1,1]) ctx.fillRect(0,4*(r.p.center-120+sign*r.p.gate/2)-1,780,3);
        ctx.restore();
      }},
      {t:'C 스캔',s:'주황 반전 · 파랑 양압',d(c,r) {
        paint(c,65,41,i=>polarity(r.map[i]));
      }}
    ],
    mets:[['width','포락선 반치폭','ns',v=>v.toFixed(1),-1],
      ['covered','뒷면 포함','/65열',v=>v,1],['strength','최소 반전','%',percent,1],
      ['leak','앞면 유입','%',percent,-1]],
    charts:[{t:'A 스캔 · 중앙 열',s:'실선 박리 · 점선 정상',d(c,r,base) {
      const curve=row=>Array.from(row,(v,i)=>[120+i/4,v]);
      const edge=sign=>r.p.center+sign*r.p.gate/2;
      plot(c,{x:[120,240],y:[-1,1],xt:[120,150,180,210,240],yt:[-.8,-.4,0,.4,.8],
        yf:v=>Math.round(100*v)+'%',xl:'시간 (ns) · 세로선 사이가 게이트',
        s:[...[-1,1].map(k=>({p:[[edge(k),-1],[edge(k),1]],c:'--ink3',w:1})),
          ...(base?[{p:curve(base.air),c:'--ink3',dash:[2,4]}]:[]),
          {p:curve(r.air),c:'--warn'},{p:curve(r.normal),c:'--acc',dash:[5,4]}]});
    }}],
    code:p=>`import numpy as np

f, band, d = ${p.freq}, ${p.band}, ${p.layer}  # MHz, %, µm
center, gate = ${p.center}, ${p.gate}  # ns
t = np.arange(481)/4 + 120
t = t[np.abs(t-center) <= gate/2]
first = 160 + (np.arange(65)[:, None]-32)/8
last = first + 2000*d/8400
w = 4000*np.log(2)/(np.pi*f*band/100)
def envelope(u):
    return np.exp(-4*np.log(2)*(u/w)**2)
def pulse(u):
    return envelope(u)*np.cos(2*np.pi*f*u/1000)
r = (19.6-3)/(19.6+3)
loss = 10**(-.2*f*first*2.5/1000/20)
a = r*loss
def peak(z):
    b = (z-19.6)/(z+19.6)*(1-r*r)*loss*10**(-.02*f*2*d/1000/20)
    row = a*pulse(t-first) + b*pulse(t-last)
    return row[np.arange(65), np.abs(row).argmax(axis=1)]

air, normal = peak(.0004), peak(42)
y, x = np.mgrid[:41,:65]
split = ((x-32)**2+(y-20)**2 <= 144) | ((x-54)**2+(y-12)**2 <= 25)
c_scan = np.where(split, air, normal)
leak = a*envelope(np.maximum(0, np.abs(first-center)-gate/2))
print(f"합성 데이터 · 포락선 반치폭 {w:.1f} ns")
print(f"뒷면 포함 {(np.abs(last-center)<=gate/2).sum()}/65열")
print(f"최소 반전 {max(0., -air.max()):.1%}, 앞면 유입 {leak.max():.1%}")`,
    limits:[
      '음속과 임피던스는 대표값으로 둔 가정입니다. 수직 입사 종파의 첫 반사 두 개만 합합니다. 공기층 뒤에서 되돌아오는 파와 모드 변환은 뺐습니다.',
      '가우스 펄스 전체에 중심 주파수의 감쇠를 적용하는 단순 모형입니다. 대역폭은 양의 중심에 둔 복소 펄스의 진폭 반치폭입니다.',
      '압력은 에폭시 내 입사 진폭 기준입니다. 앞면 유입은 게이트 안 앞면 포락선의 최댓값입니다. 최소 반전은 모든 열에 박리가 있다고 가정한 최악값입니다.',
      '가로 빔 폭과 잡음은 제외했습니다. 0.25 ns 간격으로 절댓값이 가장 큰 표본의 부호를 표시합니다. 옆 진동도 반전처럼 보일 수 있습니다.'
    ]
  };
}
