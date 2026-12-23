const rad = Math.PI/180;
function signals(p, edge, retained, angle) {
  const bf = +(angle <= edge), f = p.na**2, r = p.rough/100;
  const flux = 1000*p.time*Math.cos(angle*rad);
  const bg = flux*((1-r)*bf + r*f);
  // Scratch and particle redirect a share of the remaining specular beam.
  const scatter = p.kind === 'scratch' ? .02+.5*Math.sin(angle*rad)**2 : .3;
  const change = p.kind === 'stain' ? -.16*bg : flux*(1-r)*scatter*(f-bf);
  const defect = bg + change*retained;
  const contrast = bg+defect ? (defect-bg)/(defect+bg) : 0;
  return { bg, defect, delta: Math.abs(change)*retained, bf, contrast };
}

export function illuminate(p) {
  const edge = Math.asin(p.na)*180/Math.PI;
  const blur = p.speed*p.time/1000, tmax = 500/p.speed;
  // Center of a unit triangular line profile integrated over a box of width blur.
  const retained = blur <= 2 ? 1-blur/4 : 1/blur;
  const at = angle => signals(p, edge, retained, angle);
  const angles = Array.from({ length: 161 }, (_, i) => i/2);
  angles.push(edge, edge+1e-8);
  const curve = angles.sort((a,b) => a-b).map(a => [a,at(a).contrast]);
  return { p, retained, curve, m: { ...at(p.angle), edge, blur, tmax } };
}

function rays(c, { p, m }) {
  const w = c.clientWidth || 340, ratio = window.devicePixelRatio || 1;
  const cx = w/2, y = 165, radius = Math.min(cx-12, 128);
  c.width = w*ratio;
  c.height = 202*ratio;
  c.style.height = '202px';
  const ctx = c.getContext('2d'), css = getComputedStyle(document.documentElement);
  const color = name => css.getPropertyValue('--'+name);
  ctx.scale(ratio,ratio);
  ctx.beginPath();
  ctx.moveTo(cx,y);
  ctx.arc(cx,y,radius,(-90-m.edge)*rad,(-90+m.edge)*rad);
  ctx.closePath();
  ctx.fillStyle = color('acc-soft');
  ctx.fill();
  ctx.strokeStyle = color('acc');
  ctx.stroke();
  function line(x1,y1,x2,y2,key,width) {
    ctx.strokeStyle = color(key);
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x1,y1);
    ctx.lineTo(x2,y2);
    ctx.stroke();
  }
  line(6,y+2,w-6,y+2,'ink3',3);
  ctx.setLineDash([3,4]);
  line(cx,y,cx,30,'ink3',1);
  ctx.setLineDash([]);
  const dx = radius*Math.sin(p.angle*rad), dy = radius*Math.cos(p.angle*rad);
  line(cx-dx,y-dy,cx,y,'warn',3);
  line(cx,y,cx+dx,y-dy,m.bf ? 'acc-t' : 'ink',2);
  ctx.font = '13px "Noto Sans KR",sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = color('acc-t');
  ctx.fillText('수광 반각 '+m.edge.toFixed(1)+'°',cx,18);
  ctx.fillStyle = color('ink');
  ctx.fillText('입사 '+p.angle+'°  ·  '+(m.bf ? '정반사 수광 (BF)' : '정반사 제외 (DF)'),cx,192);
}

const two = x => x.toFixed(2);
export function register({ plot }) {
  return {
    id: 'o_illum', version: 1, engine: ['browser'], level: '개념 실험', slow: false,
    why: '정반사를 피하면 배경이 어두워집니다. 움직이는 스크래치에서 필요한 전자 수도 확보할 수 있을까요?',
    goal: { t: '스크래치 · 250 mm/s 이상에서 번짐 ≤ 0.5 px, 밝은 대비 ≥ 80%, 신호 차이 ≥ 80 e⁻',
      ok: (m,p) => p.kind === 'scratch' && p.speed >= 250 && m.blur <= .5 &&
        m.contrast >= .8 && m.delta >= 80 },
    groups: [{ t: '반사 조명', c: [
      { k: 'angle', ko: '법선 기준 입사각', min: 0, max: 80, step: 1, u: '°', d: 10 },
      { k: 'na', ko: '렌즈 NA', min: .1, max: .85, step: .01, d: .3 },
      { k: 'kind', ko: '결함 종류', seg: [['scratch','스크래치'],['particle','파티클'],['stain','얼룩']], d: 'scratch' },
      { k: 'rough', ko: '거칠기 · 확산 비율', min: 0, max: 30, step: 1, u: '%', d: 2 }
    ] }, { t: '이송 · 물체면 1 µm/px', c: [
      { k: 'speed', ko: '이송 속도', min: 50, max: 1000, step: 50, u: 'mm/s', d: 500 },
      { k: 'time', ko: '노출 시간', min: .1, max: 10, step: .1, u: 'µs', d: 4 }
    ] }],
    presets: [['동축 근처', {}], ['빠른 암시야', { angle: 55, na: .5, speed: 250, time: 2 }],
      ['거친 표면', { angle: 55, na: .5, rough: 25 }], ['흡수 얼룩', { kind: 'stain', angle: 0, time: 1 }]],
    async run(p, seed, signal) { signal.throwIfAborted(); return illuminate(p); },
    views: [{ t: '입사광과 정반사광', s: '왼쪽 입사 · 부채꼴은 수광 범위', chart: 1, d: rays }],
    mets: [['contrast','부호 있는 대비','%',v => (100*v).toFixed(1),1],
      ['delta','신호 차이','e⁻',two,1], ['bg','배경','e⁻',two,-1], ['defect','결함 중심','e⁻',two,1],
      ['bf','조명 방식','',v => v ? 'BF' : 'DF',-1], ['edge','수광 반각','°',two,1],
      ['blur','이송 번짐','px',v => v.toFixed(3),-1], ['tmax','반 픽셀 노출 한도','µs',v => v.toFixed(3),1]],
    charts: [{ t: '입사각별 대비', s: '양수는 밝은 결함 · 점은 현재 각도', d(c,r,base) {
      plot(c, { x: [0,80], y: [-1,1], xt: [0,20,40,60,80], yt: [-1,-.5,0,.5,1],
        yf: v => 100*v+'%', xl: '법선 기준 입사각 (°)', dot: [r.p.angle,r.m.contrast],
        s: [...(base ? [{ p: base.curve, c: '--ink3', dash: [5,4] }] : []),
          { p: [[r.m.edge,-1],[r.m.edge,1]], c: '--warn', dash: [3,3] }, { p: r.curve, c: '--acc' }] });
    } }],
    code: p => `import numpy as np

angle, na, r = ${p.angle}, ${p.na}, ${p.rough}/100
v, t, kind = ${p.speed}, ${p.time}, "${p.kind}"
edge = np.degrees(np.arcsin(na))
bf = int(angle <= edge)
b = v*t/1000
h = 1-b/4 if b <= 2 else 1/b
F = 1000*t*np.cos(np.radians(angle))
B = F*((1-r)*bf+r*na**2)
s = 0.02+0.5*np.sin(np.radians(angle))**2 if kind == "scratch" else 0.3
delta = -0.16*B if kind == "stain" else F*(1-r)*s*(na**2-bf)
D = B+delta*h
C = (D-B)/(D+B) if D+B else 0
print("합성 데이터 · 조명 방식", "BF" if bf else "DF")
print(f"수광 반각 {edge:.2f}°, 배경 {B:.2f} e⁻, 결함 중심 {D:.2f} e⁻")
print(f"부호 있는 대비 {C:.1%}, 신호 차이 {abs(delta)*h:.2f} e⁻")
print(f"이송 번짐 {b:.3f} px, 반 픽셀 노출 한도 {500/v:.3f} µs")`,
    limits: [
      '공기 중 법선 방향 관찰과 평행광입니다. 정반사는 경계까지 전부 들어옵니다. 유한 광원과 표면 기울기는 전환을 완만하게 만듭니다.',
      '거칠기는 램버트 확산 비율로 대신합니다. 결함별 산란과 흡수 계수는 합성값입니다. 산란 방향, 편광, 다층막, 센서 포화와 잡음은 제외합니다.',
      '일정 속도와 전역 셔터를 가정합니다. 이송 방향 삼각형 신호의 중심값을 노출 동안 평균합니다. 0.5 px는 이 실습의 허용값입니다.',
      '배경과 결함이 모두 0이면 대비는 정의되지 않아 0으로 표시합니다. 대비가 커도 신호 차이가 작으면 검출이 어려울 수 있습니다.'
    ]
  };
}
