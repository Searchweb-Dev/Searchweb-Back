# 크롬 확장 자동 업로드

- 상태: 사용자 승인 대기 (2026-12-28). 승인 전에는 구현하지 않는다
- 기준: dev `8f98f64`

## 목적

지금은 확장을 고칠 때마다 사람이 zip 파일을 크롬 웹 스토어에 직접 올린다. 앞으로는 확장 버전을 올린 PR이 dev에 머지되면 GitHub Actions가 새 버전을 올리고 구글 심사에 제출한다. 심사를 통과하면 사용자에게 자동으로 업데이트된다.

## 범위

- 확장 전용 workflow `.github/workflows/extension-release.yml` 추가
- 스토어에 올리고 제출하는 스크립트 `chrome-extension/scripts/publish-chrome.mjs`와 테스트 추가
- 첫 실행으로 1.1.0 제출

## 제외 범위

- `deploy-prod.yml`, `pr-test.yml`과 서버 배포 설정 변경
- 엣지 스토어 자동 업로드 (이유는 아래 "엣지 스토어")
- 스토어 설명, 스크린샷, 개인정보 항목 수정. 대시보드에서 직접 고친다
- 확장 기능 변경, 버전 번호 자동 올리기, 일부 사용자에게만 먼저 배포하기

## 동작

1. dev에 머지된 변경에 `chrome-extension/` 또는 이 workflow 파일이 들어 있으면 실행된다. GitHub의 "Run workflow" 버튼으로 다시 실행할 수도 있다.
2. 확장 테스트와 문구 검사를 통과하면 운영용으로 빌드해 zip으로 묶는다.
3. 스토어의 현재 상태를 조회해 `manifest.base.json`의 버전과 비교하고, 아래 표대로 처리한다.

| 스토어 상태 | 처리 | 실행 결과 |
|---|---|---|
| 공개된 버전보다 높고 심사 중인 버전이 없음 | 업로드하고 심사에 제출 | 성공 |
| 공개된 버전과 같음 | 올리지 않고 "버전이 그대로"라고 남김 | 성공 |
| 공개된 버전보다 낮음 | 올리지 않음 | 실패 |
| 같은 버전이 이미 심사 중 | 올리지 않음 | 성공 |
| 다른 버전이 심사 중 | 기존 심사를 취소하지 않고 멈춤. 심사가 끝난 뒤 다시 실행 | 실패 |
| 승인됐지만 아직 게시하지 않은 버전이 있음 | 멈춤. 대시보드에서 게시하거나 취소 | 실패 |
| 같은 버전이 거절되거나 취소됨 | 멈춤. 고친 뒤 버전을 올려 다시 머지 | 실패 |
| 정책 위반 경고를 받았거나 스토어에서 내려감 | 멈춤. 대시보드에서 사유 확인 | 실패 |
| 인증 정보가 없거나 만료, 폐기됨 | 아무것도 올리지 않고 어떤 값을 확인할지 안내 | 실패 |
| 업로드는 됐는데 제출이 실패 | 대시보드에서 "검토를 위해 제출"을 누르라고 안내 | 실패 |

실패하면 GitHub 실행 화면에 이유와 할 일을 한국어로 남긴다. 확장 업로드가 실패해도 서버 배포에는 영향이 없다.

### 버전 비교를 스토어와 하는 이유

직전 커밋과 비교하면 한 번 실패한 버전은 다음 머지 때 "그대로"로 보여 영영 올라가지 않는다. 스토어의 실제 버전과 비교하면 다시 실행하기만 해도 이어지고, 첫 1.1.0도 같은 방법으로 올라간다.

### 버전을 올리는 방법

확장을 고치는 PR에서 `manifest.base.json`의 `version`을 함께 올린다. 올리지 않은 채 머지하면 스토어에는 제출되지 않으므로, 여러 PR을 모아 한 번에 낼 수도 있다.

## 기술 설계

| 작업 | 하는 일 | 비밀값 |
|---|---|---|
| build | 테스트, 문구 검사, 운영 빌드, zip을 실행 결과물로 보관 | 없음 |
| submit | 상태 조회, 업로드, 심사 제출 | GitHub Environment `chrome-web-store`에서만 읽음 |

- 크롬 웹 스토어 API v2의 `fetchStatus`, `upload`, `publish`만 쓴다. `publish`는 `DEFAULT_PUBLISH`로 불러 승인되면 바로 공개되게 한다. 심사 건너뛰기는 요청하지 않는다.
- 업로드가 처리 중이면 최대 5분까지 상태를 다시 조회한다.
- 스크립트는 Node 22 기본 기능만 쓴다. 외부 npm 패키지와 비공식 액션은 쓰지 않는다.
- 한 번에 하나만 실행하고, 실행 중인 제출은 새 실행이 취소하지 않는다.

### 인증 방식

구글 서비스 계정(사람 대신 쓰는 업로드 전용 계정)의 JSON 키를 쓴다. 개인 구글 계정의 로그인 토큰을 맡기지 않아도 되고, 키가 만료되어 갑자기 멈출 일이 적다.

키 파일이 아예 없는 방식(Workload Identity Federation)이 더 안전하지만 구글 클라우드 설정 단계가 많다. 처음에는 JSON 키를 보호된 저장소에 두고 시작하는 것을 추천한다.

### 비밀값 보호와 최소 권한

저장소가 공개이므로 다음을 지킨다.

- 키는 저장소 전체 비밀값이 아니라 `chrome-web-store` Environment에 두고, 그 Environment는 `dev` 브랜치에서만 쓸 수 있게 한다. 외부 기여자의 PR, 다른 브랜치, 기존 배포와 PR 테스트 workflow는 읽을 수 없다.
- workflow는 `push`(dev)와 `workflow_dispatch`로만 실행한다. `pull_request`와 `pull_request_target`은 쓰지 않는다.
- GitHub 권한은 `contents: read`만 준다. 액션은 GitHub 공식 액션만 쓰고 커밋 번호로 고정한다.
- 서비스 계정에는 구글 클라우드 역할을 하나도 주지 않는다. 구글 토큰은 `chromewebstore` 범위로만 받는다.
- 키, 토큰, 인증 응답 원문은 로그에 남기지 않는다.

남는 위험: 저장소에 쓰기 권한이 있는 사람이 workflow를 고친 PR을 dev에 머지하면 키를 읽을 수 있다. 지금 dev는 테스트 통과만 요구하고 리뷰 승인은 요구하지 않는다. 쓰기 권한이 있는 사람을 모두 믿을 수 없다면 Environment에 "Required reviewers"를 켠다. 대신 제출할 때마다 승인을 한 번 눌러야 한다.

키가 샌 것 같으면 구글 클라우드에서 그 키를 삭제한다. 삭제하면 바로 쓸 수 없게 된다.

## 엣지 스토어

이번에는 넣지 않는 것을 추천한다. 엣지에 올려 두었는지 아직 모르고, 엣지의 업로드용 API 키는 72일마다 만료되어 그때마다 새로 발급해 넣어야 한다. 엣지에 이미 올려 두었다면 1.1.0은 준비된 엣지용 zip으로 직접 올리고, 자동화는 다음 작업으로 정한다.

## 사용자가 할 일 (처음 한 번)

승인한 뒤, PR을 머지하기 전에 한다. 아래 화면은 클라우드에서 직접 열어 보지 못했으므로 메뉴 이름이 조금 다를 수 있다. **키 파일의 내용은 대화, 저장소, 프로젝트 파일 어디에도 붙여 넣지 않는다.**

### 1. 구글 클라우드에서 업로드 전용 계정 만들기

1. https://console.cloud.google.com/projectcreate 에서 새 프로젝트를 만든다. 이름은 `relink-extension`으로 한다. 소셜 로그인에 쓰는 프로젝트와 섞이지 않게 새로 만든다.
2. https://console.cloud.google.com/apis/library/chromewebstore.googleapis.com 을 열고, 위쪽에서 방금 만든 프로젝트를 고른 뒤 "사용"을 누른다.
3. https://console.cloud.google.com/iam-admin/serviceaccounts 에서 "서비스 계정 만들기"를 누른다. 이름은 `chrome-uploader`로 하고, 역할을 고르는 단계는 비워 둔 채 완료한다.
4. 만들어진 계정의 이메일(`chrome-uploader@...iam.gserviceaccount.com`)을 복사해 둔다.
5. 그 계정을 눌러 "키" 탭에서 "키 추가", "새 키 만들기", "JSON"을 차례로 고른다. 키 파일이 PC에 내려받아진다.

결제 계정을 연결하라는 화면이 나오면 연결하지 말고 멈춘 뒤 알려 준다.

### 2. 크롬 웹 스토어에서 그 계정 허용하기

1. https://chrome.google.com/webstore/devconsole 에 확장을 등록한 계정으로 들어간다.
2. 왼쪽 "계정"을 열고 서비스 계정 칸에 1-4에서 복사한 이메일을 추가한다. 서비스 계정은 하나만 연결할 수 있다.
3. 같은 화면에서 "게시자 ID"를 복사한다.
4. Relink 항목을 열고 항목 ID(영문 소문자 32자)를 복사한다.
5. Relink 항목에 심사 중이거나 저장만 해 둔 변경이 있는지 확인한다. 공개 범위를 바꿔 두고 아직 게시하지 않았다면 여기서 한 번 직접 게시해야 자동 제출이 된다.

### 3. GitHub에 값 저장하기

1. https://github.com/Searchweb-Dev/Searchweb-Back/settings/environments 에서 "New environment"를 누르고 이름을 `chrome-web-store`로 한다.
2. "Deployment branches and tags"를 "Selected branches and tags"로 바꾸고 `dev`만 추가한다.
3. "Environment secrets"에 `CWS_SERVICE_ACCOUNT_JSON`을 추가하고, 내려받은 키 파일의 내용 전체를 붙여 넣는다.
4. "Environment variables"에 `CWS_PUBLISHER_ID`(게시자 ID)와 `CWS_EXTENSION_ID`(항목 ID)를 추가한다. 이 둘은 비밀값이 아니다.
5. PC에 내려받은 키 파일을 지우고 휴지통도 비운다.

## 1.1.0을 처음 올리는 방법

1. 위 설정을 마친다.
2. 이 기능의 PR을 머지한다. 새 workflow가 바로 실행되어 dev의 1.1.0을 빌드하고 심사에 제출한다. 직접 올릴 파일은 없다.
3. 실행 결과와 스토어의 "검토 대기 중" 표시를 확인한다.

설정 전에 머지했다면 업로드만 실패한다. 이때 GitHub가 보호 설정이 없는 빈 `chrome-web-store` Environment를 만들 수 있으므로, 3번 설정에서 브랜치 제한을 꼭 확인한 뒤 "Run workflow"로 다시 실행한다.

스토어의 현재 버전이 이미 1.1.0보다 높으면 올리지 않고 멈춘다. 그때는 더 높은 번호로 바꾼 PR이 필요하다.

## 수용 기준

1. workflow는 dev push(`chrome-extension/`, workflow 파일)와 수동 실행으로만 시작되고, 제출 작업은 dev에서만 돈다.
2. 버전이 스토어보다 높으면 업로드와 심사 제출이 순서대로 한 번씩 호출된다.
3. "동작" 표의 나머지 모든 상태에서 업로드나 제출을 잘못 호출하지 않고, 표에 적힌 결과와 한국어 안내를 남긴다.
4. 확장 테스트, 문구 검사, 빌드 중 하나라도 실패하면 제출 작업이 시작되지 않는다.
5. 올리는 zip은 `build:chrome:prod` 결과와 내용이 같고, `manifest.json`이 최상위에 있으며 API 주소가 운영 주소다.
6. 비밀값은 제출 작업에서만 참조하고 로그에 나오지 않는다. GitHub 권한은 `contents: read`뿐이다.
7. `deploy-prod.yml`과 `pr-test.yml`은 dev와 차이가 없다.
8. 기존 확장 테스트가 모두 통과하고, 삭제하거나 건너뛴 테스트가 없다.
9. 머지 뒤 첫 실행에서 1.1.0이 심사 대기 상태가 된다. PR 단계에서는 확인할 수 없다.

2, 3은 가짜 스토어 서버로 시험한다. 실제 구글 인증과 업로드는 머지 뒤 첫 실행에서만 확인할 수 있다.

## 공식 문서로 확인한 것

`developer.chrome.com`은 클라우드에서 막혀 있어 원문 페이지를 열지 못했다. 구글 서버가 직접 제공하는 [API v2 명세](https://chromewebstore.googleapis.com/$discovery/rest?version=v2)(2026-12-16판)는 전부 읽었고, 나머지는 공식 문서의 검색 발췌로 확인했다.

| 내용 | 결과 | 근거 |
|---|---|---|
| `publish`를 부르면 심사에 제출되고, 승인되면 바로 공개됨 | 확인 | API 명세 |
| 심사 상태와 버전을 조회할 수 있음 | 확인 | API 명세 |
| manifest 버전을 올리지 않으면 업로드 실패 | 확인(발췌) | [Use the API](https://developer.chrome.com/docs/webstore/using-api) |
| 공개 범위를 대시보드에서 바꿨으면 한 번 직접 게시해야 함 | 확인(발췌) | 같은 문서 |
| 서비스 계정 사용 가능, 게시자당 하나, 구글 클라우드 역할 불필요 | 확인(발췌) | [Service accounts](https://developer.chrome.com/docs/webstore/service-accounts) |
| 이미 심사 중이면 업로드 실패 | 공식 문서에서는 못 찾음. 개발자들의 [오류 사례](https://github.com/SAUCE-2/tabstore/pull/71)만 있음 | 그래서 업로드 전에 상태를 조회해 멈춘다 |
| 외부 PR에 비밀값이 전달되지 않음, 공개 저장소는 Environment 브랜치 제한 사용 가능 | 확인(발췌) | [GitHub 문서](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments) |
| 엣지 API 키가 72일마다 만료 | 확인(발췌, 2024년 공지) | [Edge 공지](https://blogs.windows.com/msedgedev/2024/09/30/enhanced-security-for-extensions-with-new-publish-api/) |

### 비용

추가 비용은 없을 것으로 보지만, 크롬 웹 스토어 API가 무료라고 못 박은 공식 문장은 찾지 못했다. 유료 구글 서비스는 쓰지 않으며, 구글 클라우드 프로젝트에 결제 계정을 연결하지 않는 것을 전제로 한다. GitHub Actions의 기본 실행 서버는 공개 저장소에서 무료로 알고 있으나 이번에 문서로 다시 확인하지는 않았다.

## 확인할 위험

- 확장 제출과 서버 배포는 따로 돈다. 서버 배포가 실패해도 확장은 제출될 수 있으므로, 새 서버 기능이 꼭 필요한 확장 버전은 서버를 먼저 배포한 뒤 버전을 올린다.
- 이 PR도 dev에 머지하면 기존대로 운영 배포가 실행된다.
