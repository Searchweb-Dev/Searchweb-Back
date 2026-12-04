package com.web.SearchWeb.dashboard.dao;

import org.apache.ibatis.session.SqlSession;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Repository;

import java.time.OffsetDateTime;
import java.util.List;

/**
 * MybatisCalendarDao
 * - CalendarDao 의 MyBatis 구현 (mapper/dashboard-calendar-mapper.xml 위임)
 */
@Repository
public class MybatisCalendarDao implements CalendarDao {

    private final CalendarDao mapper;

    @Autowired
    public MybatisCalendarDao(SqlSession sqlSession) {
        this.mapper = sqlSession.getMapper(CalendarDao.class);
    }

    @Override
    public List<CalendarRows.SummaryRow> selectSummaryCandidates(Long memberId, OffsetDateTime fromTs,
                                                                OffsetDateTime toTs, String query) {
        return mapper.selectSummaryCandidates(memberId, fromTs, toTs, query);
    }

    @Override
    public List<CalendarRows.DayLinkRow> selectDayLinks(Long memberId, OffsetDateTime fromTs, OffsetDateTime toTs,
                                                       String query, Long folderId, OffsetDateTime cursorCreatedAt,
                                                       Long cursorId, int limit) {
        return mapper.selectDayLinks(memberId, fromTs, toTs, query, folderId, cursorCreatedAt, cursorId, limit);
    }

    @Override
    public long countDayLinks(Long memberId, OffsetDateTime fromTs, OffsetDateTime toTs, String query, Long folderId) {
        return mapper.countDayLinks(memberId, fromTs, toTs, query, folderId);
    }

    @Override
    public List<CalendarRows.TagRow> selectTagsForBookmarks(Long memberId, List<Long> bookmarkIds) {
        // 빈 목록은 IN () 쿼리를 만들지 않고 바로 빈 결과
        if (bookmarkIds == null || bookmarkIds.isEmpty()) {
            return List.of();
        }
        return mapper.selectTagsForBookmarks(memberId, bookmarkIds);
    }

    @Override
    public List<CalendarRows.FolderCountRow> selectDayFolderCounts(Long memberId, OffsetDateTime fromTs,
                                                                   OffsetDateTime toTs, String query) {
        return mapper.selectDayFolderCounts(memberId, fromTs, toTs, query);
    }

    @Override
    public Long selectActiveFolderOwner(Long folderId) {
        return mapper.selectActiveFolderOwner(folderId);
    }
}
