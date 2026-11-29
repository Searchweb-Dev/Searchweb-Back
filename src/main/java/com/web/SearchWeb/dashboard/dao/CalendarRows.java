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
        private LocalDate kstDate;
        private Long bookmarkId;
        private OffsetDateTime createdAt;
        private String originalUrl;
        private String faviconUrl;
    }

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

    @Getter
    @Setter
    @NoArgsConstructor
    public static class TagRow {
        private Long bookmarkId;
        private String tagName;
    }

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
