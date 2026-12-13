package com.web.SearchWeb.admin.dao;

import org.apache.ibatis.session.SqlSession;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;

/**
 * MybatisAdminDao
 * - AdminDao 의 MyBatis 구현 (mapper/admin-dashboard-mapper.xml 위임)
 */
@Repository
public class MybatisAdminDao implements AdminDao {

    private final AdminDao mapper;

    @Autowired
    public MybatisAdminDao(SqlSession sqlSession) {
        this.mapper = sqlSession.getMapper(AdminDao.class);
    }

    @Override
    public AdminRows.OverviewRow selectOverview(LocalDate today, LocalDate d6, LocalDate d29) {
        return mapper.selectOverview(today, d6, d29);
    }

    @Override
    public OffsetDateTime selectCollectionStartedAt() {
        return mapper.selectCollectionStartedAt();
    }

    @Override
    public List<AdminRows.DailyCountRow> selectDailySignups(OffsetDateTime fromTs, OffsetDateTime asOf) {
        return mapper.selectDailySignups(fromTs, asOf);
    }

    @Override
    public List<AdminRows.DailyCountRow> selectDailySaves(OffsetDateTime fromTs, OffsetDateTime asOf) {
        return mapper.selectDailySaves(fromTs, asOf);
    }

    @Override
    public List<AdminRows.DailyCountRow> selectDailyAccess(LocalDate from, LocalDate to) {
        return mapper.selectDailyAccess(from, to);
    }

    @Override
    public AdminRows.ActivationRow selectActivation(OffsetDateTime fromTs, OffsetDateTime asOf) {
        return mapper.selectActivation(fromTs, asOf);
    }

    @Override
    public long countMembers(MemberCondition condition) {
        return mapper.countMembers(condition);
    }

    @Override
    public List<AdminRows.MemberRow> selectMembers(MemberCondition condition, long offset, int limit) {
        return mapper.selectMembers(condition, offset, limit);
    }
}
