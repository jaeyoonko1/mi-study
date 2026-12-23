export function register({ progress }) {
  return {
    id: 'o_forward', version: 1, level: '개념 실험', engine: ['browser'], slow: false,
    why: '방향별 거리', limits: ['모의 좌표'],
    groups: [{ t: '축', c: [{ k: 'x', ko: '좌표', min: -5, max: 5, step: 1, d: 1 }] }],
    presets: [['서쪽', { x: -3 }]], goal: { t: '이동', ok: m => m.distance > 0 },
    async run(p, seed, signal) {
      progress(signal, 0.5);
      return { p, m: { distance: Math.abs(p.x) }, W: p.x < 0, H: 'horizontal',
        D: { path: [0, p.x], seed }, raw: 'origin', map: ['west', 'east'] };
    },
    views: [{ t: '방향', d(canvas, r) { canvas.textContent = r.H; } }], charts: [],
    mets: [['distance', '거리', 'm', String, -1]], code: p => 'print(abs(' + p.x + '))'
  };
}
