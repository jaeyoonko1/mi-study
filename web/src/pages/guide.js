export const engineHelp = '';

export function engineStatus() {
  return '브라우저 엔진 사용 중<br>단계는 이 브라우저에만 저장';
}

const packages = { numpy: 'numpy', scipy: 'scipy', cv2: 'opencv-python', torch: 'torch' };

function imports(code) {
  const names = new Set();
  for (const [, from, list] of code.matchAll(/^[ \t]*(?:from +([\w.]+) +import\b|import +([^#\n]+))/gm)) {
    for (const item of (from || list).split(',')) names.add(item.trim().split(/[.\s]/)[0]);
  }
  return names;
}

function install(names) {
  const needed = Object.keys(packages).filter(name => names.has(name)).map(name => packages[name]);
  return needed.length ? `<code>python -m pip install ${needed.join(' ')}</code>` : '추가 패키지가 필요 없습니다.';
}

const source = 'https://github.com/jaeyoonko1/mi-study';
const sourceLink = `<a href="${source}" target="_blank" rel="noopener noreferrer">GitHub 저장소</a>`;

export const practiceHeading = '<p><strong>이 실습은 내 PC에서 실행합니다</strong></p>';

export function practiceSteps(id, code) {
  return `<h3>실행 방법</h3><ol>
    <li><a class="btn" href="files/${id}.py" download>코드 파일 내려받기</a></li>
    <li>Python 3.12를 설치한 뒤 다음 명령으로 패키지를 설치하세요.<br>${install(imports(code))}</li>
    <li>파일을 받은 폴더에서 실행하세요.<br><code>python ${id}.py</code></li></ol>
    <p>전체 소스는 ${sourceLink}에 있습니다. Code 단추의 Download ZIP으로 받아도 됩니다. 이 파일은 web/src/practice 폴더에 있습니다.</p>`;
}

export function practiceResult(output, torch) {
  return `<h3>실행 결과</h3><p>합성 데이터로 실행한 결과입니다.${torch ? ' 다른 장치에서는 숫자가 조금 다를 수 있습니다.' : ''}</p>
    <pre>${output}</pre>`;
}

export function codeGuide(code) {
  const names = imports(code);
  const now = '실험 탭의 현재 값이 그대로 들어갑니다. 내 PC에서 실행하세요.<br>';
  if (!names.has('mi_lab')) return now + install(names);
  return now + `<a class="btn" href="files/mi-lab-python.zip" download>ZIP 내려받기</a><br>
    압축을 풀고 README.txt에 따라 패키지를 설치하세요.<br>코드는 mi_lab 폴더 옆에서 실행합니다. 전체 소스는 ${sourceLink}에 있습니다.`;
}

export const imageNotice = '이미지는 이 브라우저 안에서만 열리고 전송되지 않습니다.';
export const sources = [
  ['합성 결함', '조명과 센서 조건으로 만든 영상입니다.', '지금 사용 가능'],
  ['내 폴더', 'PC에서 이미지를 골라 열어 보세요.', '아래에서 미리보기']
];
