export function paint(canvas, w, h, pixel) {
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const rgb = pixel(i);
    image.data[i * 4] = rgb[0];
    image.data[i * 4 + 1] = rgb[1];
    image.data[i * 4 + 2] = rgb[2];
    image.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return ctx;
}

export function gray(value) {
  const v = Math.max(0, Math.min(255, value));
  return [v, v, v];
}

export function plot(canvas, options) {
  const { x, y, xt, yt, xl, yf, dot, s } = options;
  const width = canvas.clientWidth || 500;
  const height = options.h || 210;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  canvas.style.height = height + 'px';
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio, ratio);

  const style = getComputedStyle(document.documentElement);
  const color = name => style.getPropertyValue(name).trim();
  const left = 42, right = width - 14, top = 12, bottom = height - 40;
  const X = v => left + (v - x[0]) / (x[1] - x[0]) * (right - left);
  const Y = v => bottom - (v - y[0]) / (y[1] - y[0]) * (bottom - top);
  const clippedY = v => Y(Math.max(y[0], Math.min(y[1], v)));
  ctx.font = '12px Inter,"Noto Sans KR",sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'right';
  ctx.strokeStyle = color('--line');
  ctx.fillStyle = color('--ink3');
  ctx.lineWidth = 1;
  for (const t of yt) {
    ctx.beginPath();
    ctx.moveTo(left, Y(t));
    ctx.lineTo(right, Y(t));
    ctx.stroke();
    ctx.fillText(yf ? yf(t) : t, left - 8, Y(t));
  }
  ctx.textAlign = 'center';
  for (const t of xt) ctx.fillText(t, X(t), bottom + 13);
  ctx.textAlign = 'right';
  ctx.fillText(xl, right, height - 12);

  for (const series of s) {
    ctx.strokeStyle = color(series.c);
    ctx.lineWidth = series.w || 2;
    ctx.setLineDash(series.dash || []);
    ctx.beginPath();
    series.p.forEach(([u, v], i) => {
      if (i) ctx.lineTo(X(u), clippedY(v));
      else ctx.moveTo(X(u), clippedY(v));
    });
    ctx.stroke();
    ctx.setLineDash([]);
    if (series.n && series.p.length) {
      const [u, v] = series.p[Math.floor((series.p.length - 1) * (series.at ?? 0.8))];
      ctx.fillStyle = color(series.c);
      ctx.textAlign = 'left';
      const labelX = Math.min(X(u) + 6, right - ctx.measureText(series.n).width);
      ctx.fillText(series.n, labelX, clippedY(v) + (series.dy ?? -12));
    }
  }
  if (dot) {
    ctx.fillStyle = color('--acc');
    ctx.beginPath();
    ctx.arc(X(dot[0]), Y(dot[1]), 5, 0, 7);
    ctx.fill();
    ctx.strokeStyle = color('--bg');
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}
