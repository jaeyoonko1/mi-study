const n = 96, side = 56, focal = 80;
const tau = 2*Math.PI;

export function project(H,x,y) {
  const z = H[6]*x+H[7]*y+H[8];
  return [(H[0]*x+H[1]*y+H[2])/z, (H[3]*x+H[4]*y+H[5])/z];
}

// Four nondegenerate point pairs in local pixel coordinates, H33 = 1.
export function homography(from,to) {
  const rows = from.flatMap(([x,y],i) => {
    const [u,v] = to[i];
    return [[x,y,1,0,0,0,-u*x,-u*y,u], [0,0,0,x,y,1,-v*x,-v*y,v]];
  });
  for (let j = 0; j < 8; j++) {
    let best = j;
    for (let i = j+1; i < 8; i++) if (Math.abs(rows[i][j]) > Math.abs(rows[best][j])) best = i;
    [rows[j],rows[best]] = [rows[best],rows[j]];
    const pivot = rows[j][j];
    if (Math.abs(pivot) < 1e-12) throw new RangeError('호모그래피를 정할 수 없는 네 점입니다.');
    for (let k = j; k <= 8; k++) rows[j][k] /= pivot;
    for (let i = 0; i < 8; i++) if (i !== j) {
      const factor = rows[i][j];
      for (let k = j; k <= 8; k++) rows[i][k] -= factor*rows[j][k];
    }
  }
  return [...rows.map(row=>row[8]),1];
}

export function transform(p) {
  const a = p.scale*Math.cos(p.angle*tau/360), b = p.scale*Math.sin(p.angle*tau/360);
  const g = p.perspective/32;
  return [a+p.dx*g,-b,p.dx,b+p.dy*g,a,p.dy,g,0,1];
}

export function radial(x,y,k) {
  const factor = 1+k*(x*x+y*y)/(focal*focal);
  return [x*factor,y*factor];
}

export function undistort(x,y,k) {
  if (!k) return [x,y];
  const r2 = (x*x+y*y)/(focal*focal);
  // Solve for the inverse scale on the monotone branch of the sensor model.
  let lo = 0, hi = 1.25;
  for (let i = 0; i < 52; i++) {
    const s = (lo+hi)/2;
    if (s*(1+k*r2*s*s) < 1) lo = s;
    else hi = s;
  }
  return [x*(lo+hi)/2,y*(lo+hi)/2];
}

function cubic(a,b,c,d,t) {
  return b + .5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)));
}

export function sample(image,width,x,y,method) {
  if (method === 'nearest') return image[Math.floor(y+.5)*width+Math.floor(x+.5)];
  const i = Math.floor(x), j = Math.floor(y), u = x-i, v = y-j, o = j*width+i;
  if (method === 'linear') {
    return (1-v)*((1-u)*image[o]+u*image[o+1]) + v*((1-u)*image[o+width]+u*image[o+width+1]);
  }
  const row = k => cubic(image[k-1],image[k],image[k+1],image[k+2],u);
  return cubic(row(o-width),row(o),row(o+width),row(o+2*width),v);
}

const scene = (x,y) => 120 + 48*Math.cos(tau*x/5) + 36*Math.cos(tau*y/7) + 18*Math.cos(tau*(x+y)/12);

function shift(image,method) {
  const out = new Float64Array(n*n);
  for (let y = 0; y < n; y++) for (let x = 2; x < n-1; x++) {
    const i = y*n+x;
    out[i] = method === 'nearest' ? image[i] : method === 'linear' ? (image[i-1]+image[i])/2
      : cubic(image[i-2],image[i-1],image[i],image[i+1],.5);
  }
  return out;
}

export function warp(p) {
  // Refitting known parameters from corners can move a nearest-neighbour tie by one ulp.
  const angle = p.angle*(Math.PI/180), cos = Math.cos(angle), sin = Math.sin(angle);
  const sensor = Float64Array.from({length:n*n},(_,i)=>scene(...undistort(i%n-48,Math.floor(i/n)-48,p.k)));
  const target = new Float64Array(side*side), sx = target.slice(), sy = target.slice();
  const valid = new Uint8Array(side*side), output = target.slice(), error = target.slice();
  let count = 0, sum = 0;
  for (let y = -30; y <= 30; y += 10) for (let x = -30; x <= 30; x += 10) {
    const [a,b] = radial(x,y,p.k), [c,d] = radial(x,y,p.fix);
    sum += (a-c)**2+(b-d)**2;
  }
  for (let i = 0; i < target.length; i++) {
    const u = i%side-28-p.dx, v = Math.floor(i/side)-28-p.dy;
    const X = (cos*u+sin*v)/p.scale, Y = (-sin*u+cos*v)/p.scale;
    const den = 1-p.perspective*X/32, x = X/den, y = Y/den;
    const [a,b] = radial(x,y,p.fix);
    sx[i] = a+48; sy[i] = b+48;
    // Use the same support for all five curves, including four half-pixel shifts.
    if (sx[i] < 10 || sx[i] >= 86 || sy[i] < 2 || sy[i] >= 94) continue;
    valid[i] = 1;
    target[i] = scene(x,y);
    count++;
  }
  const curve = [];
  let image = sensor;
  for (let step = 0; step <= 4; step++) {
    if (step) image = shift(image,p.method);
    let loss = 0;
    for (let i = 0; i < target.length; i++) if (valid[i]) {
      const value = sample(image,n,sx[i]+step/2,sy[i],p.method);
      const delta = value-target[i];
      loss += delta*delta;
      if (step === p.steps) { output[i] = value; error[i] = Math.abs(delta); }
    }
    curve.push([step,Math.sqrt(loss/count)]);
  }
  return { p, sensor, output, error, valid, curve, m: {
    rms:curve[p.steps][1], direct:curve[0][1], grid:Math.sqrt(sum/49), count
  } };
}

export function register({ paint,gray,plot }) {
  return {
    id:'a_warp', version:1, engine:['browser'], level:'개념 실험', slow:false,
    why:'격자 좌표를 정확히 맞춰도 보간을 거듭하면 배선 대비가 줄어듭니다. 위치와 밝기 오차를 나눠 보세요.',
    goal:{ t:'기본 촬영·변환에서 격자 RMS ≤ 0.05 px, 밝기 RMS ≤ 2 DN',
      ok:(m,p)=>p.angle===10 && p.scale===1.1 && p.dx===.5 && p.dy===-1 && p.perspective===.1 && p.k===-.1 && m.grid<=.05 && m.rms<=2 },
    groups:[{ t:'평면 변환', c:[
      { k:'angle', ko:'회전', min:-20, max:20, step:1, d:10, u:'°' },
      { k:'scale', ko:'배율', min:.8, max:1.4, step:.05, d:1.1, u:'×' },
      { k:'dx', ko:'가로 이동', min:-4, max:4, step:.5, d:.5, u:'px' },
      { k:'dy', ko:'세로 이동', min:-4, max:4, step:.5, d:-1, u:'px' },
      { k:'perspective', ko:'원근 · 32 px 기준', min:-.2, max:.2, step:.05, d:.1 }
    ] },{ t:'렌즈와 재표본', c:[
      { k:'k', ko:'실제 왜곡 k1', min:-.12, max:.12, step:.01, d:-.1 },
      { k:'fix', ko:'보정에 쓸 k1', min:-.12, max:.12, step:.01, d:0 },
      { k:'method', ko:'보간', seg:[['nearest','최근접'],['linear','선형'],['cubic','삼차']], d:'linear' },
      { k:'steps', ko:'추가 재표본 · 0.5 px씩', min:0, max:4, step:1, d:3, u:'회' }
    ] }],
    presets:[['기본 촬영',{}],['정수 이동',{angle:0,scale:1,dx:2,dy:-1,perspective:0,k:0,steps:0}],
      ['격자 보정',{fix:-.1}],['한 번에 변환',{fix:-.1,method:'cubic',steps:0}],
      ['축소와 원근',{scale:.8,perspective:.2,angle:20,k:.12,fix:.12,method:'nearest',steps:0}]],
    async run(p,seed,signal) { signal.throwIfAborted(); return warp(p); },
    views:[
      { t:'센서 격자', s:'96 × 96 px · 왜곡 포함', d(c,r) { paint(c,n,n,i=>gray(r.sensor[i])); } },
      { t:'변환 결과', s:'56 × 56 px · 남색은 제외', d(c,r) {
        paint(c,side,side,i=>r.valid[i] ? gray(r.output[i]) : [28,45,75]);
      } },
      { t:'절대 오차', s:'검정 0 · 노랑 40 DN 이상', d(c,r) {
        paint(c,side,side,i=>r.valid[i] ? [12*r.error[i],6.4*r.error[i],0] : [28,45,75]);
      } }
    ],
    mets:[['rms','밝기 RMS','DN',v=>v.toFixed(3),-1],['direct','한 번에 변환','DN',v=>v.toFixed(3),-1],
      ['grid','격자 RMS','px',v=>v.toFixed(4),-1],['count','비교 픽셀','px',v=>v,1]],
    charts:[{ t:'반복 재표본 손실', s:'세로축은 밝기 RMS (DN) · 점선은 기준', d(c,r,base) {
      const top = Math.max(2,2*Math.ceil(Math.max(...r.curve.concat(base?.curve || []).map(v=>v[1]))/2));
      plot(c,{ x:[0,4], y:[0,top], xt:[0,1,2,3,4], yt:[0,top/2,top], xl:'추가 재표본 (회)', dot:r.curve[r.p.steps],
        s:[...(base ? [{ p:base.curve, c:'--ink3', dash:[5,4] }] : []),{ p:r.curve, c:'--acc' }] });
    } }],
    code:p=>`import numpy as np

k, fix, method, steps = ${p.k}, ${p.fix}, "${p.method}", ${p.steps}
def scene(x,y):
    return (120+48*np.cos(2*np.pi*x/5)+36*np.cos(2*np.pi*y/7)
            +18*np.cos(2*np.pi*(x+y)/12))

y,x = np.indices((96,96))-48
r2 = (x*x+y*y)/80**2
lo, hi = np.zeros_like(r2), np.full_like(r2,1.25)
for _ in range(52):
    s = (lo+hi)/2
    below = s*(1+k*r2*s*s)<1
    lo, hi = np.where(below,s,lo), np.where(below,hi,s)
s = (lo+hi)/2 if k else 1
image = scene(x*s,y*s)

v,u = np.indices((56,56))-28
u,v = u-(${p.dx}), v-(${p.dy})
a = np.deg2rad(${p.angle})
X = (np.cos(a)*u+np.sin(a)*v)/${p.scale}
Y = (-np.sin(a)*u+np.cos(a)*v)/${p.scale}
den = 1-(${p.perspective})*X/32
x,y = X/den,Y/den
f = 1+fix*(x*x+y*y)/80**2
sx,sy = 48+x*f,48+y*f
valid = (sx>=10)&(sx<86)&(sy>=2)&(sy<94)
sx,sy,truth = sx[valid],sy[valid],scene(x[valid],y[valid])

def weights(t):
    u = t-np.floor(t)
    if method=="nearest":
        return [(0, u<.5),(1, u>=.5)]
    if method=="linear":
        return [(0,1-u),(1,u)]
    return [(-1,-u*(1-u)**2/2),(0,1-2.5*u**2+1.5*u**3),
            (1,u*(1+4*u-3*u**2)/2),(2,-u**2*(1-u)/2)]

def rms(img,x,y):
    out = sum(wx*wy*img[y.astype(int)+j,x.astype(int)+i]
              for i,wx in weights(x) for j,wy in weights(y))
    return np.sqrt(np.mean((out-truth)**2))

direct = rms(image,sx,sy)
for _ in range(steps):
    image = sum(w*np.roll(image,1-i,axis=1) for i,w in weights(.5))
loss = rms(image,sx+steps/2,sy)
gy,gx = np.mgrid[-30:31:10,-30:31:10]
grid = abs(k-fix)*np.sqrt(np.mean((gx**2+gy**2)**3))/80**2
print(f"합성 데이터 · 밝기 RMS {loss:.3f} DN · 한 번에 변환 {direct:.3f} DN")
print(f"격자 RMS {grid:.4f} px · 비교 픽셀 {truth.size} px")`,
    limits:[
      '합성 데이터는 연속 코사인 격자를 점 표본화합니다. 센서 중심 (48,48) px, 초점거리 80 px입니다. k1만 있는 모델이며 화면 안의 단조 구간에서 역을 구합니다.',
      '격자 RMS는 7 × 7개 기준점의 센서 재투영 오차입니다. 밝기 RMS는 연속 정답과 비교합니다. 모든 반복에 필요한 이웃이 있는 영역만 쓰므로 조건별 비교 픽셀 수도 확인하세요.',
      '추가로 0.5 px씩 오른쪽으로 옮긴 뒤 마지막 좌표에서 상쇄합니다. 삼차는 Keys 계수 −0.5입니다. 축소용 저역통과와 센서 잡음은 넣지 않았습니다.'
    ]
  };
}
