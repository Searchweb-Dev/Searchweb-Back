package com.web.SearchWeb.dashboard.dao;

import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDate;
import java.time.OffsetDateTime;

/** MyBatis 결과 행 모음 (대시보드 달력 전용, 외부 노출 DTO 아님). */
public final class CalendarRows {

    private CalendarRows() {
    }

    /** summary 집계 후보: 매칭 행 전건, created_at DESC, id DESC. */
    @Getter
    @Setter
    @NoArgsConstructor
    public static class SummaryRow {
        private LocalDate kstDate; // created_at 의 KST 날짜(날짜별 묶음 기준)
        private Long bookmarkId;
        private OffsetDateTime createdAt;
        private String originalUrl;
        private String faviconUrl;
    }

    /** 날짜 목록 한 행: 저장 건 + 소속 폴더. */
    @Getter
    @Setter
    @NoArgsConstructor
    public static class DayLinkRow {
        private Long bookmarkId;
        private String title;
        private String originalUrl;
        private String faviconUrl;
        private OffsetDateTime createdAt;
        private Long folderId;
        private String folderName;
        private String folderType;
    }

    /** 저장 건별 태그 이름(한 저장 건에 여러 행). */
    @Getter
    @Setter
    @NoArgsConstructor
    public static class TagRow {
        private Long bookmarkId;
        private String tagName;
    }

    /** 날짜의 폴더별 저장 수. */
    @Getter
    @Setter
    @NoArgsConstructor
    public static class FolderCountRow {
        private Long folderId;
        private String folderName;
        private String folderType;
        private Long count;
    }
}
