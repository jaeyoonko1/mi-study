// 두 시안의 sampleRuns(), seed 7. 곡선 표본 수가 바뀌며 현재 지름의 POD도 달라졌다.
const signatures = [
  {
    lab: 'o_cnr',
    p: { mode: 'DF', wl: 266, na: 0.7, px: 120, expo: 6000, gain: 1, size: 100, k: 5 },
    metrics: [0.9975, 1].map(pod => ({ cnr: 11.861746170914852, pod, psf: 187.929, fp: 0 }))
  },
  {
    lab: 'o_cnr',
    p: { mode: 'BF', wl: 436, na: 0.6, px: 160, expo: 6000, gain: 1, size: 200, k: 5 },
    metrics: [0.265, 0.2925].map(pod => ({ cnr: 4.802163623382109, pod, psf: 359.373, fp: 0 }))
  },
  {
    lab: 'r_reference',
    p: { dx: 0.05, dy: 0, cd: 0, br: 0, ns: 3, th: 24, ar: 3 },
    metrics: [{ tp: 3, fp: 0, rms: 5.410542640800256 }]
  }
];

function matches(values, expected) {
  return Object.keys(values).length === Object.keys(expected).length &&
    Object.entries(expected).every(([key, value]) => values[key] === value ||
      (Number.isFinite(values[key]) && Math.abs(values[key] - value) <= 1e-9));
}

export function isSampleRun(run) {
  return signatures.some(s => s.lab === run.lab && matches(run.p, s.p) &&
    s.metrics.some(m => matches(run.m, m)));
}
