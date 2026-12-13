package com.web.SearchWeb.admin.dao;

import org.apache.ibatis.annotations.Param;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;

/**
 * AdminDao
 * - 관리자 조회 전용 SELECT (mapper/admin-dashboard-mapper.xml). 쓰기·미분류 폴더 생성 없음.
 * - 시각 경계는 KST 기준 OffsetDateTime, 날짜는 KST LocalDate 로 바인딩한다.
 */
public interface AdminDao {

    AdminRows.OverviewRow selectOverview(@Param("today") LocalDate today,
                                         @Param("d6") LocalDate d6,
                                         @Param("d29") LocalDate d29);

    OffsetDateTime selectCollectionStartedAt();

    List<AdminRows.DailyCountRow> selectDailySignups(@Param("fromTs") OffsetDateTime fromTs,
                                                     @Param("asOf") OffsetDateTime asOf);

    List<AdminRows.DailyCountRow> selectDailySaves(@Param("fromTs") OffsetDateTime fromTs,
                                                   @Param("asOf") OffsetDateTime asOf);

    List<AdminRows.DailyCountRow> selectDailyAccess(@Param("from") LocalDate from,
                                                    @Param("to") LocalDate to);

    AdminRows.ActivationRow selectActivation(@Param("fromTs") OffsetDateTime fromTs,
                                             @Param("asOf") OffsetDateTime asOf);

    long countMembers(@Param("c") MemberCondition condition);

    List<AdminRows.MemberRow> selectMembers(@Param("c") MemberCondition condition,
                                            @Param("offset") long offset,
                                            @Param("limit") int limit);
}
