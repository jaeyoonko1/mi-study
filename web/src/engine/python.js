const inactivityMs = 30000;

function protocolError(message) {
  return new DOMException(message, 'ProtocolError');
}

export function createPython(token) {
  if (globalThis.location?.protocol !== 'http:' || location.hostname !== '127.0.0.1' || !token) return null;

  async function post(path, body, signal) {
    const response = await fetch(path, {
      method: 'POST', mode: 'same-origin', redirect: 'error', cache: 'no-store',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal
    });
    if (!response.ok) {
      const message = 'Python 엔진 요청 실패 (HTTP ' + response.status + ')';
      if (response.status >= 500 || response.status === 408) throw new Error(message);
      throw protocolError(message);
    }
    return response;
  }

  async function capabilities() {
    const response = await post('/api/capabilities', {}, AbortSignal.timeout(inactivityMs));
    const caps = await response.json();
    if (!Array.isArray(caps?.labs) || !caps.labs.every(id => typeof id === 'string') ||
        typeof caps.torch !== 'boolean' || !['cpu', 'cuda', null].includes(caps.device)) {
      throw protocolError('Python 엔진 지원 정보가 올바르지 않습니다.');
    }
    return caps;
  }

  async function run(req, signal, emit) {
    if (signal.aborted) throw new DOMException('실험 계산을 취소했습니다.', 'AbortError');
    const controller = new AbortController();
    let timer;
    function stop(reason) {
      if (controller.signal.aborted) return;
      controller.abort(reason);
      // 연결 자체가 끊기면 취소 요청도 실패한다. 서버가 원 스트림 종료로도 취소를 감지한다.
      post('/api/cancel', { job: req.job }, AbortSignal.timeout(5000)).catch(() => {});
    }
    function abort() {
      stop(new DOMException('실험 계산을 취소했습니다.', 'AbortError'));
    }
    function armTimeout() {
      clearTimeout(timer);
      timer = setTimeout(() => stop(new DOMException('Python 엔진 응답 시간 초과', 'TimeoutError')), inactivityMs);
    }
    function line(text) {
      if (!text.trim()) return false;
      let message;
      try {
        message = JSON.parse(text);
      } catch {
        throw protocolError('Python 엔진 응답 형식이 올바르지 않습니다.');
      }
      emit(message);
      return message?.job === req.job && (message.type === 'result' || message.type === 'error');
    }

    signal.addEventListener('abort', abort, { once: true });
    armTimeout();
    let reader;
    try {
      const response = await post('/api/run', req, controller.signal);
      reader = response.body.getReader();
      const decoder = new TextDecoder();
      let pending = '';
      while (true) {
        const { value, done } = await reader.read();
        controller.signal.throwIfAborted();
        if (done) {
          if (line(pending + decoder.decode())) return;
          throw new Error('Python 엔진 응답이 중단되었습니다.');
        }
        armTimeout();
        pending += decoder.decode(value, { stream: true });
        let end;
        while ((end = pending.indexOf('\n')) >= 0) {
          if (line(pending.slice(0, end))) return;
          pending = pending.slice(end + 1);
        }
      }
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      if (reader) {
        // 단절된 스트림은 cancel도 거부할 수 있으므로 원래 오류를 보존한다.
        reader.cancel().catch(() => {});
        reader.releaseLock();
      }
    }
  }

  return { capabilities, run };
}
