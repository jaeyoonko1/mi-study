import { validateRequest, runLab } from '../contract.js';

export function startWorker(labs) {
  self.onmessage = async ({ data }) => {
    const job = data?.job;
    try {
      const lab = labs.get(data?.id);
      if (!lab) throw new TypeError('id: 등록되지 않은 실험입니다.');
      const { params, seed } = validateRequest(lab, data);
      const signal = new AbortController().signal;
      const result = await runLab(lab, params, seed, signal, fraction => {
        self.postMessage({ job, type: 'progress', fraction });
      });
      self.postMessage({ job, type: 'result', result });
    } catch (error) {
      self.postMessage({ job, type: 'error', message: error?.message || '실험 계산에 실패했습니다.' });
    }
  };
  self.postMessage({ type: 'ready' });
}
