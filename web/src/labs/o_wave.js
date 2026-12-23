// Tangential electric field convention. The transmitted flux enters a half-space.
export function film(d, wl, angle = 0, pol = 's') {
  const sin = Math.sin(angle*Math.PI/180);
  const cos = n => Math.sqrt(1-(sin/n)**2);
  const admittance = n => pol === 's' ? n*cos(n) : n/cos(n);
  const [a,b,c] = [1,1.5,4].map(admittance);
  const x = (a-b)/(a+b), y = (b-c)/(b+c);
  const phase = 4*Math.PI*1.5*d*cos(1.5)/wl;
  const cross = 2*x*y*Math.cos(phase);
  const den = 1+(x*y)**2+cross;
  return { R:(x*x+y*y+cross)/den, T:c/a*((1+x)*(1+y))**2/den };
}

function site(d,p,wl) {
  const defect = p.kind === 'bare' ? 0 : Math.max(0,d-20);
  const normal = film(d,wl,p.angle,p.pol).R;
  const fault = film(defect,wl,p.angle,p.pol).R;
  return { d,defect,normal,fault,gap:100*Math.abs(normal-fault) };
}

export function spectrum(p) {
  const sites = [p.d,p.d+40].map(d=>site(d,p,p.wl));
  const curves = sites.map(({d})=>Array.from({length:301},(_,i)=>[400+i,site(d,p,400+i).gap]));
  const [a,b] = sites;
  const bare = pol => film(0,p.wl,p.angle,pol).R;
  return { p,sites,curves,m:{ a:a.gap,b:b.gap,ra:a.normal,da:a.fault,rs:bare('s'),rp:bare('p') } };
}

function swatches(c,{sites}) {
  const w=c.clientWidth || 340, scale=window.devicePixelRatio || 1;
  c.width=w*scale; c.height=178*scale; c.style.height='178px';
  const ctx=c.getContext('2d'), css=getComputedStyle(document.documentElement);
  ctx.scale(scale,scale);
  ctx.font='13px "Noto Sans KR",sans-serif';
  ctx.textAlign='center';
  sites.forEach(({d,defect,normal,fault},i)=>{
    const y=90*i;
    [normal,fault].forEach((v,j)=>{
      const x=j*w/2, g=Math.round(255*v);
      ctx.fillStyle=css.getPropertyValue('--ink');
      const label=j?'결함 '+defect:'AB'[i]+' 정상 '+d;
      ctx.fillText(label+' nm',x+w/4,y+15,w/2-6);
      ctx.fillStyle='rgb('+g+','+g+','+g+')';
      ctx.fillRect(x,y+24,w/2,34);
      ctx.fillStyle=css.getPropertyValue('--ink2');
      ctx.fillText((100*v).toFixed(2)+'%',x+w/4,y+77);
    });
  });
}

const percent = v=>(100*v).toFixed(2);
const points = v=>v.toFixed(2);
export function register({plot}) {
  return {
    id:'o_wave', version:1, level:'물리 근사', engine:['browser'], slow:false,
    why:'두께가 다른 두 다이에서 같은 20 nm 손실을 찾습니다. 한쪽에서만 잘 보이는 파장을 걸러 보세요.',
    goal:{t:'45° · 200/240 nm 막에서 20 nm 손실의 두 차이 모두 ≥ 10%p',
      ok:(m,p)=>p.d===200 && p.angle===45 && p.kind==='thin' && Math.min(m.a,m.b)>=10},
    groups:[{t:'조명',c:[
      {k:'wl',ko:'파장',min:400,max:700,step:1,u:'nm',d:550},
      {k:'angle',ko:'법선 기준 입사각',min:0,max:80,step:1,u:'°',d:45},
      {k:'pol',ko:'편광',seg:[['s','s 편광'],['p','p 편광']],d:'p'}
    ]},{t:'막 두께 · B는 A보다 40 nm 두꺼움',c:[
      {k:'d',ko:'A 정상 두께',min:0,max:400,step:5,u:'nm',d:200},
      {k:'kind',ko:'결함',seg:[['thin','20 nm 손실'],['bare','막 없음']],d:'thin'}
    ]}],
    presets:[['기본 반사',{}],['수직 · 사분파',{angle:0,wl:600,d:100,kind:'bare'}],
      ['A만 선명',{pol:'s',wl:400}],['두 곳 모두',{pol:'s',wl:425}],['맨 기판의 p 최소',{angle:76,kind:'bare'}]],
    async run(p,seed,signal){ signal.throwIfAborted(); return spectrum(p); },
    views:[{t:'반사율 비교',s:'회색값은 반사율에 비례',chart:1,d:swatches}],
    mets:[['a','A 절대 차이','%p',points,1],['b','B 절대 차이','%p',points,1],
      ['ra','A 정상 반사율','%',percent,1],['da','A 결함 반사율','%',percent,1],
      ['rs','맨 기판 s','%',percent,1],['rp','맨 기판 p','%',percent,1]],
    charts:[{t:'반사율 차이 (%p)',s:'실선 A · 점선 B · 점은 A',d(c,r,base){
      const top=Math.max(15,5*Math.ceil(Math.max(...[...r.curves,...(base?.curves??[])].flat().map(v=>v[1]))/5));
      plot(c,{x:[400,700],y:[0,top],xt:[400,500,600,700],yt:[0,top/2,top],xl:'파장 (nm)',
        dot:[r.p.wl,r.m.a],s:[
          ...(base?base.curves.map((p,i)=>({p,c:'--ink3',w:1,dash:i?[4,4]:[]})):[]),
          {p:r.curves[0],c:'--acc'},{p:r.curves[1],c:'--warn',dash:[5,3]}]});
    }}],
    code:p=>`import numpy as np

wl, d, angle = ${p.wl}, ${p.d}, ${p.angle}  # nm, nm, 도
pol, kind = "${p.pol}", "${p.kind}"
n = np.array([1., 1.5, 4.])
cosine = np.sqrt(1 - (np.sin(np.deg2rad(angle))/n)**2)

def reflect(h, mode):
    a, b, c = n*cosine if mode == "s" else n/cosine
    x, y = (a-b)/(a+b), (b-c)/(b+c)
    z = np.exp(4j*np.pi*n[1]*h*cosine[1]/wl)
    return abs((x+y*z)/(1+x*y*z))**2

print("합성 데이터 · 단일막")
for name, h in zip("AB", [d, d+40]):
    normal = reflect(h, pol)
    fault = reflect(0 if kind == "bare" else max(0, h-20), pol)
    print(f"{name} 정상 반사율 {normal:.2%}, {name} 결함 반사율 {fault:.2%}")
    print(f"{name} 절대 차이 {100*abs(normal-fault):.2f} %p")
for mode in "sp":
    print(f"맨 기판 {mode} {reflect(0, mode):.2%}")`,
    limits:[
      '공기·투명막·Si 모형의 굴절률을 1, 1.5, 4로 고정했습니다. 실제 Si의 흡수와 파장 분산을 생략했습니다.',
      '평행한 평면 경계, 단색 평면파, 정반사 전량 수광을 가정합니다. 층 안의 모든 왕복을 합합니다. 뒷면 반사는 없습니다.',
      '결함은 충분히 넓습니다. 20 nm보다 얇으면 남은 막을 모두 제거합니다. 절대 차이는 반사율 차이의 크기이며 CNR이나 검출률이 아닙니다.'
    ]
  };
}
