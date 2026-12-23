# MI 검사 실습 웹 1단계 구현 계획

**`docs/BRIEF.md` 변경 3을 우선한다.** 읽기 전용 `prototype/index.html`에서 RAW·동기 계산·화면·저장을 분리한다. 로드맵, 단계 기준, 실험 3개를 단일 HTML에서 실행하고 선택적으로 로컬 Python에 연결한다.

## 1. 병렬 구현 계약

0의 코드와 이 절을 먼저 고정한다. A·B1·B2·C·D·E·F·G는 각 행의 파일만 소유하고 H가 통합한다. 중괄호는 파일별로 펼친다.

|순서·소유자|파일|책임|
|---|---|---|
|[x] 0 계약|`web/src/contract.js`, `tests/contract.test.mjs`|아래 Lab·결과·메시지 검사, 기본값·범위 추출. 4절 수식, 시드, 비교 기준과 5절 HTTP 형식도 먼저 동결|
|[ ] A 콘텐츠·빌드|`web/src/content/<id>.md` 75개, `web/src/course.json`, `web/build.mjs`, `web/subset.py`, `web/fonts/<family>-OFL.txt`, `tests/build.test.mjs`|RAW·과정 데이터 이관, 자동 등록, 서브셋, CSP, 유일한 배포 산출물 `dist/index.html` 생성|
|[ ] B1 로드맵·단계 기준|`web/src/shell/{home,levels,concept}.js`, `tests/roadmap.test.mjs`|계층도·단계표·상세, 진행·추천, 공통 주제·단계 기준|
|[ ] B2 틀·실험|`web/src/shell/{index.html,style.css,app.js,bench.js,draw.js}`|골격·전체 CSS, 라우팅·사이드바·검색·키보드, 실험·코드 탭, 그리기|
|[ ] C 기록·이미지|`web/src/shell/{state,runs,images}.js`, `web/src/legacy.js`, `tests/state.test.mjs`|저장·이전, 재열기·삭제·되돌리기, 번호 미리보기, 시안 전용 예시 판별 자료|
|[ ] D 실행|`web/src/engine/{browser,worker,python}.js`, `tests/engine.test.mjs`|Worker 수명, 계산 진입점, HTTP 어댑터. B2는 화면의 실행 번호와 반영을 소유|
|[ ] E 영상|`web/src/labs/{o_cnr,r_reference}.js`, `engine/mi_lab/{optics,samples}.py`, `tests/imaging.test.mjs`, `tests/test_imaging.py`|각 실험 정의·계산·그리기·코드 생성, Python 영상 합성·판정과 양쪽 수치 시험|
|[ ] F 학습|`web/src/labs/l_basics.js`, `engine/mi_lab/{data,train}.py`, `models/cards/l_basics.json`, `tests/train.test.mjs`, `tests/test_train.py`|합성 분할·MLP·기울기·선택적 torch, 모델 카드에 입력·분할·한계·가중치 없음 명시|
|[ ] G 서버|`engine/mi_lab/{__init__,server}.py`, `tests/test_server.py`|패키지 진입, 루프백 HTTP·검증·작업 관리. 계산은 E/F 함수 호출|
|[ ] H 통합|`tests/test_cross.py`, `tests/test_code.py`, `README.md`|양쪽 결과 비교, 코드 탭 실행, 사용법. 실제 검증·`docs/screens/readme.png` 촬영·커밋은 Claude 담당|

### 1.1 데이터와 공통 타입

- A는 `web/src/content/<id>.md`를 UTF-8로 쓴다. 순서대로 한 줄 `---`, JSON 객체 한 줄 `{order:number,id:string,ko:string,st:number,tier:string,pre:string[],rec:string[]}`, 한 줄 `---`, 빈 줄, 시작 줄 ```` ```json ````과 종료 줄 ```` ``` ```` 사이에 JSON 배열 하나를 둔다. order는 0~74, st는 0~9, id는 파일명에서 확장자를 뺀 값이다.
- 배열은 주제별 `[제목,영문,요약,30,70,결과 예측,바로 떠올리기,견적 감각,자주 하는 실수,키워드]` 10문자열이다. 영문 빈 문자열·공백·기호도 그대로 둔다. `nodes:CourseNode[]`는 order순 `{...앞머리,src:주제배열}`이다. order를 제외하고 7열로 복원하면 새 RAW 75행·147주제와 깊은 비교에서 같아야 한다.
- `web/src/course.json`은 `{LAYERS,STAGES,LV,EX,TR,TIERS,defaultTracks}`다. 처음 다섯 값은 시안 동명 상수의 JSON이다. LAYERS는 `[층명,설명,[[st,열수],…]][]`, LV는 `[점수,단계명,설명][]`이다. TIERS는 시안 layout 순서(필수 core→광학→계측→내부 결함→디스플레이→AI→양산), defaultTracks는 광학·계측·내부 결함이다. 과정 칩 순서는 TR을 쓴다.
- `State={version:1,levels:Record<string,0|30|70|100>,tracks:string[],view:'map'|'table',lines:boolean,last:string|null,params:Record<string,P>,runs:Run[],theme:null|'light'|'dark'}`, `Run={id:string,lab:string,p:P,m:M,at:number}`(epoch ms). 점수 누락은 0이다. last는 마지막 노드 id다.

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

### 1.2 소스 문법과 조립 순서 (A)

1. `web/src/`의 JS는 모두 ESM이다. 가져오기는 파일 상단 한 줄씩 `import { a, b } from './levels.js';`처럼 상대 경로와 확장자를 쓴다. 내보내기는 줄 처음의 `export function f(...)`, `export async function f(...)`, `export const x = ...`만 쓴다. default·별칭·재수출·동적 import·순환 참조는 금지한다. 파일 내부 전용 이름은 자유다. 빌드와 시험의 mjs는 Node 24 표준 ESM을 그대로 쓴다.
2. A는 각 모듈을 정규화된 src 상대 경로로 구분한다. 상단 import만 `const {a,b}=modules["shell/levels.js"];`로 바꾸고, 최상위 선언의 export만 제거한 뒤 `modules[path]=(()=>{ …본문…; return {공개이름들}; })();`로 감싼다. 전체는 strict IIFE, modules는 null 프로토타입이다. 문자열·주석·Python 코드 본문은 치환하지 않는다. 지원하지 않는 구문·미해결 이름은 파일과 함께 빌드 실패다.
3. 공통 순서는 `contract.js → shell/draw.js → labs/*.js`(파일명 오름차순)다. 각 실험은 import 없이 `register(api):Lab`을 한 번 내보낸다. A가 `entries=[{file:'web/src/labs/<id>.js',register},…]`, `api={progress,paint,gray,plot}`로 `createRegistry(entries,api,nodes)`를 호출한다. 빌드·페이지·Worker가 같은 절차로 각자 Map을 만든다. Worker에는 같은 순서의 `nodes.map(({id})=>({id}))`를 넣는다. 빌드는 모든 실험에 `await checkLab(lab,file)`을 호출한다.
4. Worker는 공통 순서 뒤 `engine/worker.js`와 `startWorker(labs)`를 붙여 UTF-8 Base64로 만든다. 페이지는 공통 순서 뒤 `legacy.js → shell/state.js → shell/levels.js → shell/concept.js → shell/home.js → shell/runs.js → shell/images.js → engine/python.js → engine/browser.js → shell/bench.js → shell/app.js` 순서로 붙이고 마지막에 `startApp({nodes,course,labs,workerBase64})`를 한 번 호출한다. 각 호출은 해당 modules 항목의 함수다.
5. B2 템플릿은 charset 직후 `<!--CSP-->`와 `<meta name="mi-token" content="">`, head의 `<!--STYLE-->`, body 끝의 `<!--SCHEMA-->`·`<!--APP-->`를 각 한 번 둔다. A가 각각 3절 meta, 글꼴+CSS style, `<script type="application/json" id="mi-schema">` 안의 `[...labs.values()].map(labSchema)` JSON, 인라인 classic script로 교체한다. 삽입 JSON의 <는 `\u003c`로 이스케이프한다. 스크립트 본문에 리터럴 `</script`가 남으면 실패시킨다. 빌드 중 DOM을 읽지 않는다.

### 1.3 화면 연결 (B1·B2·C)

아래는 파일별 **전체 공개 이름**이다. 경로는 `web/src/shell/` 기준이다. 함수 인자 root는 HTMLElement, n은 CourseNode, id는 문자열이다. 외부 파일은 아래 명시한 모듈에서만 가져온다. 모듈 전역에서 앱 상태를 찾지 않는다.

- `app.js`의 `startApp({nodes,course,labs,workerBase64}):void`가 `./home.js`의 mountHome, `./concept.js`의 mountConcept, `./levels.js`의 path·average·bar·mountLevel, `./bench.js`의 mountBench·mountCode, `./runs.js`의 mountRuns, `./images.js`의 mountImages, `./state.js`의 openState, `../engine/python.js`의 createPython, `../engine/browser.js`의 createExecutor를 가져온다. `labs:Map<string,Lab>`과 `byId:Map<string,CourseNode>`를 쓴다. `#map/#runs/#images` 외 해시는 byId로 찾고 없으면 map이다. 틀에서 노드·실험 id 리터럴을 쓰지 않는다.
- 공통 `ctx={nodes,byId,course,labs,state,topics,save,go,refresh,sidebar,toast,execute,session}`를 app이 한 번 생성한다. `topics:Map<string,number>`는 주제 인덱스(기본 0), `session={zoom?:number|null,tab:'lab'|'read'|'code',base:Result|null,engine:Engine,caps:Caps|null}`는 기본 lab/null/browser/null이다. `save():boolean`은 같은 state 객체를 저장한다. `go(hash:string):void`는 # 없는 값으로 이동, `refresh():void`는 현재 경로 재표시, `sidebar():void`는 좌측만 갱신, `toast(text:string,label?:string,action?:()=>void):void`는 4.5초 안내다. execute는 1.4의 함수다.
- app은 전환 전에 현재 화면의 `dispose():void`를 호출한다. `Screen={dispose():void,redraw?():void}`다. 리사이즈·글꼴 준비 후 현재 화면만 redraw한다. app이 `#side`, `#pal`, `#toast`, 노드 헤더·탭·이전/다음·`[data-go]` 위임을 맡는다. 노드가 바뀌면 base를 비우고 목록에서 진입하면 lab 탭을 연다. app이 home/runs/images에는 main을, mountLevel에는 .lvrow 안의 빈 컨테이너를, mountConcept(page)·mountBench·mountCode에는 헤더 아래의 빈 본문(실험은 `#body`)을 넘긴다. 각 mount는 root 내부만 교체한다. home은 panel을 교체하거나 닫을 때 자식 Screen도 dispose한다.
- `levels.js`(import 없음)에서 `level(state,id):number`, `path(nodes,state):Set<string>`, `next(nodes,state):CourseNode|null`, `average(nodes,state):number`, `bar(state,id):string`(시안 .lv HTML), `mountLevel(root,ctx,n):void`(단계 버튼·저장·되돌리기)를 제공한다. app과 home이 사용한다. path는 필수+선택 과정과 재귀 필수 선행이다. next는 이 집합에서 본인 <70, 모든 pre ≥30인 RAW순 첫 노드다. rec는 제외한다. 평균은 반올림, 빈 집합은 0이다. 변경과 되돌리기 때 save와 refresh를 호출한다.
- `concept.js`는 levels의 level·bar를 가져온다. `mountConcept(root,ctx,n,mode):Screen`에서 mode는 `'page'`(app의 단계 기준 탭·비실험) 또는 `'panel'`(home의 상세 본문)이다. 주제 전환·요약·30 인지·70 활용·100 체화 세 예시·실수·키워드를 공유한다. 같은 점수는 “지금 여기”, 바로 위는 “다음 목표”, 아래는 “지나온 단계”다. page는 선행·추천·후속 링크까지 그린다. panel의 관계 이동은 home이 그린다.
- `home.js`는 levels의 여섯 함수와 mountConcept를 가져온다. `mountHome(root,ctx):Screen & {pick(id:string):void}`는 계층도·단계표·상세를 맡는다. 시안 layout/link로 5층·10영역·75카드(192×66)와 선을 계산한다. pick은 last 저장, 선택·상세 표시와 중앙 이동을 한다. 최초 선택은 유효한 last → next → 첫 노드 순이다. 노드 경로 진입 때는 app이 last를 저장한다. app은 계층도 검색 결과를 pick으로, 나머지는 go로 연결한다. 과정 밖은 지도에서 흐리게, 표에서 제외한다. 집계는 path 기준이다. 표 행 Enter·Space는 home이 기본 스크롤을 막고 클릭과 같은 선택을 한다.
- `bench.js`는 contract의 controls·defaults와 runs의 addRun·formatControl을 가져온다. `mountBench(root,ctx,n,lab):Screen & {saveRun():void,pin():void,reset():void}`, `mountCode(root,ctx,n,lab):Screen`을 제공한다. app은 실험 탭에서만 S/B/R을 이 핸들에 연결한다. bench는 조건을 state.params에 저장하고 현재 job의 결과만 표시한다. dispose는 타이머와 실행을 취소한다.
- `state.js`는 contract의 defaults·validateParams와 `../legacy.js`의 `isSampleRun(run:Run):boolean`을 가져온다. `openState(nodes,labs,course,warn:(message:string)=>void):{state:State,save:()=>boolean}`가 localStorage 접근·이전·오류 경고를 책임진다. legacy는 import 없이 두 시안의 예시 서명만 보유한다.
- `runs.js`는 `formatControl(control,value:number|string):string`으로 시안 fmt를 공유한다. `addRun(ctx,lab,result):Run`은 UUID와 시각을 붙여 p·m 복사본을 앞에 삽입하고 save·sidebar를 호출한다. `mountRuns(root,ctx):Screen`은 삭제·복구, 재열기(params 복사→lab 탭→save→go), 빈 기록 버튼(노드순 첫 실험 openLabel 또는 노드명)을 담당한다. `images.js`의 `mountImages(root,ctx):Screen`은 번호 미리보기를 맡는다. 두 파일 모두 import 없이 ctx를 쓴다.
- **CSS와 DOM은 시안 그대로** 유지한다. B2가 전체 style.css를 소유한다. B1은 `.road #cv #world #edges .card .insp .tbl .lvseg .steps .step .wrap.read`, B2는 `#app.rail #side main .lhead .tabs #body .bench .panel .mets .codebar`, C는 `.runs .drop .thumbs`와 시안의 하위 클래스·data 속성을 그대로 사용한다.

### 1.4 실험·엔진 연결 (0·D·E·F·G)

- `contract.js`는 import가 없다. `controls(lab):Control[]`, `defaults(lab):P`, `labSchema(lab):{id,version,engine,controls}`를 내보낸다. 서버용 controls는 `{k,seg:string[]}` 또는 `{k,min,max,step}`의 배열이다. `validateLab(lab,file):Lab`, `validateParams(lab,p):P`, `validateResult(lab,p,r):Result`, `validateRequest(lab,req):Request`, `validateMessage(lab,req,msg):Message`는 검사한 원래 인자를 반환하고 실패 시 TypeError를 던진다. `createRegistry(entries,api,nodes):Map<string,Lab>`, `checkLab(lab,file):Promise<void>`는 1.2에서 쓴다.
- `contract.js`의 `runLab(lab,p,seed,signal,onProgress):Promise<Result>`가 실행별로 `progress(signal,fraction:number):void`를 연결하고 0·1을 보장한다. lab은 계산 중간에 api.progress를 호출한다. p는 동결한 전체 조건이다. E/F는 등록 함수 외에 단위 시험용 순수 함수를 같은 파일에서 이름으로 내보낼 수 있다. 전송 배열은 일반 Array다. 시안 순서대로 Cnr은 96×60·m={cnr,pod,psf,fp}·cur 30~500 nm 10 nm당 400회(무잡음 20×20, 현재 점 공유), Die는 132×92·m={tp,fp,rms}, Train은 G=72·va 400행·lt/lv 각각 ep+1행·m={vl,cap,nui,gap}이다.
- `shell/draw.js`(import 없음)의 `paint(canvas,w,h,pixel:(i:number)=>RGB):CanvasRenderingContext2D`, `gray(value:number):RGB`, `plot(canvas,options):void`가 api에 들어간다. RGB는 수 3개, 점은 [x,y]다. options는 시안의 `{x,y,xt,yt,xl,yf?,h?,dot?,s:[{p,c,w?,dash?,n?,at?,dy?},…]}`다. x/y는 범위, xt/yt는 눈금 배열, yf는 숫자→문자열, dot은 점, p는 점 배열, c는 CSS 변수명이다.
- `Request={job:string,id:string,version:number,params:P,seed:number}`(UUID v4, uint32), `Message={job,type:'progress',fraction:number}` 또는 `{job,type:'result',result:Result}` 또는 `{job,type:'error',message:string}`다. `Caps={labs:string[],torch:boolean,device:'cpu'|'cuda'|null}`이다. `onProgress(fraction:number):void`는 0~1 단조 증가다. signal은 AbortSignal이다.
- `engine/python.js`(import 없음)의 `createPython(token:string):PythonClient`가 `capabilities():Promise<Caps>`, `run(req,signal,emit:(msg:Message)=>void):Promise<void>`를 반환한다. app이 mi-token meta를 읽고 지운다. file 또는 토큰 부재면 client=null로 두고 요청을 보내지 않는다. 연결 성공 시 session.caps를 채우고 지원 목록 교집합만 허용한다. 같은 출처에 Bearer 토큰과 JSON으로 POST한다. `/api/capabilities`는 `{}`→Caps, `/api/run`은 Request→NDJSON Message(한 줄씩 emit), abort 시 별도 `/api/cancel`은 `{job}`→204다.
- `engine/browser.js`는 contract의 validateRequest·validateMessage를 가져온다. app이 `createExecutor(labs,workerBase64,client:PythonClient|null,onFallback:(reason:string)=>void):Execute`를 호출해 ctx.execute로 전달한다. `Execute=(engine:Engine,id:string,p:P,seed:number,signal:AbortSignal,onProgress:(fraction:number)=>void)=>Promise<Result>`다. D가 job을 생성하고 두 경로의 메시지를 검사한다. 다른 job은 무시, 오류는 reject, 사용자 취소는 AbortError다. 서버 단절 시 onFallback으로 app의 선택·안내를 갱신하고 새 job으로 브라우저 재실행한다.
- `engine/worker.js`는 contract의 validateRequest·runLab을 가져온다. `startWorker(labs):void`가 수신기를 설치하고 `{type:'ready'}`를 보낸다. browser는 ready 후 Request 한 건을 전송한다. Worker는 자체 signal로 runLab을 호출하고 Message를 보낸다. 정상 완료한 Worker 하나를 유지해 다음 요청에 재사용한다. 취소·오류 때는 해제한다.
- Python의 `optics.run`, `samples.run`, `train.run`은 모두 `(params:dict, seed:int, report:Callable[[float],None], cancelled:Callable[[],bool]) -> dict`다. 각각 검출·정합·학습 결과를 1.1과 같은 키로 반환한다. 취소 시 `concurrent.futures.CancelledError`를 던진다. G는 패키지 상대 import와 고정 허용 목록으로만 호출한다. E/F가 코드 탭의 Python 함수와 구현을 함께 소유한다.

## 2. 실험 실행과 빌드 검사

- 세 실험은 `engine:['browser','python']`, version 1이다. 프리셋은 기본값에 덮는다. 학습만 slow=true(110 ms), 나머지는 0 ms다. 진행률은 영상 행 묶음·POD 구간·학습 에폭마다 %로 갱신한다. signal과 함수는 전송하지 않는다.
- 영상 실험은 진행 중인 계산을 마쳐 표시한 뒤 대기 중인 최신 입력 하나만 실행한다. 150 ms를 넘기면 새 입력이 있을 때 취소하고, 없을 때만 진행률을 표시한다. 이전 영상과 지표를 유지하며 마지막 값의 결과만 저장·고정한다. slow 실험은 입력 즉시 취소하고 110 ms 대기한다. 탭·경로·엔진 전환과 화면 폐기 시 타이머와 실행을 취소한다.
- Node 24에서 신뢰한 소스를 import한다. 파일명·노드·중복·필드·튜플·상호 배타 옵션·범위·격자·선택지와 기본/프리셋의 Promise·지표·포매터·goal·code를 검사한다. 공통 결과 검사는 p 일치, m 키와 유한값, 구조화 복제 가능성, 중첩 숫자의 유한성만 다룬다. 개별 배열 모양은 각 실험 시험에서 검사한다. 예컨대 `web/src/labs/o_cnr.js groups[1].c[2].step: 양수 필요`와 함께 실패하면 기존 산출물을 교체하지 않는다.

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

- `py -3.12 -m engine.mi_lab.server`로 기본 `127.0.0.1:8931`에 바인딩한다. `--port`로 1~65535 범위의 포트를 지정할 수 있고 호스트는 루프백으로 고정한다. FastAPI/uvicorn 단일 프로세스, 프록시 헤더·API 문서·CORS·access log를 끈다. 시작마다 `secrets.token_urlsafe(32)`를 새로 만든다.
- bind 충돌·권한 오류는 실제 주소와 `--port` 안내를 stderr에 출력하고 종료 코드 1로 끝낸다. 자동 포트 변경·기존 프로세스 종료는 하지 않는다.
- 모든 요청의 Host는 실행 포트의 `127.0.0.1:<port>` 한 개만 허용한다. HTTP 기본 포트 80은 포트 표기를 생략한다. 최초 `GET /`과 `GET /index.html`만 무토큰이며 Origin이 있다면 해당 서버의 Origin과 정확히 일치해야 한다. dist 응답의 빈 meta에 토큰을 넣고 `Cache-Control: no-store`로 보낸다. JS는 읽고 meta를 지운 뒤 메모리에만 둔다. URL·저장소·로그에 토큰, 요청 본문, 헤더를 남기지 않는다.
- [Origin이 생략될 수 있는 GET](https://fetch.spec.whatwg.org/#origin-header)을 피하려고 API는 POST만 쓴다. Origin은 위 값과 완전 일치, `Authorization: Bearer <token>`은 상수 시간 비교한다. 누락·중복·null·불일치는 거부(인증 401, 출처·호스트 403). JSON만 허용(415), 파싱 전 Content-Length와 실제 누적 바이트 모두 16 KiB 제한(413). 서버는 빌드가 HTML에 내장한 제어 스키마와 자체 함수 허용 목록으로 id·버전·키·타입·유한성·범위·step·seg·seed를 검사한다(422). 코드·경로·이미지를 받지 않는다.

|POST 경로|요청 → 응답|
|---|---|
|`/api/capabilities`|`{}` → `{labs:string[],torch:boolean,device:'cuda'\|'cpu'\|null}`|
|`/api/run`|1.4의 Request → 200 NDJSON 진행 여러 건 후 결과 또는 오류 한 건. 중복 job 409, 미지원 503|
|`/api/cancel`|`{job}` → 204, 종료된 작업에도 동일|

계산은 별도 실행 스레드에서 job별 Event를 행 묶음·POD 묶음·배치마다 확인한다. 취소는 별도 요청으로 보내고 원 스트림을 abort한다. 연결 종료도 Event를 세우며 종료 시 작업표에서 지운다. 사용자 취소는 재시도하지 않는다. 서버 단절·시간 초과는 상태를 알리고 현재 입력만 새 job으로 브라우저에서 재실행한다.

브라우저가 기본이다. `file:`에서는 탐색 요청도 없이 실행 명령과 열 주소를 표시한다. 서버에서만 지원 엔진을 선택한다. torch는 지연 로드하고 CUDA 가능 시 GPU를 쓴다. 없으면 학습만 “PyTorch 없음 · 브라우저 엔진 사용 중”으로 표시하고 Python 선택을 막는다. 설치·가중치 다운로드는 없다.

코드 탭과 서버는 `mi_lab.optics.forward/pod`, `mi_lab.samples.die_pair`, `mi_lab.data.nuisance_candidates`, `mi_lab.train`의 같은 계산을 쓴다. 시안 코드의 전자수 판정을 ADC 판정으로, 학습률 두 자리 반올림을 실제 값으로 고친다. 코드의 시드·장치·임계값도 실행과 맞춘다.

## 6. 저장과 이전

- 키 `mi-lab-v1`에 `{version:1,levels:Record<nodeId,0|30|70|100>,tracks:string[],view:'map'|'table',lines:boolean,last:nodeId|null,params:Record<labId,P>,runs:Array<{id,lab,p,m,at}>,theme:null|'light'|'dark'}`를 JSON으로 저장한다. id는 문자열, at은 epoch ms다. 이미지·토큰·기준 영상은 제외한다.
- 초기값은 전 노드 0점(미기재=0), 광학·계측·내부 결함, map, false, null, 빈 조건·기록, 시스템 테마다. last가 없거나 무효면 추천 또는 첫 노드를 선택한다. 단계 변경과 되돌리기 모두 즉시 저장하고 집계와 추천을 갱신한다.
- 버전 없는 두 시안에서 유효한 설정·조건·기록을 옮긴다. `runs:null`은 빈 배열이다. done의 유효 id마다 70점을 부여한다. 명시된 유효 levels(0 포함)를 그 위에 적용한 뒤 0점 키는 생략한다. `sample:true`면 levels·done 모두 무시한다.
- 예시 상태에서만 두 시안의 `sampleRuns()` 세 조합과 lab·전체 p·seed 7의 m이 일치하는 기록을 분리한다(오차 10⁻⁹, 두 버전 POD 모두 대조). 사용자 저장과 구별할 표식이 없어 후보만 `mi-lab-v1:sample:<uuid>`에 보관한다. 나머지 기록은 유지하며 예시 생성·지우기·안내는 제거한다.
- JSON 손상·부분 오류·미지원 버전은 덮어쓰기 전에 원문을 `mi-lab-v1:backup:<uuid>`에 복사하고 읽어 확인한다. 유효 항목만 복구하고 불명 버전은 빈 상태로 연다. 읽기·백업·쓰기 실패 시 원본을 건드리지 않고 메모리 모드와 경고를 표시한다. 이전은 한 번만 한다.

## 7. 요구사항별 인수 시험

계약 시험은 지금 실행한다. 나머지는 해당 구현 후 실행한다. 파일은 `tests/` 기준이다.

|BRIEF|시험과 통과 조건|
|---|---|
|§1|Edge에서 시안과 밝게/어둡게, 1440·1080·861·860·390 px 대조. 사이드바·검색·탭·프리셋 되돌리기·기준 차트·코드 복사/수동 선택·기록 재열기/삭제 복구 확인|
|변경 2 로드맵|roadmap에서 5층·10영역·75카드 좌표, 선행·후속 경로, 선택 과정 밖 필수 선행 포함, 개수·영역 평균, 선행 0→30 및 본인 30→70 추천 변화·후보 없음 확인. Edge에서 선택·더블클릭·검색 이동, 주황/초록 선·전체 연결, 드래그·Ctrl+휠·전체·폭 맞춤·±, 계층도/단계표 전환, 행 Enter·Space 선택과 스크롤 방지 확인|
|변경 2 단계|861 px 이상 우측 상시 표시, 860 px 이하 하단 창 열기·닫기 확인. 세 화면에서 네 점수별 현재·다음·이전 표시, 복수 주제 전환, 체화 예시 3종·실수·키워드 일치 확인|
|§3 계약|contract에서 시안 제어·프리셋, 등록 순서, 누락·범위·형식 오류 경로, 기본/프리셋 반환형, 요청·응답 job, 구조화 복제·유한성, 진행률 격리·취소 확인|
|§2·3·변경 2|build에서 새 RAW와 75행 7열·147주제×10항목 순서와 문자열 깊은 비교. 틀에 실제 id 리터럴 0개. 시험용 기존 노드 JS 하나로 자동 등록, 필수 필드 삭제·오타·범위 오류마다 파일/필드 진단과 실패 확인|
|변경 3|bench에서 중간 입력 병합·150 ms 경계·순서·저장·고정·화면 유지와 고정폭 글꼴을 검사한다. 실제 Edge 또는 Node Worker에서 두 영상 실험 모두 2초간 결과가 20회 이상 바뀌어야 한다.|
|§3·6|engine 및 실제 Edge에서 dist만 복사해 file/서버 각각 세 실험 실행. Worker 시작·진행·종료, 연속 입력과 탭 이동 후 늦은 성공·실패 무시, CSP 위반·외부 요청 0건. 별도 차단 시험에서 외부 연결과 무허가 스크립트 거부|
|§4.1·3·변경 2|imaging/test_imaging 양쪽에서 seed 1/7/99, noise=false 및 다이 ns=0으로 배열·POD·지표 동일. 30~500 간격 10, 48점 각각 400회, 무잡음 20×20, 곡선과 현재 POD 일치 확인. 균일 배경 FP=0, dx=dy=cd=br=0이면 결함 밖 모든 D=0, FP=0|
|§4.2·4|같은 두 시험에서 BF/DF 노출 200→1500→6000→12000, 포화 전 CNR 엄격 증가. gain 1/4/8에서 CNR·판정 동일. 음수·반 DN·상한 초과로 8/12 bit 반올림과 포화 확인|
|§4.5|test_cross에서 동일 입력을 Node와 Python에 전달. 무잡음 정수 DN·분류·개수 일치, 연속 배열·지표 절대차 ≤10⁻⁸. 잡음은 엔진별 평탄부 10만 표본의 양자화 전 평균 오차 ≤5표준오차, 분산 이론값 ±5%. 시드 0~19의 평균 POD 차 ≤0.05, FP·RMS는 보정 후 중앙값이 최저|
|§4.6·경향|train/test_train에서 비포화 고정 소배치의 BCE+wd·‖w‖²/2 전 가중치·편향 기울기를 중앙차분(h=10⁻⁵, 절대차 ≤10⁻⁶)과 비교. torch 없어도 NumPy로 검사. 기본+전 프리셋 13건은 seed 7로 4절 판정·경향과 합성 표시 확인|
|§5 코드·장치|test_code에서 Node가 생성한 4+4+5개 문자열을 그대로 `engine/`을 작업 경로로 Python 자식 프로세스에 전달. 출력·배열·판정 검사. torch 부재 시 학습 5건만 건너뜀, 나머지 8건 실행. 브라우저 학습과 부재 안내 확인, CUDA 환경에서는 실제 장치 확인|
|§5 서버|test_server에서 기본값 8931 및 지정 포트 검증, 시험 포트 선점 후 두 번째 기동의 안내·종료 코드 1·기존 리스너 유지 확인. 실제 루프백 시작·재시작, 이전 토큰·위조/누락/중복 Origin·Host·인증, 초과 본문·잘못된 값 거부, 로그 무노출, 취소·연결 유실 후 작업표 비움. 브라우저에서 서버 종료 중 세 실험 재실행|
|§6 이미지|식별 가능한 이름의 파일 선택·드롭 후 입력값 초기화. 번호만 본문·alt에 표시, DOM·저장·기록·콘솔·통신에 이름/경로 없음. 미리보기 폐기 시 Blob URL 해제|
|§7·변경 2|state에서 신규 0점·기록 0, done→70·명시적 0 우선·0 생략 왕복·sample의 done/levels/예시 기록 제외, 단계 변경/되돌리기·과정·보기·선·last 재로드 확인. 손상·미래 버전·저장 차단·용량 초과·두 번 이전 시 원본 또는 백업 보존|
|§8|build에서 포함 글꼴 문자표·OFL·선택 글꼴 유무별 출력 확인. 오프라인 한글·수식·코드·축 렌더 확인|
|§9|Windows 한/영 각각 `KeyboardEvent.code`의 Slash/KeyJ/KeyK/KeyS/KeyB/KeyR로 검색·다음·이전·저장·기준·초기화. 조합 중·문자 입력 중 무시, Ctrl/⌘+K와 검색 화살표·Enter·Esc·포커스 복귀 확인|
|§10·금지 사항|README 맨 위 합성 화면과 번호별 사용법, 실행→실험 추가→시험→한계 순 확인. 의존성 추가·전역 설치·로그인·외부 배포·push·작업 폴더 밖 수정·Codex의 .git 쓰기 없음|

검증 순서는 루트에서 `node --test tests/contract.test.mjs` → `node web/build.mjs` → `node --test` → `py -3.12 -m pytest -q tests` → 실제 Edge 확인이다. 실패 시 직전 정상 HTML과 대응 엔진으로 함께 복귀하고 이전 전 백업을 복원한다. 신규 로컬 API와 README 외 DB·마이그레이션·환경변수·배포·CI 변경은 없다.

## 8. 충돌과 결정

- 변경 2로 보류는 해제됐다. 새 시안의 단계표에는 tabindex만 있어 Enter·Space도 클릭과 같은 선택으로 연결한다. 구 시안은 이전 자료 확인에만 쓴다.
- 시안은 현재 POD를 별도 추첨해 기본값에서 점 29.25%와 곡선 27.5%가 다르다. 같은 조건의 두 표시가 어긋나지 않도록 곡선 표본을 공유한다.
- 무잡음이어도 오정합·선폭·밝기 차이는 과검 원인이다. 배경 과검 0은 촬영 조건까지 같은 경우에 적용한다. 예시와 동일한 사용자 기록은 안전하게 분리해 복구 가능하게 한다.
- 한 파일 등록은 기존 노드의 브라우저 실험 기준이다. 새 Python 계산은 서버 허용 목록과 구현이 필요하다. 서버는 같은 dist를 읽되 CSP와 토큰만 응답에서 바꾼다. 별도 빌드는 두지 않는다.
