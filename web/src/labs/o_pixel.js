const W = 96, H = 64, range = 65536;

export function quantize(value, bits) {
  const step = 2 ** (16 - bits);
  return Math.max(0, Math.min(range - step, Math.floor(value / step) * step));
}

export function expose(p, seed = 7) {
  const step = 2 ** (16 - p.bits);
  const encode = value => range * Math.min(1, value * p.exposure / (100 * range)) ** (1 / p.gamma);
  const bg = encode(16448), spot = encode(16512), bright = encode(48000);
  const raw = new Uint16Array(W * H), out = new Uint8Array(W * H);
  const profile = Array.from({ length: W }, (_, x) => [x, 0]);
  let state = seed >>> 0, sat = 0, sum = 0, square = 0, diff = 0, rawDiff = 0;
  for (let i = 0; i < out.length; i++) {
    const x = i % W, y = Math.floor(i/W);
    const middle = y >= 16 && y < 48;
    const defect = middle && x >= 32 && x < 64;
    const value = y < 8 ? bright : defect ? spot : bg;
    if (value >= range) sat++;
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    const u = p.dither === 'on' ? state / 4294967296 : 0;
    raw[i] = quantize(value + step*u, p.bits);
    out[i] = p.mode === 'shift' ? raw[i] >> 8 :
      Math.min(255, Math.max(0, Math.floor((raw[i] - bg + 1024) / 8)));
    if (!middle) continue;
    profile[x][1] += out[i]/32;
    if (x < 32) {
      sum += out[i];
      square += out[i] ** 2;
    }
    if (x < 64) {
      diff += defect ? out[i] : -out[i];
      rawDiff += defect ? raw[i] : -raw[i];
    }
  }
  const mean = sum/1024;
  for (const point of profile) point[1] -= mean;
  return { p, raw, out, profile, mean, m: {
    delta: diff/1024, raw: rawDiff/1024, noise: Math.sqrt(square/1024 - mean**2),
    sat: sat/out.length, step
  } };
}

export function register({ paint, gray, plot }) {
  return {
    id: 'o_pixel', version: 1, level: '개념 실험', engine: ['browser'], slow: false,
    why: '밝은 금속 띠를 포화시키지 않고 중앙의 약한 막 얼룩을 8비트에서 구별해 보세요.',
    goal: { t: '센서 포화 0%에서 출력 차이 10~12 DN, 배경 표준편차 ≤ 1 DN',
      ok: m => m.sat === 0 && m.delta >= 10 && m.delta <= 12 && m.noise <= 1 },
    groups: [
      { t: '노출과 부호화', c: [
        { k: 'exposure', ko: '상대 노출', min: 25, max: 400, step: 5, d: 100, u: '%' },
        { k: 'gamma', ko: '감마 γ', min: .5, max: 3, step: .1, d: 1 },
        { k: 'bits', ko: '비트 심도', min: 8, max: 16, step: 2, d: 8, u: 'bit' },
        { k: 'dither', ko: '양자화 전 디더', seg: [['off', '없음'], ['on', '균일 1 LSB 폭']], d: 'off' }
      ] },
      { t: '8비트로 내보내기', c: [
        { k: 'mode', ko: '변환 방식', seg: [['shift', '상위 8비트'], ['window', '윈도잉']], d: 'shift' }
      ] }
    ],
    presets: [['한 칸 미만', {}], ['디더로 평균 내기', { dither: 'on' }],
      ['16비트 원본', { bits: 16 }], ['막 얼룩 확대', { bits: 12, exposure: 125, mode: 'window' }],
      ['금속 포화', { bits: 12, exposure: 180, mode: 'window' }]],
    async run(p, seed, signal) { signal.throwIfAborted(); return expose(p, seed); },
    views: [
      { t: '8비트 출력', s: '위쪽은 밝은 금속 띠', d(c,r) {
        paint(c, W, H, i => gray(r.out[i]));
      } },
      { t: '배경과의 차이', s: '회색 0 · ±16 DN 범위', d(c,r) {
        paint(c, W, H, i => gray(128 + 8*(r.out[i]-r.mean)));
      } }
    ],
    mets: [
      ['delta', '출력 차이', 'DN', v => v.toFixed(3), 1],
      ['noise', '배경 표준편차', 'DN', v => v.toFixed(3), -1],
      ['sat', '센서 포화', '%', v => (100*v).toFixed(2), -1],
      ['raw', '변환 전 차이', 'DN₁₆', v => v.toFixed(2), 1],
      ['step', '양자화 간격', 'DN₁₆', v => v, -1]
    ],
    charts: [{ t: '열별 차이 (DN)', s: '가운데 32행 평균 · 점선은 기준', d(c,r,base) {
      const bound = Math.max(1, ...[r, base].filter(Boolean).flatMap(a => a.profile.map(([,v]) => Math.ceil(Math.abs(v)))));
      plot(c, { x: [0,95], y: [-bound,bound], xt: [0,16,32,48,64,80,95], yt: [-bound,0,bound],
        xl: '가로 위치 (px)', s: [
          ...(base ? [{ p: base.profile, c: '--ink3', dash: [5,4] }] : []),
          { p: r.profile, c: '--acc' }
        ] });
    } }],
    code: p => `import numpy as np

bits, exposure, gamma = ${p.bits}, ${p.exposure}, ${p.gamma}
mode, dither = "${p.mode}", "${p.dither}"
step = 2**(16-bits)
scene = np.full((64, 96), 16448.0)
scene[:8] = 48000
scene[16:48, 32:64] = 16512
linear = scene * exposure / (100 * 65536)
encoded = 65536 * np.minimum(linear, 1)**(1/gamma)
state = 7
def uniform():
    global state
    state = (1664525*state + 1013904223) % 2**32
    return state / 2**32

u = np.array([uniform() for _ in scene.flat]).reshape(scene.shape) if dither == "on" else 0
raw = np.minimum(np.floor(encoded/step + u)*step, 65536-step).astype(np.uint16)
out = raw >> 8 if mode == "shift" else np.clip(
    np.floor((raw.astype(float)-encoded[16, 0]+1024)/8), 0, 255).astype(np.uint8)

def diff(a):
    return a[16:48, 32:64].mean() - a[16:48, :32].mean()

print(f"합성 데이터 · 출력 차이 {diff(out):.3f} DN")
print(f"배경 표준편차 {out[16:48, :32].std():.3f} DN")
print(f"센서 포화 {(linear >= 1).mean():.2%}")
print(f"변환 전 차이 {diff(raw):.2f} DN₁₆")
print(f"양자화 간격 {step} DN₁₆")`,
    limits: [
      '선형 입력을 65536 DN₁₆에서 포화시킨 뒤 1/γ승과 내림을 적용합니다. γ가 1일 때만 선형 RAW에 해당합니다.',
      '균일 디더는 [0, 1) LSB를 더합니다. 광자·판독 잡음은 없습니다. Δ²/12는 오차가 한 칸에 균일할 때의 분산입니다.',
      '왼쪽과 중앙의 32 × 32 px 평균을 뺍니다. 윈도잉은 감마를 거친 배경 중심으로 폭 2048 DN₁₆만 남깁니다. 출력 잘림은 센서 포화에 세지 않습니다.'
    ]
  };
}
