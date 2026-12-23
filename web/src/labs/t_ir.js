const n = 3.5;
const R = ((n-1)/(n+1))**2;
const surface = (1-R)**2;

// Synthetic coefficients in mm⁻¹, not a fit to measured Si.
export function absorption(wl, doping) {
  return .15 + 6*Math.max(0,(1100-wl)/100)**2 + .2*doping*(wl/1300)**2;
}

export function gapTransmission(wl, gap) {
  const s = Math.sin(2*Math.PI*gap/wl);
  return 1/(1+4*R*s*s/surface);
}

// Periodic integral representations of J0 and J1. x never exceeds 12 here.
export function encircled(x) {
  if (x === 0) return 0;
  let j0=0, j1=0;
  for (let i=0;i<64;i++) {
    const a = 2*Math.PI*i/64;
    j0 += Math.cos(x*Math.sin(a));
    j1 += Math.cos(a-x*Math.sin(a));
  }
  return 1-(j0/64)**2-(j1/64)**2;
}

function optics({wl, thickness, doping, diameter, na, gap}) {
  const trans = surface*Math.exp(-absorption(wl,doping)*thickness/1000);
  const fill = encircled(Math.PI*na*diameter*1000/wl);
  const contrast = fill*(1-gapTransmission(wl,gap));
  const shift = thickness/2*(1-Math.sqrt((1-na*na)/(n*n-na*na)));
  const ray = 3.8317059702075125*wl/(2000*Math.PI*na);
  return { fill, m:{trans, contrast, delta:trans*contrast, ray, shift} };
}

export function infrared(p) {
  const {fill,m} = optics(p);
  const sweep = Array.from({length:141},(_,i) => {
    const wl=950+5*i, {trans,delta}=optics({...p,wl}).m;
    return [wl,trans,trans-delta];
  });
  const curve = Array.from({length:201},(_,i) => [5*i,fill*(1-gapTransmission(p.wl,5*i))]);
  return {p,fill,m,sweep,curve};
}

const percent = v => (100*v).toFixed(1);
export function register({plot}) {
  return {
    id:'t_ir', version:1, engine:['browser'], slow:false, level:'개념 실험',
    why:'Si 흡수는 단순 매개 모형입니다. 같은 틈이 파장에 따라 사라지는 이유를 찾아보세요.',
    goal:{t:'기본 시료 유지 · 투과 ≥ 30% · 차이 ≥ 18%p · 분해 간격 ≤ 1.6 µm',
      ok:(m,p)=>p.thickness===600 && p.doping===2 && p.gap===300 && p.diameter===2 &&
        m.trans>=.30 && m.delta>=.18 && m.ray<=1.6},
    groups:[
      {t:'촬영',c:[
        {k:'wl',ko:'진공 파장',min:950,max:1650,step:10,d:1000,u:'nm'},
        {k:'na',ko:'수광 NA',min:.2,max:.6,step:.01,d:.25}
      ]},
      {t:'시료 · 흡수는 단순 매개 모형',c:[
        {k:'thickness',ko:'Si 총두께',min:0,max:1000,step:10,d:600,u:'µm'},
        {k:'doping',ko:'도핑 지수',min:0,max:10,step:1,d:2},
        {k:'diameter',ko:'보이드 지름',min:.5,max:6,step:.1,d:2,u:'µm'},
        {k:'gap',ko:'공기 틈 두께',min:0,max:1000,step:5,d:300,u:'nm'}
      ]}
    ],
    presets:[['단파장 흡수',{}],['접합면 관찰',{wl:1300,na:.5}],
      ['반파장 틈',{wl:1300,na:.5,gap:650}],['고농도 도핑',{wl:1300,na:.5,doping:10}]],
    async run(p,seed,signal) { signal.throwIfAborted(); return infrared(p); },
    views:[{t:'파장별 투과',s:'위 정상 · 아래 보이드 중심',chart:1,d(c,r,base) {
      const line = (data,j) => data.sweep.map(a=>[a[0],a[j]]);
      plot(c,{x:[950,1650],y:[0,.5],xt:[1000,1200,1400,1600],yt:[0,.1,.2,.3,.4,.5],
        xl:'진공 파장 (nm)',yf:v=>Math.round(100*v)+'%',dot:[r.p.wl,r.m.trans-r.m.delta],
        s:[...(base?[{p:line(base,2),c:'--ink3',dash:[4,4]}]:[]),
          {p:line(r,1),c:'--warn'},{p:line(r,2),c:'--acc'}]});
    }}],
    mets:[['trans','정상 투과','%',percent,1],['delta','투과율 차이','%p',percent,1],
      ['contrast','중심 상대 대비','%',percent,1],['ray','분해 간격','µm',v=>v.toFixed(2),-1],
      ['shift','가장자리 광선 이동','µm',v=>v.toFixed(1),-1]],
    charts:[{t:'틈과 상대 대비',s:'점은 현재 틈 · 점선은 기준',d(c,r,base) {
      plot(c,{x:[0,1000],y:[0,1],xt:[0,250,500,750,1000],yt:[0,.25,.5,.75,1],
        xl:'공기 틈 두께 (nm)',yf:v=>100*v+'%',dot:[r.p.gap,r.m.contrast],
        s:[...(base?[{p:base.curve,c:'--ink3',dash:[4,4]}]:[]),{p:r.curve,c:'--acc'}]});
    }}],
    code:p=>`import numpy as np

wl, na, gap = ${p.wl}, ${p.na}, ${p.gap}  # nm, 무차원, nm
d, D, diameter = ${p.thickness}, ${p.doping}, ${p.diameter}  # µm, 무차원, µm
n = 3.5
R = ((n-1)/(n+1))**2
alpha = .15 + 6*max(0, (1100-wl)/100)**2 + .2*D*(wl/1300)**2
T = (1-R)**2*np.exp(-alpha*d/1000)
G = 1/(1+4*R*np.sin(2*np.pi*gap/wl)**2/(1-R)**2)
a = 2*np.pi*np.arange(64)/64
x = np.pi*na*diameter*1000/wl
j = [np.cos(k*a-x*np.sin(a)).mean() for k in (0, 1)]
C = (1-j[0]**2-j[1]**2)*(1-G)
shift = d/2*(1-np.sqrt((1-na**2)/(n**2-na**2)))
print(f"합성 데이터 · 단순 매개 모형 · 정상 투과 {T:.1%}")
print(f"투과율 차이 {100*T*C:.1f} %p, 중심 상대 대비 {C:.1%}")
print(f"분해 간격 {3.8317059702075125*wl/(2000*np.pi*na):.2f} µm")
print(f"가장자리 광선 이동 {shift:.1f} µm")`,
    limits:[
      '흡수계수는 단순 매개 모형입니다. 도핑 지수는 무차원입니다. 두께 0은 외부 두 면의 반사를 남긴 경로 길이 극한입니다.',
      '수직 입사와 평행한 공기 틈을 가정합니다. 틈 안의 다중 반사만 합칩니다. Si 굴절률은 3.5로 고정하고 금속과 외면 재반사를 뺐습니다.',
      '중심 대비는 원형 동공의 비간섭 강도 영상입니다. 틈 안에서는 간섭합니다. 중앙 접합면의 겉보기 깊이 변화는 별도로 계산하며 영상은 수차와 초점을 보정했다고 봅니다.',
      '상대 대비는 정상 투과로 나눈 값입니다. 광자 수와 센서 잡음이 빠져 있어 투과가 거의 없을 때 검출을 보장하지 않습니다.'
    ]
  };
}
