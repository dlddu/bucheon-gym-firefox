# bucheon-gym-firefox

부천도시공사(best.or.kr) 헬스장 **일일입장 예약**을 빠르게 하기 위한 Firefox 확장 프로그램입니다. 데스크톱 Firefox와 안드로이드용 Firefox에서 쓸 수 있습니다.

## 하는 일

| 화면 | 동작 |
|---|---|
| 시작 화면 `fmcs/1` | 로그아웃 상태: 사이트의 **메뉴(☰) 버튼**만 화면 가운데 큰 버튼 "로그인 1"로 보입니다. 누르면 메뉴가 열리고 가운데 "로그인 2"(메뉴 안의 로그인을 누름), 오른쪽 위 "뒤로가기"만 보입니다. 로그인 상태: 가운데 **"예약"** 하나만 보이고, 누르면 홈페이지 본문의 **일일입장(1회)**을 눌러 예약 화면으로 갑니다. (메뉴 버튼을 못 찾으면 확장이 만든 큰 버튼으로 대신) |
| 로그인 `fmcs/198` | "통합 로그인 바로가기" 버튼만 남기고 비회원 로그인 같은 나머지 영역은 숨깁니다. 버튼은 직접 누릅니다(설정에서 자동 클릭을 켤 수 있음). |
| 부천시 통합로그인 `sso.bucheon.go.kr` | 저장된 아이디와 비밀번호를 자동으로 입력합니다. 로그인 버튼까지 자동으로 누르는 기능은 설정에서 켤 수 있습니다. |
| 로그인 완료 | 메뉴의 **로그인**을 눌렀던 시작 화면으로 돌아옵니다. 이제 메뉴에 **예약**이 보입니다. |
| 일일이용신청 `fmcs/541` | 안내문, 메뉴, 공유 버튼, 만족도 조사를 숨깁니다. 센터는 **소사국민체육센터**, 종목은 **헬스프로그램**으로 자동 선택한 뒤 조회하고, 달력·시간대별 신청·상품 선택·예약신청만 남깁니다. |

- 화면 아래쪽 검은 바의 **원래 화면** 버튼을 누르면 숨긴 요소가 언제든 다시 보입니다.
- 예약 화면에서 버튼이나 표 같은 핵심 요소를 찾지 못하면 아무것도 숨기지 않습니다. 화면이 통째로 사라지는 일은 없습니다.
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

## 설정
툴바 아이콘을 누른 뒤 **설정**으로 들어갑니다.
- 통합회원 아이디·비밀번호 저장
- 고정할 센터·종목 이름
- 화면 정리, 자동 입력, 자동 로그인, 통합 로그인 자동 클릭, 로그인 후 복귀 켜기/끄기

> 비밀번호는 이 기기의 확장 저장소(`storage.local`)에만 저장되고 다른 곳으로 전송되지 않습니다. 다만 암호화되지 않은 상태로 저장되므로 공용 PC에서는 저장하지 마세요.

## 개발

```sh
npm ci
npm run check   # 테스트(jsdom 모형 페이지) + web-ext lint + 빌드
npm run dev     # 데스크톱 Firefox에서 실행(파일 저장 시 자동 리로드)
WEB_EXT_ADB_DEVICE=<기기ID> npm run dev:android   # USB로 연결한 폰 Firefox에서 실행
npm run logcat  # 폰 Firefox 콘솔 로그
```

```
extension/            확장 본체 (manifest.json, src/content|options|popup, icons)
test/                 jsdom 테스트와 모형 페이지(fixtures)
scripts/              sync-version.mjs (npm version → manifest 버전 동기화)
.github/workflows/    ci.yml(PR/main 검사), release.yml(수동 실행·태그 → 서명·릴리스)
```

MV2를 쓰는 이유: MV3에서는 사이트 권한이 설치 후 사용자 허용으로 바뀌어 Android에서 동작 확인이 번거롭습니다.

### 동작 원리
이 확장은 사이트의 id나 class 이름에 기대지 않습니다. 텍스트와 구조로 핵심 요소를 찾습니다.
- 찾는 요소: "조회"/"예약신청" 버튼, 요일 머리글이 있는 달력, "사전예약인원"/"상품명" 같은 열 이름이 있는 표, "센터와 종목을 선택" 안내가 있는 상자
- 숨기는 방식: 찾은 요소의 조상마다 형제 요소에 `bgf-hidden` 클래스를 붙이고, 본문 안에서 핵심 요소를 담지 않은 요소도 숨깁니다. 모든 규칙은 `html.bgf-on`일 때만 적용되므로 클래스 하나로 원래 화면이 돌아옵니다.

테스트용 모형 페이지(`test/fixtures/`)는 공개된 페이지 텍스트를 바탕으로 만든 추정입니다. 실제 화면과 다른 부분이 있으면 그 페이지의 HTML을 저장해 `test/fixtures/`에 추가한 뒤 테스트부터 맞추면 됩니다.
