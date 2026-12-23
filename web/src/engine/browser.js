import { validateRequest, validateMessage } from '../contract.js';

function cancelled() {
  return new DOMException('실험 계산을 취소했습니다.', 'AbortError');
}

function runWorker(pool, source, request, signal, receive) {
  return new Promise((resolve, reject) => {
    let worker = pool.idle;
    pool.idle = null;
    let ready = !!worker;
    let url;
    let finished = false;
    function finish(error, result) {
      if (finished) return;
      finished = true;
      signal.removeEventListener('abort', abort);
      if (url && !ready) URL.revokeObjectURL(url);
      if (error || pool.idle) worker?.terminate();
      else {
        pool.idle = worker;
        worker.onmessage = null;
        worker.onerror = worker.onmessageerror = () => {
          if (pool.idle === worker) {
            pool.idle = null;
            worker.terminate();
          }
        };
      }
      if (error) reject(error);
      else resolve(result);
    }
    function abort() {
      finish(cancelled());
    }

    try {
      if (!worker) {
        const bytes = Uint8Array.from(atob(source), ch => ch.charCodeAt(0));
        url = URL.createObjectURL(new Blob([bytes], { type: 'text/javascript' }));
        worker = new Worker(url);
      }
      signal.addEventListener('abort', abort, { once: true });
      worker.onerror = event => {
        event.preventDefault();
        finish(new Error('실험 Worker 실행에 실패했습니다.'));
      };
      worker.onmessageerror = () => finish(new Error('실험 Worker 응답을 읽지 못했습니다.'));
      worker.onmessage = ({ data }) => {
        if (finished) return;
        try {
          if (data?.type === 'ready') {
            if (!ready) {
              ready = true;
              URL.revokeObjectURL(url);
              worker.postMessage(request);
            }
            return;
          }
          if (!ready) throw new Error('실험 Worker 초기 응답이 올바르지 않습니다.');
          const result = receive(data);
          if (result) finish(null, result);
        } catch (error) {
          finish(error);
        }
      };
      if (ready) worker.postMessage(request);
    } catch (error) {
      finish(error);
    }
  });
}

export function createExecutor(labs, workerBase64, client, onFallback) {
  const pool = { idle: null };
  return async function execute(engine, id, p, seed, signal, onProgress) {
    if (signal.aborted) throw cancelled();
    const lab = labs.get(id);
    if (!lab || !lab.engine.includes(engine)) throw new TypeError('지원하지 않는 실험 또는 엔진입니다.');
    const params = Object.freeze({ ...p });
    let shown = -1;

    function attempt() {
      const request = validateRequest(lab, { job: crypto.randomUUID(), id, version: lab.version, params, seed });
      let last = -1;
      function receive(message) {
        if (signal.aborted || (typeof message?.job === 'string' && message.job !== request.job)) return;
        validateMessage(lab, request, message);
        if (message.type === 'error') throw new Error(message.message);
        if (message.type === 'result') return message.result;
        if (message.fraction < last) throw new TypeError('progress.fraction: 진행률 역행');
        last = message.fraction;
        // 전환 직후에는 이전 엔진이 이미 표시한 진행률을 따라잡을 때까지 기다린다.
        if (last > shown) {
          shown = last;
          onProgress(last);
        }
      }
      return { request, receive };
    }

    if (engine === 'python') {
      const { request, receive } = attempt();
      let active = true;
      let result;
      let responseError;
      let abort;
      try {
        if (client) {
          const aborted = new Promise((_, reject) => {
            abort = () => reject(cancelled());
            signal.addEventListener('abort', abort, { once: true });
          });
          const pending = client.run(request, signal, message => {
            if (!active || result || responseError) return;
            try {
              result = receive(message);
            } catch (error) {
              responseError = error;
              throw error;
            }
          });
          await Promise.race([pending, aborted]);
        }
      } catch (error) {
        if (signal.aborted) throw cancelled();
        if (responseError) throw responseError;
        if (error.name === 'ProtocolError' || error.name === 'AbortError') throw error;
        // 연결이 끊어진 경우 아래에서 같은 입력을 새 작업으로 실행한다.
      } finally {
        active = false;
        if (abort) signal.removeEventListener('abort', abort);
      }
      if (signal.aborted) throw cancelled();
      if (responseError) throw responseError;
      if (result) return result;
      onFallback('Python 엔진 연결이 끊겨 브라우저 엔진으로 다시 계산합니다.');
      if (signal.aborted) throw cancelled();
    }

    const { request, receive } = attempt();
    return runWorker(pool, workerBase64, request, signal, receive);
  };
}
