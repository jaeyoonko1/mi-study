// Each incident electron produces an independent Poisson number of detected SEs.
const charge = 1.602176634e-19;
export function counter(seed) {
  let state = seed >>> 0;
  return mean => {
    let n = 0;
    // Independent increments prevent underflow of exp(-mean) at high currents.
    while (mean > 0) {
      const end = Math.exp(-Math.min(30, mean));
      let product = 1;
      do {
        state = (Math.imul(1664525, state) + 1013904223) >>> 0;
        product *= (state + .5) / 4294967296;
        if (product > end) n++;
      } while (product > end);
      mean -= 30;
    }
    return n;
  };
}

export function yieldAt(x, probe, contrast) {
  const width = Math.hypot(1.5, probe);
  const rim = d => Math.exp(-.5*(d/width)**2);
  return .25 + contrast*1.5/width*(rim(x-10) + rim(x+10));
}

export function sem(p, seed = 7) {
  const dose = p.current*p.dwell*p.frames*1e-18/charge;
  const shot = .25*Math.sqrt(dose), emission = Math.sqrt(.25*dose);
  const count = counter(seed), rows = [], mean = [], sample = [], original = [];
  for (let j=0; j<p.frames; j++) {
    const shift = p.drift*(j-(p.frames-1)/2);
    const row = [];
    for (let i=0; i<=120; i++) {
      const x = i/2-30, eta = yieldAt(x-shift,p.probe,p.contrast);
      const detected = count(count(dose/p.frames)*eta);
      row.push(detected*p.frames/dose);
      mean[i] = (mean[i] ?? 0) + eta/p.frames;
      sample[i] = (sample[i] ?? 0) + detected/dose;
      if (!j) original.push(yieldAt(x,0,p.contrast));
    }
    rows.push(row);
  }
  const spread = Math.sqrt(1.5**2+p.probe**2+p.drift**2*(p.frames**2-1)/12);
  return { p, rows, mean, sample, original, m: {
    dose, shot, emission, snr: .25*dose/Math.hypot(shot,emission),
    spread, peak: Math.max(...mean)-.25
  } };
}

const two = x => x.toFixed(2);
export function register({ paint, gray, plot }) {
  return {
    id:'m_sem', version:1, level:'개념 실험', engine:['browser'], slow:false,
    why:'같은 배선을 여러 번 훑습니다. 밝은 테두리가 잡음에서 드러나는지, 평균하면서 퍼지는지 확인하세요.',
    groups:[{t:'전자빔', c:[
      {k:'current',ko:'전류',min:5,max:50,step:5,d:10,u:'pA'},
      {k:'dwell',ko:'체류 시간',min:.1,max:2,step:.1,d:.4,u:'µs/px'},
      {k:'frames',ko:'프레임 수',min:1,max:16,step:1,d:2,u:'장'}
    ]},{t:'선과 주사',c:[
      {k:'probe',ko:'프로브 σ',min:0,max:5,step:.1,d:2.5,u:'nm'},
      {k:'contrast',ko:'기울기 대비',min:0,max:.8,step:.05,d:.5,u:'SE/e⁻'},
      {k:'drift',ko:'프레임 이동',min:0,max:2,step:.1,d:.6,u:'nm/장'}
    ]}],
    presets:[['짧은 주사',{}],['선량 배분',{current:25,dwell:.8,frames:4,probe:1}],
      ['같은 선량 · 이동',{current:25,dwell:.2,frames:16,probe:1}],['점 프로브',{probe:0,frames:1}]],
    goal:{t:'600 e⁻/px 안에 SNR ≥ 9 · 에지 σ ≤ 2 nm · 상승 ≥ 0.35 SE/e⁻',
      ok:m=>m.dose<=600 && m.snr>=9 && m.spread<=2 && m.peak>=.35},
    async run(p,seed,signal) { signal.throwIfAborted(); return sem(p,seed); },
    views:[{t:'프레임별 주사',s:'위부터 한 줄씩 · 60 nm',d(c,r) {
      const h = 4*r.rows.length, scale = Math.max(1,Math.floor(36/h));
      paint(c,121,h*scale,i=>gray(210*r.rows[Math.floor(i/121/(4*scale))][i%121]));
    }}],
    charts:[{t:'검출 수율 (SE/e⁻)',s:'회색 원형 · 주황 관측',d(c,r,base) {
      const line = a => a.map((v,i)=>[i/2-30,v]);
      const top = Math.ceil(Math.max(1,...r.sample,...r.original,...(base?.mean??[]))*2)/2;
      plot(c,{x:[-30,30],xt:[-30,-15,0,15,30],y:[0,top],yt:[0,top/2,top],xl:'주사 위치 (nm)',
        s:[{p:line(r.original),c:'--ink3',dash:[3,3]}, {p:line(r.sample),c:'--warn',w:1.2},
          ...(base?[{p:line(base.mean),c:'--ok',dash:[6,3]}]:[]),{p:line(r.mean),c:'--acc',w:2.6}]});
    }}],
    mets:[['dose','입사 선량','e⁻/px',x=>x.toFixed(1),-1],['snr','평탄부 SNR','',two,1],
      ['spread','에지 σ','nm',two,-1],['peak','최대 상승','SE/e⁻',x=>x.toFixed(3),1],
      ['shot','입사 기여 σ','SE',two,-1],['emission','수율 기여 σ','SE',two,-1]],
    code:p=>`import numpy as np

I, t, F = ${p.current}, ${p.dwell}, ${p.frames}
probe, contrast, drift = ${p.probe}, ${p.contrast}, ${p.drift}
N = I*t*F*1e-18/1.602176634e-19
x = np.arange(-30, 30.5, .5)
shift = (np.arange(F)-(F-1)/2)*drift
w = np.hypot(1.5, probe)
def rim(edge):
    return np.exp(-.5*((x-shift[:, None]-edge)/w)**2)
eta = .25 + contrast*1.5/w*(rim(10)+rim(-10))
rng = np.random.default_rng(7)
incident = rng.poisson(N/F, eta.shape)
profile = rng.poisson(incident*eta).sum(axis=0)/N
a, b = .25*np.sqrt(N), np.sqrt(.25*N)
print(f"합성 데이터 · 입사 선량 {N:.1f} e⁻/px")
print(f"평탄부 SNR {.25*N/np.hypot(a,b):.2f}")
print(f"에지 σ {np.sqrt(w*w+shift.var()):.2f} nm")
print(f"최대 상승 {eta.mean(axis=0).max()-.25:.3f} SE/e⁻")
print(f"입사 기여 σ {a:.2f} SE, 수율 기여 σ {b:.2f} SE")`,
    limits:['합성 데이터입니다. 0.5 nm마다 점으로 읽습니다. 기울기 대비는 두 가우스 테두리의 추가 검출 수율입니다.',
      '입사 수와 입사 전자별 검출 수는 각각 포아송입니다. 평탄부 수율은 0.25 SE/e⁻입니다. 두 σ는 전체 프레임 합 기준입니다.',
      '에지 σ는 한쪽 테두리의 번짐 폭입니다. 대비 0에서도 커널 폭을 표시합니다. 이동은 등속이고 대전과 수축은 제외합니다.',
      '실선은 기대값, 녹색 점선은 고정한 기대값입니다. 영상은 1.21 SE/e⁻ 부근부터 흰색입니다. Python의 난수열은 다릅니다.']
  };
}
