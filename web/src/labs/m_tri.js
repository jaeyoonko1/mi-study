const pitch = 5; // µm/px on the detector
export function triangulate(p) {
  const tangent=Math.tan(p.angle*Math.PI/180);
  const shadow=p.height*tangent, scale=p.mag/pitch;
  const shift=shadow*scale, resolution=p.precision/(scale*tangent);
  const field=128/scale;
  return {p,tangent,m:{shift,resolution,shadow,field,margin:p.gap-shadow}};
}

function rays(canvas,{p,m,tangent}) {
  const w=canvas.clientWidth||340, ratio=window.devicePixelRatio||1;
  canvas.width=w*ratio;
  canvas.height=230*ratio;
  canvas.style.height='230px';
  const ctx=canvas.getContext('2d'), css=getComputedStyle(document.documentElement);
  const color=name=>css.getPropertyValue('--'+name).trim();
  ctx.scale(ratio,ratio);
  const edge=42, floor=164, scale=Math.min(108/p.height,(w-edge-14)/Math.max(m.shadow,p.gap));
  const top=floor-p.height*scale, end=edge+m.shadow*scale, target=edge+p.gap*scale;
  ctx.fillStyle=color('fill');
  ctx.fillRect(3,top,edge-3,floor-top+14);
  ctx.fillRect(edge,floor,w-edge-3,14);
  ctx.fillStyle=color('warn');
  ctx.fillRect(edge,floor,end-edge,7);
  function ray(x,y,u,v,key) {
    ctx.strokeStyle=color(key);
    ctx.lineWidth=2;
    ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(u,v); ctx.stroke();
  }
  ray(3,top,edge,top,'ink2');
  ray(edge,top,edge,floor,'ink2');
  const source=Math.max(3,edge-(top-30)*tangent);
  ray(source,top-(edge-source)/tangent,edge,top,'acc');
  ctx.save();
  ctx.setLineDash([4,3]);
  ray(edge,top,end,floor,'acc');
  ctx.restore();
  const visible=m.margin>=0;
  const start=visible?Math.max(3,target-(floor-34)*tangent):edge;
  ray(start,floor-(target-start)/tangent,target,floor,visible?'ok':'bad');
  ctx.fillStyle=color(visible?'ok':'bad');
  ctx.beginPath(); ctx.arc(target,floor,4,0,7); ctx.fill();
  ctx.font='13px "Noto Sans KR",sans-serif';
  ctx.fillStyle=color('ink');
  ctx.fillText('수직 관측 ↓     레이저 '+p.angle+'° ↘',4,17,w-8);
  ctx.fillText('단차 '+p.height+' µm',4,202,w*.4);
  ctx.textAlign='right';
  ctx.fillText('바닥 표적 '+p.gap+' µm · '+(visible?'보임':'가림'),w-4,202,w*.55);
}

export function register({plot}) {
  return {
    id:'m_tri',version:1,engine:['browser'],level:'물리 근사',slow:false,
    why:'범프 위의 레이저 선은 크게 움직여야 합니다. 바로 옆 바닥에도 빛이 닿아야 높이를 비교할 수 있습니다.',
    groups:[{t:'투사와 관측',c:[
      {k:'angle',ko:'법선 기준 각도',min:15,max:70,step:1,d:25,u:'°'},
      {k:'mag',ko:'배율',min:1,max:8,step:.5,d:1.5,u:'×'},
      {k:'precision',ko:'중심 판독 σ · 과제 0.2 px',min:.05,max:.5,step:.05,d:.2,u:'px'}
    ]},{t:'단차 단면',c:[
      {k:'height',ko:'단차 높이 · 과제 60 µm',min:10,max:100,step:5,d:60,u:'µm'},
      {k:'gap',ko:'바닥 표적 거리 · 과제 70 µm',min:20,max:140,step:5,d:70,u:'µm'}
    ]}],
    presets:[['얕은 각도',{}],['두 면 확보',{angle:45,mag:3}],['그늘 속 표적',{angle:65,mag:3}],
      ['좁은 시야',{angle:45,mag:7}]],
    goal:{t:'표적 노출 · 높이 σ ≤ 0.35 µm · 시야 ≥ 200 µm',
      ok:(m,p)=>p.height===60 && p.gap===70 && p.precision===.2 && m.margin>=0 && m.resolution<=.35 && m.field>=200},
    async run(p,seed,signal){signal.throwIfAborted();return triangulate(p);},
    views:[{t:'단차와 그림자',s:'주황 띠는 빛이 닿지 않는 곳',chart:1,d:rays}],
    charts:[{t:'선 이동 (px)',s:'점은 현재 높이',d(c,r,base){
      const line=q=>[[0,0],[100,100*q.tangent*q.p.mag/pitch]];
      const top=10*Math.ceil(Math.max(line(r)[1][1],base?line(base)[1][1]:0)/10);
      plot(c,{x:[0,100],y:[0,top],xt:[0,25,50,75,100],yt:[0,top/2,top],xl:'높이 (µm)',
        s:[...(base?[{p:line(base),c:'--ink3',dash:[4,3]}]:[]),{p:line(r),c:'--acc'}],dot:[r.p.height,r.m.shift]});
    }},{t:'각도별 가림 (µm)',s:'점선은 표적 거리',d(c,r){
      const curve=Array.from({length:56},(_,i)=>[15+i,triangulate({...r.p,angle:15+i}).m.shadow]);
      const top=20*Math.ceil(Math.max(curve.at(-1)[1],r.p.gap)/20);
      plot(c,{x:[15,70],xt:[15,30,45,60,70],y:[0,top],yt:[0,top/2,top],xl:'각도 (°)',
        s:[{p:curve,c:'--warn'},{p:[[15,r.p.gap],[70,r.p.gap]],c:'--ink3',dash:[4,3]}],dot:[r.p.angle,r.m.shadow]});
    }}],
    mets:[['shift','선 이동','px',x=>x.toFixed(2),1],['resolution','높이 σ','µm',x=>x.toFixed(3),-1],
      ['shadow','가림 길이','µm',x=>x.toFixed(1),-1],['field','시야','µm',x=>x.toFixed(1),1],
      ['margin','표적 여유','µm',x=>x.toFixed(1),1]],
    code:p=>`import numpy as np

angle, M, sigma = ${p.angle}, ${p.mag}, ${p.precision}
h, gap, pitch = ${p.height}, ${p.gap}, 5  # µm
k = np.tan(np.deg2rad(angle))
shadow = h*k
shift = M*shadow/pitch
print(f"합성 데이터 · 선 이동 {shift:.2f} px")
print(f"높이 σ {sigma*pitch/(M*k):.3f} µm")
print(f"가림 길이 {shadow:.1f} µm, 시야 {128*pitch/M:.1f} µm")
print(f"표적 여유 {gap-shadow:.1f} µm")`,
    limits:['합성 데이터입니다. 과제는 높이 60 µm, 표적 거리 70 µm, 중심 판독 σ 0.2 px를 유지합니다.',
      '평행 투사와 수직 텔레센트릭 관측입니다. 센서 128 px, 피치 5 µm/px입니다. 시야와 이동은 축 하나의 값입니다.',
      '선 이동과 높이 σ는 두 위치를 읽을 수 있을 때의 기하값입니다. 이동이 시야를 넘거나 여유가 음수면 한 시야에서 복원할 수 없습니다.',
      '모서리에 스치는 광선은 통과로 봅니다. 광선 폭, 경사면 반사, 다중 반사와 스펙클은 계산하지 않습니다.']
  };
}
