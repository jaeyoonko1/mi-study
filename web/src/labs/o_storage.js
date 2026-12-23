// T.81 K.1, natural (row, column) order, before the zigzag scan.
export const luma = [
  16,11,10,16,24,40,51,61, 12,12,14,19,26,58,60,55,
  14,13,16,24,40,57,69,56, 14,17,22,29,51,87,80,62,
  18,22,37,56,68,109,103,77, 24,35,55,64,81,104,113,92,
  49,64,78,87,103,121,120,101, 72,92,95,98,112,100,103,99
];
export function table(q) {
  const s = q < 50 ? Math.floor(5000/q) : 200-2*q;
  return luma.map(x => Math.max(1, Math.min(255, Math.floor((x*s+50)/100))));
}

const each = fn => Array.from({length:64}, (_,i) => fn(i>>3,i%8));
export const basis = each((k,x) => k ? Math.cos(Math.PI*k*(2*x+1)/16)/2 : Math.SQRT1_2/2);
export function dct(a, inverse=false) {
  const b = (k,x) => inverse ? basis[x*8+k] : basis[k*8+x];
  const pass = v => each((k,j) => {
    let sum=0;
    for (let i=0;i<8;i++) sum+=b(k,i)*v[j*8+i];
    return sum;
  });
  return pass(pass(a));
}

// Stabilize mathematical half-integers against the roundoff of two dot products.
const round = x => Math.sign(x)*Math.floor(Math.abs(x)+.5+1e-12);
export function block(raw, steps) {
  const coeff=dct(raw.map(x=>x-128));
  const z=coeff.map((x,i)=>round(x/steps[i]));
  const back=dct(z.map((x,i)=>x*steps[i]),true);
  return {coeff,z,back,decoded:back.map(x=>Math.min(255,Math.max(0,round(x+128))))};
}

const zig=[];
for(let s=0;s<=14;s++) for(let i=Math.max(0,s-7);i<=Math.min(7,s);i++)
  zig.push(s%2 ? i*8+s-i : (s-i)*8+i);

// Payload model: an 8-bit symbol for each category/run-size and the amplitude bits.
export function bits(z, previous) {
  const size=x=>x ? 1+Math.floor(Math.log2(Math.abs(x))) : 0;
  let n=8+size(z[0]-previous), run=0;
  for(const i of zig.slice(1)) {
    if(!z[i]) { run++; continue; }
    n+=8*(1+Math.floor(run/16))+size(z[i]);
    run=0;
  }
  return n+(run ? 8 : 0);
}

function residualBytes(raw) {
  const counts=new Map();
  raw.forEach((x,i)=>{
    const d=x-(i%32 ? raw[i-1] : 128);
    counts.set(d,(counts.get(d)||0)+1);
  });
  let total=0;
  for(const n of counts.values()) total+=n*Math.log2(raw.length/n);
  return total/8;
}

export function storage(p) {
  const steps=table(p.q), raw=[], decoded=[], tiles=[];
  let n=0, prev=0;
  for(let t=0;t<8;t++) {
    const a=each((y,x)=>{
      if(t===1 || t===2) return 128-(x===p.x && (t===2 || y===3) ? p.depth : 0);
      return 128+((x*5+y*3+t*7)%11)-5+12*+(x>=5);
    });
    const tile=block(a,steps);
    tiles.push(tile);
    n+=bits(tile.z,prev);
    prev=tile.z[0];
    a.forEach((v,i)=>{
      const j=(8*(t>>2)+(i>>3))*32+8*(t%4)+i%8;
      raw[j]=v;
      decoded[j]=tile.decoded[i];
    });
  }
  const profiles=[1,2].map(t=>tiles[t].decoded.slice(24,32).map(v=>128-v));
  const [point,line]=profiles.map(a=>a[p.x]);
  // Rank missing locations after the largest possible shift (7 px).
  const shift=a=>{
    const peak=Math.max(...a);
    return peak<=0 || a.indexOf(peak)!==a.lastIndexOf(peak) ? 8 : Math.abs(a.indexOf(peak)-p.x);
  };
  return {p,raw,decoded,profiles,tiles,m:{bytes:Math.ceil(n/8),lower:residualBytes(raw),
    point,line,dp:shift(profiles[0]),dl:shift(profiles[1])}};
}

function python(p) {
  return `import numpy as np
q, x0, depth = ${p.q}, ${p.x}, ${p.depth}
base = np.array(${JSON.stringify(luma)}).reshape(8,8)
scale = 5000//q if q < 50 else 200-2*q
step = np.clip((base*scale+50)//100,1,255)
y,x = np.indices((8,8))
C = np.cos(np.pi*y*(2*x+1)/16)/2
C[0] /= np.sqrt(2)
def nearest(a):
    return (np.sign(a)*np.floor(abs(a)+.5+1e-12)).astype(int)

raw = np.zeros((16,32),int)
order = sorted(range(64), key=lambda i: (i//8+i%8, i if (i//8+i%8)%2 else -i))
prev = bits = 0
print("합성 데이터")
for t in range(8):
    a = 128+(5*x+3*y+7*t)%11-5+12*(x>=5)
    if t in (1,2):
        a = 128-depth*((x==x0) & ((t==2) | (y==3)))
    raw[8*(t//4)+y,8*(t%4)+x] = a
    z = nearest((C @ (a-128) @ C.T)/step)
    b = np.clip(nearest(C.T @ (z*step) @ C+128),0,255)
    bits += 8+int(z[0,0]-prev).bit_length()
    prev, run = z[0,0], 0
    for v in z.ravel()[order[1:]]:
        if v:
            bits += 8*(1+run//16)+int(v).bit_length()
            run = 0
        else:
            run += 1
    bits += 8*(run>0)
    if t in (1,2):
        d = 128-b[3]
        pos = np.flatnonzero(d==max(d))
        shift = abs(pos[0]-x0) if len(pos)==1 and max(d)>0 else "미정"
        name = "점" if t==1 else "선"
        print(f"{name} 대비 {d[x0]} DN · {name} 이동 {shift} px")
_, counts = np.unique(np.diff(raw,axis=1,prepend=128),return_counts=True)
print(f"JPEG 추정 {(bits+7)//8} B")
print(f"무손실 하한 {sum(counts*np.log2(raw.size/counts))/8:.1f} B")`;
}

export function register({paint,gray,plot}) {
  const loc=x=>x===8?'미정':x;
  return {
    id:'o_storage',version:1,engine:['browser'],slow:false,level:'개념 실험',
    why:'검사 원본을 줄일 때 약한 점과 가는 선의 위치도 남을까요? 합성 데이터의 같은 행을 비교합니다.',
    goal:{t:'12 DN 결함 · 300 B 이하로 두 대비 ≥ 8 DN, 이동 0 px',ok:(m,p)=>
      p.depth===12 && m.bytes<=300 && Math.min(m.point,m.line)>=8 && m.dp===0 && m.dl===0},
    groups:[{t:'저장 조건',c:[
      {k:'q',ko:'JPEG 품질',min:1,max:100,step:1,d:60},
      {k:'x',ko:'블록 안 열',min:0,max:7,step:1,d:3,u:'px'},
      {k:'depth',ko:'원래 대비',min:1,max:24,step:1,d:12,u:'DN'}
    ]}],
    presets:[['리뷰 사본',{}],['블록 가장자리',{q:96,x:0}],['한 칸 이동',{q:89,x:1}],['최고 품질',{q:100}]],
    async run(p,seed,signal){signal.throwIfAborted();return storage(p);},
    views:[['raw','원본'],['decoded','복원']].map(([key,t])=>({t,s:'위 중앙 두 칸 · 점과 선',d(c,r){
      paint(c,32,16,i=>gray(146+8*(r[key][i]-128)));
    }})),
    charts:[{t:'넷째 행 대비',s:'강조색 점 · 주황 선 (DN)',d(c,r,base){
      const curve=(a,color,dash)=>({p:a.map((v,i)=>[i,v]),c:color,dash});
      const values=[...r.profiles.flat(),...(base?.profiles[0]??[])];
      const lo=8*Math.floor(Math.min(-8,...values)/8), hi=8*Math.ceil(Math.max(16,...values)/8);
      const yt=Array.from({length:1+(hi-lo)/8},(_,i)=>lo+8*i);
      plot(c,{x:[0,7],y:[lo,hi],xt:[0,1,2,3,4,5,6,7],yt,xl:'블록 안 열 (px)',
        dot:[r.p.x,r.m.point],s:[...(base?[curve(base.profiles[0],'--ink3',[4,4])]:[]),
          curve(r.profiles[1],'--warn'),curve(r.profiles[0],'--acc')]});
    }}],
    mets:[['bytes','JPEG 추정','B',v=>v,-1],['lower','무손실 하한','B',v=>v.toFixed(1),-1],
      ['point','점 대비','DN',v=>v,1],['line','선 대비','DN',v=>v,1],
      ['dp','점 이동','px',loc,-1],['dl','선 이동','px',loc,-1]],
    code:python,
    limits:['합성 데이터 · 8비트 회색 32×16 px입니다. 보기만 8배로 강조합니다. 넷째 행에서 128 DN과의 차이를 읽습니다.',
      'JPEG 추정은 DC 차와 지그재그 AC의 기호당 8비트에 진폭 비트를 더합니다. 실제 허프만 길이, 헤더, 바이트 삽입은 제외합니다.',
      '무손실 하한은 왼쪽 예측 잔차를 독립 기호로 보는 경험 엔트로피입니다. 실제 파일 크기가 아닙니다.',
      '양의 최고 대비가 없거나 동점이면 위치 미정입니다. 이동은 가로 오차의 절댓값입니다. 점선은 기준 점의 단면입니다.']
  };
}
