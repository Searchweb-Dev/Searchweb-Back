# PR 테스트 자동 실행

- 상태: 승인됨 (2026-12-27)
- 기준: dev `671434d`

## 목적

dev에 머지하면 바로 운영에 배포되지만 머지 전에 테스트를 돌리는 장치가 없다. dev로 보내는 PR마다 테스트, lint, 빌드를 GitHub Actions에서 자동으로 실행한다.

## 범위

- `.github/workflows/pr-test.yml` 추가
- 옛 기준(폴더 7개)을 쓰는 `LinkAnalysisServiceImplContextLevelTest`를 현재 코드 기준(폴더 10개, `5de190a`)에 맞춤
- 기존 lint 오류 12건을 `frontend/eslint-suppressions.json`에 기록해 새 오류만 실패하게 함

## 제외 범위

- `deploy-prod.yml`과 배포 설정 변경
- 기존 lint 오류 12건과 경고 13건 수정
- 애플리케이션 코드와 DB 구조 변경
- 실제 소셜 로그인과 실제 AI 호출 검사
- 실패한 PR의 머지 차단. 머지 후 저장소 관리자가 GitHub에서 아래 세 작업을 필수 검사로 지정해야 한다.

## 기술 설계

dev로 향하는 `pull_request`에서 서로 기다리지 않는 세 작업을 실행한다. 같은 PR에 새 커밋이 올라오면 이전 실행은 취소한다.

| 작업 | 환경 | 실행 |
|---|---|---|
| Backend test and build | Java 17, 임시 PostgreSQL 16, 가짜 환경변수 | `sh gradlew test`, `sh gradlew bootJar` |
| PostgreSQL integration test | Java 17, 임시 PostgreSQL 16 | `sh gradlew pgIntegrationTest` |
| Frontend test, lint and build | Node 22, pnpm 10.30.1(`frontend/Dockerfile`과 동일) | `pnpm test`, `pnpm lint`, `pnpm build:static` |

- 공개 저장소이므로 권한은 `contents: read`만 주고 secrets는 참조하지 않는다. JWT 키는 실행할 때마다 새로 만든다.
- 외부 액션은 GitHub 공식 액션(checkout, setup-java, setup-node)만 쓴다. pnpm은 Node에 포함된 corepack으로 설치한다.
- `PG_IT_RUN_ID`는 실행 번호와 재시도 번호로 만들어 재실행해도 겹치지 않는다.

### lint 예외 목록

ESLint의 일괄 예외 기능(bulk suppressions)을 쓴다. 파일과 규칙별로 오류 개수를 기록하며, 그 개수를 넘으면 실패한다. 기록된 오류를 고쳤다면 `frontend`에서 `pnpm lint --prune-suppressions`로 목록도 줄여야 한다. 줄이지 않으면 lint가 실패한다.

## 수용 기준

1. dev로 가는 PR에서만 세 작업이 동시에 실행되도록 설정돼 있다.
2. workflow는 읽기 권한만 갖고 secrets를 참조하지 않는다.
3. `deploy-prod.yml`은 dev와 차이가 없다.
4. 백엔드 테스트가 실패 0건이고 bootJar가 만들어진다. 폴더 기준 테스트는 9개일 때 LOW, 10개일 때 HIGH를 확인한다.
5. `pgIntegrationTest`가 격리된 PostgreSQL 16에서 실패 0건이다.
6. Jest와 정적 빌드가 성공한다.
7. 현재 코드의 `pnpm lint`는 성공하고, 새 lint 오류를 넣으면 실패한다.
8. 삭제하거나 건너뛴 테스트가 없다.
9. PR을 연 뒤 GitHub에서 세 작업이 모두 성공한다.

## 확인할 위험

- 통합 테스트에 응답 2초 제한 성능 시험이 있다. GitHub 서버에서 안정적으로 통과하는지는 첫 PR에서 확인한다.
- 이 변경도 dev에 머지하면 운영 배포가 실행된다.
