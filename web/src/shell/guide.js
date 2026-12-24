export const engineHelp = `<p class="muted" data-engine-help hidden>로컬 Python 엔진을 사용하려면 프로젝트 폴더에서 <code>.venv\\Scripts\\python -m engine.mi_lab.server</code>를 실행한 뒤 <code>http://127.0.0.1:8931/</code>을 여세요. 포트를 바꾸려면 명령 끝에 <code>--port 8932</code>을 붙이고 출력된 주소를 여세요.</p>`;

export function engineStatus(session) {
  const engine = session.engine === 'python' ? 'Python' : '브라우저';
  const engineInfo = session.caps ? '로컬 Python 연결됨' : '로컬 Python은 실험에서 사용 방법 확인';
  return `${engine} 엔진 사용 중<br>${engineInfo}`;
}

export const practiceHeading = '';

export function practiceSteps(id) {
  return `<h3>실행 명령</h3><p>저장소 루트에서 실행하세요.</p>
    <pre>.venv\\Scripts\\python web/src/practice/${id}.py</pre>`;
}

export function practiceResult(output) {
  return output ? `<h3>기대 출력</h3><pre>${output}</pre>` : '<p>미검증 — PyTorch 설치 전</p>';
}

export function codeGuide() {
  return '실험 탭의 현재 값이 그대로 들어갑니다. 로컬 패키지 mi_lab을 기준으로 한 코드입니다.';
}

export const imageNotice = '이미지 출처마다 쓸 수 있는 범위를 나눕니다. 이 화면에서 연 파일은 브라우저 밖으로 나가지 않습니다.';
export const sources = [
  ['합성 결함', '조명과 센서 조건으로 만든 영상입니다. 결함 위치를 정확히 알아 채점할 수 있습니다.', '지금 사용 가능'],
  ['공개 데이터셋', '라이선스와 출처를 확인한 웨이퍼·표면 결함 영상만 넣습니다.', '구현 단계에서 추가'],
  ['내 폴더', 'PC의 이미지를 골라 바로 엽니다. 결함 위치를 표시하면 채점에도 쓸 수 있습니다.', '아래에서 미리보기'],
  ['회사 이미지', '로컬 실험에서만 쓰고 외부 전송 기능을 모두 막습니다. 기록에는 파일 이름 대신 번호만 남깁니다.', '로컬 전용']
];
