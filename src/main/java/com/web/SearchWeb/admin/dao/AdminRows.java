package com.web.SearchWeb.admin.dao;

import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDate;
import java.time.OffsetDateTime;

/** MyBatis 결과 행 모음 (관리자 조회 전용, 외부 노출 DTO 아님). */
public final class AdminRows {

    private AdminRows() {
    }

    /** ① 현재 현황 한 행. 접속자 수는 접속 기록 시작 R 이후 관측 인원(관리자·탈퇴 제외). */
    @Getter
    @Setter
    @NoArgsConstructor
    public static class OverviewRow {
        private long totalMembers;
        private long keptLinks;
        private OffsetDateTime collectionStartedAt;
        private long activeToday;
        private long active7;
        private long active30;
    }

    /** 날짜별 수(신규 가입·저장 횟수·접속자). */
    @Getter
    @Setter
    @NoArgsConstructor
    public static class DailyCountRow {
        private LocalDate kstDate;
        private long count;
    }

    /** ③ 활성화 한 행. */
    @Getter
    @Setter
    @NoArgsConstructor
    public static class ActivationRow {
        private long cohortSize;
        private long firstSave;
        private long cohort7;
        private long sevenDaySave;
    }

    /** ④ 회원 목록 한 행. memberName 은 서비스에서 마스킹 직후 버린다. */
    @Getter
    @Setter
    @NoArgsConstructor
    public static class MemberRow {
        private long memberId;
        private String email;
        private String memberName;
        private String nickName;
        private OffsetDateTime createdAt;
        private String status;
        private long keptLinks;
        private long folderCount;
        private LocalDate lastActivityDate;
        private String lastActivitySource;
    }
}
