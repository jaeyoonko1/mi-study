// Keep both statuses distinct and finite in saved metrics.
const SATURATED = -1, OUTSIDE = -2;

export function snr(signal, floorVariance, frames) {
  return signal ? signal * Math.sqrt(frames/(signal+floorVariance)) : 0;
}

export function exposure(p) {
  const signal = p.photons*p.qe/100, dark = p.dark*.01;
  const max = 2**p.bits-1, range = p.full/(p.analog*p.digital);
  const step = p.full/(max*p.analog), quant = step/Math.sqrt(12);
  const darkVariance = dark + p.read**2, floor = darkVariance + quant**2;
  const valid = n => Math.sqrt(n + darkVariance) >= step/2;
  const output = Math.min(max, (signal+dark)*max/range);
  const clipped = signal+dark >= range;
  const components = [Math.sqrt(signal), Math.sqrt(dark), p.read, quant];
  const ratio = clipped ? SATURATED : valid(signal) ? snr(signal, floor, p.frames) : OUTSIDE;
  const dr = valid(0) ? 20*Math.log10((range-dark)/Math.sqrt(floor)) : OUTSIDE;
  const curve = [];
  const start = Math.log10(Math.max(1, ((step/2)**2-darkVariance)*100/p.qe));
  const end = Math.min(5, Math.log10((range-dark)*100/p.qe));
  for (let i = 0; start < end && i <= 100; i++) {
    const x = start + (end-start)*i/100, n = 10**x*p.qe/100;
    if (valid(n) && n+dark < range) curve.push([x, snr(n, floor, p.frames)]);
  }
  return { p, components, curve, clipped, signal, m: {
    ratio, output, quant, range, ceiling: Math.sqrt(p.full), dr
  } };
}

function noiseBars(canvas, r) {
  const w = canvas.clientWidth || 340, ratio = window.devicePixelRatio || 1;
  canvas.width = w*ratio;
  canvas.height = 144*ratio;
  canvas.style.height = '144px';
  const ctx = canvas.getContext('2d'), css = getComputedStyle(document.documentElement);
  ctx.scale(ratio, ratio);
  ctx.font = '13px "Noto Sans KR",sans-serif';
  const scale = (w-137)/Math.max(...r.components);
  r.components.forEach((v, i) => {
    const y = 36*i+21;
    ctx.fillStyle = css.getPropertyValue('--ink');
    ctx.textAlign = 'left';
    ctx.fillText(['광자 샷','암전류 샷','읽기','양자화'][i], 0, y);
    ctx.textAlign = 'right';
    ctx.fillText(v.toFixed(2)+' e⁻', w-2, y);
    ctx.fillStyle = css.getPropertyValue('--fill');
    ctx.fillRect(62, y-10, w-137, 9);
    ctx.fillStyle = css.getPropertyValue(i === 3 ? '--warn' : '--acc');
    ctx.fillRect(62, y-10, scale*v, 9);
  });
}

const one = x => x.toFixed(1);
export function register({ plot }) {
  return {
    id: 'o_snr', version: 1, engine: ['browser'], level: '물리 근사', slow: false,
    why: '어두운 배선과 밝은 패드를 함께 찍습니다. 잡음을 줄이면서 밝은 곳의 포화도 피하세요.',
    goal: { t: '기본 센서와 400광자/px에서 게인과 평균만 바꿔 SNR ≥ 26, 입력 상한 ≥ 2000 e⁻, 4장 이하',
      ok: (m,p) => p.photons === 400 && p.qe === 50 && p.dark === 10 && p.read === 3 &&
        p.full === 20000 && p.bits === 8 && m.ratio >= 26 && m.range >= 2000 && p.frames <= 4 },
    groups: [{ t: '픽셀 한 개 · 10 ms/장', c: [
      { k: 'photons', ko: '입사 광자 수', min: 0, max: 100000, step: 10, u: '개/장', d: 400 },
      { k: 'qe', ko: '양자효율 QE', min: 5, max: 100, step: 5, u: '%', d: 50 },
      { k: 'dark', ko: '암전류', min: 0, max: 500, step: 10, u: 'e⁻/s', d: 10 },
      { k: 'read', ko: '읽기 잡음', min: 0, max: 20, step: .5, u: 'e⁻', d: 3 },
      { k: 'full', ko: '풀웰 용량', min: 5000, max: 60000, step: 1000, u: 'e⁻', d: 20000 }
    ] }, { t: '변환과 평균', c: [
      { k: 'analog', ko: '아날로그 게인', min: 1, max: 16, step: 1, u: '×', d: 1 },
      { k: 'bits', ko: 'ADC 비트 수', min: 8, max: 16, step: 1, u: 'bit', d: 8 },
      { k: 'digital', ko: '디지털 게인', min: 1, max: 8, step: 1, u: '×', d: 1 },
      { k: 'frames', ko: '평균 장수', min: 1, max: 16, step: 1, u: '장', d: 1 }
    ] }],
    presets: [['거친 ADC', {}], ['밝기만 증폭', { digital: 8 }], ['4장 계측', { analog: 8, frames: 4 }],
      ['정밀 ADC', { bits: 16 }], ['출력 포화', { photons: 6000, analog: 8 }]],
    async run(p, seed, signal) { signal.throwIfAborted(); return exposure(p); },
    views: [{ t: '한 장의 잡음 성분', s: '입력 환산 표준편차 · 양자화는 균일 오차 가정', chart: 1, d: noiseBars }],
    mets: [['ratio','평균 SNR','',v => v === SATURATED ? '포화' : v === OUTSIDE ? '근사 밖' : v.toFixed(2),1],
      ['range','입력 상한','e⁻',one,1], ['output','반올림 전 출력','DN',one,1],
      ['quant','양자화 잡음 근사','e⁻',v => v.toFixed(3),-1],
      ['dr','한 장 DR','',v => v === OUTSIDE ? '근사 밖' : one(v)+' dB',1], ['ceiling','풀웰 샷 한계','',one,1]],
    charts: [{ t: '평균 SNR', s: '가로 3은 1000광자 · 근사 밖과 포화 구간 제외', d(c, r, base) {
      const top = Math.ceil(Math.max(1, r.m.ratio, r.curve.at(-1)?.[1] ?? 0, base?.curve.at(-1)?.[1] ?? 0)/10)*10;
      plot(c, { x: [0,5], y: [0,top], xt: [0,1,2,3,4,5], yt: [0,top/2,top],
        xl: 'log₁₀(장당 픽셀 입사 광자 수)', dot: r.m.ratio < 0 || !r.signal ? null : [Math.log10(r.p.photons),r.m.ratio],
        s: [...(base ? [{ p: base.curve, c: '--ink3', dash: [5,4] }] : []), { p: r.curve, c: '--acc' }] });
    } }],
    code: p => `import numpy as np

N = ${p.photons} * ${p.qe}/100
D, r, W = ${p.dark}*0.01, ${p.read}, ${p.full}
A, G, K = ${p.analog}, ${p.digital}, ${p.frames}
L = 2**${p.bits} - 1
step = W/(L*A)
q = step/np.sqrt(12)
dark_var = D+r**2
V = dark_var+q**2
R = W/(A*G)
if N+D >= R:
    ratio = "포화"
elif np.sqrt(N+dark_var) < step/2:
    ratio = "근사 밖"
else:
    ratio = f"{N*np.sqrt(K/(N+V)):.2f}"
dr = f"{20*np.log10((R-D)/np.sqrt(V)):.1f} dB" if np.sqrt(dark_var) >= step/2 else "근사 밖"
print("합성 데이터 · 평균 SNR", ratio)
print(f"입력 상한 {R:.1f} e⁻, 반올림 전 출력 {min(L,(N+D)*L/R):.1f} DN")
print(f"양자화 잡음 근사 {q:.3f} e⁻, 한 장 DR {dr}")
print(f"풀웰 샷 한계 {np.sqrt(W):.1f}")`,
    limits: [
      '장당 10 ms입니다. 광자와 암전류는 독립 포아송 과정입니다. 암평균은 계산에서 빼도 샷 잡음은 남습니다. 정지 시료의 독립 프레임만 √K 이득을 얻습니다.',
      '1배에서 풀웰을 ADC 최댓값에 맞춥니다. ADC 앞 잡음의 표준편차가 반 칸보다 작으면 코드가 거의 바뀌지 않아 평균까지 치우칠 수 있습니다. 이때 SNR은 근사 밖입니다.',
      '출력은 같은 비트 폭에서 반올림 전 평균값을 제한합니다. 평균이 상한 이상이면 선형 SNR은 무효입니다. 포화 근처의 부분 잘림은 생략합니다.',
      'DR은 한 장의 가용 순신호 상한과 무광 잡음의 비입니다. 무광에서도 ADC 앞 잡음이 반 칸 이상이어야 표시합니다. 풀웰 샷 한계는 다른 잡음이 없는 한 장의 이상값입니다.'
    ]
  };
}
