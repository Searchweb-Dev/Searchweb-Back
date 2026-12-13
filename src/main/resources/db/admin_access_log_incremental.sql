-- ==============================================================================
-- [관리자 이용자 현황 — 접속 기록 테이블 증분 스크립트]
-- * 기술 설계 4.1·4.8절, 사용자 승인 2026-12-12(접속 기록 테이블 1개).
-- * 새 테이블 1개만 추가한다. 기존 테이블 변경·데이터 이전·삭제는 없다.
-- * IF NOT EXISTS 로 여러 번 실행해도 안전하다.
-- * 운영 적용은 배포 승인 때 사용자 조치로 따로 승인한다(운영 순서: 백업 → 이 스크립트 → 테이블 확인 → 앱 배포).
-- ==============================================================================

-- 회원별·KST 날짜별 접속 1행. 개인 식별 정보는 회원 ID·날짜·그날 첫 기록 시각뿐(IP·기기·경로 없음).
CREATE TABLE IF NOT EXISTS "member_daily_access" (
  "member_id"     bigint      NOT NULL,
  "access_date"   date        NOT NULL,               -- KST 날짜(앱이 계산해 넣음)
  "first_seen_at" timestamptz NOT NULL,               -- 그날 첫 기록 시각(앱 Clock 값). 전체 최솟값 = 기록 시작 R
  CONSTRAINT pk_member_daily_access PRIMARY KEY ("member_id", "access_date"),
  CONSTRAINT fk_member_daily_access_member_id
    FOREIGN KEY ("member_id") REFERENCES "member"("member_id") ON DELETE CASCADE
);

-- ==============================================================================
-- [롤백 가이드]
-- 롤백은 앱만 이전 버전으로 되돌린다. 이전 버전은 이 테이블을 쓰지 않으므로 남겨 둔다(접속 이력 보존).
-- 테이블 삭제(DROP TABLE member_daily_access)는 접속 이력 손실이므로 사용자 확인 후에만 한다.
-- ==============================================================================
