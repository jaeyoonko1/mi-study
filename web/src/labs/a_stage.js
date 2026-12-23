function normal(seed) {
  let state = seed >>> 0;
  function uniform() {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  }
  for (let i = 0; i < 8; i++) uniform();
  return () => Math.sqrt(-2*Math.log(1-uniform())) * Math.cos(2*Math.PI*uniform());
}

// Positions in mm, observed minus design in µm. Fit displacement to avoid subtracting large coordinates.
export function fitMarks(rows) {
  const [x0,y0,u0,v0] = rows[0].map((_,j)=>rows.reduce((s,r)=>s+r[j],0)/rows.length);
  let S = 0, dot = 0, cross = 0;
  for (const [x,y,u,v] of rows) {
    S += (x-x0)**2+(y-y0)**2;
    dot += (x-x0)*(u-u0)+(y-y0)*(v-v0);
    cross += (x-x0)*(v-v0)-(y-y0)*(u-u0);
  }
  if (!S) throw new RangeError('마크 간격이 0 mm입니다.');
  const a = dot/S, b = cross/S, tx = u0-a*x0+b*y0, ty = v0-b*x0-a*y0;
  const rss = rows.reduce((s,[x,y,u,v])=>s+(u-tx-a*x+b*y)**2+(v-ty-b*x-a*y)**2,0);
  return { tx, ty, a, b, rss, S, angle: 1e6*Math.atan2(b,1000+a),
    ppm: 1e6*(Math.hypot(1000+a,b)/1000-1) };
}

export function stitch(errors) {
  const chain = [0];
  for (const d of errors) chain.push(chain.at(-1)+d);
  const global = chain.map((x,i)=>x-i*chain.at(-1)/errors.length);
  return { chain, global };
}

export function stage(p, seed=7) {
  const draw = normal(seed), h = p.side/2;
  const scale = 1000.008, a = scale*Math.cos(80e-6)-1000, b = scale*Math.sin(80e-6);
  const marks = [[-h,h],[h,h],[h,-h],[-h,-h]].map(([x,y],i)=>[
    x,y,6+a*x-b*y+p.noise*draw()+(i===0?p.miss:0),-4+b*x+a*y+p.noise*draw()
  ]);
  const rows = marks.slice(p.use==='skip'?1:0), fit = fitMarks(rows);
  // Subtract estimated translation then undo rotation. Rotation preserves the error norm.
  const t = fit.angle*1e-6;
  const edge = Math.hypot(6-fit.tx+80*(a+1000*(1-Math.cos(t))), -4-fit.ty+80*(b-1000*Math.sin(t)));
  const paths = stitch([.5,.25,.75,.5,.25,.5,.75,.5]);
  const path = paths[p.mode];
  return { p, marks, fit, paths, m: {
    rms: Math.sqrt(fit.rss/rows.length), df: 2*rows.length-4,
    angleError: Math.abs(fit.angle-80), edge, tile: Math.max(...path.map(Math.abs)),
    travel: (rows.length-1)*p.side
  }};
}

function frame(c, h) {
  const w = c.clientWidth || 320, ratio = window.devicePixelRatio || 1;
  c.width = w*ratio;
  c.height = h*ratio;
  c.style.height = h+'px';
  const ctx = c.getContext('2d'), css = getComputedStyle(document.documentElement);
  ctx.scale(ratio,ratio);
  ctx.font = '13px "Noto Sans KR",sans-serif';
  ctx.textBaseline = 'middle';
  return { ctx, w, color: key => css.getPropertyValue('--'+key).trim() };
}

function layout(c, { marks, fit, p }) {
  const { ctx,w,color } = frame(c,252);
  const k = Math.min(1.52,(w-60)/100), cx=w/2;
  ctx.strokeStyle=color('line2');
  ctx.strokeRect(cx-50*k,96-50*k,100*k,100*k);
  const residuals=marks.map(([x,y,u,v])=>[u-fit.tx-fit.a*x+fit.b*y,v-fit.ty-fit.b*x-fit.a*y]);
  const gain = Math.min(18,p.side*k*.38)/Math.max(1,...residuals.map(r=>Math.hypot(...r)));
  marks.forEach(([x,y],i)=>{
    const X=cx+x*k, Y=96-y*k, [u,v]=residuals[i];
    ctx.fillStyle=color(i===0?'warn':'acc');
    ctx.strokeStyle=ctx.fillStyle;
    ctx.beginPath(); ctx.arc(X,Y,4,0,7);
    if (!i && p.use==='skip') ctx.stroke(); else ctx.fill();
    ctx.lineWidth=2;
    ctx.beginPath(); ctx.moveTo(X,Y); ctx.lineTo(X+gain*u,Y-gain*v); ctx.stroke();
  });
  ctx.fillStyle=color('ink');
  ctx.textAlign='center';
  const f = x=>x.toFixed(2);
  ctx.fillText('이동 ('+f(fit.tx)+', '+f(fit.ty)+') µm',cx,197,w-8);
  ctx.fillText('회전 '+f(fit.angle)+' µrad · 배율차 '+f(fit.ppm)+' ppm',cx,220,w-8);
  ctx.fillStyle=color('ink3');
  ctx.fillText('1번 잔차 '+f(Math.hypot(...residuals[0]))+' µm',cx,242,w-8);
}

export function register({ plot }) {
  return {
    id:'a_stage', version:1, engine:['browser'], slow:false, level:'개념 실험',
    why:'마크 근처에서 잘 맞아도 멀리 있는 본딩 위치는 빗나갈 수 있습니다. 끝점과 타일 경계를 따로 확인하세요.',
    goal:{ t:'기본 잡음·오인식에서 끝 오차 ≤ 1.25 µm, 타일 ≤ 0.3 µm, 이동 ≤ 160 mm',
      ok:(m,p)=>p.noise===.5 && p.miss===12 && m.edge<=1.25 && m.tile<=.3 && m.travel<=160 },
    groups:[{t:'정사각형 마크',c:[
      {k:'side',ko:'마크 간격',min:10,max:100,step:10,d:20,u:'mm'},
      {k:'noise',ko:'축별 측정 잡음 σ',min:0,max:2,step:.1,d:.5,u:'µm'},
      {k:'miss',ko:'1번 오인식 · X',min:0,max:20,step:1,d:12,u:'µm'},
      {k:'use',ko:'검토 후 피팅',seg:[['all','4점'],['skip','1번 제외']],d:'all'}
    ]},{t:'타일 9장',c:[
      {k:'mode',ko:'스티칭',seg:[['chain','연쇄'],['global','양끝 고정']],d:'chain'}
    ]}],
    presets:[['좁은 배치',{}],['무잡음',{side:80,noise:0,miss:0}],['넓은 배치',{side:80}],
      ['재검 후 연결',{side:80,use:'skip',mode:'global'}]],
    async run(p,seed,signal) { signal.throwIfAborted(); return stage(p,seed); },
    views:[{t:'마크 잔차 확대',s:'주황은 1번 · 빈 원은 제외',chart:1,d:layout}],
    mets:[['rms','마크 RMS','µm',x=>x.toFixed(2),-1],['df','잔차 자유도','',x=>x,1],
      ['angleError','회전 절대오차','µrad',x=>x.toFixed(2),-1],['edge','끝 오차','µm',x=>x.toFixed(2),-1],
      ['tile','최대 타일 오차','µm',x=>x.toFixed(2),-1],['travel','마크 간 이동','mm',x=>x,-1]],
    charts:[{t:'타일 위치 오차 (µm)',s:'실선은 선택 · 점선은 다른 방식',d(c,r){
      const series = mode=>r.paths[mode].map((v,i)=>[i+1,v]);
      plot(c,{x:[1,9],y:[-.5,4.2],xt:[1,3,5,7,9],yt:[0,1,2,3,4],xl:'타일 번호',
        s:[{p:series(r.p.mode==='chain'?'global':'chain'),c:'--ink3',dash:[4,4]},
          {p:series(r.p.mode),c:'--acc',w:2.5}]});
    }}],
    code:p=>`import numpy as np

side, noise, miss = ${p.side}, ${p.noise}, ${p.miss}
skip, mode = ${p.use==='skip'?1:0}, "${p.mode}"
state = 7
def uniform():
    global state
    state = (1664525*state + 1013904223) % 2**32
    return state / 2**32

for _ in range(8):
    uniform()

def normal():
    return np.sqrt(-2*np.log(1-uniform()))*np.cos(2*np.pi*uniform())

z = side/2*np.array([-1+1j, 1+1j, 1-1j, -1-1j])  # mm
q = 1000.008*np.exp(80e-6j)
d = 6-4j+(q-1000)*z + noise*np.array([complex(normal(),normal()) for _ in z])
d[0] += miss
z, d = z[skip:], d[skip:]
u = z-z.mean()
k = np.vdot(u,d-d.mean())/np.vdot(u,u).real
t = d.mean()-k*z.mean()
angle = np.angle(1000+k)
edge = abs(6-4j-t+80*(q-1000*np.exp(1j*angle)))
rms = np.sqrt(np.mean(abs(d-t-k*z)**2))
path = np.cumsum([0,.5,.25,.75,.5,.25,.5,.75,.5])
if mode == "global":
    path -= np.linspace(0,path[-1],len(path))
print("합성 데이터 · 이동 (µm)", t.real, t.imag)
print(f"회전 {angle*1e6:.2f} µrad, 배율차 {(abs(1000+k)-1000)*1000:.2f} ppm")
print(f"마크 RMS {rms:.2f} µm, 잔차 자유도 {2*len(z)-4}")
print(f"회전 절대오차 {abs(angle*1e6-80):.2f} µrad, 끝 오차 {edge:.2f} µm")
print(f"최대 타일 오차 {max(abs(path)):.2f} µm, 마크 간 이동 {(len(z)-1)*side} mm")`,
    limits:[
      '설계점은 정확하고 축별 정규 잡음은 독립입니다. 강의의 각도 산포 근사는 오인식이 없고 잡음이 마크 간격보다 충분히 작을 때만 씁니다. 화면은 atan2로 계산합니다.',
      '배율차 8 ppm은 기구에서 보정하지 않습니다. 끝 오차는 (80, 0) mm 한 점의 강체 보정 후 거리입니다. 이동은 채택한 마크 사이만 셉니다.',
      '스티칭은 별도 1차원 예입니다. 양끝 기준은 정확하고 이웃 측정의 가중치는 같습니다. 타일 오차는 참위치와의 차이입니다.'
    ]
  };
}
