function stream(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525,state)+1013904223) >>> 0;
    return state/4294967296;
  };
}

export function correct(p, seed = 7) {
  const w = 128, h = 64, line = p.sensor === 'line';
  const random = stream(seed);
  const normal = () => Math.sqrt(-2*Math.log(1-random()))*Math.cos(2*Math.PI*random());
  const raw = [], fixed = [], count = line ? w : w*h;
  let vi = 0, vd = 0, vf = 0, sum = 0;
  const pixels = Array.from({ length: count }, (_, i) => {
    const x = i%w, y = Math.floor(i/w);
    const gain = 1 + (random()<.5 ? -1 : 1)*p.prnu/100;
    const offset = 100 + (random()<.5 ? -1 : 1)*p.dsnu;
    const g = gain*(1-p.vignette/100*((2*x+1)/w-1)**2);
    const a = Math.abs(x-w/2)<=3 && (line || Math.abs(y-h/2)<=3) ? 1-p.dust/100 : 1;
    const dark = offset + p.noise*normal()/Math.sqrt(p.dark);
    const flat = offset + 4000*g*a + p.noise*normal()/Math.sqrt(p.flat);
    // Derivatives of T*(I-D)/(F-D) share a single dark master.
    const v = (p.noise/(g*a))**2, s = .25/a;
    vi += v;
    vd += v*(1-s)**2;
    vf += v*s*s;
    return { mean: offset+1000*g, dark, flat };
  });
  for (let i = 0; i < w*h; i++) {
    const { mean, dark, flat } = pixels[i%count];
    const value = mean + p.noise*normal();
    const corrected = 4000*(value-dark)/(flat-dark);
    raw.push(value);
    fixed.push(corrected);
    sum += (corrected-1000)**2;
  }
  const variance = (vi + vd/p.dark + vf/p.flat)/count;
  const curve = Array.from({ length: 64 }, (_, i) => [i+1,(vi+(vd+vf)/(i+1))/count]);
  return { p, w, h, raw, fixed, variance, curve, m: {
    rms: Math.sqrt(variance), floor: Math.sqrt(vi/count), observed: Math.sqrt(sum/(w*h)),
    bias: 1000*p.dust/(100-p.dust), total: p.dark+p.flat
  } };
}

const two = x => x.toFixed(2);
export function register({ paint, gray, plot }) {
  return {
    id: 'o_ffc', version: 1, engine: ['browser'], level: '물리 근사', slow: false,
    why: '세로 줄을 없애려다 먼지 자국을 새길 수 있습니다. 보정용 촬영 예산을 나누고 남은 오차를 확인하세요.',
    goal: { t: '라인스캔 · 잡음 8 DN에서 16장 이내로 가짜 줄 0 DN, 이론 잡음은 검사 하한의 103.2% 이하',
      ok: (m,p) => p.sensor === 'line' && p.noise === 8 && m.total <= 16 &&
        m.bias === 0 && m.rms <= 1.032*m.floor },
    groups: [{ t: '보정 촬영', c: [
      { k: 'dark', ko: '다크 장수', min: 1, max: 64, step: 1, u: '장', d: 2 },
      { k: 'flat', ko: '플랫 장수', min: 1, max: 64, step: 1, u: '장', d: 2 },
      { k: 'dust', ko: '플랫 먼지 차광률', min: 0, max: 40, step: 5, u: '%', d: 0 }
    ] }, { t: '고정 패턴과 시간 잡음', c: [
      { k: 'sensor', ko: '센서', seg: [['line','라인스캔'],['area','면 센서']], d: 'line' },
      { k: 'prnu', ko: 'PRNU', min: 0, max: 10, step: 1, u: '%', d: 4 },
      { k: 'dsnu', ko: 'DSNU', min: 0, max: 50, step: 1, u: 'DN', d: 20 },
      { k: 'vignette', ko: '가장자리 광량 감소', min: 0, max: 50, step: 5, u: '%', d: 20 },
      { k: 'noise', ko: '장당 시간 잡음', min: 0, max: 16, step: 1, u: 'DN', d: 8 }
    ] }],
    presets: [['두 장씩', {}], ['균등 배분', { dark: 8, flat: 8 }],
      ['다크 우선', { dark: 12, flat: 4 }], ['먼지 낀 플랫', { dark: 12, flat: 4, dust: 20 }],
      ['무잡음', { noise: 0 }]],
    async run(p, seed, signal) { signal.throwIfAborted(); return correct(p, seed); },
    views: [{ t: '보정 전', s: '800~1200 DN', d(c,r) {
      paint(c,r.w,r.h,i => gray((r.raw[i]-800)*255/400));
    } }, { t: '보정 후', s: '같은 밝기 범위', d(c,r) {
      paint(c,r.w,r.h,i => gray((r.fixed[i]-800)*255/400));
    } }],
    mets: [['rms','이론 잡음','DN',two,-1], ['observed','영상 RMSE','DN',two,-1],
      ['floor','검사 하한','DN',two,-1], ['bias','먼지 편향','DN',two,-1],
      ['total','보정 장수','장',v => v,-1]],
    charts: [{ t: '잔류 분산 (DN²)', s: '같은 장수씩 촬영 · 수평선은 검사 하한의 제곱', d(c,r,base) {
      const top = Math.max(2,Math.ceil(Math.max(r.curve[0][1],base?.curve[0][1] || 0)/2)*2);
      const floor = r.m.floor**2;
      plot(c, { x: [1,64], y: [0,top], xt: [1,16,32,48,64], yt: [0,top/2,top],
        xl: '다크와 플랫 각각 M (장)', dot: r.p.dark === r.p.flat ? [r.p.dark,r.variance] : null,
        s: [...(base ? [{ p: base.curve, c: '--ink3', dash: [5,4] }] : []),
          { p: [[1,floor],[64,floor]], c: '--warn', dash: [3,3] }, { p: r.curve, c: '--acc' }] });
    } }],
    code: p => `import numpy as np

line = "${p.sensor}" == "line"
nd, nf, sigma = ${p.dark}, ${p.flat}, ${p.noise}
n = 128 if line else 128*64
state = 7
def uniform():
    global state
    state = (1664525*state+1013904223) % 2**32
    return state/2**32

def noise():
    return np.sqrt(-2*np.log(1-uniform()))*np.cos(2*np.pi*uniform())

pixels = []
for i in range(n):
    x, y = i%128, i//128
    g = 1 + (-1 if uniform()<0.5 else 1)*${p.prnu}/100
    b = 100 + (-1 if uniform()<0.5 else 1)*${p.dsnu}
    g *= 1-${p.vignette}/100*((2*x+1)/128-1)**2
    a = 1-${p.dust}/100 if abs(x-64)<=3 and (line or abs(y-32)<=3) else 1
    D = b + sigma*noise()/np.sqrt(nd)
    F = b + 4000*g*a + sigma*noise()/np.sqrt(nf)
    pixels.append((b+1000*g, D, F, (sigma/(g*a))**2, 0.25/a))

mu, D, F, v, s = np.array(pixels).T
I = np.tile(mu, 8192//n) + sigma*np.array([noise() for _ in range(8192)])
Y = 4000*(I.reshape(-1,n)-D)/(F-D)
V = v*(1+(1-s)**2/nd+s**2/nf)
print(f"합성 데이터 · 이론 잡음 {np.sqrt(V.mean()):.2f} DN")
print(f"영상 RMSE {np.sqrt(np.mean((Y-1000)**2)):.2f} DN")
print(f"검사 하한 {np.sqrt(v.mean()):.2f} DN, 먼지 편향 {1000*${p.dust}/(100-${p.dust}):.2f} DN")
print(f"보정 장수 {nd+nf} 장")`,
    limits: [
      '선형 센서에서 검사 신호 1000 DN, 플랫 4000 DN, 평균 오프셋 100 DN입니다. PRNU와 DSNU는 각각 설정값만큼 양쪽으로 갈립니다.',
      '세 촬영의 시간 잡음은 같은 표준편차의 독립 정규분포입니다. 분모 잡음이 작을 때만 일차 분산이 맞습니다. 광량별 샷 잡음 차이와 포화는 제외합니다.',
      '이론 잡음에는 먼지 편향을 넣지 않습니다. 영상 RMSE는 1000 DN과의 차이로 먼지까지 셉니다. 라인스캔은 보정 오차도 열마다 반복합니다.',
      '먼지는 보정할 때만 같은 자리에 있습니다. 검사 하한은 현재 분모에서 보정용 평균의 잡음만 없앤 값입니다.'
    ]
  };
}
