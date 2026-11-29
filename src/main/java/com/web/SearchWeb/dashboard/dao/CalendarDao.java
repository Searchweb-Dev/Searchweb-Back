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

    List<CalendarRows.SummaryRow> selectSummaryCandidates(@Param("memberId") Long memberId,
                                                         @Param("fromTs") OffsetDateTime fromTs,
                                                         @Param("toTs") OffsetDateTime toTs,
                                                         @Param("query") String query);

    List<CalendarRows.DayLinkRow> selectDayLinks(@Param("memberId") Long memberId,
                                                @Param("fromTs") OffsetDateTime fromTs,
                                                @Param("toTs") OffsetDateTime toTs,
                                                @Param("query") String query,
                                                @Param("folderId") Long folderId,
                                                @Param("cursorCreatedAt") OffsetDateTime cursorCreatedAt,
                                                @Param("cursorId") Long cursorId,
                                                @Param("limit") int limit);

    long countDayLinks(@Param("memberId") Long memberId,
                       @Param("fromTs") OffsetDateTime fromTs,
                       @Param("toTs") OffsetDateTime toTs,
                       @Param("query") String query,
                       @Param("folderId") Long folderId);

    List<CalendarRows.TagRow> selectTagsForBookmarks(@Param("memberId") Long memberId,
                                                     @Param("bookmarkIds") List<Long> bookmarkIds);

    List<CalendarRows.FolderCountRow> selectDayFolderCounts(@Param("memberId") Long memberId,
                                                            @Param("fromTs") OffsetDateTime fromTs,
                                                            @Param("toTs") OffsetDateTime toTs,
                                                            @Param("query") String query);

    /** 활성 폴더의 소유자 ID, 없거나 삭제된 폴더면 null. */
    Long selectActiveFolderOwner(@Param("folderId") Long folderId);
}
