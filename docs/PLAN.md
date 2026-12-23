# MI 검사 실습 웹 1단계 구현 계획

**`docs/BRIEF.md` 변경 2를 우선한다.** 읽기 전용 `prototype/index.html`에서 RAW·동기 계산·화면·저장을 분리한다. 로드맵, 단계 기준, 실험 3개를 단일 HTML에서 실행하고 선택적으로 로컬 Python에 연결한다.

## 1. 파일과 작업 순서

아래는 **구현 때 만들 경로**다. 중괄호는 파일별로 펼친다. 각 행이 독점 소유 범위다. 0을 먼저 고정하고 A~G를 동시에 진행한 뒤 H가 통합한다.

|순서·소유자|파일|책임|
|---|---|---|
|[ ] 0 계약|`web/src/contract.js`, `tests/contract.test.mjs`|아래 Lab·결과·메시지 검사, 기본값·범위 추출. 4절 수식, 시드, 비교 기준과 5절 HTTP 형식도 먼저 동결|
|[ ] A 콘텐츠·빌드|`web/src/content/<id>.md` 75개, `web/src/course.json`, `web/build.mjs`, `web/subset.py`, `web/fonts/<family>-OFL.txt`, `tests/build.test.mjs`|RAW·과정 데이터 이관, 자동 등록, 서브셋, CSP, 유일한 배포 산출물 `dist/index.html` 생성|
|[ ] B 화면|`web/src/shell/{index.html,style.css,app.js,roadmap.js,levels.js,bench.js,draw.js}`, `tests/roadmap.test.mjs`|골격, 시안 CSS, 라우팅·사이드바·검색·테마·키, 계층도·단계표, 공통 단계 기준·추천, 실험·코드·기준 비교, 캔버스·그래프|
|[ ] C 기록·이미지|`web/src/shell/{state,runs,images}.js`, `web/src/legacy.js`, `tests/state.test.mjs`|저장·이전, 재열기·삭제·되돌리기, 번호 미리보기, 시안 전용 예시 판별 자료|
|[ ] D 실행|`web/src/engine/{browser,worker,python}.js`, `tests/engine.test.mjs`|Worker 수명, 계산 진입점, HTTP 어댑터. B는 현재 실행 번호와 화면 반영만 소유|
|[ ] E 영상|`web/src/labs/{o_cnr,r_reference}.js`, `engine/mi_lab/{optics,samples}.py`, `tests/imaging.test.mjs`, `tests/test_imaging.py`|각 실험 정의·계산·그리기·코드 생성, Python 영상 합성·판정과 양쪽 수치 시험|
|[ ] F 학습|`web/src/labs/l_basics.js`, `engine/mi_lab/{data,train}.py`, `models/cards/l_basics.json`, `tests/train.test.mjs`, `tests/test_train.py`|합성 분할·MLP·기울기·선택적 torch, 모델 카드에 입력·분할·한계·가중치 없음 명시|
|[ ] G 서버|`engine/mi_lab/{__init__,server}.py`, `tests/test_server.py`|패키지 진입, 루프백 HTTP·검증·작업 관리. 계산은 E/F 함수 호출|
|[ ] H 통합|`tests/test_cross.py`, `tests/test_code.py`, `README.md`|양쪽 결과 비교, 코드 탭 실행, 사용법. 실제 검증·`docs/screens/readme.png` 촬영·커밋은 Claude 담당|

앞머리는 `---` 사이 JSON 객체 `{order,id,ko,st,tier,pre,rec}`(order 0~74), 본문은 JSON 코드 블록 하나에 주제 배열을 담는다. 각 주제는 `[제목,영문,요약,30,70,결과 예측,바로 떠올리기,견적 감각,자주 하는 실수,키워드]` 10문자열이다. 빈 영문·공백·기호를 그대로 보존한다. 빌드는 order순 노드에 자동 수집한 실험을 id로 연결한다.

틀은 주입받은 `nodes`, `labs: Map`만 순회한다. `#map/#runs/#images` 외 해시는 노드 조회, 실험 유무는 `labs.get(node.id)`로 결정한다. 빈 기록 버튼은 첫 실험의 `openLabel`과 id, 엔진 표시는 지원 목록과 서버 응답을 쓴다. 예시 판별 상수도 틀 밖에 둔다. 기존 노드에 실험을 붙일 때는 JS 한 파일만 추가한다.

- `course.json`에 LAYERS·STAGES·LV·EX·TR와 배치용 tier 순서를 둔다. `layout`은 층별 영역 열 수와 tier별 노드 수로 192×66 카드 좌표를 구한다. `link`는 같은 줄이면 좌우, 나머지는 상하로 잇는다. 선행은 주황, 역방향 조회한 후속은 초록이다.
- 필수와 선택 과정에 필수 선행을 재귀 포함한다. 계층도는 과정 밖을 흐리게, 단계표는 과정 안만 표시한다. 단계별 수와 반올림한 영역 평균도 이 집합 기준이다. RAW 순으로 본인 <70이고 모든 필수 선행 ≥30인 첫 노드를 추천한다. 없으면 추천 표시를 생략한다.
- 우측 상세·단계 기준 탭·비실험 화면은 같은 주제 전환과 30 인지·70 활용·100 체화 세 예시를 쓴다. 점수와 같은 단계는 “지금 여기”, 바로 위는 “다음 목표”, 아래는 “지나온 단계”다. 점수는 노드 단위, 주제 선택은 세션 내 노드별로 유지한다.

## 2. 실험 계약과 실행

타입 표기만 TypeScript를 쓴다. 실제 코드는 의존성 없는 JS다. 모든 수는 유한값, seed는 uint32(기본 7), `version`은 양의 정수다.

```ts
type Engine = 'browser' | 'python'
type P = Readonly<Record<string,number|string>>
type M = Record<string,number>
type Control = {k:string,ko:string} & (
  {min:number,max:number,step:number,d:number,u?:string,log?:1,pow?:1} |
  {seg:[string,string][],d:string})
type Result = {p:P,m:M}
type Cnr = Result & {W:number,H:number,raw:number[],dif:number[],cur:[number,number][]}
type Die = Result & {W:number,H:number,A:number[],Bb:number[],D:number[],cls:number[]}
type Train = Result & {G:number,map:number[],va:[number,number,number][],lt:[number,number][],lv:[number,number][]}
type View<R> = {t:string,s?:string,smooth?:1,chart?:1,
             d:(canvas:HTMLCanvasElement,r:R,base:R|null)=>void}
type Lab<R extends Result> = {
  id:string,version:number,level:'개념 실험'|'물리 근사'|'실측 기반',engine:Engine[],
  why:string,slow:boolean,openLabel?:string,groups:{t:string,c:Control[]}[],
  presets:[string,Partial<P>][],goal:{t:string,ok:(m:M,p:P)=>boolean},
  run:(params:P,seed:number,signal:AbortSignal)=>Promise<R>,
  views:View<R>[],charts:View<R>[],mets:[string,string,string,(x:number)=>string|number,1|-1][],
  code:(params:P)=>string,limits:string[]
}
```

- 각 파일은 `register(api => Lab<R>)` 한 번으로 정의한다. 빌드·Worker·페이지에 같은 팩토리를 넣고 DOM 접근은 그릴 때만 한다. 세 실험 모두 `['browser','python']`, version 1, 학습만 `slow:true`(110 ms, 나머지 0). 프리셋은 기본값 위에 덮는다.
- 페이지는 `execute(engine,id,p,seed,signal,onProgress):Promise<R>`를 호출한다. 브라우저 계산은 Worker가 자체 AbortController로 `run`을 호출한다. 진입과 각 진행 지점에서 `signal.throwIfAborted()`를 검사한다. 화면은 현재 진행률을 %로 표시한다.
- `api.progress(signal,fraction)`은 실행별 WeakMap에 연결한 콜백으로 0→1 단조 증가(영상 행 묶음·POD 구간, 학습 매 에폭). 요청 `{job,id,version,params,seed}`, 응답 `{job,type:'progress',fraction}` 또는 `{job,type:'result',result:R}` 또는 `{job,type:'error',message:string}`. job은 매번 새 UUID다. signal·함수는 전송하지 않는다.
- 입력 즉시, 디바운스 **전에** 이전 타이머·실행을 취소한다. 탭·경로·엔진 전환과 재렌더도 동일하다. 취소 시 `AbortError`, Worker는 terminate, Python은 5절을 따른다. 현재 job과 일치할 때만 진행·오류·결과를 반영한다. 완료 전 저장·기준 고정을 막고 완료된 p와 m을 함께 복사한다.
- Node 24 `node:vm`에서 신뢰한 소스만 등록해 재귀 검사한다. 파일명=id, 노드 존재·중복, enum·필수 필드·함수·튜플 길이, 빈 목록(`charts:[]` 허용), 키 유일성, seg 소속, min≤d≤max, step>0·격자, log/pow 배타, preset 키·값을 검사한다. 기본값과 전 프리셋에서 Promise·결과 크기·지표 키·포매터·goal·code 반환형도 확인한다. 실패 시 예컨대 `web/src/labs/o_cnr.js groups[1].c[2].step: 양수 필요`와 함께 비정상 종료하고 산출물을 교체하지 않는다.

## 3. 단일 HTML과 CSP

빌드가 의존 순서대로 닫힌 함수 안에 소스를 합친다. Worker용 계산 소스와 등록부를 UTF-8 Base64로 주 스크립트에 넣고 복호화한 바이트를 `Blob(type='text/javascript')` → `URL.createObjectURL` → `new Worker(url)`(classic)로 실행한다. ready 또는 실패·취소 시 URL을 해제한다. 상대 경로, importScripts, eval, 메인 스레드 계산 대체는 없다.

아래 H는 최종 인라인 스크립트 본문(LF, UTF-8)의 SHA-256 Base64로 빌드 때 치환한다. 파일용은 charset 직후 meta, 서버용은 같은 HTML의 해당 meta를 응답 메모리에서 제거하고 HTTP 헤더로 보낸다. 두 정책을 동시에 걸면 파일용 차단이 남는다.

```text
file://
default-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'; script-src 'sha256-H'; worker-src blob:; style-src 'unsafe-inline'; font-src data:; img-src blob: data:; connect-src 'none'
서버
default-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'; script-src 'sha256-H'; worker-src blob:; style-src 'unsafe-inline'; font-src data:; img-src blob: data:; connect-src 'self'; frame-ancestors 'none'
```

[CSP 3](https://www.w3.org/TR/CSP3/#directive-worker-src)에 따라 Blob은 Worker에만 실행 허용한다. 인라인 스타일은 시안의 동적 슬라이더·배치용, data는 글꼴·내장 아이콘, 이미지 Blob은 미리보기용이다. 외부 링크·preconnect·Google Fonts·`claude:search`를 제거한다.

Node 표준 모듈만 쓰고 글꼴만 Python 3.12 fontTools로 처리한다. 화면·본문·코드·축·동적 숫자와 기호의 문자 집합으로 `C:\Windows\Fonts\NotoSansKR-VF.ttf`와 `web/fonts/` 내 Inter·JetBrains Mono를 서브셋해 data URL로 넣는다. 선택 글꼴 부재는 이름과 시스템 대체를 출력한다. 포함한 글꼴마다 저작권과 OFL 전문을 둔다.

## 4. 계산과 판정

양쪽 모두 float64, 좌상단 픽셀 중심 (0,0), 행 우선이다. 아래 상수는 교육용 가정이다. 두 합성 함수에 `read_noise_e=6`, `noise=true`를 UI와 별개로 노출한다.

**공통 센서** — 픽셀 적분 후 평균 전자수 μ≥0, 판독 RMS r, 변환계수 K(DN/e⁻)로 둔다. 독립 표본 `e=Poisson(μ)+r·N(0,1)`, 끄면 `e=μ`로 난수 호출을 생략한다. `Q(e)=clip(floor(K·e+0.5),0,2^bits−1)`. 판정은 Q로 하고 표시만 `clip(gain·Q,0,2^bits−1)`을 쓴다. 시안의 실수 영상과 달리 두 경로 모두 실제 정수 양자화·포화를 거친다.

### o_cnr · 96×60, 중심 (48,30), 길이 nm

1. 조명은 `E=expo`, 지름 d, 피치 p=px. BF의 배경 b=0.6, 대비 C=−0.27. DF는 b=0.004, `C=min(1,(1.5d/wl)^4)`.
2. 광학 PSF의 `σ=0.21wl/na`, FWHM=2.355σ. 결함 원판을 등분산 Gaussian으로 근사해 `s²=σ²+d²/16`.
3. 적분은 `F(x)=Φ((x+p/2)/s)−Φ((x−p/2)/s)`, `μ=E·max(0,b+C·min(1,πd²F(x)F(y)/(4p²)))`. x,y는 결함 중심에서 잰 거리다. Φ는 시안 erf 근사를 양쪽에 동일 적용한다. 시안처럼 중심 ±13 px 밖은 배경 B=Eb만 넣는다.
4. K=0.12, 12 bit. `S²=(noise ? B+r² : 0)+1/(12K²)`. 중심 CNR은 `|clip(Kμ₀,0,4095)−clip(KB,0,4095)|/(KS)`. 연속 기댓값과 양자화 분산을 써서 반올림에 따른 역전을 피한다. `raw=Q(e)`, `dif=(raw−KB)/(KS)`, `|dif|>k`로 판정한다. 과검은 중심 ±4 px 밖에서 무잡음 영상으로도 검출되는 결함 꼬리를 제외하고 센다.
5. POD는 30~500 nm를 10 nm씩 **48점 × 400회** 계산한다. 매회 픽셀 내 균일 중심 오프셋에 같은 센서·중심 판정을 적용한다. 무잡음은 고정 20×20 셀 중심을 쓴다. 현재 지름의 곡선 값을 지표·점에도 쓴다.

### r_reference · 132×92, 길이 px

1. `g(v,w)=1/(1+exp(3.2(|v|−w)))`, `L=g(x mod 14−7,3+cd/2)`, `H=g(hypot(x mod 28−14,y mod 23−11.5),3.4+cd/2)`, `P=58+92L+60H(1−0.4L)` DN. mod는 양의 나머지다. 검사광은 `P(x,y,0)+Σh·exp(−ρ²/(2s²))`, ρ≤4s에서만 더한다. (x,y,s,h)는 (35,24,2.2,−70), (82,60,1.7,58), (112,33,1.4,−52). 기준광은 `P(x+dx,y+dy,cd)·(1+br/100)`.
2. 1/4 px 격자에서 분리 Gaussian PSF(σ=0.5, 각 축 ±1.5, 합 1)를 적용한 뒤 픽셀 내 각 축 ±1/8, ±3/8의 16점 평균 I를 구한다. 화면 밖도 패턴을 연장한다. 시안 경사 2.2를 3.2로 높여 추가 블러를 보상한다. 결함 밖은 세 중심 모두에서 `ρ>4s+√2·(1.5+3/8)`인 픽셀이다.
3. **영상 노이즈** n=ns DN은 100 DN 평탄부의 양자화 전 RMS다. `100K+r²K²=n²`에서 `K=2n²/(100+√(10000+4r²n²))`, n=0은 K=0.1로 고정하고 샷·판독 모두 끈다. `μ=max(I,0)/K`로 두 다이를 독립 촬영한다. 8 bit, gain=1. 시안의 등분산 가산 잡음과 달리 밝은 곳의 분산이 크다.
4. 부호 있는 `D=A−Bb`, `RMS=√mean(D²)`. `|D|>th`의 8연결 성분 중 면적 ≥ar만 남긴다. 결함 순서대로 중심 거리 <5인 가장 가까운 미사용 성분 하나를 매칭한다. 동률은 행 우선, cls는 배경/검출/과검=0/1/2다.

### 시안 대비 예상

시안 수치는 원본 `run(p,7)` 실행값이다. 첫 프리셋은 기본값과 같다. 목표는 각각 d≤100 및 POD≥90%, TP=3 및 FP≤3, 검증 손실≤0.30 및 Capture≥90%다.

|실험·조건|시안 수치|변경 후 예상·목표|
|---|---|---|
|검출 기본 / 기본 명시야|CNR 4.80, POD 29.25%|4.80, 낮음 · 미달|
|단파장 암시야|11.86, 100%|11.33, 90% 이상 · 달성|
|광자 부족 + 게인|2.37, 0.5%|2.36, 거의 0 · 미달|
|다이 기본 / 정합 어긋남|TP/FP 3/73, RMS 14.24|에지 과검 >3 · 미달|
|정합 보정 후|3/0, 5.41|3/0 부근, RMS 최저 · 달성|
|선폭이 변한 다이|3/93, 12.73|선폭 잔차로 과검 >3 · 미달|
|학습 기본 / 너무 작은 학습률|손실 0.490, Capture 80.8%|수렴 부족 · 미달|
|적당한 학습률|0.166, 94.9%|수렴 · 달성|
|너무 큰 학습률|2.619, 75.6%|손실 급등 · 미달|
|Adam|0.190, 92.3%|수렴 · 달성|

저광량에서 양자화 분산 영향이 크고, POD와 성분 수는 샷 잡음·반올림·경계 연결에 따라 달라진다. 학습은 시안의 두 반달(학습 101, 검증 202·400개), 초기화·셔플 RNG, 2→hid→1 tanh, BCE, `lr=10^lr`, `batch=2^bs`, SGD/Adam과 감쇠를 유지한다. torch에도 같은 데이터·초깃값·배치 순서를 공급한다. 모든 결과에 **합성 데이터 기준**을 표시한다.

## 5. Python 엔진

- `py -3.12 -m engine.mi_lab.server`로 127.0.0.1:8765에만 바인딩한다. FastAPI/uvicorn 단일 프로세스, 프록시 헤더·API 문서·CORS·access log를 끈다. 시작마다 `secrets.token_urlsafe(32)`를 새로 만든다.
- 모든 요청의 Host는 `127.0.0.1:8765` 한 개만 허용한다. 최초 `GET /`과 `GET /index.html`만 무토큰이며 Origin이 있다면 정확히 `http://127.0.0.1:8765`여야 한다. dist 응답의 빈 meta에 토큰을 넣고 `Cache-Control: no-store`로 보낸다. JS는 읽고 meta를 지운 뒤 메모리에만 둔다. URL·저장소·로그에 토큰, 요청 본문, 헤더를 남기지 않는다.
- [Origin이 생략될 수 있는 GET](https://fetch.spec.whatwg.org/#origin-header)을 피하려고 API는 POST만 쓴다. Origin은 위 값과 완전 일치, `Authorization: Bearer <token>`은 상수 시간 비교한다. 누락·중복·null·불일치는 거부(인증 401, 출처·호스트 403). JSON만 허용(415), 파싱 전 Content-Length와 실제 누적 바이트 모두 16 KiB 제한(413). 서버는 빌드가 HTML에 내장한 제어 스키마와 자체 함수 허용 목록으로 id·버전·키·타입·유한성·범위·step·seg·seed를 검사한다(422). 코드·경로·이미지를 받지 않는다.

|POST 경로|요청 → 응답|
|---|---|
|`/api/capabilities`|`{}` → `{labs:string[],torch:boolean,device:'cuda'\|'cpu'\|null}`|
|`/api/run`|2절 요청 → 200 NDJSON 진행 여러 건 후 결과 또는 오류 한 건. 중복 job 409, 미지원 503|
|`/api/cancel`|`{job}` → 204, 종료된 작업에도 동일|

계산은 별도 실행 스레드에서 job별 Event를 행 묶음·POD 묶음·배치마다 확인한다. 취소는 별도 요청으로 보내고 원 스트림을 abort한다. 연결 종료도 Event를 세우며 종료 시 작업표에서 지운다. 사용자 취소는 재시도하지 않는다. 서버 단절·시간 초과는 상태를 알리고 현재 입력만 새 job으로 브라우저에서 재실행한다.

브라우저가 기본이다. `file:`에서는 탐색 요청도 없이 실행 명령과 열 주소를 표시한다. 서버에서만 지원 엔진을 선택한다. torch는 지연 로드하고 CUDA 가능 시 GPU를 쓴다. 없으면 학습만 “PyTorch 없음 · 브라우저 엔진 사용 중”으로 표시하고 Python 선택을 막는다. 설치·가중치 다운로드는 없다.

코드 탭과 서버는 `mi_lab.optics.forward/pod`, `mi_lab.samples.die_pair`, `mi_lab.data.nuisance_candidates`, `mi_lab.train`의 같은 계산을 쓴다. 시안 코드의 전자수 판정을 ADC 판정으로, 학습률 두 자리 반올림을 실제 값으로 고친다. 코드의 시드·장치·임계값도 실행과 맞춘다.

## 6. 저장과 이전

- 키 `mi-lab-v1`에 `{version:1,levels:Record<nodeId,0|30|70|100>,tracks:string[],view:'map'|'table',lines:boolean,last:nodeId|null,params:Record<labId,P>,runs:Array<{id,lab,p,m,at}>,theme:null|'light'|'dark'}`를 JSON으로 저장한다. id는 문자열, at은 epoch ms다. 이미지·토큰·기준 영상은 제외한다.
- 초기값은 전 노드 0점(미기재=0), 광학·계측·내부 결함, map, false, null, 빈 조건·기록, 시스템 테마다. last가 없거나 무효면 추천 또는 첫 노드를 선택한다. 단계 변경과 되돌리기 모두 즉시 저장하고 집계와 추천을 갱신한다.
- 버전 없는 두 시안에서 유효한 설정·조건·기록을 옮긴다. `runs:null`은 빈 배열이다. 기존 done은 노드마다 70점으로 바꾸되 명시된 levels를 우선한다. `sample:true`면 levels·done 모두 무시한다.
- 예시 상태에서만 두 시안의 `sampleRuns()` 세 조합과 lab·전체 p·seed 7의 m이 일치하는 기록을 분리한다(오차 10⁻⁹, 두 버전 POD 모두 대조). 사용자 저장과 구별할 표식이 없어 후보만 `mi-lab-v1:sample:<uuid>`에 보관한다. 나머지 기록은 유지하며 예시 생성·지우기·안내는 제거한다.
- JSON 손상·부분 오류·미지원 버전은 덮어쓰기 전에 원문을 `mi-lab-v1:backup:<uuid>`에 복사하고 읽어 확인한다. 유효 항목만 복구하고 불명 버전은 빈 상태로 연다. 읽기·백업·쓰기 실패 시 원본을 건드리지 않고 메모리 모드와 경고를 표시한다. 이전은 한 번만 한다.

## 7. 요구사항별 인수 시험

아래는 **구현 후** 실행할 시험이다. 표의 파일은 1절의 `tests/` 기준이다.

|BRIEF|시험과 통과 조건|
|---|---|
|§1|Edge에서 시안과 밝게/어둡게, 1440·1080·861·860·390 px 대조. 사이드바·검색·탭·프리셋 되돌리기·기준 차트·코드 복사/수동 선택·기록 재열기/삭제 복구 확인|
|변경 2 로드맵|roadmap에서 5층·10영역·75카드 좌표, 선행·후속 경로, 과정별 집계·추천 경계 확인. Edge에서 선택·더블클릭·검색 이동, 주황/초록 선·전체 연결, 드래그·Ctrl+휠·전체·폭 맞춤·±, 계층도/단계표 전환, 행 Enter·Space 선택과 스크롤 방지 확인|
|변경 2 단계|861 px 이상 우측 상시 표시, 860 px 이하 하단 창 열기·닫기 확인. 세 화면에서 네 점수별 현재·다음·이전 표시, 복수 주제 전환, 체화 예시 3종·실수·키워드 일치 확인|
|§2·3·변경 2|build/contract에서 새 RAW와 75행 7열·147주제×10항목 순서와 문자열 깊은 비교. 틀에 실제 id 리터럴 0개. 시험용 기존 노드 JS 하나로 자동 등록, 필수 필드 삭제·오타·범위 오류마다 파일/필드 진단과 실패 확인|
|§3·6|engine 및 실제 Edge에서 dist만 복사해 file/서버 각각 세 실험 실행. Worker 시작·진행·종료, 연속 입력과 탭 이동 후 늦은 성공·실패 무시, CSP 위반·외부 요청 0건. 별도 차단 시험에서 외부 연결과 무허가 스크립트 거부|
|§4.1·3·변경 2|imaging/test_imaging 양쪽에서 seed 1/7/99, noise=false 및 다이 ns=0으로 배열·POD·지표 동일. 30~500 간격 10, 48×400회와 무잡음 20×20 확인. 균일 배경 FP=0, dx=dy=cd=br=0이면 결함 밖 모든 D=0, FP=0|
|§4.2·4|같은 두 시험에서 BF/DF 노출 200→1500→6000→12000, 포화 전 CNR 엄격 증가. gain 1/4/8에서 CNR·판정 동일. 음수·반 DN·상한 초과로 8/12 bit 반올림과 포화 확인|
|§4.5|test_cross에서 동일 입력을 Node와 Python에 전달. 무잡음 정수 DN·분류·개수 일치, 연속 배열·지표 절대차 ≤10⁻⁸. 잡음은 엔진별 평탄부 10만 표본의 양자화 전 평균 오차 ≤5표준오차, 분산 이론값 ±5%. 시드 0~19의 평균 POD 차 ≤0.05, FP·RMS는 보정 후 중앙값이 최저|
|§4.6·경향|train/test_train에서 비포화 고정 소배치의 BCE+wd·‖w‖²/2 전 가중치·편향 기울기를 중앙차분(h=10⁻⁵, 절대차 ≤10⁻⁶)과 비교. torch 없어도 NumPy로 검사. 기본+전 프리셋 13건은 seed 7로 4절 판정·경향과 합성 표시 확인|
|§5 코드·장치|test_code에서 Node가 생성한 4+4+5개 문자열을 그대로 `engine/`을 작업 경로로 Python 자식 프로세스에 전달. 출력·배열·판정 검사. torch 부재 시 학습 5건만 건너뜀, 나머지 8건 실행. 브라우저 학습과 부재 안내 확인, CUDA 환경에서는 실제 장치 확인|
|§5 서버|test_server에서 실제 루프백 시작·재시작, 이전 토큰·위조/누락/중복 Origin·Host·인증, 초과 본문·잘못된 값 거부, 로그 무노출, 취소·연결 유실 후 작업표 비움. 브라우저에서 서버 종료 중 세 실험 재실행|
|§6 이미지|식별 가능한 이름의 파일 선택·드롭 후 입력값 초기화. 번호만 본문·alt에 표시, DOM·저장·기록·콘솔·통신에 이름/경로 없음. 미리보기 폐기 시 Blob URL 해제|
|§7·변경 2|state에서 신규 0점·기록 0, 두 시안 done→70·levels 우선·예시 혼합 제외, 단계 변경/되돌리기·과정·보기·선·last 재로드 확인. 손상·미래 버전·저장 차단·용량 초과·두 번 이전 시 원본 또는 백업 보존|
|§8|build에서 포함 글꼴 문자표·OFL·선택 글꼴 유무별 출력 확인. 오프라인 한글·수식·코드·축 렌더 확인|
|§9|Windows 한/영 각각 `KeyboardEvent.code`의 Slash/KeyJ/KeyK/KeyS/KeyB/KeyR로 검색·다음·이전·저장·기준·초기화. 조합 중·문자 입력 중 무시, Ctrl/⌘+K와 검색 화살표·Enter·Esc·포커스 복귀 확인|
|§10·금지 사항|README 맨 위 합성 화면과 번호별 사용법, 실행→실험 추가→시험→한계 순 확인. 의존성 추가·전역 설치·로그인·외부 배포·push·작업 폴더 밖 수정·Codex의 .git 쓰기 없음|

검증 순서는 루트에서 `node --test tests/contract.test.mjs` → `node web/build.mjs` → `node --test` → `py -3.12 -m pytest -q tests` → 실제 Edge 확인이다. 실패 시 직전 정상 HTML과 대응 엔진으로 함께 복귀하고 이전 전 백업을 복원한다. 신규 로컬 API와 README 외 DB·마이그레이션·환경변수·배포·CI 변경은 없다.

## 8. 충돌과 결정

- 변경 2로 보류는 해제됐다. 새 시안의 단계표에는 tabindex만 있어 Enter·Space도 클릭과 같은 선택으로 연결한다. 구 시안은 이전 자료 확인에만 쓴다.
- 시안은 현재 POD를 별도 추첨해 기본값에서 점 29.25%와 곡선 27.5%가 다르다. 같은 조건의 두 표시가 어긋나지 않도록 곡선 표본을 공유한다.
- 무잡음이어도 오정합·선폭·밝기 차이는 과검 원인이다. 배경 과검 0은 촬영 조건까지 같은 경우에 적용한다. 예시와 동일한 사용자 기록은 안전하게 분리해 복구 가능하게 한다.
- 한 파일 등록은 기존 노드의 브라우저 실험 기준이다. 새 Python 계산은 서버 허용 목록과 구현이 필요하다. 서버는 같은 dist를 읽되 CSP와 토큰만 응답에서 바꾼다. 별도 빌드는 두지 않는다.
