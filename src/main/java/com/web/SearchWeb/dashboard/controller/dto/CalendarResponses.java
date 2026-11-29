package com.web.SearchWeb.dashboard.controller.dto;

import java.util.List;

/**
 * 대시보드 달력 API 응답 DTO. 날짜는 yyyy-MM-dd, 시각은 KST offset ISO 문자열로 직렬화한다.
 */
public final class CalendarResponses {

    private CalendarResponses() {
    }

    public record RangeResponse(String timezone, String minDate, String maxDate, String today) {
    }

    /**
     * @param hostsAvailable 대표 사이트 계산용 서버 파서가 설정되어 있는지. false 이면 각 날짜 sites/hasMoreSites 는 null(미확인).
     */
    public record SummaryResponse(String from, String to, boolean hostsAvailable, List<Day> days) {
    }

    public record Day(String date, long count, List<Site> sites, Boolean hasMoreSites) {
    }

    /** host=null 은 실제 파싱 불가 건(건별 기본 아이콘). */
    public record Site(String host, String faviconUrl) {
    }

    public record DayLinksResponse(String date, long totalCount, boolean hostsAvailable, List<Item> items,
                                   String nextCursor, boolean hasMore) {
    }

    public record Item(long bookmarkId, String title, String url, String domain, String host, String faviconUrl,
                       String createdAt, Folder folder, List<String> tags) {
    }

    public record Folder(long folderId, String folderName, String folderType) {
    }

    public record DayFoldersResponse(String date, long totalCount, List<FolderCount> folders) {
    }

    public record FolderCount(long folderId, String folderName, String folderType, long count) {
    }
}
