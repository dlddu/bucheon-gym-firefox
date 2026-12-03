# bucheon-gym-firefox

부천도시공사(best.or.kr) 헬스장 **일일입장 예약**을 빠르게 하기 위한 Firefox 확장 프로그램입니다. 데스크톱 Firefox와 안드로이드용 Firefox에서 쓸 수 있습니다.

## 하는 일

| 화면 | 동작 |
|---|---|
| 시작 화면 `fmcs/1` | 로그아웃 상태: 사이트의 **메뉴(☰) 버튼**이 화면 가운데 큰 버튼 "로그인 1"로 보입니다. 누르면 메뉴가 열리고, 메뉴 안의 진짜 로그인 링크가 가운데 "로그인 2"로, 메뉴 닫기 버튼이 오른쪽 위 "← 뒤로가기"로 보입니다. 로그인 상태: 본문의 **일일입장(1회)** 링크가 가운데 **"예약"**으로 보입니다. 모두 사이트의 진짜 버튼을 CSS로 옮기고 글자만 바꾼 것이라, 누르면 원래 사이트 동작 그대로입니다. |
| 로그인 `fmcs/198` | "통합 로그인 바로가기"(로그인 3) 카드만 화면 가운데에 남기고 나머지는 숨깁니다. 버튼은 직접 누릅니다. |
| 부천시 통합로그인 `sso.bucheon.go.kr` | 로그인 폼만 화면 가운데에 남기고, 저장된 아이디와 비밀번호를 자동으로 입력합니다. 로그인 버튼(로그인 4)까지 자동으로 누르는 기능은 설정에서 켤 수 있습니다. |
| 로그인 완료 | 사이트가 스스로 시작 화면으로 돌려보냅니다. 이제 가운데에 **예약**이 보입니다. |
| 일일이용신청 `fmcs/541` | 안내문·취소규정 표·머리말·꼬리말을 숨깁니다. 센터는 **소사국민체육센터**, 종목은 **헬스프로그램**으로 자동 선택한 뒤 조회하고, 달력·시간대별 신청·상품 선택·예약신청만 남깁니다(선택에 성공하면 선택 상자도 숨김). |

- 화면 정리가 끝날 때까지 **로딩 화면**("불러오는 중…")이 덮어 원래 사이트가 잠깐 보이지 않습니다. 예약 화면은 센터·종목 선택과 조회 결과가 다 그려진 뒤, 통합 로그인은 자동 입력 뒤에 걷힙니다. 무슨 일이 있어도 8초 뒤엔 저절로 사라집니다.
- 화면 아래쪽 검은 바의 **원래 화면** 버튼을 누르면 숨긴 요소가 언제든 다시 보입니다.
- 사이트 구조가 바뀌어 CSS가 노리는 요소(메뉴 버튼, 통합 로그인 버튼, 로그인 폼, 예약 목록)가 없으면 그 화면은 아무것도 숨기지 않습니다. 화면이 통째로 사라지는 일은 없습니다.
- 자동 로그인은 90초에 한 번만 시도합니다. 비밀번호를 잘못 저장해도 같은 비밀번호로 계속 시도해 계정이 잠기는 일을 막기 위해서입니다.
- 센터와 종목은 설정에서 바꿀 수 있습니다.

## 설치

### 폰(Firefox for Android)
1. [Releases](https://github.com/dlddu/bucheon-gym-firefox/releases)에서 최신 `.xpi`를 폰에 다운로드
2. Firefox 설정 → **Firefox 정보** → Firefox 로고를 빠르게 5번 탭 (숨은 메뉴 활성화)
3. 설정으로 돌아가 **파일에서 확장 기능 설치** → 받은 `.xpi` 선택 → **추가**

v0.1.4부터는 **자동 업데이트**됩니다. Firefox가 하루에 한 번쯤 `releases/latest/download/updates.json`을 확인해 새 버전이 있으면 알아서 설치합니다(데스크톱: 부가 기능 관리자 ⚙ → "업데이트 확인"으로 바로 확인 가능). 자동 업데이트를 기다리기 싫으면 툴바 팝업의 **새 버전 확인**을 누르세요. 새 버전이 있으면 설치 파일을 받을 수 있고, 같은 방법(파일에서 확장 기능 설치)으로 설치하면 됩니다. (Firefox는 확장이 직접 업데이트를 실행하는 기능을 지원하지 않아 "바로 업데이트" 버튼은 만들 수 없습니다.) GitHub에서 xpi를 바로 누르면 "열 앱 없음"이 뜨므로 꼭 Firefox 안에서 파일로 설치하세요.

### PC 임시 설치 (Firefox를 끄면 사라짐)
`about:debugging#/runtime/this-firefox` → **임시 부가 기능 로드** → `extension/manifest.json` 선택

## 배포 (자동)

### 최초 1회 설정
GitHub 레포 → Settings → Secrets and variables → Actions:
- Secrets: `AMO_JWT_ISSUER`, `AMO_JWT_SECRET` — samsung-video-handoff 에 넣은 것과 같은 [AMO API 키](https://addons.mozilla.org/developers/addon/api/key/)를 쓰면 됩니다(키는 계정 단위).
- Variables(선택): `AMO_CHANNEL` = `unlisted`(기본) 또는 `listed`

`extension/manifest.json`의 `gecko.id`(`bucheon-gym-firefox@dlddu`)는 첫 릴리스 후 바꾸지 마세요. 바꾸면 AMO에서 다른 확장으로 취급됩니다.

### 릴리스
**폰에서도 가능:** Actions → **Release** → **Run workflow**에서 `bump`를 고르고 실행합니다.
- `patch`/`minor`/`major`: 버전을 올려 main에 커밋한 뒤 그 버전으로 릴리스
- `none`: 현재 manifest 버전 그대로 릴리스 (첫 릴리스 `v0.1.0` 때)

**PC에서:** `npm run release`(patch) / `npm run release:minor` → 태그 push

워크플로는 테스트 → lint → AMO 서명(unlisted) → GitHub Release(`.xpi` 첨부) 순서로 진행합니다. 서명이 실패하면 `sign.log`가 아티팩트로 올라오고, `verbose`를 켜고 다시 실행하면 자세한 로그를 볼 수 있습니다.

## 문제가 생기면: 진단 리포트

폰만으로 원인을 볼 수 있게 확장이 **동작 기록**을 남기고 **리포트**로 꺼낼 수 있습니다.

1. 문제가 난 화면에서 아래 검은 바의 **리포트**를 누릅니다. (바가 없으면 툴바 팝업 → **리포트 만들기**)
2. **복사**해서 채팅에 붙이거나 **파일로 저장**해서 첨부합니다.

리포트에 들어가는 것:
- 버전, 화면 크기, 주소(쿼리 문자열 제외), 로그인 여부, 설정값
- CSS가 노리는 요소마다: 선택자, 찾은 개수, 첫 요소의 HTML 일부·위치·크기·스타일·transform 조상, 그 한가운데를 누르면 실제로 그 요소가 눌리는지(아니면 무엇이 덮고 있는지)
- 예약 화면: 선택된 센터·종목, 시간 선택 칸 개수
- 최근 동작 기록(페이지 진입, 터치/클릭이 간 요소, 센터·종목 자동 선택 결과, 자동 입력 결과, 오류)

**비밀번호·입력칸 값은 넣지 않습니다.** 아이디도 저장 여부만 들어갑니다. 동작 기록은 최근 300개만 이 기기에 남고, 리포트 창의 **기록 지우기**로 지울 수 있습니다.

## 설정
툴바 아이콘을 누른 뒤 **설정**으로 들어갑니다.
- 통합회원 아이디·비밀번호 저장
- 고정할 센터·종목 이름
- 화면 정리, 자동 입력, 자동 로그인 켜기/끄기

> 비밀번호는 이 기기의 확장 저장소(`storage.local`)에만 저장되고 다른 곳으로 전송되지 않습니다. 다만 암호화되지 않은 상태로 저장되므로 공용 PC에서는 저장하지 마세요.

## 개발

```sh
npm ci
npm run check   # 테스트(jsdom 모형 페이지) + web-ext lint + 빌드
npm run test:browser   # 화면 정리 CSS를 헤드리스 Chrome으로 검사(설치된 Chrome 사용, CI에서도 실행)
npm run dev     # 데스크톱 Firefox에서 실행(파일 저장 시 자동 리로드)
WEB_EXT_ADB_DEVICE=<기기ID> npm run dev:android   # USB로 연결한 폰 Firefox에서 실행
npm run logcat  # 폰 Firefox 콘솔 로그
```

```
extension/            확장 본체 (manifest.json, src/content|options|popup, icons)
test/                 jsdom 테스트(JS 동작), browser 테스트(CSS 배치·누르기), 모형 페이지(fixtures)
scripts/              sync-version.mjs (npm version → manifest 버전 동기화)
.github/workflows/    ci.yml(PR/main 검사), release.yml(수동 실행·태그 → 서명·릴리스)
```

MV2를 쓰는 이유: MV3에서는 사이트 권한이 설치 후 사용자 허용으로 바뀌어 Android에서 동작 확인이 번거롭습니다.

### 동작 원리
화면 정리는 **CSS만으로** 합니다. manifest가 주소별로 CSS를 넣습니다: `home.css`(fmcs/1), `login.css`(fmcs/198), `reserve.css`(fmcs/541), `sso.css`(통합 로그인), `base.css`(아래 바·리포트 창). `loading.css`는 문서가 만들어질 때부터 덮는 로딩 화면이고, JS가 `html.bgf-ready`를 붙이면 걷힙니다(8초 뒤엔 CSS 애니메이션만으로 사라짐).
- 사이트의 진짜 버튼을 `position: fixed`로 가운데로 옮기고, 원래 글자는 `font-size: 0`으로 감춘 뒤 `::after`로 "로그인 1"·"예약" 같은 글자를 그립니다. 나머지는 `visibility: hidden`(시작·로그인 화면) 또는 `display: none`(예약 화면).
- 로그인 여부는 `:has()`로 판단합니다. 메뉴 안 로그인 링크(`#process_login` → `/fmcs/198`)가 있으면 로그아웃 상태입니다.
- transform·filter·will-change 같은 효과가 있는 조상 안에서는 `position: fixed`가 화면이 아니라 그 조상 기준이 됩니다. 그래서 옮긴 버튼의 조상에서는 이런 효과를 끕니다(조상은 투명이라 모양은 그대로).
- 모든 규칙은 `html:not(.bgf-off)`일 때만 적용됩니다. **원래 화면** 버튼은 `bgf-off` 클래스만 붙입니다.

JS가 하는 일은 셋뿐입니다: 통합 로그인 자동 입력, 예약 화면의 센터·종목 자동 선택과 조회(성공하면 `html.bgf-preset-ok` → 선택 상자 숨김), 아래 바와 진단 기록·리포트.

테스트용 모형 페이지(`test/fixtures/*_real.html`)는 실제 사이트에서 확인한 구조를 줄인 것입니다. 실제 화면과 다른 부분이 있으면 리포트의 HTML 일부를 보고 모형과 CSS를 함께 고친 뒤 테스트부터 맞추면 됩니다.
