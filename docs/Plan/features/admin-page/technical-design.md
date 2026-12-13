# 관리자 페이지(이용자 현황) 기술 설계

> **문서 상태:** 사용자 승인본 v0.4(2026-12-12, 사용자 결정 기록 「기술 설계 승인 (접속 기록 테이블 1개로 축소)」) 기준 — 구현 리뷰 반영·사용자 QA 승인(2026-12-13) 후 사실 갱신판. 승인된 설계 계약은 그대로이며, 구현 리뷰·QA로 정해진 동작(8.5 위치 유지 판정 기준, 8.6 검색어 없을 때 범위 변경 무조회, 8.9 이메일 툴팁 닫힘·누르기 판단)과 이미 내린 사용자 결정(성능 판정 기준, 1부·6.6·11.2)만 고쳐 썼다.
>
> **버전:** v0.4.1 (구현 리뷰 반영·PR 전 정리 — 변경 이력 참조). v0.4.1의 그 밖 본문은 v0.4와 같다.
>
> **작성/편집:** 작성 hermes_developer (v0.1~v0.4, 2026-12-12 KST) / 편집 hermes_developer (구현 리뷰 1회차 반영, 2026-12-12~13 KST), planner (PR 전 정리, 2026-12-13 KST)
>
> **기준 문서:** 명세 `docs/Plan/features/admin-page/spec.md` 승인본 v0.3.1(같은 계약의 문서 정리판 v0.3.2가 현재 파일), 확정 디자인 v15와 디자인 구현 인계서 v1.2(기능 작업 기록, 접속 날짜 상태 4개·이메일 전체 주소 툴팁·375 카드 목록 위 "표시 안내" 포함)와 PM 판단 2건(사용자 결정 기록 「인계서 v1.1 PM 판단 2건」). 본문에서 "인계서 v1.1"로 적은 절·항목 번호는 v1.2에서도 같은 내용을 가리키며, 치수·색·문구는 인계서 v1.2를 따른다. 문서 판별 해시(SHA-256)는 기능 작업 기록의 승인 목록에서 관리한다.
>
> **저장소 기준 커밋:** `8e1129d` (origin/dev, 기능 브랜치 feat/admin-dashboard의 분기점)
>
> **실측 근거:** 기능 작업 기록의 설계 단계 실측 기록(격리 PostgreSQL 16 일회용 컨테이너, 측정 후 삭제)과 구현 단계 성능 시험·내부 QA 기록(11.2·11.3절 요약)

# 1부. 사용자 필수 검토

이 부분만 읽으면 설계 핵심과 결정할 것을 확인할 수 있다. 근거·계약·시험 계획은 2부에 있다.

## 사용자 결정 (2026-12-12 승인됨)

기술 설계 승인 때 확인한 세 가지는 모두 **승인됨**이다(사용자 결정 기록 2026-12-12 「기술 설계 승인 (접속 기록 테이블 1개로 축소)」). 사용자가 "테이블 3개는 과하다"고 판단해 DB 구조를 테이블 1개로 줄였고, 나머지는 추천대로 승인했다. 남은 사용자 결정은 없다.

| 결정 | 승인된 내용 | 검토했던 대안 |
|---|---|---|
| Q-08 공통화 범위 — **승인됨(A안)** | **A안(균형)**: 새 공통 부품(검색창·필터 칩·페이지 이동·도움말·골격·조회 세션·폭 훅·공통 백엔드 유틸)을 공용 위치에 만들어 관리자 화면이 먼저 쓴다. 기존 화면은 "모양·동작이 그대로인 변경" 2건만 한다(정렬 드롭다운 크기 옵션 추가, 안내 상자 Notice를 공용 위치로 옮기고 달력은 다시 내보내기로 그대로 사용). My Links·달력 검색창·필터 칩 교체, 달력 SearchInput·조회 세션·폭 훅·KstCalendar 위임은 후속 작업 | B안: My Links 검색창·필터 칩까지 이번에 교체(작업 +1일, My Links 회귀 위험. 현재 My Links "필터" 버튼은 아무 동작이 없어 새 동작 결정이 하나 더 생김) / C안: 관리자 폴더 안에 모두 따로 구현(기존 화면 무변경, 중복 증가) |
| Q-12 접속 기록 보관 기간·탈퇴 회원 이력(개인정보) — **승인됨(1차 무기한)** | 1차는 **무기한 보관**(회원 ID·날짜·그날 첫 기록 시각만 저장, 실명·이메일·경로 없음). 탈퇴 회원 이력도 남고 조회에서만 제외한다. 탈퇴·물리 삭제 기능을 만들 때 접속 이력 삭제를 함께 정한다. 회원 50명이 매일 접속해도 연 약 1.8만 행 | 탈퇴 시 즉시 삭제(삭제 작업 추가) / 일정 기간 후 만료(정리 작업 추가) |
| DB 구조 변경 범위 — **승인됨(테이블 1개)** | 접속 기록용 **새 테이블 1개** `member_daily_access(member_id, access_date, first_seen_at)`를 **증분 SQL 1개 파일**로 추가한다. 기록 시작 시각 R은 따로 저장하지 않고 `min(first_seen_at)`으로 계산한다. 기록 실패 날짜 표는 두지 않고, 기록 실패는 서버 오류 로그에만 남긴다(회원 ID·이메일·검색어 등 개인정보 미포함). 그래서 접속 날짜 상태는 4개(정상·0명·부분 수집·미수집)이고 "집계 불완전" 표시는 없다. 기존 테이블 변경·데이터 이전·삭제는 없다 | 새 테이블 3개(접속 + 기록 시작 시각 1행 + 기록 실패 날짜) — 실패 날짜를 화면에 표시할 수 있으나 구조가 과하다는 사용자 판단으로 채택하지 않음 |

**참고(이번 승인 범위 밖):**

- **Q-10 운영 반영 방식 — 배포 승인 때(이번 승인 아님):** 마이그레이션 도구가 없으므로 기존 방식대로 증분 SQL 파일 수동 적용을 추천한다. 운영 적용은 배포 승인 때 사용자 조치로 따로 승인한다(대안: Flyway 같은 도구 도입 — 범위 확대, 별도 기능 추천).
- **Q-11 인덱스 추가 — 직원 간 결정 완료(추가하지 않음):** 현재 스키마로 성능 목표를 충족한다(아래 실측). 실제 데이터에서 활성화 영역이 0.5초를 넘으면 그때 인덱스 1개를 추가한다(활성화 조회 120ms → 1.3ms, 저장 테이블 쓰기 부담 소폭 증가).

**Q-08 A안(승인됨)에서 알아 둘 점:**

- 공통화로 새로 만드는 부품은 관리자 화면에서만 쓴다. 기존 화면 변경은 위 표의 **2건(정렬 드롭다운 크기 옵션 추가, 안내 상자 Notice 공용 위치 이동)뿐이고 둘 다 모양·동작이 그대로**다.
- 이번 기능 직후에는 My Links·RightPanel·달력에 기존 검색창·필터 칩 코드가 남아 같은 기능 코드가 두 벌이 된다(후속 교체 전까지). 새 검색창·필터 칩은 My Links와 값이 조금 달라(글자 크기 1px, 초점선, 알약 1번째 끔 색 등) 후속 교체는 "모양 불변"이 아니라 **디자인 검수 대상 변경**으로 잡는다.
- 인터셉터·인증 컨트롤러·보안 설정 변경은 접속 기록을 넣기 위한 **필수 변경**이라 Q-08 선택과 무관하게 들어간다.

## 핵심 요약

- **보안 결함 확인:** 지금 보안 설정은 `/admin/**`만 관리자 전용이고(`SecurityConfig.java:87`) 실제 API가 쓰는 `/api/admin/**`는 "로그인만 하면 허용" 규칙(`:90`)에 걸린다. 그대로 두면 일반 회원도 관리자 API를 부를 수 있다. `/api/admin/**` 관리자 규칙을 추가하고 시험으로 고정한다.
- **API 4개:** 현재 현황 / 기간 지표·추이 / 활성화 / 회원 목록. 화면의 네 영역과 1:1이라 한 영역 실패가 다른 영역에 번지지 않는다. 회원 목록은 검색어가 주소창·서버 접근 기록에 남지 않도록 POST 본문으로 보낸다.
- **접속 기록(새 테이블 1개 + 증분 SQL 1개):** 회원·한국 날짜마다 1행. 로그인·토큰 갱신·로그인 상태의 API 요청 때 그날 처음 한 번만 쓴다(메모리 확인 후 DB에 "있으면 무시" 쓰기). 기록은 별도 작업 스레드에서 해서 실패하거나 느려도 로그인·화면 요청 결과와 속도에 영향이 없다. 기록 실패는 서버 오류 로그에만 남기고 화면에는 따로 표시하지 않는다(실패한 날은 접속자 수가 실제보다 적을 수 있음). 기록 시작 시각 R은 접속 행의 가장 이른 첫 기록 시각으로 계산한다. **기존 테이블 변경·데이터 이전은 없고, 테이블 1개를 증분 SQL 1개 파일로 배포한다(승인됨: DB 구조 변경 범위·Q-12 보관 기간).**
- **관리자 제외:** 관리자 접속도 기록하고, 조회할 때 그 시점 관리자 권한인 회원을 뺀다. 그래야 권한이 바뀌면 과거 집계도 명세대로 다시 계산된다.
- **성능 실측(격리 DB, 회원 50명·저장 165,175건):** 영역별 API 쿼리 1개 기준 95번째 값 0.15~0.25초, 네 영역 동시 조회 95번째 값 0.83초(DB 처리 시간만). 실측 스키마로 같은 동시 조회를 재면 p95 0.83초, 인덱스 후보 1개 추가 시 0.65초였다. 이 값은 **앱·네트워크·화면 그리기를 뺀 DB 쿼리 시간**이며, API·화면 95백분위(앱·네트워크·화면 포함)는 구현 후 격리 환경에서 실측한다(AC-09a, 11.2·11.3절). DB 쿼리 기준으로는 목표(API 1초·화면 3초)보다 여유가 있다. 판정 기준은 2026-12-12 사용자 결정으로 화면 주요 표시 p95 3초이며, API p95 1초는 참고 목표·중대량 조회(90일 기간 등)는 API p95 2초까지 허용한다(11.2절).
- **구현 후 실측(사실):** 앱 포함 API 50회 p95 최악 448ms(90일 기간, 회원 50·저장 138,825건, 서버 CPU 2개 공유·부하 약 7, 격리 PostgreSQL 16, 세 시간대), 표준 QA 환경 화면 첫 표시 30회 최대 2.8초(회원 50·저장 391건, 내부망 측정, 호스트 부하 4.6~7.4). 둘 다 위 판정 기준 안이다(11.2·11.3절).
- **이름 가리기는 서버에서:** 응답에 실명 원문이 들어가지 않는다.
- **제외:** 회원 정보 수정·차단 등 변경 기능, 운영 DB 변경, 배포, 운영 관리자 지정(각각 별도 승인).

# 2부. 구현 상세와 참고 자료

## 0. 검토 쟁점·결정 현황

미해결이 위, 해결이 아래다. Q 번호 Q-07·Q-08은 명세 5.2절 번호를 그대로 쓰고, Q-09부터는 이 설계가 새로 붙인 번호다. "설계 반영"은 설계 문서에 반영했다는 뜻이며 구현·검증 통과가 아니다. 사용자·PM이 이미 정한 Q-01~06·U1~U5는 다시 묻지 않는다.

| ID / 우선순위 | 분류·상태 | 문제·영향과 근거 | 추천·대안 | 담당 / 관련 절 |
|---|---|---|---|---|
| Q-08 / 결정 | 사용자 결정 / **승인됨(2026-12-12, A안)** | 사용자 요청(2026-12-12) 공통화 범위. 기존 화면 교체는 AC-09b(모양·동작 불변) 회귀 위험 | 승인 A안(7.4절): 새 공통 부품·백엔드 유틸을 공용 위치에 만들어 관리자 화면이 먼저 사용. 기존 화면 변경은 2건(SortDropdown 크기 옵션, Notice 등 공용 위치 이동+달력 재수출)만 하고, My Links·RightPanel·달력 검색창·필터 칩·달력 SearchInput·조회 세션·폭 훅·KstCalendar 위임은 후속 | PM→사용자 / 7절 |
| Q-11 / 결정 | 직원 간 결정(2026-12-12, 사용자 질문에서 제외) | 인덱스 추가 여부. 실측상 목표 충족·추가 이득 작음 | 추가하지 않음. 실제 데이터가 늘어 활성화 영역이 0.5초를 넘으면 그때 추가(대안은 6.6절) | PM / 6.6절 |
| Q-12 / 결정 | 사용자 결정(개인정보) / **승인됨(2026-12-12, 1차 무기한)** | 회원별 접속 이력(회원 ID·날짜만, 탈퇴 회원은 조회에서만 제외) 보관 기간·탈퇴 시 삭제 여부. 저장소에 탈퇴 처리 코드 없음 | 승인: 1차 무기한 보관, 탈퇴·물리 삭제 기능을 만들 때 접속 이력 삭제를 함께 정함. 대안(채택 안 함): 탈퇴 시 즉시 삭제 / 일정 기간 후 만료 | PM→사용자 / 1부·4.7절 |
| DB 구조 / 결정 | 사용자 결정 / **승인됨(2026-12-12, 테이블 1개)** | 접속 기록 DB 구조 변경 범위(사용자 결정 기록 2026-12-06 "DB 구조 변경 1건 허용, 기술 설계에서 확정") | 승인: 새 테이블 1개 `member_daily_access(member_id, access_date, first_seen_at)` + 증분 SQL 1개. R = `min(first_seen_at)`, 기록 실패는 서버 오류 로그만, 접속 날짜 상태 4개. v0.3 추천(테이블 3개)은 사용자가 과하다고 판단해 채택하지 않음 | PM→사용자 / 1부·4.1·4.8절 |
| Q-10 / 참고 | 사용자 결정 / **배포 승인 때(이번 승인 아님)** | 마이그레이션 도구 없음(build.gradle·설정 확인), init SQL은 빈 DB에서만 실행됨 | 증분 SQL 수동 적용 + 운영 적용은 배포 승인 때 사용자 조치 | PM→사용자(배포 때) / 4.8·12.4절 |
| A-01 / A-02 | 승인 전 반영 / 설계 반영 | 성능 문구가 실측 범위(DB 쿼리만)보다 강하고, DB 구조 변경 범위(당시 새 테이블 3개+증분 SQL 1개·기존 테이블 변경 없음, v0.4에서 테이블 1개로 승인) 확인 항목 누락 | 반영: 1부에 "DB 쿼리만" 실측과 화면 95백분위 측정 계획, 1부 결정 표에 DB 구조 변경 범위 행 | Developer / 1부·6.6·10·11.2–11.3절 |
| R-01~R-08, D-01~D-16, I-01~I-04 | 검토 반영 / 설계 반영 | R-01~R-08(권장), D-01~D-16(승인 전 4건·권장·구현 확인), I-01~I-04(구현 확인) | 전부 반영: R-01 8.8·4.5 경계 문구, D-01 403 시 메뉴 숨김, D-02 로딩 규칙, D-03 대응표 행, D-04 검수 26항목, I-01 `168 hours`, I-03 시드 R 고정, I-04 기간 머리 출처 | Developer / 각 지적 절 |
| TD-01 / TD-02 / TD-03 / TD-04 / TD-05 / TD-07 | 필수 보완·위험 / 설계 반영(v0.1) | `/api/admin/**` 미보호, 403이 500이 될 위험, 공통 fetchClient 401 처리, GTM 자동 수집 미확인, Java 17 글자 판정 한계 | v0.1에서 이미 반영(3·8.4·5.5·8.6·6.5절). v0.2에서 추가 대응 없음, 시험으로 고정 | Developer / 각 절 |
| Q-07 / Q-09 / Q-13 / Q-14 | 설계 반영(v0.1) | 수집 방식·POST API·SVG 차트·R 저장 | v0.1 반영 유지 | Developer / 4·5.5·8.7절 |
| M-01~M-03, D2-01, D-03·D-13 | 검토 2회차 / 설계 반영(v0.3) | 0건 실명 안내 조건 반대(M-01), 실패 날짜가 정상 0으로 보임(M-02, v0.4에서 실패 날짜 표 삭제로 대상 없음), 1부 사용자 결정 목록 누락·불일치(M-03), "기록 시작" 점선 위치 반대(D2-01), 응답표와 실제 불일치(D-03 9절 행, D-13 인계서 기준 문장) | 반영: 8.6·11.1·11.3(M-01), 6.2·6.3·11.2(M-02), 1부·0절·4.7(M-03), 8.7·11.3(D2-01), 9절(D-03·D-13) | Developer / 각 절 |
| 승인 조건(테이블 1개) | 사용자 승인 2026-12-12 / 설계 반영(v0.4) | 접속 기록 테이블 3개 → 1개, R 계산 방식, "집계 불완전" 상태·실패 날짜 표 삭제 | 반영: 1부·0절·4.1·4.3~4.5·4.8·5.1·5.2·5.7·6.2·6.3·6.6·8.7·8.8·10·11·12절. M-02·R-03·I-02(실패 날짜 관련)는 대상이 없어짐 | Developer / 각 절 |
| 후속 후보(2회차) | 반영 / 일부 남김 | 기획 F-01~F-05, 디자인 F-01~F-06 | 반영: 11.3 화면 95백분위 항목·6.6 문구(F-01), 중복 문단·깨진 표 정리(F-02·디자인 F-01~F-03), 1부 "기존 화면 변경 2건뿐"(F-03·디자인 F-04), 4.5 상태 갱신(F-04), 6.3 `168 hours` 표기(F-05), 로딩 중 이전·다음 `aria-disabled`(디자인 F-05). 남김: 기획 F-06(후속 교체 목록 등록)은 PM 기록 사항 | Developer·PM / 각 절 |
| TD-01 / P1 | 필수 보완 / 설계 반영 | `/api/admin/**` 미보호(SecurityConfig.java:87,90) | URL 규칙 추가 + 컨트롤러 메서드 보안 이중화 + 403 응답 고정 | Developer / 3절 |
| TD-02 / P1 | 필수 보완 / 설계 반영 | 메서드 보안 거부가 전역 예외 처리기(`GlobalExceptionHandler.java:31`, Exception→500)에 잡혀 500이 될 수 있음 | 관리자 컨트롤러 전용 예외 처리로 403 A005 유지 | Developer / 3.2절 |
| TD-03 / P1 | 필수 보완 / 설계 반영 | 공통 `fetchClient`는 재시도 응답도 401이면 로그아웃·로그인 이동을 하지 않음(`fetchClient.ts:94–104`) | 달력과 같은 관리자 전용 최종 401 처리(공통 코드 무변경) | Developer / 8.4절 |
| TD-04 / P2 | 권고 / 설계 반영 | 운영 nginx `/api/` 접근 기록이 켜져 있어 GET 검색어가 서버 기록에 남음 | 회원 목록은 POST 본문, 관리자 SQL 디버그 로그 끔 | Developer / 5.5절 |
| TD-05 / P2 | 권고 / 확인 필요 | 사이트 전체 GTM의 자동 수집 설정은 저장소에서 확인 불가 | 검색값을 주소·dataLayer에 넣지 않는 설계 + 구현 시험에서 `window.dataLayer`에 검색값 없음 확인 | Developer / 8.6·11.3절 |
| TD-06 / P2 | 확인 / **설계 반영(인계서 v1.1 대조)** | 이메일 전체 주소 툴팁·375 카드 목록 위 안내가 v15에 없던 요소 | 인계서 v1.1 3.7.1(`EmailTip`, 말줄임된 칸에만 — PM 채택)·3.8.1(`CardListLegend` "표시 안내" — PM 채택) 사양으로 설계. 구현 후 디자인 검수 13·25번으로 확인 | Developer·Designer / 8.9·9절 |
| TD-07 / P3 | 위험 / 설계 반영 | Java 17의 사용자 글자(이모지 결합) 판정 한계 가능성 | 정규식 `\X` 사용 + 결합 문자·이모지 시험, 실패 시 보정 | Developer / 6.5절 |
| Q-07 / 설계 | 명세 미결 → **설계 반영(v0.4 승인에 포함)** | 수집 신뢰성·부하·관리자 기록 방식·필터 판정 | 4절 전체(비동기 1회 기록, 기록 실패는 서버 오류 로그만, 관리자도 기록 후 조회 때 제외) | Developer / 4절 |
| Q-09 / 설계 | **설계 반영(v0.4 승인에 포함)** | 회원 목록 요청 방식 | POST `/api/admin/members/search` | Developer / 5.5절 |
| Q-13 / 설계 | **설계 반영(v0.4 승인에 포함)** | 차트 구현 | 라이브러리 추가 없이 SVG 직접(인계서 3.5절) | Developer / 8.7절 |
| Q-14 / 설계 | **설계 반영(v0.4 변경, 사용자 승인 따름)** | 기록 시작 R 저장 방식 | 따로 저장하지 않고 `member_daily_access`의 `min(first_seen_at)`으로 계산(행이 없으면 R 없음) | Developer / 4.5절 |

해결 기록: v0.1은 없음(첫 초안). v0.2에서 검토 1회차 반영 항목 전체를 반영했고, Q-11은 사용자 질문에서 빼 직원 간 결정으로 확정했다. v0.3에서 검토 2회차 필수 결함(M-01~M-03, D2-01)과 응답표 불일치(D-03·D-13)를 반영했다. v0.4에서 사용자 승인(2026-12-12)을 반영했다: Q-08 A안·Q-12 1차 무기한·DB 구조 테이블 1개 **모두 승인됨**, 남은 사용자 결정 없음. Q-10(운영 반영)은 배포 승인 때 다루는 참고 항목이다.

## 1. 목적·범위

관리자(ROLE_ADMIN)가 `/admin`에서 가입·접속·저장 현황과 회원 목록을 조회한다. 조회 전용이다. 새로 만드는 것은 관리자 API 4개, 접속 기록 저장(새 테이블 1개 + 증분 SQL 1개), 관리자 화면 1개, 사이드바 메뉴 1개다. 회원 변경 기능·회원 상세·저장 내용 열람·CSV·GA4 연동·운영 DB 변경·배포·운영 관리자 지정은 제외한다(명세 1절).

## 2. 현재 코드·DB·배포 확인 (기준 커밋 8e1129d, 정적 확인)

### 2.1 백엔드

| 항목 | 확인한 사실 (파일:행) | 설계 영향 |
|---|---|---|
| 스택 | Spring Boot 3.3.1, Java 17, MyBatis 3.0.3 + JPA, Spring Security, `@EnableScheduling` | 기존 방식(MyBatis 매퍼 XML) 사용 |
| URL 권한 규칙 | `SecurityConfig.java:87` `/admin/**` → hasRole ADMIN, `:90` 그 외 authenticated | **`/api/admin/**`는 일반 회원도 통과** → TD-01 |
| 메서드 보안 | `SecurityConfig.java:34` `@EnableMethodSecurity` 켜짐 | `@PreAuthorize` 사용 가능 |
| 토큰 권한 | `JwtAuthenticationFilter.java:48` 토큰의 role 값을 그대로 권한으로 씀(DB 재조회 없음) | Q-05: 권한 변경은 토큰 갱신 후 반영 |
| 갱신 때 role | `AuthServiceImpl.java:249,260` 갱신 시 DB에서 현재 role 조회 | 갱신 후 새 권한 반영 |
| 401/403 응답 | `JwtAuthenticationEntryPoint`(401 A001~A004), `JwtAccessDeniedHandler`(403 A005), `ApiResponse{success,data,error}` | 그대로 재사용 |
| 전역 예외 | `GlobalExceptionHandler.java:31` Exception → 500 C006 | 메서드 보안 거부가 500이 될 수 있음 → TD-02 |
| 로그인 성공 | `OAuth2SuccessHandler.java:102` 웹 로그인 refresh 발급, `:93` 확장 프로그램은 코드 발급 후 `ExtensionAuthController.java:27–32` 교환에서 토큰 발급 | 접속 기록 지점 |
| 토큰 갱신 | `AuthController.java:46,62` `/api/auth/refresh`, `ExtensionAuthController.java:36–40` `/api/auth/extension/refresh` (둘 다 permitAll) | 갱신 성공 뒤 기록. 인증 서비스 트랜잭션 밖에서 기록 |
| 인증 서비스 트랜잭션 | `AuthServiceImpl.java:32` 클래스 전체 `@Transactional` | 기록을 이 안에 넣으면 기록 실패가 로그인 롤백을 부를 수 있음 → 밖에서 기록 |
| 검색어 처리 | `TitleQueryNormalizer.java:14–26` trim·빈 값 null·`\ % _` 이스케이프, `BookmarkRequests.java:98–100`에서 사용 | 관리자 검색도 같은 규칙. 공통 이름으로 승격(7.3절) |
| KST 계산 | `dashboard/support/KstCalendar.java:22`(ZONE), `:93`(startOf), `:98–108`(반열린 구간) | 같은 방식. 공통 유틸 신설(7.3절) |
| 시계 | `JpaConfig.clock()` = `Clock.systemUTC()` 빈 | 시험에서 시각 고정 가능 |
| 시간 예약 작업 | `RefreshTokenCleanupScheduler` 매일 03시 KST만 | 접속 기록에 예약 작업 추가 안 함 |
| 회원 탈퇴 | 매퍼 조회는 `deleted_at IS NULL`만 다룸. 탈퇴 처리 코드는 저장소에 없음 | 집계는 조회 시점 `deleted_at` 기준 |
| 차단 | `member.status` blocked 값만 있고 로그인 차단 로직 없음(brief 2절과 같음) | 상태 표시만 |

### 2.2 DB (`src/main/resources/db/init_postgres.sql`, 기준 커밋 시점)

- `member`: `member_id bigint IDENTITY`, `email varchar(255) UNIQUE`(null 허용), `member_name varchar(20)`, `nick_name varchar(50)`, `status`(active/blocked), `role varchar(20) DEFAULT 'ROLE_USER'`, `created_at timestamptz`, `deleted_at`. 인덱스 status·created_at·deleted_at.
- `member_folder`: `owner_member_id`, `parent_folder_id`, `folder_type`(CUSTOM/UNORGANIZED), `deleted_at`. 인덱스 owner·parent 등.
- `member_saved_link`: `member_folder_id`, `created_by_member_id`(**단독 인덱스 없음**), `created_at timestamptz`(인덱스 있음), `deleted_at`. 활성 `(member_folder_id, link_id)` 유일.
- `member_saved_link_tag`: 저장 건당 여러 행 → 태그 조인 시 건수 부풀림(6.4절 실측).
- 접속 이력으로 쓸 수 있는 자료 없음: refresh_token은 재로그인·로그아웃 때 삭제되고 매일 정리된다(명세 6절과 같음).

### 2.3 배포·운영 반영 경로

- 마이그레이션 도구 없음: `build.gradle`에 Flyway·Liquibase 없음, `spring.jpa.hibernate.ddl-auto=none`.
- DB 컨테이너는 `init_postgres.sql`을 `docker-entrypoint-initdb.d`로 연결한다(`deploy/dev/docker-compose-dev.yml:16`, `deploy/prod/db/docker-compose-prod-db.yml:19`). 이 스크립트는 **빈 DB 최초 기동 때만** 실행되므로 이미 운영 중인 DB에는 반영되지 않는다. 운영용 사본 `deploy/prod/db/init_postgres.sql`은 현재 저장소 원본과 내용이 같다(diff 없음).
- 선례: `member_folder_pinned_incremental.sql`(증분 SQL, 롤백 안내 포함).
- 배포 트리거: `.github/workflows/deploy-prod.yml`가 main·dev 브랜치 push 때 실행. 기능 브랜치 push는 배포를 일으키지 않으며, dev 머지가 곧 운영 배포다(머지·배포는 별도 승인).
- 운영 DB 이미지 postgres:16 (dev·local·prod compose 동일). 격리 측정도 postgres:16.15로 했다.

### 2.4 프런트

| 항목 | 확인한 사실 (파일:행) | 설계 영향 |
|---|---|---|
| 스택 | Next 16.1.6, React 19.2.3, React Query 5, zustand, Tailwind v4, radix-ui, lucide-react, Jest+Testing Library. 차트·날짜 라이브러리 없음 | 의존성 추가 없음 |
| 배포 형태 | 운영은 정적 내보내기(`build:static`, `next.config.ts:8`)를 nginx가 제공 | `/admin`은 정적 경로 하나 |
| 인증 가드 | `AuthProvider.tsx` 초기화 중·미인증이면 로딩 표시, 미인증 → `/login` | 그대로 재사용. role 확인은 관리자 화면에서 |
| 회원 정보 | `authStore.ts` 초기화 때 `/api/auth/member`로 role 포함 회원 정보 저장. 토큰 갱신 때는 accessToken만 교체 | 화면 role이 낡을 수 있음 → 서버 403을 최종 판단 |
| 공통 요청 | `fetchClient.ts:94` 401이면 갱신 후 1회 재시도, `:104` 재시도 응답은 그대로 해석(재시도도 401이면 로그아웃 안 함) | TD-03 |
| 기본 재시도 | `QueryProvider.tsx:14` 실패 시 1회 재시도(401·403 포함) | 관리자 조회는 상태별 재시도 규칙 따로 |
| 레이아웃 | `AppLayout.tsx:51` `/dashboard`만 헤더 제목 지정, 그 외 기본 "My Links"(`Header.tsx:15`) | `/admin` → `Header title="Admin" appearance="dashboard"` |
| 메뉴 | `Sidebar.tsx:28–36` 고정 배열 | 관리자일 때만 구분선 + Admin 추가 |
| 분석 전송 | `analytics.ts` `trackEvent`(GTM dataLayer). My Links 검색은 `page.tsx:374–381`에서 검색 범위·길이·결과 수 전송 | 관리자 화면은 `trackEvent`를 부르지 않음 |

## 3. 권한 설계

### 3.1 서버 규칙 (TD-01)

`SecurityConfig.authorizeHttpRequests`에 `anyRequest()`보다 앞에 다음을 넣는다.

```java
.requestMatchers("/api/admin/**").hasRole("ADMIN")   // 관리자 API
.requestMatchers("/admin/**").hasRole("ADMIN")       // 기존 규칙 유지
```

- 판정 순서(스프링 기본 동작): 토큰 없음·만료·위조 → 익명 → 진입점 401(A001/A002/A003). 유효 토큰 + ROLE_USER → 403 A005. 유효 토큰 + ROLE_ADMIN → 통과.
- 관리자 컨트롤러 클래스에 `@PreAuthorize("hasRole('ADMIN')")`를 함께 붙인다(규칙이 실수로 빠져도 서버가 거부). 회귀 시험으로 URL 규칙 자체도 고정한다(11.2절).
- 화면 메뉴 숨김은 보안 수단이 아니다. 모든 관리자 데이터는 이 서버 규칙으로만 보호한다.

### 3.2 403 응답 고정 (TD-02)

메서드 보안 거부(`AccessDeniedException`)가 컨트롤러 안에서 발생하면 전역 예외 처리기의 `Exception` 처리에 잡혀 500이 될 수 있다. 관리자 컨트롤러에만 적용되는 예외 처리(`@RestControllerAdvice(assignableTypes = AdminController.class)` + 우선순위 높게)를 두어 403 `A005`(기존 `AuthErrorCode.AUTH_ACCESS_DENIED`)로 응답한다. 전역 처리기는 바꾸지 않는다.

### 3.3 권한 반영 시점 (Q-05 확정 유지)

- 토큰의 role은 발급 시점 값이다. 권한을 올리거나 내리면 **다음 토큰 갱신 또는 재로그인** 때 반영된다(`AuthServiceImpl.java:249`). 즉시 회수는 보장하지 않는다.
- 화면 `member.role`은 앱 초기화(새로고침·재진입) 때만 갱신된다. 화면 role이 ROLE_ADMIN이어도 서버가 403이면 권한 없음 화면으로 바꾼다(8.4절). 반대로 화면 role이 일반 회원이면 관리자 API를 부르지 않는다(AC-01b).
- 운영 관리자 지정 때 대상 계정의 재로그인 확인을 배포 승인 작업에 포함한다(12.4절).

### 3.4 401/403 표 (관리자 API 4개 공통)

| 요청 상태 | HTTP / code | 데이터 |
|---|---|---|
| Authorization 없음 | 401 A001 | 없음 |
| 만료 토큰 | 401 A002 | 없음 |
| 위조·형식 오류 토큰, role 클레임 없음 | 401 A003 | 없음 |
| 유효 토큰 ROLE_USER | 403 A005 | 없음 |
| 유효 토큰 ROLE_ADMIN | 200 | 있음 |

## 4. 접속 기록 설계 (Q-01 확정 기준, Q-07)

### 4.1 테이블 설계 (구현 반영: 증분 SQL 1개 + init 스크립트 2곳, 4.8절)

```sql
-- 회원별·KST 날짜별 접속 1행
CREATE TABLE IF NOT EXISTS "member_daily_access" (
  "member_id"     bigint      NOT NULL,
  "access_date"   date        NOT NULL,               -- KST 날짜(앱이 계산해 넣음)
  "first_seen_at" timestamptz NOT NULL,               -- 그날 첫 기록 시각(앱 Clock 값). 전체 최솟값 = 기록 시작 R
  CONSTRAINT pk_member_daily_access PRIMARY KEY ("member_id", "access_date"),
  CONSTRAINT fk_member_daily_access_member_id
    FOREIGN KEY ("member_id") REFERENCES "member"("member_id") ON DELETE CASCADE
);
```

- 기본키 `(member_id, access_date)`가 같은 회원·같은 날 중복을 DB 수준에서 막는다. 동시 요청은 `INSERT … ON CONFLICT DO NOTHING`으로 처리한다(오류 없이 1행).
- 기본키가 회원별 최신 날짜(`max(access_date)`)와 "최근 7일 접속" 존재 확인을 맡는다. 날짜 범위 집계용 별도 인덱스는 두지 않는다(회원 50명 × 18일 455행에서 0.4ms, 6.6절).
- 회원 탈퇴는 소프트 삭제라 행이 남고, 조회에서 `member.deleted_at IS NULL`로 뺀다. 물리 삭제 때만 같이 지워진다(refresh_token과 같은 방식).
- 개인 식별 정보는 회원 ID와 날짜·첫 기록 시각뿐이다. IP·기기·경로는 저장하지 않는다.
- 새 테이블은 이것 하나다(사용자 승인 2026-12-12). 기록 시작 시각 R을 따로 저장하는 표와 기록 실패 날짜 표는 두지 않는다(4.4·4.5절).
- `first_seen_at`은 앱이 `access_date`를 계산할 때 쓴 같은 Clock 시각을 넣는다(DB `now()` 기본값을 쓰지 않음). 그래서 `min(first_seen_at)`의 KST 날짜가 가장 이른 `access_date`와 항상 같고, 시험에서 시각을 고정할 수 있다.

### 4.2 기록 시점 (Q-01: 로그인·갱신·로그인 상태의 API 요청)

| 사건 | 기록 위치 | 조건 |
|---|---|---|
| 웹 로그인 성공 | `OAuth2SuccessHandler`에서 `issueRefreshToken` 반환 뒤 | 토큰 발급이 끝난 뒤(트랜잭션 커밋 후) |
| 확장 프로그램 로그인 | `ExtensionAuthController.exchange`에서 토큰 발급 반환 뒤 | 같음 |
| 토큰 갱신 성공 | `AuthController.refresh`, `ExtensionAuthController.refresh`에서 `authService.refresh` 반환 뒤 | 갱신 실패(401)는 기록 안 함 |
| 인증 API 요청 | 새 `AccessRecordInterceptor.preHandle`(`/api/**`, 컨트롤러 메서드만) | 보안 필터 체인을 통과해 인증 주체(JwtMemberPrincipal)가 있을 때. `/api/auth/logout`, `/api/auth/extension/logout` 제외 |

- 인터셉터는 스프링 보안 필터(권한 검사) 뒤에 실행되므로 401·403 요청은 도달하지 않는다. 정적 파일·공개 페이지·OAuth 리다이렉트는 컨트롤러 메서드가 아니거나 인증 주체가 없어 기록되지 않는다. 서버 내부 예약 작업은 요청이 아니므로 기록되지 않는다.
- 권한 검사를 통과한 뒤 업무 오류(404·400·500)가 나도 접속으로 센다(명세 "권한 검사 통과" 기준). 기존 화면의 자동 조회·백그라운드 갱신도 포함된다(명세 Q-01 결정 배경과 같음).
- 관리자 API 요청도 기록한다(4.6절).

### 4.3 쓰기 부하 줄이기

1. **메모리 확인(인스턴스별):** `ConcurrentHashMap<memberId, LocalDate>`에 "그날 기록 완료"를 둔다. 같은 회원·같은 날 두 번째 요청부터는 DB에 가지 않는다. 결과적으로 DB 쓰기는 회원당 하루 1회(서버 재시작 후 첫 요청 때 1회 추가)다. 회원 50명이면 하루 약 50회다.
2. **DB 쓰기:** `INSERT INTO member_daily_access(member_id, access_date, first_seen_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING`(이미 있으면 그날 첫 시각을 바꾸지 않음). 여러 서버가 떠도 기본키로 중복이 없다.
3. **비동기 처리(추천):** 쓰기는 전용 작업 스레드 1개 + 대기열 1,000개(`ThreadPoolTaskExecutor`)에 맡긴다. 요청 스레드는 메모리 확인과 대기열 넣기만 한다. 대기열이 차면 버리고 서버 오류 로그를 남긴다(4.4절). 메모리 표시는 "기록 중"으로 먼저 걸고, 쓰기 실패 시 지워 다음 요청이 다시 시도하게 한다.
   - 대안(동기 기록): 구현은 단순하지만 DB가 느릴 때 로그인·조회가 연결 대기만큼 느려질 수 있다. 추천하지 않는다.
4. 집계 캐시·배치는 두지 않는다(명세 Q-07 추천, 실측상 불필요).

### 4.4 실패 격리와 기록 실패 처리 (오류 로그만)

- 기록 경로 전체를 예외 차단으로 감싼다(`AccessRecorder.record()`는 어떤 경우에도 예외를 밖으로 던지지 않는다). 로그인·갱신·API 응답은 기록 성공 여부와 무관하다(AC-09b, 11.2절 시험).
- 기록이 인증 서비스 트랜잭션 밖에서 실행되므로 기록 실패가 로그인 롤백을 일으키지 않는다. 쓰기는 자체 짧은 트랜잭션(문장 시간 제한 2초)으로 한다.
- 쓰기 실패·대기열 넘침이 나면 **서버 오류 로그(ERROR) 한 줄**만 남긴다: KST 날짜·실패 종류(쓰기 예외/대기열 넘침)·예외 클래스 이름. 회원 ID·이메일·검색어·요청 경로·예외 메시지 원문(SQL 값이 섞일 수 있음)은 남기지 않는다. DB에 실패를 따로 저장하지 않는다(사용자 승인 2026-12-12).
- 메모리 "기록 중" 표시는 쓰기 실패 때 지워, 같은 회원의 다음 요청이 다시 기록을 시도한다. 그날 안에 다시 성공하면 접속은 정상으로 남는다.
- 알려진 한계(문서에 명시, 화면은 "정확한 이벤트 통계"라고 주장하지 않음):
  - 기록에 실패하고 그날 다시 요청하지 않은 회원은 그날 접속자에서 빠진다. 화면은 이 날을 따로 표시하지 않는다(접속 날짜 상태 4개, 6.2절). 실패 여부는 서버 오류 로그로만 확인한다.
  - 서버 중단 시간에는 서비스 자체를 쓸 수 없으므로 잃는 접속이 없다.
  - 비동기 대기열에 남은 작업은 서버 강제 종료 때 잃을 수 있다(정상 종료 때는 대기열을 비우고 종료하도록 설정).

### 4.5 기록 시작 R·완전 수집 B (Q-14)

- R = `SELECT min(first_seen_at) FROM member_daily_access`(사용자 승인 2026-12-12). 관리자·탈퇴 회원 행도 포함한 **표 전체의 최솟값**이다(역할·탈퇴 여부로 거르지 않으므로 권한 변경·탈퇴 처리로 R이 바뀌지 않음). 따로 저장하는 표·앱 시작 작업은 없다.
  - 행이 하나도 없으면 R 없음 → 관리자 API는 `collectionStartedAt: null`을 주고 화면은 모든 날짜를 "미수집", 접속자 카드는 `—`로 표시한다(명세에 없는 경계. 검토 1회차에서 기획 판단 완료 — 명세 개정 불필요, 8.8절 규칙).
  - R은 배포 시각이 아니라 **배포 후 첫 접속 기록 시각**이다. 배포 후 첫 인증 요청까지의 시간은 "미수집"으로 보이지만, 그 사이에는 기록할 접속이 없으므로 잃는 값은 없다.
  - 접속 행과 R이 같은 표에서 나오므로 "접속 행은 있는데 R이 없는" 모순 상태가 생기지 않는다.
  - 알려진 한계: 가장 이른 행의 회원이 물리 삭제되면(`ON DELETE CASCADE`) R이 뒤로 옮겨진다. 지금 저장소에는 물리 삭제 기능이 없고, 만들 때 접속 이력 처리와 함께 정한다(Q-12).
  - 조회 비용: 기본키가 `(member_id, access_date)`라 `min(first_seen_at)`은 표 전체를 읽는다. 연 약 1.8만 행 규모에서는 작다(6.6절). 각 API 요청마다 한 번 계산하고 캐시하지 않는다.
- B = R이 KST 자정이면 R, 아니면 R 다음날 KST 00:00. R이 속한 날짜는 "부분 수집"이다.

### 4.6 관리자 제외 (Q-01 하위 결정, Q-07)

- 관리자도 똑같이 기록하고, 조회 때 **조회 시점** `member.role = 'ROLE_ADMIN'`인 회원을 접속자 집계(고정 카드 3개·일별 접속자)와 "최근 7일 접속" 필터에서만 뺀다.
- 기록 단계에서 관리자를 빼면 권한을 내린 뒤에도 과거 접속이 살아나지 않아 명세의 "조회 시점 기준"을 만족하지 못한다. 그래서 기록은 모두 한다.
- 가입자·저장 수·활성화·회원 목록(필터 없는 목록과 다른 필터)에는 관리자를 포함한다.

### 4.7 보관 기간 (Q-12)

1차는 무기한 보관한다(승인됨). 회원 50명이 매일 접속해도 연 약 1.8만 행(행당 약 40바이트 + 인덱스)이다. 10만 행을 넘거나 회원 규모가 크게 늘면 집계 표·보관 기간을 다시 검토한다. 추천안대로면 삭제 작업은 이번에 만들지 않는다.

탈퇴 회원 이력도 남는다(회원 ID·날짜만, 조회에서만 제외). 저장소에 탈퇴 처리 코드가 없어 탈퇴·물리 삭제 기능을 만들 때 접속 이력 삭제를 함께 정한다. **보관 기간은 1차 무기한으로 승인됐다(Q-12, 2026-12-12).** 이번 구현에는 삭제·정리 작업을 넣지 않는다.

### 4.8 운영 반영과 롤백 (Q-10)

- 구현에서 저장소에 추가한 것:
  - `src/main/resources/db/admin_access_log_incremental.sql`(4.1절 DDL, `IF NOT EXISTS`로 여러 번 실행해도 안전) + 롤백 안내 주석
  - `init_postgres.sql`과 `deploy/prod/db/init_postgres.sql` 끝에 같은 DDL(새로 만드는 DB용)
- 운영 순서(배포 승인 때 사용자 조치): ① 운영 DB 백업 ② 증분 SQL 적용 ③ 테이블 1개(`member_daily_access`) 존재 확인 ④ 앱 배포 ⑤ 로그인 후 `member_daily_access`에 행이 생겼는지 확인(첫 행의 `first_seen_at`이 R) ⑥ 관리자 계정 지정(12.4절).
- 순서를 어겨 앱이 먼저 뜨면: 기록 실패는 서버 오류 로그에만 남고 로그인·기존 화면은 영향이 없다(4.4절). 관리자 API는 테이블이 없어 500 → 화면 영역 오류. DDL 적용 후 정상화된다.
- 롤백: 앱만 이전 버전으로 되돌린다. 새 테이블 1개는 이전 버전이 쓰지 않으므로 남겨 둔다(접속 이력 보존, 폴더 고정 기능 선례와 같음). 테이블 삭제(`DROP TABLE member_daily_access`)는 이력 손실이므로 사용자 확인 후에만 한다.
- 기존 테이블 변경·데이터 이전은 없다.

## 5. API 계약

패키지 `com.web.SearchWeb.admin`. `AdminController` 기본 경로 `/api/admin`. 응답은 기존 `ApiResponse{success,data,error}`. 모든 응답에 `Cache-Control: no-store`. 모든 시각은 오프셋 포함 ISO(KST `+09:00`), 날짜는 `YYYY-MM-DD`(KST). 각 응답은 자기 기준 시각 `asOf`(= 서버 Clock의 T)로 계산한다.

### 5.1 현재 현황 — `GET /api/admin/overview` (영역 ①)

```json
{
  "asOf": "2027-01-08T14:32:05+09:00",
  "today": "2027-01-08",
  "collectionStartedAt": "2026-12-22T15:40:00+09:00",
  "totalMembers": 48,
  "keptLinks": 1535,
  "activeMembers": {
    "today": { "from": "2027-01-08", "to": "2027-01-08", "count": 11 },
    "last7Days": { "from": "2027-01-02", "to": "2027-01-08", "count": 20 },
    "last30Days": { "from": "2026-12-10", "to": "2027-01-08", "count": 31 }
  }
}
```

- `collectionStartedAt` = R(`min(first_seen_at)`, 4.5절). 접속자 count는 R 이후 관측 인원이다. 구간이 R 이전에 걸쳐도 숫자만 주고, ⓘ 문구(“접속 기록은 {R}부터 집계”)는 화면이 `collectionStartedAt`으로 만든다. `collectionStartedAt`이 null이면 count도 null.

### 5.2 기간 지표·추이 — `GET /api/admin/period?days=7|30|90` (영역 ②)

```json
{
  "asOf": "2027-01-08T14:32:05+09:00",
  "days": 30, "from": "2026-12-10", "to": "2027-01-08",
  "collectionStartedAt": "2026-12-22T15:40:00+09:00",
  "fullCollectionFrom": "2026-12-23",
  "newMembers": 14,
  "saves": 361,
  "noData": false,
  "daily": [
    { "date": "2026-12-21", "newMembers": 0, "saves": 12, "access": { "state": "NOT_COLLECTED", "count": null } },
    { "date": "2026-12-22", "newMembers": 1, "saves": 9,  "access": { "state": "PARTIAL", "count": 4 } },
    { "date": "2027-01-01", "newMembers": 0, "saves": 0,  "access": { "state": "ZERO", "count": 0 } },
    { "date": "2027-01-04", "newMembers": 2, "saves": 15, "access": { "state": "NORMAL", "count": 6 } },
    { "date": "2027-01-08", "newMembers": 1, "saves": 7,  "access": { "state": "NORMAL", "count": 11 } }
  ]
}
```

- `daily`는 `from`~`to` 모든 날짜를 오름차순으로 정확히 N개 포함한다(예시는 일부). 서버가 빈 날짜를 0으로 채운다(접속은 상태 규칙대로).
- `access.state`: `NORMAL` / `ZERO` / `PARTIAL` / `NOT_COLLECTED` 4개(6.2절, 사용자 승인 2026-12-12). `noData` = `newMembers == 0 && saves == 0`(접속자 값은 판단에 쓰지 않음, 명세 4.3절).
- `days`가 7·30·90 외이면 400.

### 5.3 활성화 — `GET /api/admin/activation?days=7|30|90` (영역 ③)

```json
{
  "asOf": "2027-01-08T14:32:05+09:00",
  "days": 30, "from": "2026-12-10", "to": "2027-01-08",
  "cohortSize": 14,
  "firstSave": { "numerator": 10, "denominator": 14, "ratePercent": 71.4, "emptyReason": null },
  "sevenDaySave": { "numerator": 6, "denominator": 11, "ratePercent": 54.5, "waiting": 3, "emptyReason": null }
}
```

- `ratePercent`: 분자/분모×100, 소수 첫째 자리 반올림(둘째 자리 5 이상 올림, `BigDecimal` HALF_UP). 분모 0이면 null.
- `emptyReason`: 분모 0일 때만. `NO_SIGNUPS`(C=0, 두 비율 모두) / `WAITING`(C>0, C7=0, 7일 비율만). 화면 문구는 명세 4.1절("기간 내 가입자 없음" / "관찰 대기 N명").
- 기간 지표와 같은 `days`를 받지만 별도 API라 한쪽 실패가 다른 쪽에 번지지 않는다.

### 5.4 회원 목록 — `POST /api/admin/members/search` (영역 ④, Q-09)

요청 본문:

```json
{
  "query": "kim",
  "scope": "ALL",
  "filters": { "blocked": false, "recentAccess": true, "recentSignup": false },
  "sort": "LAST_ACTIVITY_DESC",
  "page": 2
}
```

- `query`: 생략·null·공백만 → 검색 없음. 앞뒤 공백 제거 후 255자 초과면 400. 서버에서 LIKE 이스케이프(`\ % _`), `*`는 원래 일반 문자.
- `scope`: `ALL`(이메일 OR 닉네임) / `EMAIL` / `NICKNAME`. 실명은 범위에 없다.
- `filters`: 세 값 모두 생략 가능(기본 false). 켜진 필터와 검색은 모두 만족(AND).
- `sort`(8개): `JOINED_DESC`(기본)·`JOINED_ASC`·`LAST_ACTIVITY_DESC`·`LAST_ACTIVITY_ASC`·`KEPT_LINKS_DESC`·`KEPT_LINKS_ASC`·`FOLDERS_DESC`·`FOLDERS_ASC`. 동률은 회원 ID 내림차순, 마지막 활동 없음은 양방향 모두 마지막.
- `page`: 1 이상 정수(생략 1). 페이지 크기 20 고정(요청으로 못 바꿈).

응답:

```json
{
  "asOf": "2027-01-08T14:32:05+09:00",
  "today": "2027-01-08",
  "page": 2, "pageSize": 20, "totalCount": 48, "totalPages": 3, "pageAdjusted": false,
  "items": [
    {
      "no": 21,
      "memberId": 31,
      "email": "very.long.address.for.layout.check+relink-admin@mail.example.org",
      "maskedName": "홍*동",
      "nickname": "nick_31",
      "joinedDate": "2026-11-02",
      "lastActivity": { "date": "2027-01-07", "source": "ACCESS" },
      "keptLinks": 1203,
      "folders": 11,
      "status": "ACTIVE"
    }
  ]
}
```

- `no` = (page−1)×20 + 행 순서(1부터). 서버가 계산한다.
- `maskedName`: 서버 마스킹 결과(6.5절). 비었으면 null(화면 `—`). **응답에 실명 원문 필드는 없다.**
- `email`·`nickname`: 원문(마스킹 없음), 없으면 null.
- `lastActivity`: `{date, source: ACCESS|SAVE}` 또는 null(활동 기록 없음).
- `status`: `ACTIVE` / `BLOCKED`.
- 초과 페이지 보정: `totalCount > 0`이고 `page > totalPages`이면 마지막 페이지를 돌려주고 `page`를 그 값으로, `pageAdjusted: true`. 0건이면 `page: 1, totalPages: 0, items: []`.
- 링크 제목·URL·메모·폴더명·인증정보는 응답에 없다.

### 5.5 왜 POST인가 (Q-09, TD-04)

- 운영 nginx 설정의 `/api/` 위치에는 접근 기록 끄기가 없다(`deploy/prod/web/nginx-prod.conf:50–56`, 끄기는 `:42` 헬스체크에만). nginx 기본 설정은 접근 기록이 켜져 있으므로(운영 서버의 상위 설정은 저장소 밖이라 미확인) GET 주소의 검색어가 서버 접근 기록에 남을 수 있다. 명세 4.2·4.3절의 "검색어·범위·필터를 일반 로그로 보내지 않음"을 지키려고 본문으로 보낸다.
- 읽기 전용 요청이며 서버 상태를 바꾸지 않는다. CSRF는 기존 설정상 꺼져 있고(Stateless JWT), 쿠키가 아닌 Authorization 헤더로 인증하므로 POST 추가로 생기는 위험은 없다.
- 서버 로그: 관리자 매퍼 로거(`com.web.SearchWeb.admin.dao`)를 모든 프로필에서 INFO로 고정한다. dev·local 프로필은 `com.web.SearchWeb=DEBUG`라 MyBatis 매개변수(검색어)가 찍히기 때문이다(`application-dev.properties:21`). 요청 본문을 남기는 로그는 추가하지 않는다. 400 응답 메시지에도 입력값을 넣지 않는다.

### 5.6 오류 코드

| HTTP / code | 상황 |
|---|---|
| 401 A001~A003 | 3.4절 |
| 403 A005 | ROLE_ADMIN 아님 |
| 400 ADM001 `INVALID_ADMIN_PERIOD` | `days`가 7·30·90 아님·숫자 아님 |
| 400 ADM002 `INVALID_ADMIN_MEMBER_QUERY` | 본문 형식 오류, scope·sort 값 오류, page < 1·숫자 아님, query 255자 초과 |
| 500 C006 | 그 외(기존 전역 처리). 예: 테이블 없음 |

- 400은 관리자 컨트롤러 전용 예외 처리에서 응답한다(전역 처리기 무변경, 달력 D003 선례).
- 화면은 400·401·403을 자동 재시도하지 않는다(8.4절).

### 5.7 서버 구성

- `AdminController` → `AdminDashboardService`(읽기 전용 트랜잭션, `REPEATABLE_READ`: 한 응답 안 여러 SELECT를 같은 스냅샷으로) → `AdminDao`(MyBatis 매퍼 `admin-dashboard-mapper.xml`).
- 접속 기록: `AccessRecordInterceptor`(WebMvcConfig 등록) · `AccessRecorder`(메모리 확인·대기열) · `AccessLogWriter`(쓰기·실패 시 오류 로그). R은 조회 때 계산(4.5절)하므로 R 기록 부품은 없다.
- 공통 유틸(7.3절): `common/time/KstDates`, `common/support/LikeQueryNormalizer`, `common/support/NameMasker`.
- 관리자 조회는 미분류 폴더를 만들지 않는다(기존 `listRootFolders`의 생성 경로를 쓰지 않고 SELECT만).

## 6. KST 날짜·집계 쿼리

### 6.1 날짜 경계

- T = 서버 Clock 현재 시각(`Clock` 빈 주입, 시험에서 고정). D = T의 KST 날짜.
- 최근 N일 = `[D−(N−1) 00:00 KST, T]`. SQL 조건은 `created_at >= :fromTs AND created_at <= :T`로 바인딩한다(`fromTs` = `KstDates.startOf(D−(N−1))`, OffsetDateTime). 컬럼을 날짜로 바꿔 거르지 않는다(인덱스 사용).
- 날짜 묶기 `(created_at AT TIME ZONE 'Asia/Seoul')::date`. 실측: `2026-12-05 14:59:59Z` → 12-05, `15:00:00Z` → 12-06(설계 단계 실측 기록).
- 접속 기록은 이미 KST 날짜(`access_date`)라 `BETWEEN D−(N−1) AND D`로 거른다.
- 브라우저 시간대는 쓰지 않는다. 화면 날짜 범위 글자도 서버 `from`·`to`를 그대로 표시한다.

### 6.2 접속 날짜 네 상태 (서버 계산)

날짜 d마다 다음 순서로 정한다(사용자 승인 2026-12-12: 상태 4개).

1. R 없음 또는 d < R의 KST 날짜 → `NOT_COLLECTED`, count null
2. d = R의 KST 날짜이고 R이 자정이 아님 → `PARTIAL`, count = R 이후 관측 인원(그날 행은 모두 R 이후이므로 그날 관측 인원과 같음)
3. 관측 0 → `ZERO`
4. 그 외 → `NORMAL`

기록 실패가 있었던 날도 위 규칙만 따른다(실패는 서버 오류 로그만, 4.4절).

오늘은 T까지의 부분 집계지만 상태 표시는 위 규칙만 따른다(명세 4.1절, 오늘을 따로 "부분"으로 표시하지 않음).

### 6.3 지표 계산식 (명세 4.1절 M·S·H)

| 지표 | SQL 핵심 |
|---|---|
| M(회원 모집단) | `member.deleted_at IS NULL` |
| 전체 가입자 | `count(*) FROM member WHERE deleted_at IS NULL` |
| 신규 가입(기간·일별) | M 중 `created_at` ∈ [fromTs, T], 일별은 KST 날짜로 묶음 |
| 보관 중인 링크 S | `member_saved_link msl JOIN member_folder mf ON mf.member_folder_id = msl.member_folder_id AND mf.owner_member_id = msl.created_by_member_id AND mf.deleted_at IS NULL JOIN member m ON m.member_id = msl.created_by_member_id AND m.deleted_at IS NULL WHERE msl.deleted_at IS NULL` (`link.deleted_at`은 조건에 쓰지 않음) |
| 저장 횟수 H(기간·일별) | 위와 같은 조인에서 **폴더·저장 건의 `deleted_at` 조건 없음**(삭제 포함), `msl.created_at` ∈ [fromTs, T] |
| 접속자(고정 카드) | `count(DISTINCT a.member_id) FILTER (WHERE a.access_date …)` FROM `member_daily_access a JOIN member m ON … m.deleted_at IS NULL AND m.role <> 'ROLE_ADMIN'` (오늘/7일/30일을 한 번에) |
| 일별 접속자 | 같은 조인으로 날짜별 관측 인원(`count(DISTINCT a.member_id) … WHERE a.access_date BETWEEN from AND to GROUP BY a.access_date`). 서버가 날짜 목록(from~to 전체)에 합쳐 행이 없는 날짜는 0으로 채우고, 6.2절 규칙으로 상태를 붙인다 |
| 기록 시작 R | `SELECT min(first_seen_at) FROM member_daily_access`(관리자·탈퇴 거르지 않음, 4.5절) |
| 첫 링크 저장 완료율 | C = M 중 가입 ∈ [fromTs, T]. 분자 = C 중 `EXISTS H (msl.created_by_member_id = c.member_id AND msl.created_at BETWEEN c.created_at AND T, 폴더 소유자 = 회원)` |
| 7일 내 저장 비율 | C7 = C 중 `created_at + interval '168 hours' <= T`. 분자 = C7 중 `EXISTS H (BETWEEN c.created_at AND c.created_at + interval '168 hours')`, 대기 = C − C7 (`'7 days'`는 세션 시간대 일광절약 영향이 있어 쓰지 않음, I-01) |

- 같은 회원이 여러 번 저장해도 EXISTS라 1명이다. 가입 전 저장은 `>= c.created_at` 조건으로 빠진다.
- 폴더 소유자 ≠ 생성 회원, 생성 회원 없음(null)은 조인 조건으로 빠진다.
- 실측 쿼리 원문: 기능 작업 기록의 설계 단계 실측 기록.

### 6.4 회원 목록 쿼리

```sql
WITH m AS (                       -- 모집단 + 검색 + 필터
  SELECT mb.member_id, mb.email, mb.member_name, mb.nick_name, mb.created_at, mb.status
    FROM member mb
   WHERE mb.deleted_at IS NULL
     -- scope=ALL:  AND (LOWER(mb.email) LIKE '%'||LOWER(#{q})||'%' ESCAPE '\' OR LOWER(mb.nick_name) LIKE …)
     -- blocked:    AND mb.status = 'blocked'
     -- recentSignup: AND mb.created_at >= #{d6StartTs} AND mb.created_at <= #{T}
     -- recentAccess: AND mb.role <> 'ROLE_ADMIN' AND EXISTS (SELECT 1 FROM member_daily_access a7
     --                 WHERE a7.member_id = mb.member_id AND a7.access_date BETWEEN #{d6} AND #{today})
), saves AS (                     -- 저장 건을 회원별로 먼저 묶음(태그 조인 없음)
  SELECT msl.created_by_member_id AS member_id,
         count(*) FILTER (WHERE msl.deleted_at IS NULL AND mf.deleted_at IS NULL) AS kept_links,  -- S
         max(msl.created_at) AS last_saved_at                                                    -- H 최신
    FROM member_saved_link msl
    JOIN member_folder mf ON mf.member_folder_id = msl.member_folder_id
                         AND mf.owner_member_id = msl.created_by_member_id
   WHERE msl.created_by_member_id IN (SELECT member_id FROM m) AND msl.created_at <= #{T}
   GROUP BY msl.created_by_member_id
), folders AS (
  SELECT owner_member_id AS member_id, count(*) AS folder_count
    FROM member_folder WHERE deleted_at IS NULL AND owner_member_id IN (SELECT member_id FROM m)
   GROUP BY owner_member_id
), acc AS (
  SELECT member_id, max(access_date) AS last_access_date
    FROM member_daily_access WHERE member_id IN (SELECT member_id FROM m) AND access_date <= #{today}
   GROUP BY member_id
)
SELECT …, COALESCE(acc.last_access_date, (s.last_saved_at AT TIME ZONE 'Asia/Seoul')::date) AS last_activity_date,
       CASE WHEN acc.last_access_date IS NOT NULL THEN 'ACCESS' WHEN s.last_saved_at IS NOT NULL THEN 'SAVE' END AS source,
       count(*) OVER () AS total_count
  FROM m LEFT JOIN saves s … LEFT JOIN folders f … LEFT JOIN acc …
 ORDER BY <정렬별 식> , member_id DESC
 LIMIT 20 OFFSET #{offset}
```

- **부풀림 방지:** 저장 수·폴더 수·접속을 각각 회원별로 먼저 묶은 뒤 회원 1행에 붙인다. 태그는 조인하지 않는다. 실측: 회원 5의 보관 링크 정답 4,457건, 태그를 조인하면 6,696건으로 부풀었다(설계 단계 실측 기록).
- **삭제 처리:** 보관 링크 수는 저장 건·폴더 모두 미삭제(S). 삭제 폴더에 남은 활성 저장 건(이상 데이터, 측정 DB 1,348건)은 S에서 빠지고 H(마지막 저장일)에는 포함된다. 폴더 수는 본인 미삭제 폴더 전부(하위·미분류 포함).
- **마지막 활동일(Q-01 추천안 규칙):** 접속 기록 최신 날짜가 있으면 그 날짜·`ACCESS`, 없으면 H 최신 저장 KST 날짜·`SAVE`, 둘 다 없으면 null. 가입일·updated_at·토큰·열람 시각으로 추정하지 않는다. 이 규칙은 목록 표시에만 쓰고 접속자 집계·필터에는 저장을 섞지 않는다.
- **정렬식:** 가입일 `created_at`, 마지막 활동 `last_activity_date NULLS LAST`(오름·내림 모두 NULL은 마지막), 보관 링크 `kept_links`, 폴더 `folder_count`. 모두 동률 `member_id DESC`. 정렬 이름은 서버 enum → 고정 SQL 조각으로만 바꾼다(사용자 문자열을 SQL에 넣지 않음, MyBatis `<choose>`).
- **필터 일치(AC-05f) 실측:** 최근 7일 접속자 카드 45 = "최근 7일 접속" 필터 결과 45(관리자 포함 시 47). 기간 7일 신규 가입 2 = "최근 7일 가입" 필터 2(설계 단계 실측 기록). 같은 날짜·관리자 조건 식을 카드·필터가 공유하도록 매퍼 `<sql>` 조각 하나로 둔다.
- **특수문자:** `pct%under_score*` 검색 → 이스케이프하면 1명, `_`를 이스케이프하지 않으면 50명 전부가 걸림(설계 단계 실측 기록).
- **페이지 보정:** 같은 읽기 트랜잭션에서 먼저 `count(*)`로 전체 수를 구해 페이지를 보정한 뒤 본 쿼리를 실행한다(`count(*) OVER()`는 보정 후 확인용).
- **가입일 정렬 최적화(선택):** 가입일 정렬일 때는 20명을 먼저 고른 뒤 그 20명만 집계할 수 있다(실측 p95 98ms, 기본형 176ms). 50명 규모에서는 기본형으로 충분해 구현은 단일형으로 시작하고, 규모가 커지면 적용한다.

### 6.5 이름 가운데 마스킹 (서버, 명세 2.2절)

- `NameMasker.mask(String raw)`: null·trim 후 빈 값·공백만 → null. 앞뒤 공백 제거, 내부 공백 유지. 사용자가 보는 한 글자 단위로 나눈다(Java 정규식 `\X` = 확장 글자 묶음). 공백이 아닌 글자 수 n: 1 → `*`, 2 → 첫 글자 + `*`, 3 이상 → 첫·끝 글자만 두고 그 사이 공백 아닌 글자를 `*`(글자당 `*` 1개), 공백은 그대로.
- 명세 예시 전부 단위 시험: `홍`→`*`, `홍길`→`홍*`, `홍길동`→`홍*동`, `남궁민수`→`남**수`, `Alice`→`A***e`, `Kim Min Su`→`K** *** *u`, ` 홍길동 `→`홍*동`, null/`""`/`"   "`→null.
- 추가 시험: 결합 문자(`e`+U+0301), 이모지 결합(가족 이모지 ZWJ), 국기(지역 표시 2개), 한글 자모 분리형. TD-07: Java 17의 `\X`가 일부 이모지 결합을 나누면 시험이 실패하므로 그때 보정 규칙(ZWJ·이모지 수식자 이어 붙이기)을 추가한다.
- 원문 실명은 DAO 결과에서 마스킹 직후 버리고 응답·로그·툴팁·속성 어디에도 넣지 않는다. 실명은 검색 조건에도 쓰지 않는다.

### 6.6 성능 실측 (Q-06 근거, Q-11)

**환경:** 격리 일회용 컨테이너(postgres:16.15, aarch64, 네트워크 없음, tmpfs, shared_buffers 128MB, work_mem 4MB), 호스트 CPU 2개(다른 시험 컨테이너와 공유). 스키마 = 기준 커밋의 `init_postgres.sql` + 4.1절 설계안 DDL. 측정 후 컨테이너 삭제.

**데이터(가짜):** 회원 50(관리자 2·차단 3·탈퇴 2), 폴더 550(하위·미분류·삭제 포함), 공용 링크 60,000, 저장 165,175(활성 136,546, 회원당 500~5,999, 평균 약 3,300), 태그 연결 165,174, 접속 기록 455(R=2026-12-22 15:40 KST ~ T=2027-01-08 14:32:05 KST), 실패 날짜 1. 저장 시각은 가입~T 사이 고르게 → 90일 구간에 저장의 약 77%가 몰려 기간 조회에 불리한 조건이다.

**v0.4 스키마 변경과 실측:** 아래 수치는 v0.3 설계안(테이블 3개, 실패 날짜 1행 포함)으로 잰 값이다. v0.4에서 접속 기록이 테이블 1개로 줄어 조회는 실패 날짜 표 조인과 R 단일 행 조회가 빠지고, 대신 `member_daily_access` 전체 `min(first_seen_at)` 1회가 더해진다(실측 데이터 455행 규모, 같은 표 전체 집계가 0.4ms). 조회가 단순해지는 방향이라 **다시 측정하지 않았다**. 설계 단계 실측 쿼리의 실패 표 조인은 구현 때 쓰지 않는다. 앱 포함 API·화면 95백분위는 원래 계획대로 구현 후 실측한다(11.2·11.3절).

**방법:** `pgbench -n -t 60`(단일 연결)·`-c 4 -t 30`(같은 쿼리 4개 동시)로 쿼리별 지연 기록, 네 영역 쿼리를 동시에 실행하는 화면 모의 30회(psql 프로세스 기동 포함). 원자료는 기능 작업 기록의 설계 단계 실측 기록.

| 쿼리(영역) | 단일 p50 | 단일 p95 | 같은 쿼리 4개 동시 p95 |
|---|---|---|---|
| ① 현재 현황 | 103.6ms | 175.5ms | 655.7ms |
| ② 일별 신규 가입 90일 | 0.2ms | 0.4ms | 2.6ms |
| ② 일별 저장 횟수 90일 | 151.3ms | 248.1ms | 964.3ms |
| ② 일별 접속자 90일 | 0.4ms | 0.5ms | 4.4ms |
| ③ 활성화 90일 | 112.9ms | 153.7ms | 811.7ms |
| ④ 목록 기본(가입일 최신순) | 109.0ms | 176.1ms | 695.3ms |
| ④ 목록 검색+관리자 제외+최근 7일 접속, 마지막 활동순 | 122.3ms | 155.3ms | 1,199.1ms |
| ④ 목록 보관 링크 적은순 3쪽 | 90.2ms | 117.5ms | 803.7ms |
| ④ 목록 특수문자 검색 | 2.8ms | 4.0ms | 38.0ms |

| 화면 첫 조회 모의(네 영역 동시, psql 포함) | p50 | p95 | 최대 |
|---|---|---|---|
| 현재 스키마 | 680.9ms | 827.6ms | 992.0ms |
| 인덱스 후보 추가 시 | 545.0ms | 645.5ms | 658.1ms |

위 두 행은 **네 영역 쿼리를 동시에 실행한 화면 모의**이고, DB 처리만 잰 값이다. 앱·네트워크·화면 그리기를 포함한 API·화면 95백분위는 이 값에 더할 수 없다(구현 후 실측).

**판단:**
- 관리자 한 명이 화면을 여는 실제 상황(네 영역 각 1회 동시)에서 DB 처리 p95 0.83초, 영역 API 하나의 DB 처리 p95는 단일 기준 0.25초 이하다. DB 쿼리 기준으로는 목표(API p95 1초·화면 주요 표시 p95 3초) 안이다(앱·화면 포함 값은 구현 후 실측).
- "같은 쿼리 4개 동시"는 관리자 4명이 같은 순간 같은 영역을 여는 경우로, 2코어 공유 호스트에서 p95가 1.2초까지 올랐다. 관리자 1~2명 규모에서는 해당하지 않으며 운영 서버 사양으로 다시 잰다.
- 이것은 DB 쿼리만의 시간이다. 앱·네트워크·화면 그리기를 포함한 API·화면 95백분위는 구현 후 격리 환경에서 실측한다(AC-09a, 11.2·11.3절).
- 판정 기준(2026-12-12 사용자 결정): 화면 주요 표시 p95 3초로 판정하고, API p95 1초는 참고 목표, 중대량 조회(90일 기간 등)는 API p95 2초까지 허용한다. 구현 후 실측 결과는 11.2·11.3절 끝의 "결과(사실)" 항목에 있다.

**인덱스 후보 (Q-11, 설계 단계에서 적용하지 않음):**

| 후보 | 효과(실측) | 비용 | 추천 |
|---|---|---|---|
| `member_saved_link (created_by_member_id, created_at)` | 활성화 p50 120.3 → 1.3ms, 화면 모의 p95 827.6 → 645.5ms. 현재 현황·목록·기간 저장은 변화 없음(재측정 차이는 잡음 범위) | 5,112kB(테이블 20MB 대비), 저장마다 인덱스 1개 추가 갱신 | **추가 안 함**(목표 충족, 달력 기능 때도 인덱스 미추가 결정). 실제 데이터가 늘어 활성화 영역이 0.5초를 넘으면 그때 추가 |
| `member_daily_access (access_date)` | 측정 안 함(455행에서 전체 0.4ms) | — | 추가 안 함 |

## 7. 공통화 검토 (명세 Q-08, 사용자 요청 2026-12-12)

### 7.1 원칙

1. 공통화가 따로 구현보다 복잡하거나 기존 화면 회귀 위험이 크면 따로 구현한다.
2. 기존 화면을 공통 부품으로 바꾸면 모양·동작이 그대로여야 한다(AC-09b). 바꾸는 경우 회귀 시험 방법을 함께 정한다: (a) 기존 테스트 전부 통과, (b) 바꾸기 전후 렌더 결과(클래스 문자열·DOM 구조) 비교 시험, (c) 표준 QA 환경 화면 확인.
3. 사용처가 관리자 화면 하나뿐이어도 성격이 일반적이면 공용 위치에 만들어 다음 화면이 쓸 수 있게 한다. 이 경우 기존 화면 변경이 없어 회귀 위험이 없다.
4. 최종 범위는 기술 설계 승인 때 사용자가 정한다.

### 7.2 프런트 후보

| 후보 | 현재 사용처(파일:행) | 관리자 화면 필요 | 공통화 방식 | 기존 화면 변경 범위 | 복잡도·위험 | 추천 |
|---|---|---|---|---|---|---|
| 검색창(입력 즉시 적용·범위 선택·지우기) | My Links `app/my-links/page.tsx:118–131`(250ms 적용), `:451–519`(알약 검색창·범위 버튼·X), `:356–395`(분석 전송); RightPanel `components/my-links/RightPanel.tsx:641–649`(250ms), `:1153–1161`(작은 검색창); 달력 `components/dashboard/calendar/DashboardCalendar.tsx:454–489` `SearchInput`(100ms·Enter·조합 처리, 다른 모양) | My Links 모양 + 250ms + Enter 즉시 + 한글 조합 중 Enter 무시 + 같은 검색어 재조회 없음 + 범위 메뉴 + X 후 초점 복귀 | **공통 부품 + 훅 신규**: `components/ui/SearchPill.tsx`(모양, 범위·지우기 자리), `lib/hooks/useInstantSearch.ts`(지연 적용·Enter·조합·같은 값 생략, 옵션으로 켜고 끔) | 이번: 없음. 후속: My Links·RightPanel·달력 교체 | 세 화면 규칙이 서로 다름(My Links는 Enter 즉시 적용 없음·저장소 동기화·분석 전송이 얽힘, 달력은 100ms·다른 모양·사용자 QA 확정). 교체하면 옵션이 늘고 My Links 분석 전송 시점이 바뀔 위험 | **이번 신규 공통(관리자 사용), 기존 교체는 후속** |
| 정렬 드롭다운 SortDropdown | `components/ui/SortDropdown.tsx:28–132`; 사용 `app/my-links/page.tsx:465`(범위 메뉴), `:666`(폴더 정렬), `RightPanel.tsx:1146` | 한 단계 큰 모양(인계서 3.6절), 메뉴 항목 `menuitemradio`, Esc 닫기 | **공통 부품 확장**: `size?: 'sm' \| 'md'`(기본 sm = 지금 클래스 그대로), `menuSemantics?: boolean`·`closeOnEscape?: boolean`(기본 false) | `SortDropdown.tsx` 1개 파일. 사용처 3곳 코드 무변경 | 낮음. 기본값 렌더가 지금과 같음을 시험으로 고정 | **이번** |
| 필터 칩 | `my-links/page.tsx:521–559`(Filter 버튼·칩 3개 인라인) | 같은 클래스 + 색 3종(rose·blue·emerald) + `aria-pressed` + "필터" 버튼이 켜진 필터 끄기 | **공통 부품 신규** `components/ui/FilterChip.tsx`(색 prop) | 이번: 없음. 후속: My Links 칩 교체 | 교체 자체는 단순하나 My Links "Filter" 버튼은 지금 아무 동작도 없음 → 같은 부품을 쓰면 동작 차이를 옵션으로 둬야 함 | **이번 신규 공통, My Links 교체는 후속**(B안이면 이번) |
| 페이지 이동 | 제품에 없음 | 총 N명 · 이전 p/N 다음, 비활성, 초점 이동 규칙 | **공통 부품 신규** `components/ui/Pager.tsx` | 없음 | 낮음 | **이번** |
| 도움말 ⓘ | 제품에 없음(`components/ui/popover.tsx`는 클릭 팝오버, My Links 툴팁은 화면 전용 상태 `app/my-links/page.tsx:28–89`) | ⓘ·시계·이메일 글자(인계서 v1.1 `EmailTip`) 세 트리거가 같은 상자 모양·여는 방법 | **공통 부품 신규** `components/ui/HelpTip.tsx`(radix-ui Tooltip + 누르기 토글, 트리거 변형 ⓘ·글자·아이콘) | 없음 | 중간(터치·초점 동작 시험 필요) | **이번** |
| 안내 상자 Notice·초점선·글자색 상수 | `components/dashboard/calendar/ui.tsx:7`(FOCUS_RING), `:11–13`(글자색), `:33–48`(Notice); 사용 `DashboardCalendar.tsx`, `DayList.tsx` | 권한 없음(여백 14 16·최대 폭 460·두 줄)·영역 오류·전체 실패(여백 12 14·굵은 제목)·데이터 없음(인계서 v1.1 11절) | **공용 위치로 이동 + 선택 prop 추가**: `components/ui/notice.tsx`로 옮기고 `className`·`title`(굵은 첫 줄) 선택 prop 추가(없으면 지금과 같은 출력), `calendar/ui.tsx`는 같은 이름으로 다시 내보내기 | `calendar/ui.tsx`에서 정의를 재수출로 바꿈. 달력 다른 파일 무변경 | 매우 낮음(선택 prop 미사용 시 출력 동일, 달력 시험 5개 + 출력 비교 시험) | **이번** |
| 골격(로딩 막대) | 달력 `components/dashboard/calendar/DayList.tsx` 골격(`animate-pulse bg-gray-200`, 알약 모양, 색 다름) | 영역별 골격 4종(색 #eceef2/#263247, 모서리 6) | 공통 부품 신규 `components/ui/Skeleton.tsx`(막대 1개, 색·모양은 className으로) + 관리자 폴더에 영역별 배치 | 없음(달력 골격 그대로) | 낮음. 제품 전체 골격 색 통일은 디자인 결정이라 이번 범위 아님 | **이번** |
| 회전 표시 Spinner | `components/ui/spinner.tsx:5–17` | 시계 "조회 중" | 그대로 사용 | 없음 | 없음 | 재사용 |
| 카드 StatCard·차트·회원 표·카드 목록 | 없음 | 관리자 전용 | **따로 구현**(관리자 폴더) | 없음 | — | 따로 |
| 조회 세션·늦은 응답·최종 401 처리 | 달력 전용: `lib/calendar/session.ts:15–38`(세대·폐기), `lib/api/calendarApi.ts:31–38`(재시도 규칙), `:126–142`(최종 401 처리), `DashboardCalendar.tsx:35–56`(로그아웃 감지), `:57–65`(401 감시) | 같은 요구(4.3절 명세: 로그아웃 뒤 캐시 재노출 금지, 최종 401 로그인 복귀) | **공통 모듈 신규** `lib/query/protectedSession.ts`(`createProtectedSession(prefix)` → 세대·차단·재시도 규칙·최종 401·로그아웃 감지 훅) | 이번: 없음. 후속: 달력 전환 | 달력은 화면별 시험 6개(리뷰 반영 시험 포함)가 쌓여 있어 지금 바꾸면 회귀 위험 대비 이득 작음 | **이번 신규 공통(관리자 사용), 달력 전환은 후속** |
| 요소 폭 감시 훅 | `DashboardCalendar.tsx:67–78` `useElementWidth`(지역 함수) | 회원 표 ↔ 카드 목록 전환(본문 안쪽 730px 미만이면 카드, CSS 배치와 같은 경계) | 공통 훅 신규 `lib/hooks/useElementWidth.ts`(같은 코드, 콘텐츠 상자 폭) | 이번: 없음(달력 지역 함수 유지). 후속: 달력이 공통 훅 사용 | 낮음 | **이번 신규, 달력 교체 후속** |
| 관리자 여부 확인 | 없음(Sidebar는 member만 읽음) | 메뉴·화면 모두 | `lib/auth/useIsAdmin.ts` | Sidebar가 이 훅을 씀(메뉴 추가와 같은 변경) | 낮음 | **이번** |
| KST 날짜 글자 | `lib/calendar/kstDate.ts`(날짜 키 산술·요일) | 차트 툴팁 "YYYY-MM-DD (요일)", 축 MM-DD, 기준 시각 HH:mm:ss | **기존 함수 재사용**(`parseDateKey`·`addDays`·`WEEKDAY_*`) + 관리자 서식 함수는 관리자 폴더에 | 없음(가져다 쓰기만) | 없음 | 재사용 |

**SortDropdown md 변형(D-05):** md 변형은 클래스 값이 10곳 이상(트리거 여백·간격·모서리, 메뉴 폭·모서리, 항목 여백·간격·모서리·높이, 선택 막대 2×18, 초점선 2px purple-500/간격 1, 트리거 `aria-haspopup`·`aria-expanded`, 항목 `menuitemradio`·`aria-checked`, Esc 닫힘 후 트리거 초점 복귀) 달라진다. 기본값(sm)은 **지금 클래스 문자열을 그대로 둔 분기**로 두고, 옵션 끔(기본)일 때 추가 속성(`role`·`aria-*`·keydown)이 DOM에 하나도 생기지 않게 한다. 상세 값은 인계서 3.6·3.7.1·§6.3을 참조한다.

### 7.3 백엔드 후보

| 후보 | 현재 사용처(파일:행) | 관리자 필요 | 공통화 방식 | 기존 변경 범위 | 복잡도·위험 | 추천 |
|---|---|---|---|---|---|---|
| 검색어 LIKE 이스케이프 | `bookmark/support/TitleQueryNormalizer.java:14–26`, `BookmarkRequests.java:98–100`, 달력 검색 | trim·빈 값 null·`\ % _` 이스케이프 | `common/support/LikeQueryNormalizer`로 승격, `TitleQueryNormalizer.normalize`는 위임만 | `TitleQueryNormalizer.java` 본문 1줄 | 매우 낮음(기존 `TitleQueryNormalizerTest` 그대로 통과 확인) | **이번** |
| KST 날짜 범위 | `dashboard/support/KstCalendar.java:22,93–108` | 오늘·N일 시작 시각·날짜 변환 | `common/time/KstDates`(ZONE, `today(Clock)`, `startOf(LocalDate)`, `dateOf(Instant)`) 신규 | 이번: 없음(KstCalendar 그대로). 후속: KstCalendar가 위임 | 낮음 | **이번 신규, 달력 위임 후속** |
| 이름 마스킹 | 없음 | 서버 마스킹 | `common/support/NameMasker` 신규 | 없음 | 낮음(시험 다수) | **이번** |
| 관리자 권한 확인 | `SecurityConfig.java:87` | URL 규칙 | 보안 설정 한 곳 + 관리자 컨트롤러 `@PreAuthorize` | `SecurityConfig.java` 1줄 | 낮음(모든 기존 API 권한 회귀 시험) | **이번** |
| 페이지·정렬·검색 요청 처리 | 북마크 `limit/offset`(`BookmarkRequests.java:57–96`), 페이지 번호 방식 없음 | page·sort enum·검증 | **따로 구현**(`AdminMemberSearchRequest`). 사용처가 하나라 일반화 이득 없음 | 없음 | — | 따로 |
| 401/403 JSON | `JwtAuthenticationEntryPoint`, `JwtAccessDeniedHandler` | 그대로 | 재사용 | 없음 | 없음 | 재사용 |

### 7.4 추천 묶음

| 안 | 이번 기능에서 할 것 | 후속으로 미룰 것 | 기존 화면 영향 | 추가 작업량(대략) |
|---|---|---|---|---|
| **A안(추천, 균형)** | 신규 공통: SearchPill·useInstantSearch·FilterChip·Pager·HelpTip·Skeleton·protectedSession·useElementWidth·useIsAdmin, KstDates·NameMasker. 기존 변경(모양·동작 불변): SortDropdown 옵션 추가, Notice 등 공용 위치 이동(달력은 재수출), TitleQueryNormalizer 위임 | My Links·RightPanel 검색창·필터 칩 교체, 달력 SearchInput·세션·폭 훅 교체, KstCalendar 위임 — 각 화면 회귀 시험과 함께 별도 작업 | 정렬 드롭다운 사용처 3곳·달력 Notice 사용처(코드 무변경) | 기준 |
| B안(최대) | A안 + My Links 검색창·필터 칩 교체 | 달력·RightPanel 교체 | My Links 검색·필터 화면 | +1일, My Links 분석 전송 시점·저장소 동기화 회귀 위험 |
| C안(최소) | 관리자 폴더 안에서 모두 따로 구현, SortDropdown은 관리자 전용 감싸기 | 공통화 전부 | 없음 | −0.5일, 같은 모양 코드 중복 증가 |

- 후속 작업은 이 기능이 머지된 뒤 "공통 부품 적용" 작은 작업으로 따로 진행하는 것을 추천한다(작업마다 해당 화면 회귀 시험 + 표준 QA 화면 확인).
- **기존 화면 회귀·디자인 검수 방법(D-16·R-07):** U6 착수 **전** 기준 커밋 빌드에서 기준값을 남긴다(헤드리스 Chromium, 배율 1, `getComputedStyle`·`getBoundingClientRect` 계산값 — 캡처 아님). 대상: My Links 범위 버튼·범위 메뉴(닫힘·열림·항목 hover·선택), 폴더 정렬(닫힘·열림), RightPanel 정렬(닫힘·열림), 필터 줄, 달력 Notice 3종(info·error·forbidden — 시험용 가짜 응답). 1920·1440·375 × 라이트/다크(RightPanel은 보이는 폭만). 속성은 위치·크기·모서리·여백·글자 크기/굵기/줄 높이·색·테두리·그림자·초점선. 변경 후 같은 스크립트로 다시 재고 디자이너가 차이 0(±0px)인지 대조해 기능 작업 기록에 남긴다. 차이가 있으면 "의도/결함"으로 분류한다. 클래스 문자열·DOM 비교 Jest(7.5절 (1))는 유지하되 브라우저 계산값 비교를 대신하지 않는다고 보고에 구분해 적는다.

### 7.5 기존 화면 회귀 시험 방법 (A안 기준)

| 변경 | 시험 |
|---|---|
| SortDropdown 옵션 추가 | (1) 옵션 없이 렌더한 트리거·메뉴 항목의 `className`·DOM 구조를 바꾸기 전 값과 비교하는 단위 시험(바꾸기 전 커밋에서 값 기록 후 고정) (2) 바깥 클릭 닫기·선택 후 닫기 동작 시험 (3) `my-links/page.test.tsx` 등 기존 Jest 전부 통과 (4) 표준 QA에서 My Links 범위 메뉴·폴더 정렬·RightPanel 정렬 화면 확인 |
| Notice·상수 이동 | 달력 Jest 5개(`DashboardCalendar*.test.tsx`)·`LinkCard.test.tsx` 통과, 재수출 이름 동일성 시험, 선택 prop 없이 렌더한 출력이 이동 전과 같음(출력 비교 시험) |
| TitleQueryNormalizer 위임 | `TitleQueryNormalizerTest`·달력 HTTP 시험 통과 |
| SecurityConfig 1줄 | 기존 API 대표 묶음(북마크·폴더·태그·달력·auth) 인증 회원 200·비로그인 401 유지 시험 + 관리자 API 행렬 |
| AppLayout·Sidebar | 기존 메뉴 4개·활성 모양·헤더 제목(My Links·Dashboard) 유지 시험, 일반 회원에게 Admin 메뉴 없음 |

## 8. 프런트 설계

### 8.1 라우트·메뉴·헤더

- `app/admin/layout.tsx`(메타데이터 noindex, 제목 "Admin") + `app/admin/page.tsx`('use client') → `components/admin/AdminDashboard.tsx`.
- `publicRoutes.ts`는 바꾸지 않는다(보호 경로 → 기존 AuthProvider가 미인증 시 `/login`).
- `AppLayout.tsx:51`: `/admin`이면 `<Header title="Admin" appearance="dashboard" />`(경로 표시 "home / ADMIN", 어두운 헤더).
- `Sidebar.tsx`: `useIsAdmin()`이 true일 때만 기존 메뉴 뒤에 구분선(`h-px bg-white/8 mx-1.5 my-2.5`) + `{ name: 'Admin', href: '/admin', icon: 'admin_panel_settings' }`. 활성 모양은 기존과 같다. 데스크톱 고정 사이드바·1400px 미만 드로어 모두 같은 컴포넌트라 한 곳만 바꾼다. 하단 바는 바꾸지 않는다.

### 8.2 진입 상태 순서 (AC-01b·01d)

1. AuthProvider 초기화 중 → 기존 전체 로딩(관리자 메뉴·골격·요청 없음).
2. 미인증 → 기존대로 `/login`.
3. 인증 + `member.role !== 'ROLE_ADMIN'` → 관리자 API 호출 없이 즉시 권한 없음 단독 화면(Notice forbidden, "관리자만 접근할 수 있습니다." + "권한을 최근에 받았다면 다시 로그인해 주세요." + "내 링크로 돌아가기" `/my-links`). **사용 중 403(3번 경로일 때도 포함)에는 `protectedSession`에 "서버 거부" 표시를 두고 `useIsAdmin`은 그 표시가 있으면 false를 돌려 준다(사이드바 Admin 메뉴 숨김, 명세 4.3). 표시는 로그아웃·재로그인·앱 재초기화 때 해제된다.**
4. 인증 + ROLE_ADMIN → 페이지 머리 + 네 영역 골격 → 네 API 동시 요청.
5. 어느 관리자 요청이든 403 → 관리자 쿼리 전부 취소·캐시 제거 → 3번과 같은 화면(로그인 만료로 처리하지 않음).
6. 최종 401 → 8.4절.

### 8.3 React Query 키·상태

- 키 접두사: `['admin', memberId, sessionEpoch]`.
  - `[...p, 'overview']`
  - `[...p, 'period', days]`
  - `[...p, 'activation', days]`
  - `[...p, 'members', { query, scope, filters, sort, page }]` (적용 검색어만 키에 들어감, 입력 중 문자열은 키에 없음)
- `staleTime: 0`, `refetchOnWindowFocus: false`(자동 주기 갱신 없음, 명세 2.1절), `placeholderData` 미사용(조건이 바뀌면 이전 결과 대신 로딩).
  - 예외: 회원 목록은 위치 유지를 위해 목록 상자 높이를 유지한 채 본문만 골격으로 바꾼다(8.5절). 이전 결과를 새 조건의 결과처럼 보이지 않게 한다.
- 재시도(`adminRetry`): 400·401·403·404 → 0회, 그 외 4xx 0회, 네트워크·5xx → 1회. 영역별 "다시 시도"는 그 영역 쿼리만 `refetch`.
- 늦은 응답 무시: 화면은 항상 현재 키의 결과만 읽으므로 이전 조건의 늦은 응답이 화면을 덮지 않는다. 로그아웃·계정 교체·403·최종 401 때는 세대(epoch)를 올리고 진행 중 요청을 취소·제거해, 이전 세대 응답이 캐시·화면에 다시 나타나지 않게 한다(`protectedSession`, 달력 4.4절 방식과 같음).
- 기간 전환: `days`가 바뀌면 period·activation 키만 바뀐다 → 두 영역만 골격, 현재 현황·목록 유지(AC-02b).
- **새로고침·다시 시도 로딩 규칙(D-02)**: 새로고침은 네 쿼리 `refetch`이고, 그 네 영역은 **이전 데이터가 있어도 로딩 상태(인계서 5절 골격)**를 표시한다. 목록은 상자 높이 유지 규칙(8.5절)을 따른다. 시계는 "조회 중"(+ 이전 조회 시각)로 바뀌고, 끝나면 새 결과로 교체한다. 영역 "다시 시도"는 그 영역만 골격이고 다른 영역·목록은 그대로. 새로고침 버튼은 새로고침 중이거나 기간 전환 로딩 중에 비활성이고, 목록 조건 변경·영역 다시 시도 중에는 활성이다. (React Query 기본 동작은 같은 키 재조회에서 이전 데이터를 유지하므로 표시 규칙을 이렇게 고정한다.) 시험 11.3: 새로고침 중 네 영역 로딩·버튼 비활성·시계 회전, 영역 오류 뒤 다시 시도 시 그 영역만 골격.
- **목록 조건 변경 로딩(D-11)**: 적용 검색어·필터·정렬·쪽 이동이 바뀌면 300ms를 넘길 때만 목록 본문 골격을 보이고, 그 전에는 이전 행을 흐리게(불투명 .5, `aria-busy`, 조작 불가) 둔다. 로딩 중 적용 줄의 결과 수·바닥 "총 N명"은 숨기고, 이전·다음은 `disabled` 대신 `aria-disabled="true"` + 클릭 무시로 막아 누른 버튼의 초점을 유지한다(화면낭독기 위치 유지). 로딩이 끝나면 8.5절 초점 규칙을 적용한다. 0건이면 바닥 없음. 목록은 입력창·정렬 버튼·범위 버튼을 다시 그리지 않는다(한글 조합 보존). 이 동작은 인계서에 없는 동작이라 구현 후 검수에서 확인한다.
- 브라우저 새로고침·재진입: 상태를 주소·저장소에 두지 않으므로 초기값(30일·검색 없음·전체·필터 끔·가입일 최신순·1쪽)으로 돌아간다.

### 8.4 인증 실패 처리 (TD-03)

- 공통 `fetchClient`는 바꾸지 않는다. 관리자 쿼리에서 최종 401(갱신 후 재시도도 401, 또는 갱신 실패로 `AUTH_EXPIRED`)이 보이면 `protectedSession`의 단일 실행 처리로: 관리자 데이터 렌더 차단 → 진행 중 요청 취소 → 관리자 쿼리 제거 → 기존 `logout()` → `/login` 이동. 여러 영역이 동시에 401이어도 1회만 실행한다.
- 403과 401이 섞이면 401 처리가 우선한다(로그인 상태 자체가 끝남). 403만 있으면 권한 없음 화면(메뉴 숨김 포함).
- **최종 401 처리 중에는 관리자 데이터 대신 골격을 유지**한다(권한 없음·오류 화면을 거치지 않음). 처리 후 `/login` 이동.

### 8.5 위치 유지 (AC-05h, 명세 4.2절)

- 목록 조작은 회원 목록 영역만 다시 그린다. 검색 입력창은 목록 결과와 다른 컴포넌트로 두어 결과가 바뀌어도 다시 만들지 않는다(한글 조합 보존). 정렬 버튼도 검색창·정렬 버튼(드롭다운)을 다시 그리지 않는다(드롭다운 상태만 갱신).
- 조작 직전에 기준 요소(검색창, 정렬은 누른 열 머리, 페이지 이동은 누른 버튼)의 화면 위치(`getBoundingClientRect().top`)를 기록하고, 새 결과를 그린 직후(`useLayoutEffect`) 같은 위치가 되도록 스크롤 영역 `scrollTop`을 차이만큼 보정한다.
- 기준 요소 위치 보정은 새 결과(또는 골격)를 그릴 때마다 한다. 판정은 인계서 §8.2-19 위치 유지 검수(기준 요소 y 변화 0px, ±1)로 한다.
- 결과가 짧아져 보정할 스크롤 공간이 모자라면 목록 상자에 임시 최소 높이(직전 높이)를 둬 화면이 튀지 않게 한다. 다음 목록 조작이나 기간 전환 때 풀어 준다.
- 페이지 이동 뒤 초점은 누른 버튼에 둔다. 그 버튼이 비활성이 되면(첫·끝 쪽) 반대 버튼으로 옮긴다. 열 머리 정렬 뒤 초점은 그 열 머리 버튼에 둔다.
- 화면 전체 맨 위로 스크롤하는 코드를 두지 않는다.
- **열 머리 정렬 규칙(인계서 3.7.4):** 다른 열 → 그 열 내림차순, 같은 열 → 방향 반대, 첫 쪽부터. 정렬 드롭다운과 같은 상태를 쓰고(어느 쪽을 눌러도 표시가 맞춰짐).

### 8.6 검색 즉시 적용·분석 미전송

- `useInstantSearch({ delayMs: 250, applyOnEnter: true, ignoreEnterWhileComposing: true })`: 입력값 변경 250ms 뒤 적용(조합 중에도), Enter 즉시 적용(조합 중 Enter 무시), 공백만 → 검색 없음, trim 결과가 직전 적용값과 같으면 적용 안 함(재조회 없음). 적용 때 1쪽·정렬·범위·필터 유지.
- **검색 범위 메뉴(D-03)**: `SortDropdown size="md"` + 범위 버튼 `renderTrigger`, 메뉴 폭 132·오른쪽 끝 기준(`right-[-12px]`)·위 4, 항목 전체(`filter_alt`)·이메일(`mail`)·닉네임(`badge`), 모양은 정렬 메뉴와 같다. 적용 검색어가 있으면 즉시 재조회·1쪽, **없으면 조회하지 않는다(자리표시·버튼만 바뀜). 구현: 조회 키·본문의 범위는 적용 검색어가 없으면 `ALL`로 정규화(`effectiveMemberQuery`), 범위 버튼은 검색어가 없으면 위치 보정·최소 높이도 걸지 않는다(구현 리뷰 1회차 F-1).**
- X: 입력값·적용 검색어 비움, 1쪽 재조회, 범위·필터·정렬·기간 유지, 초점 입력창.
- "모두 지우기"·0건의 "검색·필터 모두 지우기": 검색어·필터 해제, 범위·정렬·기간 유지, 1쪽. "필터" 버튼: 켜진 필터만 모두 끔(없으면 변화 없음).
- **0건 화면(R-06)**: `admin/MemberEmpty`(`person_search` 28 + "조건에 맞는 회원이 없습니다." 13 sub + 보조 11.5 faint + "검색·필터 모두 지우기" 버튼, 표 상자 테두리 안 가운데, 페이지 바닥 없음). 보조 문구: **적용 검색어가 있고 검색 범위가 이메일이 아닐 때만(= 범위가 전체·닉네임이고 검색어가 있을 때)** "이름(실명)은 검색되지 않습니다."를 붙인다(명세 4.2절, AC-05c). 범위가 이메일이면 실명과 무관하므로 붙이지 않고, 검색어 없이 필터만으로 0건이어도 붙이지 않는다. 시험: 11.1·11.3(M-01). 적용 줄은 "… 결과 0명 · 모두 지우기".
- 검색어 255자 초과 → 400(5.4·5.6)은 화면에서 그대로 보이면 오류로 보인다. **검색 입력창은 `maxLength=255`(공백 제거 전 기준)로 초과 입력을 막고, 서버 400 ADM002는 화면 우회 요청 방어용이다.** 이메일 최대 255자·닉네임 50자라 255자 넘는 검색은 결과가 있을 수 없어 사용자 손실이 없다. 명세 개정 불필요.
- 관리자 화면 코드에서 `trackEvent`를 import하지 않는다(ESLint `no-restricted-imports`를 `components/admin/**`에 적용). 검색값은 주소(쿼리스트링)·localStorage·sessionStorage에 쓰지 않는다. 오류 처리에서 `console.*`로 요청 본문을 찍지 않는다.
- 검색어·이메일·닉네임은 React 텍스트로만 넣는다(`dangerouslySetInnerHTML` 사용 금지, 실행 가능한 HTML 해석 없음).

### 8.7 차트 (Q-13)

- 라이브러리 없이 SVG로 그린다(인계서 3.5절 치수·상태 모양. 상태는 4개 — 정상·0명·부분 수집·미수집, "집계 불완전" 모양과 범례 항목은 구현하지 않음, 사용자 승인 2026-12-12). 막대(신규 가입·저장)·선(접속자) 두 종류를 `DailyChart` 하나에서 `kind` prop으로 처리.
- 접속자 4상태는 서버 `access.state`를 그대로 쓴다(화면이 상태를 계산하지 않음). "기록 시작" 점선은 **기간 안에 `NOT_COLLECTED`가 하나 이상 있고 그 뒤에 다른 상태가 올 때만**, **마지막 `NOT_COLLECTED` 날짜 칸의 오른쪽 끝(= 미수집 빗금 구역의 끝, 첫 수집 날짜 칸의 왼쪽)**에 그린다(인계서 v1.1 §3.5 "끝에 세로 점선", v15 `core.js` `noneEnd+1`). 점선은 3 3·muted, "기록 시작" 글자는 9.5px·선 오른쪽 4px·그림 위 6px. 기간이 전부 미수집이면 선을 그리지 않고 전체 빗금 + "미수집"으로 표시한다. 화면 확인: 11.3(D2-01).
- 키보드: 그림 `tabIndex=0`, ← → Home End, 초점 시 마지막 날 툴팁.

### 8.8 기준 시각(시계 툴팁)

- 각 영역 응답의 `asOf`를 보관한다. 표시 = 성공한 영역 중 가장 최근 `asOf`. **기간 분석 머리(②③)의 "오늘 포함 N일 · A ~ B" 범위는 성공한 ② 또는 ③ 응답의 `from`·`to`를 쓴다. 둘 다 실패·로딩이면 범위 글자를 숨긴다(화면이 브라우저 날짜로 계산하지 않음, AC-03b).** 네 영역 모두 로딩 중이면 회전 표시 + "조회 중"(+ "이전 조회 {시각} KST"), 모두 실패면 "조회하지 못했습니다". 실패·로딩 중 영역의 시각은 쓰지 않는다.
- 날짜가 바뀐 뒤 부분 재조회한 영역은 자기 `asOf`의 오늘로 계산된 값이라 이전 날짜 값을 새 오늘 값으로 표시하지 않는다(서버 계산).
- **R 없음 경계(R-01):** R이 없으면 접속자 카드·일별 접속자 ⓘ는 "{구간} · 관리자 제외 · 접속 기록이 아직 시작되지 않았습니다"로 표시하고 차트의 "기록 시작" 점선은 그리지 않는다(차트도 전부 미수집). **"최근 7일 접속" 필터 결과는 0명이며 이는 카드 `—`와 같은 "접속 기록 없음" 상태로 본다(알려진 경계, 시험으로 고정).** 별도 칩 비활성 같은 화면 처리는 하지 않는다. R은 접속 행에서 계산하므로(4.5절) R 없음은 "접속 행이 하나도 없음"과 같고, 첫 접속 행이 생기면 R도 함께 생긴다(접속 행은 있는데 R이 없는 모순 상태가 없음). 참고로 마지막 활동일은 R이 없으면 전부 "저장" 출처 또는 `—`가 되며 명세 4.2절 규칙과 맞다(추가 처리 불필요).
- 브라우저 시간대: 화면은 서버 날짜 문자열 `YYYY-MM-DD`를 `Date`로 파싱하지 않고 문자열 산술(`lib/calendar/kstDate.ts` 재사용)만 쓴다. 그래서 브라우저 시간대를 바꿔도 범위·축·툴팁·가입일·마지막 활동일이 같다. 시험: 11.3에서 브라우저 시간대를 America/Los_Angeles·UTC로 바꿔 확인.

### 8.9 반응형·375 카드 목록

- 본문 상자 `@container/admin`, 배치 전환은 본문 안쪽 폭 컨테이너 쿼리(`@min-[730px]`·`@min-[1060px]`·`@min-[1300px]`), 셸·여백은 창 폭(인계서 1.2절).
- 회원 표 ↔ 카드 목록: `useElementWidth`로 본문 안쪽 폭(콘텐츠 상자)을 재서 730 미만이면 `MemberCardList`, 이상이면 `MemberTable` 하나만 렌더(둘 다 그려 숨기지 않음 → 초점 이동 순서 중복 없음). 첫 렌더 폭은 측정 후 결정(측정 전에는 골격). 경계 값은 아래 "표↔카드 전환 경계" 항목과 같다.
- **이메일 툴팁(인계서 v1.1 3.7.1)**: 말줄임된 칸에만·300ms·초점 즉시·누르기 토글·Esc·초점 이탈·바깥 누르기·스크롤·목록 갱신 닫힘·`title` 미사용·`select-text`는 아래 "표 이메일 칸" 항목대로 한다. 마우스 이탈 때 닫힘은 Radix Tooltip 기본 동작을 쓴다: 글자에서 툴팁으로 옮기는 동안(hoverable 영역)은 닫히지 않고 툴팁 위에서 글자를 선택·복사할 수 있으며, 글자와 툴팁 밖으로 나가면 닫힌다(별도 150ms 지연 타이머는 두지 않음 — 목적은 인계서와 같음, 디자인 판정 "허용"(구현 리뷰 1·2회차), 구현 리뷰 1회차 R-8). 최대 폭 `min(480px, 100vw − 24px)`(HelpTip의 360이 아님), `@ . + - _` 뒤 우선 줄바꿈 + `overflow-wrap:anywhere`, 글자색 text(본문색, 주소이므로 sub 아님), 위치는 인계서 3.7.1(이메일 글자 아래 6px·왼쪽 끝 맞춤·공간 부족 시 위로 뒤집음·좌우 12px 안).
- **트리거는 `<button>`이 아니라 `span tabIndex=0`(Radix `TooltipTrigger asChild`)**: `globals.css`가 `button, [role="button"]`에 `select-none`을 걸고 브라우저는 버튼 안 글자 드래그 선택을 막기 때문. 툴팁은 포털로 그려져 `select-none`을 물려받으므로 내용에도 `select-text`가 필요하다. 툴팁 위로 마우스가 옮겨지면 닫히지 않는다(Radix hoverable). **글자 트리거는 마우스 누르기(`pointerdown`)의 기본 동작을 막지 않는다** — 막으면 칸 글자를 끌어 선택할 수 없다. 글자를 끌어 선택한 직후의 click은 토글로 보지 않는다. 이 판단은 **그 트리거 안에 걸친 선택에만** 적용한다: 페이지의 다른 곳(예: 다른 이메일 칸)에 글자 선택이 남아 있어도 ⓘ·시계·"표시 안내"·이메일 칸을 누르면 열린다(구현 리뷰 2회차 D2-1 — 다른 곳 선택 때문에 375 "표시 안내"·시계 누르기가 열리지 않던 결함 수정, 명세 8.2절 "누르기로 열린다" 충족). ⓘ 버튼·터치 누르기는 기본 동작을 막고 열림을 직접 토글한다(구현 리뷰 1회차 D-5).
- **375 "표시 안내"**: 보일 때/숨길 때·문구 상수 공유는 같음. 줄 순서는 도구 줄 → 적용 줄(있을 때) → 안내 줄 → 첫 카드(인계서 3.8.1).
- **표↔카드 전환 경계**: JS 규칙을 "`@container/admin` 콘텐츠 상자 폭(`ResizeObserver contentRect`, `getBoundingClientRect` 아님)이 730 미만이면 카드 목록"으로 맞춘다(729/730 경계). 폭이 729.5처럼 소수일 때 JS와 CSS 배치가 어긋나지 않게 하고, 전환 때 열린 툴팁을 닫고 초점은 목록 상자로 옮긴다.
- **카드 목록 이메일 복사**: 카드 이메일에도 `select-text`를 붙인다(인계서 3.8에 없던 항목).
- 표 이메일 칸(U1, 인계서 v1.1 3.7.1): `min-w-0 truncate` 한 줄. `scrollWidth > clientWidth`(ResizeObserver로 폭·데이터 변화 때 다시 판단. **관찰 대상은 콜백 ref로 받은 지금 붙어 있는 글자 요소** — 말줄임 판정 뒤 툴팁 트리거로 감싸면 글자 요소가 새로 만들어지므로, 고정 ref로 옛 요소를 관찰하면 떨어진 요소의 크기 0 알림으로 판정이 풀린다. 떨어진 요소의 알림은 무시한다, 구현 리뷰 1회차 D-5)인 **말줄임된 칸에만** `EmailTip`을 붙인다(PM 채택). 마우스 올림 300ms 뒤·키보드 초점 즉시·누르기 즉시 열림(다시 누르면 닫힘), Esc·초점 이탈·바깥 누르기·스크롤·목록 갱신 때 닫힘, 한 번에 하나. 말줄임된 칸만 `tabIndex=0`. `title` 속성은 쓰지 않는다. 제품 `body`에 `select-none`이 걸려 있으므로 이메일 글자와 툴팁 글자에 `select-text`를 붙여 복사 시 전체 문자열이 복사되게 한다(말줄임은 CSS라 DOM에는 전체 주소). 1920(본문 최대 너비)에서는 64자 기준 주소가 열 폭 512·글자 칸 451px 안(글자 408px)에 들어가 말줄임·툴팁·Tab 정지가 없다(인계서 v1.1 실측, 열 폭 변경 불필요).
- 본문 최대 너비 1440px(여백 포함), 페이지 자체 세로 스크롤, 아래 여백 104px(1400px 미만)으로 하단 바 가림 방지.

## 9. 화면 대응표 (인계서 구역·부품 → 구현)

**기준(D-13):** 치수·색·문구는 인계서 v1.1이 기준이다. 이 설계에 풀어 쓴 값이 인계서와 다르면 인계서를 따르고, 구현 중 차이를 발견하면 PM에 알린다.

| 인계서 구역·부품 | 구현 컴포넌트 | 공통 / 관리자 전용 / 기존 |
|---|---|---|
| 셸(Sidebar·Header·하단 바) | `Sidebar`(Admin 메뉴 추가), `AppLayout`(헤더 제목), `MobileBottomNavBar` | 기존 수정·기존 |
| 인증 복구 로딩 | `AuthProvider` | 기존 |
| 권한 없음 | `admin/ForbiddenState` = `Notice` forbidden + 버튼 | 공통 Notice 사용 |
| 페이지 머리 `PageHeader`·`RefreshClock` | `admin/PageHeader`, `admin/RefreshClock`(Spinner·HelpTip 사용) | 관리자 전용 |
| 구역 머리 `SectionHeader` | `admin/SectionHeader`(lucide 아이콘·HelpTip) | 관리자 전용 |
| ⓘ `HelpTip` | `ui/HelpTip` | **공통 신규** |
| 카드 `StatCard` | `admin/StatCard`(값·분수·막대·대기 배지·분모 0 이유) | 관리자 전용 |
| 기간 버튼 `PeriodSegment` | `admin/PeriodSegment` | 관리자 전용 |
| 차트 `DailyChart` | `admin/DailyChart`(SVG) | 관리자 전용 |
| 회원 목록 도구 `MemberToolbar` | `admin/MemberToolbar` = `ui/SearchPill` + `useInstantSearch` + `SortDropdown size="md"` + `ui/FilterChip` ×3 + 적용 줄 | 공통 신규·공통 확장 조합 |
| 검색 범위 메뉴(전체·이메일·닉네임) | `SortDropdown size="md"` + 범위 버튼 `renderTrigger`(메뉴 폭 132, 8.6절) | 공통 확장 |
| 회원 표 `MemberTable`(S5) | `admin/MemberTable`(colgroup 고정 폭, 열 머리 정렬 버튼, `EmailCell`) | 관리자 전용 |
| 이메일 전체 주소 툴팁 `EmailTip`(인계서 v1.1) | `ui/HelpTip`의 "트리거 = 글자" 변형 + 말줄임 판정 훅 | 공통 바탕 + 관리자 사용 |
| 카드 목록 위 "표시 안내" `CardListLegend`(인계서 v1.1) | `admin/CardListLegend`(HelpTip 사용, 문구 상수는 표 머리 ⓘ와 공유) | 관리자 전용 |
| 회원 카드 목록 | `admin/MemberCardList` | 관리자 전용 |
| 0건 화면 | `admin/MemberEmpty`(`person_search` + "조건에 맞는 회원이 없습니다." + 실명 안내 조건부 + "검색·필터 모두 지우기", 표 상자 안, 바닥 없음, 8.6절) | 관리자 전용 |
| `LastActivity`·`StatusPill`·`MemberAvatar` | `admin/cells/*` | 관리자 전용 |
| 페이지 바닥 `MemberPager` | `ui/Pager`(총 N명·이전·p/N·다음, 초점 규칙) | **공통 신규** |
| 골격 `AreaSkeleton` 4종 | `ui/Skeleton` + `admin/skeletons` | 공통 신규 + 관리자 배치 |
| 영역 오류 `AreaError`·전체 실패 `AllFailNotice`·데이터 없음 | `Notice` error/info + 고정 문구 | 공통 Notice |
| 관리자 버튼 32·28px | `admin/buttons.ts` 상수 | 관리자 전용(달력 SMALL_BUTTON과 크기 다름) |
| 관리자 전용 색 값(표 머리·행 hover·골격·상태 알약·차트) | `admin/tokens.ts` 한 파일 | 관리자 전용(인계서 9절 추천) |

## 10. 요구·AC 매핑

| 요구·AC | 설계 위치 | 검증(11절) |
|---|---|---|
| AC-01a·b·d | 8.1·8.2절 | 화면 시험 |
| AC-01c | 3절 | HTTP+격리 PG 권한 행렬 |
| AC-02a·c | 6.3절 | 집계 정합성 통합 시험 |
| AC-02b | 8.3절 | 화면 시험 |
| AC-03a·b·c | 5.2·6.1·6.2절 | 통합 시험(자정 경계 포함) |
| AC-04a·b·c | 5.3·6.3절 | 통합 + 단위(반올림) |
| AC-05a·b | 5.4·6.4·6.5·8.9절 | 단위(마스킹) + 통합(응답 필드) + 화면(이메일 표시) |
| AC-05c·e·g | 5.4·8.6절 | 단위(useInstantSearch) + 화면 + 통합(검색 범위·특수문자) |
| AC-05d | 6.4절 | 통합 + 화면 |
| AC-05f | 6.4절(조건 조각 공유) | 통합(카드 숫자 일치) |
| AC-05h | 8.5절 | 브라우저 시험(위치 변화 0px) |
| AC-06a·b | 3.3절 | 통합(role 변경 전후 토큰) |
| AC-06b | 8.1·8.2절·12.4절 | 통합: 관리자 API 매핑이 조회 4개뿐(회원·권한 변경 경로 없음) + 화면 시험: 변경 조작 없음 + 12.4절: 운영 관리자 지정은 이번 구현·QA에서 실행하지 않음(시험 계정은 격리 DB만) |
| AC-07a·b·d | 8.2~8.4·8.8절 | 화면 시험 |
| AC-07c | 8.9절 | 브라우저 4폭×2테마 |
| AC-08a·b·c | 4·6.2절 | 통합(R 자정/중간, R = `min(first_seen_at)`, R 없음) |
| AC-09a | 6.6절(쿼리), 구현 후 API·화면 실측 | 성능 시험 + API 50회 p95(앱 포함, 11.2) + 화면 주요 표시 95백분위(격리 브라우저, 진입~네 영역 첫 표시, 30회, 11.3) |
| AC-09b | 4.4·7.5절 | 회귀 시험 |

## 11. 시험 계획

### 11.1 단위 (백엔드 JUnit / 프런트 Jest)

- `NameMasker`: 명세 2.2절 예시 전부 + 결합 문자·이모지·국기·null/빈/공백(6.5절).
- `LikeQueryNormalizer`: `%`·`_`·`*`·`\`·앞뒤 공백·빈 값. `TitleQueryNormalizer` 위임 후 기존 시험 통과.
- `KstDates`: `14:59:59Z`→전날, `15:00:00Z`→당일, 월·연 경계, N일 시작 시각.
- 비율 반올림: 71.35→71.4(HALF_UP), 2/3→66.7, 분모 0 → null + 이유.
- 7일 계산 경계(I-01): `interval '168 hours'`로 바꿨는지 확인하고, America/Los_Angeles + 일광절약 전환일을 낀 가입 자료로 "7×24시간"(직전·정각·직후) 경계를 시험.
- 접속 날짜 상태 계산(4개): R 자정/중간, R 없음, R 이전 `NOT_COLLECTED`, R 날짜 `PARTIAL`, 관측 0 `ZERO`, 그 외 `NORMAL`. 나올 수 있는 상태 값이 이 4개뿐임을 열거형으로 고정.
- **R 계산**: 행 없음 → R 없음, 행이 생기면 R = 가장 이른 `first_seen_at`(관리자·탈퇴 회원 행 포함), 같은 회원·같은 날 두 번째 쓰기가 `first_seen_at`을 바꾸지 않음.
- `AccessRecorder`: 같은 날 두 번째 요청 DB 미호출, 날짜 바뀌면 다시 기록, 쓰기 예외 → 예외 안 던짐 + 오류 로그 1줄 + 메모리 표시 해제, 대기열 넘침 → 오류 로그 1줄. 로그 문자열에 회원 ID·이메일·검색어가 없음(로그 캡처로 확인).
- **I-03: 시드가 R 시각을 함께 고정** — R은 시드 접속 행의 가장 이른 `first_seen_at`이므로, 시드/픽스처마다 의도한 R(예: 2026-12-22 15:40 KST)을 가장 이른 행의 `first_seen_at`으로 명시한다.
- **I-04: 기간 머리 날짜 범위의 출처**(성공한 ② 또는 ③의 from/to, 둘 다 실패·로딩이면 숨김) 단위/화면 시험.
- 프런트: `useInstantSearch`(250ms·Enter·조합 중 Enter 무시·같은 값 생략·공백만→없음), `Pager`(비활성·초점 이동), `adminRetry`, 시계 기준 시각 선택 규칙, 새로고침·다시 시도 로딩 규칙(D-02), 목록 조건 변경 로딩 규칙(D-11), 0건 실명 안내 조건(M-01: 검색어 있음 + 전체 → 안내 있음, 검색어 있음 + 닉네임 → 안내 있음, 검색어 있음 + 이메일 → 안내 없음, 검색어 없이 필터만 0건 → 안내 없음), "기록 시작" 점선 x 위치 계산(D2-01: 마지막 `NOT_COLLECTED` 칸 오른쪽 끝, 전부 미수집이면 선 없음), SortDropdown 기본값 렌더 불변.

### 11.2 실제 HTTP + 격리 PostgreSQL 통합 (`@Tag("pg-it")`, 기존 `pgIntegrationTest` 작업·`PgItGuard` 방식)

- 시드: 인계서 8.1절 가짜 데이터(회원 48·차단 3·관리자 2·긴 이메일·실명 없음 등) + 경계 자료. Clock 고정 2027-01-08 14:32:05 KST.
- **권한 행렬:** 4개 API × (토큰 없음 401 A001 / 만료 401 A002 / 위조 401 A003 / ROLE_USER 403 A005 / ROLE_ADMIN 200), 응답 본문에 data 없음 확인. 별도 컨트롤러 시험으로 메서드 보안 거부(`AccessDeniedException`)가 관리자 예외 처리에서 403 A005가 되는지(500 아님) 확인.
- **관리자 제외:** 관리자 2명의 접속을 넣고 고정 카드·일별 접속자에서 빠짐, 가입자·저장·목록에는 포함. 관리자→일반 role 변경 후 같은 날짜 접속자 수 증가 확인(조회 시점 기준). "최근 7일 접속" 필터 결과 수 = 최근 7일 접속자 카드(AC-05f), "최근 7일 가입" = 7일 기간 신규 가입.
- **R 이전 미수집:** R 이전 날짜 `NOT_COLLECTED`·count null, R 날짜 `PARTIAL`, R 자정이면 `PARTIAL` 없음, 사건 없는 날짜 `ZERO`. 응답의 `access.state` 값이 4개 중 하나뿐.
- **자정 경계:** 가입·저장 `14:59:59Z`/`15:00:00Z` 두 건이 전날/당일 일별 값으로 나뉨, JVM 시간대 UTC·Asia/Seoul·America/Los_Angeles에서 같은 결과(기존 `pgItJvmTimezone` 속성 사용). 7일 경계는 `168 hours` 기준(I-01).
- **R 없음 → 첫 접속**: 접속 행 0이면 `collectionStartedAt: null`·전부 `NOT_COLLECTED`, 첫 인증 요청 뒤 `collectionStartedAt` = 그 행의 `first_seen_at`(R-01).
- **탈퇴 제외·차단 포함:** 탈퇴 회원의 가입·저장·접속·목록 모두 제외, 차단 회원은 목록·집계 포함, 차단 필터에 관리자 차단 회원 포함.
- **마스킹:** 목록 응답 JSON 전체에 시드 실명 원문 문자열이 없음, 예시별 `maskedName`.
- **검색:** `%`·`_`·`*` 일반 문자, 대소문자 무시, 범위별(이메일만·닉네임만·둘 다), 실명으로 검색 0건.
- **필터 조합 AND:** 3개 필터 각각·쌍·셋·검색과 함께 → 수작업 기대 집합과 일치.
- **정렬 8종:** 동률 회원 ID 내림차순, 활동 없음 양방향 마지막, 마지막 활동 출처 섞여도 표시 날짜로 정렬.
- **페이지:** 20/21명 경계, 2쪽 첫 `no`=21, 초과 페이지 요청 → 마지막 쪽·`pageAdjusted:true`, 0건 → `page:1,totalPages:0`.
- **부풀림·삭제:** 태그 여러 개 저장 건이 1건으로, 삭제 폴더 잔류 저장 건 S 제외·H 포함, 다른 회원 소유 폴더에 든 저장 건 제외, 미분류 생성 부작용 없음(조회 전후 폴더 수 동일).
- **활성화:** 가입 전 저장 제외, 첫 저장이 기간 밖·삭제 후에도 인정, 가입+7일 직전·정각·직후, 7일 미경과 대기, 분모 0 두 이유.
- **관리자 API는 조회 4개뿐:** 컨트롤러 매핑 목록을 시험으로 고정한다(회원·권한 변경 경로 없음, AC-06b). 관리자 화면에 회원/권한 변경 조작이 없음을 화면 시험으로 확인.
- **운영 관리자 지정:** 이번 구현·내부 QA·사용자 QA에서는 실행하지 않는다(시험 계정은 격리 DB만, 12.4절은 배포 승인 때 별도 항목).
- **접속 기록 실패가 로그인에 영향 없음:** 시험 스키마에서 `member_daily_access` 이름을 바꿔 쓰기가 실패하게 한 상태(또는 쓰기 부품이 예외를 던지게 바꾼 시험 설정)에서 `/api/auth/refresh`·일반 API가 200이고 결과가 같음, 서버 오류 로그 1줄(개인정보 없음)이 남고 DB에는 실패 기록을 쓰지 않음. 기록 정상 상태에서 같은 회원 동시 요청 20개 → 행 1개.
- **기록 시점:** refresh 성공 1행, refresh 실패(401) 0행, 401·403 요청 0행, logout 0행, 일반 인증 API 1행, 관리자 API도 1행(집계에서만 제외).
- **기존 API 회귀:** 북마크·폴더·태그·달력·auth 대표 요청이 접속 기록 추가 전후로 같은 응답(AC-09b).
- **성능:** 같은 시드 + 회원당 저장 수천 건 규모에서 API별 50회 p95(앱 포함) 기록. 판정은 명세 Q-06 화면 3초 기준이며, API p95 1초는 참고 목표, 중대량 조회(90일 기간 등)는 API p95 2초까지 허용한다(사용자 결정 기록 2026-12-12 15:5x KST 「성능 기준 완화」). 시험 실패 기준 2,000ms. 결과는 데이터 규모·서버 CPU·측정 전후 부하·DB 버전·격리 방식·측정 방식·시간대와 함께 기록한다.
  - 결과(사실, 구현 단계): 데이터 회원 50(관리자 2·차단 3·탈퇴 2)·폴더 550·저장 138,825건(활성 115,710)·접속 기록 599행, 서버 CPU 2개(호스트 공유, 측정 전후 1분 부하 약 6.8~7.8), PostgreSQL 16.15 일회용 컨테이너(tmpfs·네트워크 없음), 앱 포함 실제 HTTP API별 워밍업 5회 + 50회. 세 시간대(UTC·Asia/Seoul·America/Los_Angeles) 모두 최악 p95는 90일 기간 API 406~448ms로 실패 기준 2,000ms·참고 목표 1초 아래였다. 같은 코드·데이터에서도 호스트 부하가 16일 때는 1.2~1.3초까지 올라 값이 부하에 크게 좌우된다.

### 11.3 화면 (Jest + 실제 브라우저)

- Jest(jsdom, 목 API): 진입 상태 순서(초기화 중 요청 없음·일반 회원 요청 없음 즉시 권한 없음·관리자만 요청), 403 → 권한 없음 + 캐시 제거 **+ 사이드바 Admin 메뉴 숨김**(D-01), 최종 401 → logout·`/login` 1회·처리 중 골격 유지(D-15), 영역별 실패·전체 실패 합침·부분 복구 문구, 기간 전환 시 두 영역만 로딩, 새로고침 중 네 영역 로딩·버튼 비활성·시계 회전(D-02), 영역 오류 뒤 다시 시도 시 그 영역만 골격, 목록 조건 변경 시 300ms 이전 흐림·수 숨김·이후 골격(D-11), 늦은 응답 무시(지연 목 API로 이전 검색 결과가 나중에 와도 화면 불변), 0건 실명 안내 조건(M-01: **검색어 있음 + 범위 전체·닉네임이면 "이름(실명)은 검색되지 않습니다." 있음**, 이메일 범위면 없음, 검색어 없이 필터만 0건이면 없음), `trackEvent` 미호출·`window.dataLayer`에 검색값 없음.
- **jsdom 통과는 브라우저 동작 검증이 아니다.** 아래는 표준 QA 환경 또는 격리 브라우저(headless Chromium)에서 실제 앱·격리 DB로 확인한다:
  - 1920/1440/1280/375 × 라이트/다크, 가로 넘침 없음(`scrollWidth = clientWidth`), 하단 바 가림 없음.
  - 이메일 64자 주소: 1920 한 줄 전체·툴팁·Tab 정지 없음, 1440·1280 말줄임 + 마우스(300ms)·초점·누르기 툴팁 + `title` 없음 + 드래그 복사 시 전체 문자열(`select-text`), 375 줄바꿈·"표시 안내" ⓘ(인계서 v1.1 검수 13·25번).
  - 위치 유지: 필터 3개 켬·검색 입력·열 정렬 후 검색창/열 머리 y 변화 0(±1), 다음 쪽 후 누른 버튼 y 변화 0, 초점 이동 규칙.
  - 한글 조합 중 입력 끊김 없음, 0.25초 적용, Enter 즉시.
  - 브라우저 시간대를 America/Los_Angeles·UTC로 바꿔 범위·축·툴팁·가입일·마지막 활동일이 같은지 확인(R-05).
  - "기록 시작" 점선 위치(D2-01): 30일, R=2026-12-22 15:40 KST(인계서 가짜 데이터) → 점선이 12-21 칸과 12-22 칸 사이(마지막 미수집 칸 오른쪽 끝)에 있고 "기록 시작" 글자가 선 오른쪽에 있다. 기간 첫날 왼쪽에는 선이 없다.
  - 화면 주요 표시 95백분위(AC-09a): 격리 브라우저 30회, `/admin` 진입~네 영역 첫 표시까지, 측정 위치(격리 환경 호스트)·네트워크 조건(제한 여부)을 함께 기록하고 3초 기준으로 판정한다.
    - 결과(사실, 내부 QA): 표준 QA 환경, 1920 폭, 관리자 로그인 상태, 데이터 회원 50·폴더 110·저장 391행·접속 기록 246행, 테스트 호스트 내부망 측정(공개 터널 미경유), 호스트 부하 4.6~7.4. 캐시 비운 첫 진입 5회 p95 1,773ms, 일반 재진입 25회 p95 2,571ms, 30회 최대 2,794ms로 3초 아래였다.
- 목록 조건 변경 로딩: 300ms 이전 흐림·수 숨김, 이후 골격, 0건이면 바닥 없음(D-11).
- **공통화한 기존 화면 디자인 검수(D-16·R-07):** 7.4절 방법으로 기준값 측정 → 변경 후 같은 스크립트 재측정 → 차이 0(±0px) 대조(My Links 범위·메뉴·필터 줄, RightPanel·폴더 정렬, 달력 Notice 3종, 1920·1440·375 × 라이트/다크).
- 디자인 검수: 인계서 v1.1 8.2절 비교 26항목(13·25·26 포함, 24항목은 v1 기준). 11.3절 화면 확인 + 디자이너 검수 항목으로 확인한다.
- **공통화한 기존 화면 회귀(7.5절):** My Links(검색·범위 메뉴·폴더 정렬·필터 칩)·RightPanel 정렬·Dashboard 달력(안내 상자·오류·권한)·사이드바·헤더를 바꾸기 전 화면과 비교, 기존 Jest 전부 통과.

### 11.4 증거와 기록

- 명령·결과는 기능 작업 기록에 남기고, Gradle 캐시(UP-TO-DATE) 결과는 새 실행으로 보고하지 않는다(`--rerun-tasks`).

## 12. 구현 단위·변경 파일·회귀·롤백·운영 조치

### 12.1 구현 단위 (각 단위가 독립 검증 가능)

| # | 단위 | 완료 조건 |
|---|---|---|
| U1 | 권한: SecurityConfig `/api/admin/**`, 관리자 컨트롤러 골격(빈 응답) + 403/400 예외 처리 | 권한 행렬 HTTP 시험 통과, 기존 API 회귀 통과 |
| U2 | 공통 백엔드 유틸: KstDates·LikeQueryNormalizer(+Title 위임)·NameMasker | 단위 시험 통과, `TitleQueryNormalizerTest` 통과 |
| U3 | 접속 기록: DDL(테이블 1개, 증분 SQL·init 반영), 인터셉터·로그인·갱신 기록, 비동기 쓰기, 실패 시 오류 로그, R 계산 | 기록 시점·중복·실패 격리 통합 시험 통과, 로그인·갱신 회귀 통과 |
| U4 | 집계 API: overview·period·activation | 집계 정합성·자정·R·관리자 제외 통합 시험 통과 |
| U5 | 회원 목록 API | 검색·필터·정렬·페이지·마스킹·부풀림 통합 시험 통과, 성능 실측 기록 |
| U6 | 공통 프런트 부품: SortDropdown 옵션, Notice 이동, SearchPill·useInstantSearch·FilterChip·Pager·HelpTip·Skeleton·protectedSession·useElementWidth·useIsAdmin | 단위 시험 + 기존 Jest 전부 통과(회귀) |
| U7 | 셸: 라우트·Sidebar·AppLayout·권한 없음 | 진입 상태 Jest 통과 |
| U8 | 관리자 화면: 네 영역·차트·목록·위치 유지·반응형 | 화면 Jest 통과 + 브라우저 확인 |
| U9 | 표준 QA 반영·내부 화면 QA·디자인 검수 | 자동 검증 세트·디자인 비교 통과 후 사용자 QA 링크 |

순서: U1 → U2 → U3 → U4 → U5 → U6 → U7 → U8 → U9. 백엔드(U1~U5)와 프런트(U6~U8)는 API 계약 고정 후 병행할 수 있으나 개발자 1명이므로 순서대로 한다.

### 12.2 변경 파일 예상 (A안 기준)

설계 시점의 예상 목록이다. 실제 변경 파일은 PR의 커밋 목록을 기준으로 한다(구현에서 시험 파일·회귀 스냅샷 등이 더해졌다).

- 백엔드 신규: `admin/controller/AdminController.java`, `admin/controller/dto/*`, `admin/controller/AdminExceptionHandler.java`, `admin/service/AdminDashboardService.java`, `admin/service/AccessDayStateCalculator.java`, `admin/dao/AdminDao.java`·`MybatisAdminDao.java`, `admin/access/{AccessRecordInterceptor,AccessRecorder,AccessLogWriter}.java`, `admin/error/AdminErrorCode.java`·`AdminException.java`, `common/time/KstDates.java`, `common/support/{LikeQueryNormalizer,NameMasker}.java`, `resources/mapper/admin-dashboard-mapper.xml`, `resources/mapper/access-log-mapper.xml`, `resources/db/admin_access_log_incremental.sql`.
- 백엔드 수정: `SecurityConfig.java`(1줄), `WebMvcConfig.java`(인터셉터 등록), `AuthController.java`·`ExtensionAuthController.java`·`OAuth2SuccessHandler.java`(기록 호출 1줄씩), `TitleQueryNormalizer.java`(위임), `init_postgres.sql`·`deploy/prod/db/init_postgres.sql`(DDL 추가), `application.properties`(관리자 매퍼 로그 INFO, 비동기 설정).
- 백엔드 시험 신규: 단위 5~6개, HTTP 권한 시험, pg-it 통합 시험 2~3개.
- 프런트 신규: `app/admin/{layout,page}.tsx`, `components/admin/**`, `components/ui/{SearchPill,FilterChip,Pager,HelpTip,Skeleton,notice}.tsx`, `lib/hooks/{useInstantSearch,useElementWidth}.ts`, `lib/query/protectedSession.ts`, `lib/auth/useIsAdmin.ts`, `lib/api/adminApi.ts`, `lib/types/admin.ts`, 각 시험 파일.
- 프런트 수정: `components/ui/SortDropdown.tsx`, `components/dashboard/calendar/ui.tsx`(재수출), `components/layout/{Sidebar,AppLayout}.tsx`, `eslint.config.mjs`(관리자 폴더 import 제한).

### 12.3 회귀 범위

로그인(웹·확장)·토큰 갱신·로그아웃, 모든 인증 API(인터셉터 추가), 권한 설정, My Links 검색 범위 메뉴·폴더 정렬, RightPanel 정렬, Dashboard 달력 안내·오류·권한 상태, 사이드바(데스크톱·드로어)·헤더 제목, 하단 바.

### 12.4 운영 반영 때 사용자 조치 (배포 승인 항목, 이번 승인 범위 아님)

1. 운영 DB 백업 확인.
2. 증분 SQL(`admin_access_log_incremental.sql`) 운영 DB 적용 승인·실행(운영 담당 또는 사용자).
3. 앱 배포(머지·배포 승인).
4. 관리자 계정 지정: 대상 계정 1개를 `UPDATE member SET role = 'ROLE_ADMIN' WHERE member_id = ?` 로 변경(운영 DB 변경 승인 필요) → 대상 계정 재로그인 → `/admin` 접근 확인.
5. 배포 후 첫 로그인 뒤 `member_daily_access`에 행이 생겼는지 확인(가장 이른 `first_seen_at`이 R, 이후 화면 ⓘ에 표시).

### 12.5 롤백

- 앱: 이전 이미지로 되돌림. 새 테이블은 남겨 둠(4.8절). 관리자 role은 남아 있어도 이전 버전에는 관리자 API가 없으므로 영향 없음.
- 관리자 지정 취소: `role = 'ROLE_USER'`로 되돌림(재로그인 후 반영, Q-05).
- 프런트 공통 부품 변경 문제: SortDropdown·Notice 변경 커밋만 되돌릴 수 있게 커밋을 나눈다.
- 이번 설계 문서의 결정 상태(1부와 같음): Q-08 A안(승인됨), Q-12 1차 무기한 보관(승인됨, 개인정보), DB 구조 변경 범위 새 테이블 1개 + 증분 SQL 1개(승인됨, 2026-12-12), Q-11 추가하지 않음(직원 간 결정 완료), Q-10 증분 SQL 수동 적용(배포 승인 때, 이번 승인 아님).

# 참고

## 확인한 사실과 추정의 구분

- 확인(정적 코드·파일): 2절 표 전부, 격리 DB 실측 수치(6.6절), 의미 확인 쿼리 결과(6.1·6.4절).
- 추정·미확인: 운영 서버 사양·실제 데이터 규모·운영 DB 세션 시간대·GTM 컨테이너 자동 수집 설정·운영 토큰 만료 시간(환경 변수). 이 값들에 의존하는 판단은 구현 후 실측 또는 사용자 확인으로 넘긴다.
- 설계 단계(v0.4까지)에서 실행하지 않은 것: 제품 코드 빌드·테스트, 앱을 포함한 API·화면 지연 측정. 이는 구현 단계에서 실행했다(결과 요약 1부·11.2·11.3절, 상세는 기능 작업 기록).

## 변경 이력

| 버전·일자 | 내용 | 상태 |
|---|---|---|
| v0.1 · 2026-12-12 KST | 첫 초안. 권한 결함(TD-01) 확인, 접속 기록·API 4개·집계 쿼리·공통화 검토·프런트·시험·구현 단위, 격리 PostgreSQL 실측 | Draft, 기획·디자인 검토 대기 |
| v0.2 · 2026-12-12 KST | 검토 1회차 반영: A-01 성능 문구(DB 쿼리만·화면 95백분위 측정 계획)·A-02 DB 구조 변경 범위 행 추가 / R-01~R-08(8.8 R 없음 경계, 새로고침·다시 시도·목록 변경 로딩, 실패 날짜 관측 0명, AC-06b 검증, 브라우저 시간대 시험, 0건 실명 안내 조건, 255자 maxLength, 범위 메뉴 대응) / D-01(403 시 Admin 메뉴 숨김)·D-02(로딩 규칙)·D-03(대응표 2행)·D-04(검수 26항목)·D-05(SortDropdown md 값·분기)·D-06(EmailTip 트리거 span·닫힘 150ms·폭 480)·D-07(730 미만 경계)·D-08(기록 시작 점선 조건)·D-10(열 머리 정렬)·D-11(목록 로딩 흐림 규칙)·D-12(표시 안내 줄 순서)·D-13(인계서 정본)·D-14(카드 이메일 select-text)·D-15(401 처리 중 골격)·D-16(기준값 측정 대조) / I-01(`168 hours`)·I-03(시드 R 고정)·I-04(기간 머리 출처) | 검토 1회차 전 항목 반영, 남은 사용자 결정 Q-08·Q-12·Q-10(배포 때) |
| v0.3 · 2026-12-12 KST | 검토 2회차 반영: M-01(8.6 0건 실명 안내 조건 괄호 정정 + 11.1·11.3 시험) / M-02(6.2·6.3 실패 날짜 별도 조회로 관측 0명도 INCOMPLETE + 11.2 시험) / M-03(1부 결정 표에 Q-08·Q-12·DB 구조 범위 3건 "사용자 확인 대기", Q-10·Q-11 참고로 분리, 38행 "인정한다" 정정, 0절 남은 결정 3건·옛 Q-12 행 삭제, 4.7절 갱신) / D2-01(8.7 기록 시작 점선 = 마지막 미수집 칸 오른쪽 끝 + 11.3 화면 확인) / D-03(9절 0건 화면·검색 범위 메뉴 행)·D-13(9절 인계서 기준 문장) / 후속: 1부 표 정리·"기존 화면 변경 2건뿐", 0절·7.2 깨진 표 정리, 8.6·10·12.5 중복 삭제, 8.8·8.9 조각 문구 정리, 4.5 상태 갱신, 6.3 `168 hours`, 6.6 "DB 쿼리 기준", 8.3 `aria-disabled`, 11.3 화면 95백분위 항목·7.4 참조 | 남은 사용자 결정 Q-08·Q-12·DB 구조 범위(모두 사용자 확인 대기), Q-10은 배포 승인 때 |
| v0.4 · 2026-12-12 KST | 사용자 기술 설계 승인 반영(사용자 결정 기록 「기술 설계 승인 (접속 기록 테이블 1개로 축소)」): 1부·0절 세 결정 승인됨(Q-08 A안, Q-12 1차 무기한, DB 구조 테이블 1개) / 4.1 DDL 테이블 1개(`first_seen_at` 앱 Clock 값) / 4.4 기록 실패는 서버 오류 로그만 / 4.5 R = `min(first_seen_at)` / 4.8·12.4 운영 순서·롤백 / 5.1·5.2 상태 값 4개 / 6.2 네 상태, 6.3 일별 접속자·R 쿼리 / 6.6 재측정 안 함 사유 / 8.7·8.8 차트 4상태·R 없음 / 10·11 시험 / 12.1·12.2 구현 단위·파일 | 사용자 승인 완료, 남은 사용자 결정 없음 |
| v0.4.1 · 2026-12-12~13 KST | 구현 리뷰 반영(개발): 8.5 존재하지 않는 절(“8.11절 계산·1초/200ms 기준”)을 가리키던 문장 삭제·판정 기준을 인계서 §8.2-19 위치 유지(±1)로 명시(구현 리뷰 1회차 R-8) / 8.6 적용 검색어가 없으면 범위 변경으로 조회하지 않음(`effectiveMemberQuery`, 구현 리뷰 1회차 F-1) / 8.9 이메일 툴팁 닫힘 = Radix 기본 동작(150ms 지연 없음), 글자 트리거 pointerdown 허용, 콜백 ref 관찰(R-8·D-5). PR 전 정리(기획): 머리말을 승인 상태로 갱신(“로컬 전용” 등 옛 상태 정리), 저장소 밖 작업 경로·문서 해시 나열·시험 컨테이너 이름을 “기능 작업 기록” 표현으로 일반화, 기준 커밋 짧은 표기 / 1부·6.6·11.2 성능 판정 기준(사용자 결정 2026-12-12 15:5x) 반영과 구현 후 실측 결과(11.2·11.3) 요약 / 8.9 누르기 판단 범위(구현 리뷰 2회차 D2-1) / 0절 Q-07·Q-09·Q-13 상태를 “v0.4 승인에 포함”으로, 2.3 배포 경로·4.1·4.8·12.2·참고의 설계 단계 문장을 구현 후 사실로 정리 | 승인 계약 변경 없음(승인 기준 v0.4 유지). PM 대조 필요(문서 정리·기결정 반영만) |
