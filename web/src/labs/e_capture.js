// One 60 × 30 µm field per wafer. Coordinates in µm, score in points.
const fields = [
  { truth: [[10,10],[27,8],[33,8],[18,22],[49,20]],
    detections: [[10,10,98],[12,10,90],[10,12,85],[8,10,80],[10,8,75],
      [26,8,94],[32,8,77],[18,25,66],[51,20,82],[44,7,53],[36,21,35],[5,23,19]] },
  { truth: [[9,19],[20,8],[30,21],[43,9],[51,22]],
    detections: [[9,17,96],[22,8,85],[31,21,72],[43,12,61],[54,22,47],
      [15,25,68],[34,6,52],[5,6,40],[43,23,28],[23,16,16]] }
];

export function match(truth, detections, { threshold, merge, rule, tol }) {
  const kept = [], suppressed = [], found = new Set();
  const ranked = detections.filter(d => d[2] >= threshold).sort((a, b) => b[2] - a[2]);
  for (const [x, y, score] of ranked) {
    const distance = (u, v) => Math.hypot(x-u, y-v);
    const parent = merge > 0 && kept.find(d => distance(d.x, d.y) <= merge);
    if (parent) {
      suppressed.push({ x, y, to: [parent.x, parent.y] });
      continue;
    }
    let target = -1, best = Infinity;
    truth.forEach(([u, v], i) => {
      if (rule === 'one' && found.has(i)) return;
      const d = distance(u, v);
      if (d <= tol && d < best) { target = i; best = d; }
    });
    if (target >= 0) found.add(target);
    kept.push({ x, y, score, target });
  }
  return { truth, kept, suppressed, found, hits: found.size, fp: kept.filter(d => d.target < 0).length };
}

function evaluate(p) {
  const maps = fields.map(f => match(f.truth, f.detections, p));
  const total = f => maps.reduce((sum, map) => sum + f(map), 0);
  const hits = total(r => r.hits), count = total(r => r.kept.length), fp = total(r => r.fp);
  // The slider always retains at least one candidate. Only the FROC origin has none.
  return { maps, m: { capture: hits/total(r => r.truth.length), nuisance: count ? fp/count : null,
    perWafer: fp/maps.length, hits, count, fp } };
}

export function capture(p) {
  const levels = new Set([100, ...fields.flatMap(f => f.detections.map(d => d[2]))]);
  const curve = [...levels].sort((a, b) => b-a).map(threshold => {
    const { m } = evaluate({ ...p, threshold });
    return [m.perWafer, m.capture];
  });
  return { p, ...evaluate(p), curve };
}

function drawMaps(c, { p, maps }) {
  const w = c.clientWidth || 340, ratio = window.devicePixelRatio || 1;
  const cols = w >= 620 ? 2 : 1, width = w/cols - 12, scale = width/60;
  const row = width/2 + 40, h = row*2/cols + 46;
  c.width = w*ratio; c.height = h*ratio; c.style.height = h + 'px';
  const ctx = c.getContext('2d'), css = getComputedStyle(document.documentElement);
  const color = k => css.getPropertyValue('--'+k).trim();
  ctx.scale(ratio, ratio);
  ctx.font = '13px "Noto Sans KR",sans-serif';
  ctx.textBaseline = 'middle';
  function line(x, y, [u,v], key) {
    ctx.strokeStyle = color(key);
    ctx.beginPath(); ctx.moveTo(x*scale,y*scale); ctx.lineTo(u*scale,v*scale); ctx.stroke();
  }
  maps.forEach(({ truth, kept, suppressed, found, hits, fp }, i) => {
    ctx.save();
    ctx.translate(6 + i%cols*w/cols, 28 + Math.floor(i/cols)*row);
    ctx.fillStyle = color('ink');
    ctx.fillText(`웨이퍼 ${i+1}   정답 ${hits}/5개 · 과검 ${fp}건 · 병합 ${suppressed.length}건`, 0, -15, width);
    ctx.fillStyle = color('fill'); ctx.fillRect(0, 0, width, width/2);
    ctx.beginPath(); ctx.rect(0, 0, width, width/2); ctx.clip();
    for (let x = 10; x < 60; x += 10) line(x, 0, [x,30], 'line2');
    for (let y = 10; y < 30; y += 10) line(0, y, [60,y], 'line2');
    truth.forEach(([x,y], j) => {
      ctx.strokeStyle = color(found.has(j) ? 'acc-t' : 'bad');
      ctx.setLineDash([3,3]);
      ctx.beginPath(); ctx.arc(x*scale,y*scale,p.tol*scale,0,7); ctx.stroke();
      ctx.setLineDash([]); ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.arc(x*scale,y*scale,6,0,7); ctx.stroke(); ctx.lineWidth = 1;
    });
    for (const { x, y, to } of suppressed) {
      line(x,y,to,'ink3'); ctx.fillStyle = color('ink3');
      ctx.fillRect(x*scale-2,y*scale-2,4,4);
    }
    ctx.lineWidth = 2;
    for (const { x, y, target } of kept) {
      if (target >= 0) {
        line(x,y,truth[target],'acc');
        ctx.fillStyle = color('acc-t');
        ctx.beginPath(); ctx.arc(x*scale,y*scale,3.5,0,7); ctx.fill();
      } else {
        const d = 4/scale;
        line(x-d,y-d,[x+d,y+d],'warn'); line(x-d,y+d,[x+d,y-d],'warn');
      }
    }
    ctx.restore();
  });
  ctx.fillStyle = color('ink2');
  ctx.fillText('○ 정답   ● 대응 검출   × 과검   ▪ 병합된 조각', 6, h-33, w-12);
  ctx.fillText('점선은 허용 반경 · 격자 한 칸은 10 µm', 6, h-12, w-12);
}

export function register({ plot }) {
  return {
    id: 'e_capture', version: 1, level: '개념 실험', engine: ['browser'], slow: false,
    why: '같은 검출 목록을 두고도 조각을 세는 규칙에 따라 리뷰 건수가 달라집니다.',
    goal: { t: '일대일·허용 오차 3 µm 이하에서 Capture ≥ 90%, 과검 ≤ 0.5건/장',
      ok: (m,p) => p.rule === 'one' && p.tol <= 3 && m.capture >= .9 && m.perWafer <= .5 },
    groups: [{ t: '후보 선별', c: [
      { k: 'threshold', ko: '점수 임계값', min: 0, max: 95, step: 1, u: '점', d: 50 },
      { k: 'merge', ko: '병합 거리', min: 0, max: 8, step: .5, u: 'µm', d: 0 }
    ] }, { t: '정답 대조', c: [
      { k: 'tol', ko: '매칭 허용 오차', min: 0, max: 8, step: .5, u: 'µm', d: 2 },
      { k: 'rule', ko: '정답 사용', seg: [['one','일대일'],['many','중복 허용']], d: 'one' }
    ] }],
    presets: [['좁은 반경',{}],['다섯 조각',{ tol: 3, threshold: 60 }],
      ['리뷰 예산 충족',{ tol: 3, merge: 2, threshold: 60 }],['이웃까지 병합',{ tol: 3, merge: 8, threshold: 60 }]],
    async run(p, seed, signal) { signal.throwIfAborted(); return capture(p); },
    views: [{ t: '정답과 검출', s: '장당 한 시야 · 60 × 30 µm', chart: 1, d: drawMaps }],
    mets: [['capture','Capture','%',v => (100*v).toFixed(1),1],
      ['nuisance','Nuisance rate','%',v => (100*v).toFixed(2),-1],
      ['perWafer','웨이퍼당 과검','건/장',v => v.toFixed(1),-1],
      ['hits','찾은 정답','개',v => v,1], ['count','병합 후 검출','건',v => v,-1], ['fp','과검','건',v => v,-1]],
    charts: [{ t: 'FROC · Capture', s: '점은 현재 임계값 · 점선은 기준', d(c,r,base) {
      const end = Math.max(2, Math.ceil(Math.max(r.curve.at(-1)[0], base?.curve.at(-1)[0] ?? 0)));
      plot(c, { x: [0,end], y: [0,1], xt: [0,end/4,end/2,3*end/4,end], yt: [0,.25,.5,.75,1],
        xl: '웨이퍼당 과검 (건/장)', yf: v => v*100+'%', dot: [r.m.perWafer,r.m.capture],
        s: [...(base ? [{ p: base.curve, c: '--ink3', dash: [4,4] }] : []), { p: r.curve, c: '--acc' }] });
    } }],
    code: p => `from math import dist

fields = [
${fields.map(f => '    {"truth": ' + JSON.stringify(f.truth) + ',\n     "detections": [' +
    f.detections.map((d,i) => (i%4 ? '' : '\n        ') + JSON.stringify(d)).join(',') +
    ']},').join('\n')}
]
threshold, merge, tol = ${p.threshold}, ${p.merge}, ${p.tol}
one = ${p.rule === 'one' ? 'True' : 'False'}
hits = count = fp = total = 0
for field in fields:
    truth = field["truth"]
    total += len(truth)
    found, kept = set(), []
    for x, y, score in sorted(field["detections"], key=lambda d: -d[2]):
        if score < threshold:
            break
        if merge and any(dist((x,y), q) <= merge for q in kept):
            continue
        kept.append((x,y))
        choices = [(dist((x,y), q), i) for i, q in enumerate(truth)
                   if not one or i not in found]
        if choices and min(choices)[0] <= tol:
            found.add(min(choices)[1])
        else:
            fp += 1
    count += len(kept)
    hits += len(found)
print(f"합성 데이터 · Capture {hits/total:.1%}, Nuisance rate {fp/count:.2%}")
print(f"웨이퍼당 과검 {fp/len(fields):.1f} 건/장")
print(f"찾은 정답 {hits}개, 병합 후 검출 {count}건, 과검 {fp}건")`,
    limits: [
      '합성 웨이퍼 두 장에서 장당 한 시야만 검사합니다. 정답은 완전하고 좌표는 이미 정렬됐다고 봅니다.',
      '높은 점수부터 남은 대표점에 병합합니다. 0 µm는 병합 끄기입니다. 가장 가까운 정답부터 짝짓는 탐욕법은 전체 짝 수를 보장하지 않습니다.',
      '중복 허용은 한 정답에 여러 검출을 인정합니다. 찾은 정답은 한 번만 셉니다. 검출 대비 과검 비율은 병합 뒤 건수가 분모입니다.',
      'FROC는 점수 경계별 결과를 이은 선입니다. 두 장의 평균으로 생산 웨이퍼의 과검을 예측할 수 없습니다.'
    ]
  };
}
