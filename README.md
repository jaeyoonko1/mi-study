![MI 검사 실습의 로드맵과 합성 데이터 실험 화면](docs/screens/readme.png)

1. **로드맵에서 시작합니다.** 위쪽 과정 버튼으로 배울 영역을 고릅니다. 노드를 누르면 주황 선은 먼저 배울 것, 초록 선은 이어지는 것을 가리킵니다. 계층도를 끌어 이동하고 Ctrl+휠로 확대합니다.
2. **내 단계를 표시합니다.** 세부 주제를 고르고 30점 인지, 70점 활용, 100점 체화의 기준을 읽습니다. 점수를 누르면 바로 저장되며 안내가 떠 있는 동안 되돌릴 수 있습니다. 단계표에서는 행에 초점을 두고 Enter 또는 Space로 선택합니다.
3. **실험을 엽니다.** ‘실험’ 표시가 있는 노드를 더블클릭하거나 상세 창에서 ‘실험 열기’를 누릅니다. 좁은 화면에서는 상세 창이 아래에서 열립니다. `/` 또는 Ctrl+K로 검색하고 ↑·↓와 Enter로 선택합니다. J와 K는 다음·이전 노드로 이동합니다.
4. **조건을 바꿔 비교합니다.** ‘기준으로 고정’(B)을 누르고 빠른 조건이나 슬라이더를 바꿉니다. 지표와 차트에서 기준과의 차이를 확인합니다. R은 기본값으로 돌아갑니다. 마지막 입력의 계산이 끝나면 저장과 기준 고정이 활성화됩니다.
5. **결과를 다시 봅니다.** ‘실험 저장’(S)을 누른 뒤 ‘실험 기록’에서 실험명을 누르면 저장한 조건으로 다시 계산합니다. ‘코드’ 탭에서는 현재 조건의 Python 코드를 복사할 수 있습니다.
6. **강의와 실습을 엽니다.** 로드맵 카드와 상세 창에 표시된 자료를 확인하세요. 탭은 좌우 화살표로 이동합니다. 확인 문제를 풀면 해설이 나옵니다. 30점 문제를 맞힌 뒤 ‘30점으로 올릴까요?’를 눌러야 점수가 바뀝니다.

# MI 검사 실습

75개 노드와 147개 주제로 구성된 반도체 검사 학습 도구입니다. 처음에는 모든 단계가 0점이고 기록은 비어 있습니다. 세 실험의 결과는 모두 **합성 데이터 기준**입니다.

| 실험 | 먼저 해 볼 비교 |
|---|---|
| 결함 대비 CNR·검출 한계·POD 곡선 | ‘기본 명시야’와 ‘단파장 암시야’에서 100 nm의 검출률을 비교합니다. 지름 30~500 nm를 10 nm 간격으로 각 400회 판정합니다. |
| 골든·Die-to-Die·정합 잔차와 가짜 결함 | ‘정합 어긋남’을 기준으로 고정하고 ‘정합 보정 후’를 적용해 과검 수와 잔차를 확인합니다. |
| 손실함수·옵티마이저·학습률 | ‘너무 작은 학습률’, ‘적당한 학습률’, ‘너무 큰 학습률’의 검증 손실과 Capture를 비교합니다. |

## 실행

**오프라인**에서는 [dist/index.html](dist/index.html) 하나를 Edge에서 엽니다. 계산은 브라우저의 Web Worker에서 처리합니다. 파일로 열면 Python 서버를 탐색하지 않습니다.

다시 빌드하려면 저장소 루트의 PowerShell에서 `node web/build.mjs`를 실행합니다. Node 24, Python 3.12, fontTools와 WOFF2 지원, Windows의 `NotoSansKR-VF.ttf`가 필요합니다.

**로컬 Python 엔진**은 선택 사항입니다. NumPy, OpenCV, FastAPI, uvicorn이 있는 환경에서 다음을 실행합니다.

```powershell
.venv\Scripts\python -m engine.mi_lab.server
```

`.venv`에는 PyTorch(CUDA)가 들어 있습니다. 학습 실험을 Python으로 돌리지 않는다면 `py -3.12 -m engine.mi_lab.server`도 됩니다. `.venv`는 git에 넣지 않습니다. 새 PC에서는 아래 두 줄로 만듭니다. PyTorch와 NVIDIA 배포처에서 약 2.3 GB를 받습니다.

```powershell
py -3.12 -m venv --system-site-packages .venv
.venv\Scripts\python -m pip install --index-url https://download.pytorch.org/whl/cu132 torch==2.16.0+cu132
```

기본 주소는 `http://127.0.0.1:8931/`입니다. 포트가 사용 중이면 아래처럼 다른 포트를 지정합니다. 터미널에 출력된 주소를 브라우저에서 열고 실험 조건 아래에서 Python을 선택합니다. 종료는 Ctrl+C입니다.

```powershell
.venv\Scripts\python -m engine.mi_lab.server --port 8932
```

서버는 루프백에서만 실행되며 실제 포트의 Host·Origin과 실행마다 새로 발급한 토큰을 확인합니다. 연결이 끊기면 브라우저로 전환합니다. 학습은 PyTorch가 있을 때만 Python을 선택할 수 있고 CUDA를 사용할 수 있으면 GPU를 씁니다. 모델 가중치는 내려받지 않습니다.

**코드 탭 출력**은 `engine/` 폴더에서 실행합니다. 예를 들어 그 폴더에 복사한 코드를 `experiment.py`로 저장하고 같은 폴더에서 `py -3.12 experiment.py`를 실행하면 로컬 `mi_lab` 패키지를 사용합니다.

**실습 탭**의 예제는 저장소 루트에서 실행합니다. `.venv\Scripts\python web/src/practice/e_split.py`로 웨이퍼 분할 결과를 확인합니다. 파일 맨 위의 상수를 하나씩 바꿔 보세요. 기대 출력은 기본값 기준입니다.

## 강의와 코드 실습 추가

[강의·실습 규격](docs/LECTURES.md)을 따릅니다. [CNR 강의](web/src/content/o_cnr.md)처럼 기존 앞머리와 JSON 뒤에 일곱 항목을 붙입니다. 빌드는 시안 원문, 그림, 계산식과 본문 숫자, 확인 문제를 검사합니다. `quiz`의 `a`는 첫 보기가 0입니다. 각 정답 위치를 한 번씩 씁니다.

[분할 실습](web/src/practice/e_split.py)처럼 한 줄짜리 모듈 설명에 목적을 쓰고 대문자 상수 옆에 설명을 붙입니다. 같은 이름의 `.txt`에는 실제 표준 출력을 넣습니다. 첫 줄이 `# requires: torch`인 파일은 빌드가 로컬 Python에서 직접 실행합니다. PyTorch가 없으면 미검증으로 표시합니다. 신뢰할 수 있는 실습만 빌드하세요.

## 실험 추가

1. `web/src/content/`에서 아직 실험이 없는 노드의 id를 찾습니다. 같은 이름으로 `web/src/labs/<id>.js` 파일 하나를 추가합니다. [시험용 예시](tests/fixtures/o_forward.js)와 [실제 영상 실험](web/src/labs/o_cnr.js)을 참고하세요.
2. 외부 import 없이 `export function register({ progress, paint, gray, plot })`에서 실험 정의를 반환합니다. `id`, `version`, `level`, `engine`, `why`, `slow`, `groups`, `presets`, `goal`, `run`, `views`, `charts`, `mets`, `code`, `limits`의 형식은 [계약](docs/PLAN.md#11-데이터와-공통-타입)을 따릅니다.
3. `async run(p, seed, signal)`에서 취소를 확인하고 `progress(signal, fraction)`으로 진행률을 알립니다. 반환값은 입력과 같은 `p`, 지표 정의와 키가 같은 `m`을 포함합니다. 추가 필드는 구조화 복제가 가능해야 하고 모든 숫자는 유한해야 합니다. 실험 고유의 배열 크기와 과학적 조건은 실험 시험에서 확인합니다.
4. `node web/build.mjs`를 실행합니다. 빌드가 파일을 찾아 기본값과 모든 프리셋을 검증하고 페이지와 Worker에 등록합니다. 한 파일 추가는 기존 노드의 브라우저 실험에 적용됩니다. Python 지원에는 별도 계산 구현과 서버의 `RUNNERS` 등록이 필요합니다.

## 시험

저장소 루트에서 실행합니다. Python 시험에는 pytest가 필요합니다.

```powershell
node web/build.mjs
node --test "tests/*.test.mjs"
.venv\Scripts\python -m pytest -q tests
```

[교차 시험](tests/test_cross.py)은 무잡음 DN·분류의 일치, 연속값의 절대 오차 10⁻⁸ 이하, 평탄부 10만 표본의 통계와 시드 20개의 판정 경향을 검사합니다. [코드 시험](tests/test_code.py)은 기본값과 모든 프리셋에서 생성한 13개 코드를 별도 Python 프로세스에서 실행합니다. PyTorch가 없으면 학습 코드 5건과 PyTorch 학습 시험 5건만 건너뜁니다.

## 알려진 한계

- 시안의 연속값 모델에 광전자 샷 노이즈, 판독 노이즈, 픽셀 적분과 ADC 반올림·포화를 반영했습니다. 디지털 게인은 표시만 바꿉니다. 브라우저와 Python은 난수 생성기가 달라 같은 시드라도 잡음이 있는 영상과 판정이 다를 수 있습니다.
- 시드 7의 다이 기본값은 시안의 TP 3 / FP 73에서 브라우저 2 / 104, Python 3 / 88로 달라집니다. 정합 보정 후에는 양쪽 모두 3 / 0입니다. 한 시야의 결과를 웨이퍼 전체 성능이나 장비 사양으로 해석할 수 없습니다.
- 진행과 기록은 브라우저의 로컬 저장소(`mi-lab-v1`)에 남습니다. 파일 실행과 서버 실행, 서로 다른 포트는 기록을 공유하지 않을 수 있습니다. 기준 영상은 저장하지 않습니다. 실습 이미지는 번호로만 미리 보며 파일명과 경로를 저장하거나 서버로 보내지 않습니다.
- Inter와 JetBrains Mono가 없으면 시스템 글꼴을 사용합니다. Noto Sans KR 원본에 없는 윗첨자 마이너스(⁻)는 시스템 글꼴에 따라 모양이 다를 수 있습니다.
