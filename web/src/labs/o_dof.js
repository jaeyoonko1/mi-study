// Two equal ROIs with 8 px and 4 px sinusoidal periods. Derivatives ignore the seam.
const failed = 20; // Outside the entire search error range. Numeric for saved metrics.
export function focus(p) {
  const depth = .55 / p.na**2;
  const response = dz => 2 ** (-((2*dz/depth)**2));
  const low = p.metric === 'lap' ? (2-Math.SQRT2)**2 : .5;
  const high = p.metric === 'lap' ? 4 : 1;
  const score = z => (p.contrast/100)**2 *
    (4*low*response(z) + high*response(z-p.height)) / (4*low+high);
  const n = Math.floor(6/p.pitch);
  const samples = Array.from({ length: 2*n+1 }, (_, i) => {
    const z = (i-n)*p.pitch;
    return [z, score(z)];
  });
  const [candidate, peak] = samples.reduce((a, b) => b[1] > a[1] ? b : a);
  const best = peak > 0 && Math.abs(candidate) < n*p.pitch ? candidate : null;
  const curve = Array.from({ length: 241 }, (_, i) => [i/20-6, score(i/20-6)]);
  return { p, curve, samples, best, lower: response(p.z), m: {
    depth, rayleigh: .61*.55/p.na, scale: p.lens === 'tele' ? 0 : p.height/100,
    sharp: response(p.z-p.height), peak, shots: samples.length,
    error: best === null ? failed : Math.abs(best-p.height)
  } };
}

const percent = x => (100*x).toFixed(1);
export function register({ paint, gray, plot }) {
  return {
    id: 'o_dof', version: 1, engine: ['browser'], level: '개념 실험', slow: false,
    why: '단차 위 배선을 재려면 선명도 최대점이 어느 면인지와 높이에 따른 배율 변화를 함께 확인해야 합니다.',
    goal: { t: '단차 2.5 µm에서 윗면 선명도 ≥ 80%, AF 오차 ≤ 0.15 µm, 25장 이하, 분해 간격 ≤ 0.7 µm, 배율 오차 ≤ 0.01%',
      ok: (m,p) => p.height === 2.5 && m.sharp >= .8 && m.error <= .15 &&
        m.shots <= 25 && m.rayleigh <= .7 && m.scale <= .01 },
    groups: [{ t: '시료와 광학계', c: [
      { k: 'z', ko: '현재 초점 위치', min: -6, max: 6, step: .1, u: 'µm', d: 0 },
      { k: 'height', ko: '단차', min: 0, max: 5, step: .1, u: 'µm', d: 2.5 },
      { k: 'na', ko: '렌즈 NA', min: .2, max: .8, step: .01, d: .35 },
      { k: 'lens', ko: '렌즈 방식', seg: [['normal','일반'],['tele','물체측 텔레센트릭']], d: 'normal' }
    ] }, { t: '영상 AF · ±6 µm 탐색', c: [
      { k: 'metric', ko: 'AF 지표', seg: [['ten','테넨그라드'],['lap','라플라시안']], d: 'ten' },
      { k: 'pitch', ko: '표본 간격', min: .25, max: 2, step: .25, u: 'µm', d: 2 },
      { k: 'contrast', ko: '아랫면 무늬 대비', min: 0, max: 100, step: 5, u: '%', d: 80 }
    ] }],
    presets: [['두 높이', {}], ['윗면 계측', { z: 2.5, na: .65, pitch: .5, lens: 'tele', metric: 'lap' }],
      ['무늬 없는 면', { contrast: 0 }], ['좁은 피크', { na: .8, metric: 'lap', pitch: 1 }]],
    async run(p, seed, signal) { signal.throwIfAborted(); return focus(p); },
    views: [{ t: '현재 초점에서 본 배선', s: '위쪽은 윗면 · 아래쪽은 기준면', d(c, { p, lower, m }) {
      paint(c, 160, 48, i => {
        const top = i < 160*24;
        const a = p.contrast/100 * (top ? .5*Math.sqrt(m.sharp) : Math.sqrt(lower));
        return gray(127.5*(1+a*Math.cos(2*Math.PI*(i%160)/(top ? 4 : 8))));
      });
    } }],
    mets: [['sharp','윗면 선명도','%',percent,1],
      ['error','AF 절대 오차','µm',v => v === failed ? '실패' : v.toFixed(2),-1],
      ['depth','회절 심도','µm',v => v.toFixed(2),1],
      ['rayleigh','분해 간격','µm',v => v.toFixed(3),-1],
      ['scale','배율 오차','%',v => v.toFixed(3),-1],
      ['shots','AF 표본 수','장',v => v,-1], ['peak','표본 최고점','%',percent,1]],
    charts: [{ t: 'AF 선명도 곡선', s: '꺾은 점선은 표본 · 점은 AF 선택 · 세로선은 윗면', d(c, r, base) {
      plot(c, { x: [-6,6], y: [0,1], xt: [-6,-3,0,3,6], yt: [0,.25,.5,.75,1],
        yf: v => 100*v+'%', xl: '초점 위치 (µm)', dot: r.best === null ? null : [r.best,r.m.peak],
        s: [...(base ? [{ p: base.curve, c: '--ink3', dash: [6,5] }] : []),
          { p: [[r.p.height,0],[r.p.height,1]], c: '--line2' },
          { p: r.curve, c: '--acc' }, { p: r.samples, c: '--warn', dash: [3,3] }] });
    } }],
    code: p => `import numpy as np

z, h, na, step = ${p.z}, ${p.height}, ${p.na}, ${p.pitch}
C = ${p.contrast}/100
D = 0.55/na**2  # µm
def response(dz):
    return 2.0**(-(2*dz/D)**2)

n = int(6/step)
x = np.arange(-n, n+1)*step
a, b = ((2-np.sqrt(2))**2, 4) if "${p.metric}" == "lap" else (0.5, 1)
s = C**2*(4*a*response(x)+b*response(x-h))/(4*a+b)
i = np.argmax(s)
valid = s[i] > 0 and 0 < i < len(x)-1
scale = 0 if "${p.lens}" == "tele" else h/100
print(f"합성 데이터 · 윗면 선명도 {response(z-h):.1%}")
print("AF 절대 오차", f"{abs(x[i]-h):.2f} µm" if valid else "실패")
print(f"회절 심도 {D:.2f} µm, 분해 간격 {0.61*0.55/na:.3f} µm")
print(f"배율 오차 {scale:.3f} %, AF 표본 수 {len(x)} 장, 표본 최고점 {s[i]:.1%}")`,
    limits: [
      '공기 중 0.55 µm 단색광입니다. 회절 심도 λ/NA²를 선명도의 반치전폭으로 놓은 가우스 근사입니다. 분해 간격은 원형 동공의 레일리 기준입니다.',
      '두 구역의 초점 내 대비비는 2 대 1입니다. 윗면 선명도는 무늬와 무관한 광학 응답입니다. 표본은 0에서 양쪽으로 6 µm 이내만 찍습니다. 끝점이나 무신호는 실패입니다.',
      '배율 오차는 입사동공 거리 10 mm에서 단차를 거리로 나눈 일차 근사입니다. 이상적인 물체측 텔레센트릭만 0입니다. 그림은 배율 변화를 생략합니다.',
      '잡음과 구동 지연은 없습니다. 실제 저대비 실패 한계나 능동 센서의 추종 성능은 예측하지 않습니다.'
    ]
  };
}
