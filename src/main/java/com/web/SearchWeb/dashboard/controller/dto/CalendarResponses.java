package com.web.SearchWeb.dashboard.controller.dto;

import java.util.List;

/**
 * 대시보드 달력 API 응답 DTO. 날짜는 yyyy-MM-dd, 시각은 KST offset ISO 문자열로 직렬화한다.
 */
public final class CalendarResponses {

    private CalendarResponses() {
    }

    /** 달력 조회 범위. timezone 은 Asia/Seoul, 날짜 3개 모두 서버 KST 기준. */
    public record RangeResponse(String timezone, String minDate, String maxDate, String today) {
    }

    /**
     * @param hostsAvailable 대표 사이트 계산용 서버 파서가 설정되어 있는지. false 이면 각 날짜 sites/hasMoreSites 는 null(미확인).
     */
    public record SummaryResponse(String from, String to, boolean hostsAvailable, List<Day> days) {
    }

    /**
     * 날짜별 요약. 오늘 이후 날짜는 count 0·대표 사이트 없음.
     * @param sites 최신 저장순 고유 사이트 최대 4개
     * @param hasMoreSites 다섯 번째 고유 사이트가 있는지
     */
    public record Day(String date, long count, List<Site> sites, Boolean hasMoreSites) {
    }

    /** host=null 은 실제 파싱 불가 건(건별 기본 아이콘). */
    public record Site(String host, String faviconUrl) {
    }

    /**
     * @param totalCount 커서와 무관한 같은 조건 전체 건수
     * @param nextCursor 다음 페이지 커서, hasMore 가 false 이면 null
     */
    public record DayLinksResponse(String date, long totalCount, boolean hostsAvailable, List<Item> items,
                                   String nextCursor, boolean hasMore) {
    }

    /**
     * 목록 항목. domain·host 는 같은 정규화 호스트(확인 불가면 null, 이때 faviconUrl 도 null).
     * @param createdAt 저장 시각, KST offset ISO 문자열
     */
    public record Item(long bookmarkId, String title, String url, String domain, String host, String faviconUrl,
                       String createdAt, Folder folder, List<String> tags) {
    }

    public record Folder(long folderId, String folderName, String folderType) {
    }

    /** 폴더 칩 목록. totalCount 는 폴더별 count 의 합. */
    public record DayFoldersResponse(String date, long totalCount, List<FolderCount> folders) {
    }

    public record FolderCount(long folderId, String folderName, String folderType, long count) {
    }
}
