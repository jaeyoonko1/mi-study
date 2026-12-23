const W = 96, H = 64, cell = 50, maxDN = 127;

export function kernel(s) {
  if (!s) return [1];
  const radius = Math.ceil(4*s);
  const h = Array.from({ length: 2*radius+1 }, (_,i) => Math.exp(-.5*((i-radius)/s)**2));
  const sum = h.reduce((a,b) => a+b,0);
  return h.map(v => v/sum);
}

// Periodic boundaries preserve total flux in both separable passes.
function blur(a, w, h) {
  const height = a.length/w, radius = (h.length-1)/2;
  const tmp = new Float64Array(a.length), out = new Float64Array(a.length);
  for (let y = 0; y < height; y++) {
    for (let j = 0; j < h.length; j++) {
      const offset = y*w, dx = j-radius+w;
      for (let x = 0; x < w; x++) tmp[offset+x] += h[j]*a[offset+(x+dx)%w];
    }
  }
  for (let y = 0; y < height; y++) {
    for (let j = 0; j < h.length; j++) {
      const src = ((y+j-radius+height)%height)*w;
      for (let x = 0; x < w; x++) out[y*w+x] += h[j]*tmp[src+x];
    }
  }
  return out;
}

function integrate(a, side) {
  const w = W/side, out = new Float64Array(a.length/side**2);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) out[Math.floor(y/side)*w + Math.floor(x/side)] += a[y*W+x];
  }
  return out;
}

// The largest possible mean is 480 photons, so exp(-mu) stays representable.
export function photonSampler(seed) {
  let state = seed >>> 0;
  return mu => {
    const limit = Math.exp(-mu);
    let product = 1, n = 0;
    while (product > limit) {
      state = (Math.imul(1664525,state) + 1013904223) >>> 0;
      product *= (state+.5)/4294967296;
      n++;
    }
    return Math.max(0,n-1);
  };
}

export function adjacent(h) {
  let cross = 0, square = 0;
  for (let i = 0; i < h.length; i++) {
    cross += h[i]*(h[i+1] ?? 0);
    square += h[i]**2;
  }
  return cross/square;
}

function correlation(a, w) {
  const mean = a.reduce((s,v) => s+v,0)/a.length;
  let cross = 0, square = 0;
  for (let i = 0; i < a.length; i++) {
    const dx = a[i]-mean;
    cross += dx*(a[(i+1)%w ? i+1 : i+1-w]-mean);
    square += dx*dx;
  }
  return square ? cross/square : null;
}

export function forward(p, seed = 7) {
  const pitch = Number(p.pitch), side = pitch/cell, w = W/side, h = H/side;
  const light = new Float64Array(W*H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const wire = (x >= 12 && x < 28 || x >= 68 && x < 84) && y%16 < 6;
      const defect = x >= 44 && x < 52 && y >= 28 && y < 36;
      light[y*W+x] = p.flux*cell**2/1e6*(defect ? .2 : wire ? .45 : 1);
    }
  }
  const optical = blur(light,W,kernel(p.sigma/cell));
  const mean = integrate(optical,side), background = p.flux*pitch**2/1e6;
  const contrast = 1-mean[(h/2)*w+w/2]/background;
  const noise = p.noise === 'on';
  const sample = field => noise ? field.map(photonSampler(seed)) : field.slice();
  const digitize = x => Math.min(maxDN,Math.floor(x+.5));
  const shot = sample(mean), adc = shot.map(digitize);
  const rms = Math.sqrt(shot.reduce((s,v,i) => s + (v-mean[i])**2,0)/shot.length);
  const filter = kernel(p.sigma/pitch);
  const processed = blur(sample(integrate(light,side)).map(digitize),w,filter);
  // A separate flat exposure isolates noise from pattern and edge covariance.
  const flat = new Float64Array(128*96).fill(40);
  if (noise) flat.set(flat.map(photonSampler(seed+1)).map(digitize));
  const filtered = blur(flat,128,filter);
  const before = noise ? correlation(flat,128) : null;
  const after = noise ? correlation(filtered,128) : null;
  const clipped = shot.reduce((s,v) => s + (Math.floor(v+.5) > maxDN),0)/shot.length;
  return { p, w, h, light, optical, mean, shot, adc, processed, before, after,
    flat: flat.slice(0,128*16), filtered: filtered.slice(0,128*16), theory: noise ? adjacent(filter) : null,
    m: { background, contrast, cnr: contrast*Math.sqrt(background), rms, clipped } };
}

function frame(c, height) {
  const ratio = window.devicePixelRatio || 1;
  c.width = (c.clientWidth || 340)*ratio; c.height = height*ratio; c.style.height = height+'px';
  const ctx = c.getContext('2d'), style = getComputedStyle(document.documentElement);
  ctx.scale(ratio,ratio);
  ctx.imageSmoothingEnabled = false;
  ctx.font = '13px "Noto Sans KR",sans-serif'; ctx.textBaseline = 'middle';
  ctx.fillStyle = style.getPropertyValue('--ink');
  return ctx;
}

function tile(ctx, data, width, x, y, w, h, gray) {
  const tile = document.createElement('canvas');
  tile.width = width; tile.height = data.length/width;
  const source = tile.getContext('2d'), image = source.createImageData(width,tile.height);
  for (let i = 0; i < data.length; i++) {
    const v = gray(data[i]);
    image.data[4*i] = image.data[4*i+1] = image.data[4*i+2] = v;
    image.data[4*i+3] = 255;
  }
  source.putImageData(image,0,0);
  ctx.drawImage(tile,x,y,w,h);
}

function stages(c,r) {
  const width = c.clientWidth || 340, cols = width < 510 ? 2 : 3;
  const w = Math.floor((width-10*(cols-1))/cols), h = Math.round(w*H/W);
  const row = h+50, ctx = frame(c,row*6/cols);
  const items = [
    ['1  조명 × 시료', '광자/격자',r.light], ['2  광학 PSF','광자/격자',r.optical],
    ['3  픽셀 적분','평균 광자/px',r.mean], ['4  광자 잡음','광자/px',r.shot],
    ['5  ADC','7비트 · DN',r.adc], ['비교  처리 블러','ADC 뒤 · DN',r.processed]
  ];
  items.forEach(([title,unit,a],i) => {
    const x = (i%cols)*(w+10), y = Math.floor(i/cols)*row;
    ctx.fillText(title,x,y+10,w);
    tile(ctx,a,i < 2 ? W : r.w,x,y+24,w,h,v => v*255/(i < 2 ? 30 : 160));
    ctx.fillText(unit,x,y+h+37,w);
  });
}

function strips(c,r) {
  const w = c.clientWidth || 340, h = Math.min(76,Math.round(w/8));
  const ctx = frame(c,2*(h+34)+28);
  const fmt = x => x === null ? '정의 안 됨' : x.toFixed(3);
  for (const [i,title,values,corr] of [[0,'광학 번짐',r.flat,r.before],[1,'처리 블러',r.filtered,r.after]]) {
    const y = i*(h+34);
    ctx.fillText(title+'   ρ = '+fmt(corr),0,y+12,w);
    tile(ctx,values,128,0,y+26,w,h,v => 128+10*(v-40));
  }
  ctx.fillText(r.theory === null ? '잡음이 없으면 분산이 0입니다.' :
    '이론값   광학 0 · 처리 '+fmt(r.theory),0,2*(h+34)+13,w);
}

export function register() {
  return {
    id: 'o_forward', version: 1, level: '물리 근사', engine: ['browser'], slow: false,
    why: '중앙의 어두운 입자가 어느 단계에서 흐려지는지 찾고, 센서 앞뒤의 번짐을 비교하세요.',
    goal: { t: '잡음 켜기·픽셀 100 nm 이하에서 중심 대비 ≥ 55%, 샷 CNR ≥ 5, 상한 초과 ≤ 1%',
      ok: (m,p) => p.noise === 'on' && Number(p.pitch) <= 100 && m.contrast >= .55 && m.cnr >= 5 && m.clipped <= .01 },
    groups: [{ t: '조명과 광학', c: [
      { k: 'flux', ko: '배경 노광량', min: 500, max: 12000, step: 500, u: '광자/µm²', d: 3000 },
      { k: 'sigma', ko: '번짐 표준편차', min: 0, max: 250, step: 10, u: 'nm', d: 200 }
    ] }, { t: '센서', c: [
      { k: 'pitch', ko: '픽셀 한 변', seg: [['50','50 nm'],['100','100 nm'],['200','200 nm']], d: '100' },
      { k: 'noise', ko: '광자 잡음', seg: [['on','켜기'],['off','끄기']], d: 'on' }
    ] }],
    presets: [['흐린 입자',{}],['번짐만 보기',{ noise: 'off' }],['광량과 초점',{ flux: 9000, sigma: 100 }],
      ['상한 초과',{ flux: 12000, sigma: 100 }],['작은 픽셀',{ flux: 9000, sigma: 100, pitch: '50' }]],
    async run(p,seed,signal) { signal.throwIfAborted(); return forward(p,seed); },
    views: [{ t: '영상 형성 순서', s: '시야 4.8 × 3.2 µm', chart: 1, d: stages }],
    mets: [['background','배경 평균','광자/px',v => v.toFixed(2),1],
      ['contrast','중심 대비','%',v => (v*100).toFixed(1),1],
      ['cnr','샷 CNR','',v => v.toFixed(2),1],
      ['rms','광자 잡음 RMS','광자/px',v => v.toFixed(2),-1],
      ['clipped','상한 초과','%',v => (100*v).toFixed(2),-1]],
    charts: [{ t: '가로 이웃 상관 ρ', s: '균일광 40광자/px · 일부 표시', d: strips }],
    code: p => `import numpy as np
from scipy.ndimage import convolve1d
from math import exp, ceil

flux, pitch, sigma = ${p.flux}, ${p.pitch}, ${p.sigma}
noise = ${p.noise === 'on' ? 'True' : 'False'}
b = pitch//50
y, x = np.indices((64,96))
wire = (((12<=x)&(x<28)) | ((68<=x)&(x<84))) & (y%16<6)
dot = (44<=x)&(x<52)&(28<=y)&(y<36)
light = flux*50**2/1e6*np.where(dot,.2,np.where(wire,.45,1.))

def blur(a, s):
    if not s:
        return a
    r = ceil(4*s)
    h = np.exp(-.5*(np.arange(-r,r+1)/s)**2)
    for axis in (1,0):
        a = convolve1d(a, h/h.sum(), axis=axis, mode="wrap")
    return a

def pixels(a):
    return a.reshape(64//b,b,96//b,b).sum(axis=(1,3))

def sample(a, seed=7):
    if not noise:
        return a
    out = np.zeros_like(a)
    for i, mu in enumerate(a.flat):
        product, limit, k = 1., exp(-mu), 0
        while product > limit:
            seed = (1664525*seed+1013904223) % 2**32
            product *= (seed+.5)/2**32
            k += 1
        out.flat[i] = max(0,k-1)
    return out

def adc(a):
    return np.minimum(127,np.floor(a+.5))

mean = pixels(blur(light,sigma/50))
shot = sample(mean)
image = adc(shot)
processed = blur(adc(sample(pixels(light))),sigma/pitch)
bg = flux*pitch**2/1e6
contrast = 1-mean[32//b,48//b]/bg
print(f"합성 데이터 · 배경 평균 {bg:.2f} 광자/px, 중심 대비 {contrast:.1%}")
print(f"샷 CNR {contrast*np.sqrt(bg):.2f}, 상한 초과 {(np.floor(shot+.5)>127).mean():.2%}")
print(f"광자 잡음 RMS {np.sqrt(np.mean((shot-mean)**2)):.2f} 광자/px")
flat = adc(sample(np.full((96,128),40.),8))
for name, a in [("광학 번짐",flat), ("처리 블러",blur(flat,sigma/pitch))]:
    z = a-a.mean()
    print(name, f"ρ = {(z*np.roll(z,-1,1)).sum()/(z*z).sum():.3f}" if noise else "ρ 정의 안 됨")`,
    limits: [
      '50 nm 격자 위 비간섭 세기를 가우스 PSF로 근사합니다. ±4σ 이상까지 잘라 정규화하고 경계를 반복합니다. 격자보다 좁은 번짐은 부정확합니다.',
      '정사각 픽셀, 감광 면적 100%, 광자당 전자 1개, 전자당 1 DN을 가정합니다. 독립 포아송 잡음만 넣고 7비트로 반올림·제한합니다.',
      '중심 대비와 샷 CNR은 ADC 전 기댓값입니다. 잡음을 꺼도 설계값은 같습니다. 상한 초과는 반올림값이 127 DN을 넘은 픽셀 비율입니다.',
      '비교 영상은 광학 번짐 없이 ADC 뒤에 같은 물리 폭의 필터를 씁니다. 상관은 별도 균일광 128 × 96 px에서 잽니다. 두 영상의 평균 신호까지 같다는 뜻은 아닙니다.'
    ]
  };
}
