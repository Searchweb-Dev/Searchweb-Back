package com.web.SearchWeb.dashboard.dao;

import org.apache.ibatis.annotations.Param;

import java.time.OffsetDateTime;
import java.util.List;

/**
 * 대시보드 달력 조회 (mapper/dashboard-calendar-mapper.xml).
 * 모든 조회는 본인 활성 폴더 + 본인 활성 저장 건 + [fromTs, toTs) KST 반열린 구간을 공통 조건으로 사용한다.
 * query 는 TitleQueryNormalizer 로 이스케이프된 값 또는 null.
 */
public interface CalendarDao {

    // 기간 요약 집계 후보 조회 (매칭 행 전체, 최신 저장순)
    List<CalendarRows.SummaryRow> selectSummaryCandidates(@Param("memberId") Long memberId,
                                                         @Param("fromTs") OffsetDateTime fromTs,
                                                         @Param("toTs") OffsetDateTime toTs,
                                                         @Param("query") String query);

    // 날짜 목록 한 페이지 조회 (커서 이후 행, 최신 저장순, limit 건)
    List<CalendarRows.DayLinkRow> selectDayLinks(@Param("memberId") Long memberId,
                                                @Param("fromTs") OffsetDateTime fromTs,
                                                @Param("toTs") OffsetDateTime toTs,
                                                @Param("query") String query,
                                                @Param("folderId") Long folderId,
                                                @Param("cursorCreatedAt") OffsetDateTime cursorCreatedAt,
                                                @Param("cursorId") Long cursorId,
                                                @Param("limit") int limit);

    // 날짜 목록 전체 건수 조회 (커서와 무관)
    long countDayLinks(@Param("memberId") Long memberId,
                       @Param("fromTs") OffsetDateTime fromTs,
                       @Param("toTs") OffsetDateTime toTs,
                       @Param("query") String query,
                       @Param("folderId") Long folderId);

    // 페이지에 포함된 저장 건들의 태그 일괄 조회
    List<CalendarRows.TagRow> selectTagsForBookmarks(@Param("memberId") Long memberId,
                                                     @Param("bookmarkIds") List<Long> bookmarkIds);

    // 날짜의 폴더별 저장 수 조회 (그 날짜 최근 저장 폴더순)
    List<CalendarRows.FolderCountRow> selectDayFolderCounts(@Param("memberId") Long memberId,
                                                            @Param("fromTs") OffsetDateTime fromTs,
                                                            @Param("toTs") OffsetDateTime toTs,
                                                            @Param("query") String query);

    /** 활성 폴더의 소유자 ID, 없거나 삭제된 폴더면 null. */
    Long selectActiveFolderOwner(@Param("folderId") Long folderId);
}
