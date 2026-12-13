package com.web.SearchWeb.admin.access;

import org.apache.ibatis.annotations.Param;

import java.time.LocalDate;
import java.time.OffsetDateTime;

/**
 * AccessLogDao
 * - 회원·KST 날짜별 접속 기록 1행 쓰기 (mapper/access-log-mapper.xml). 이미 있으면 무시(그날 첫 시각 유지).
 */
public interface AccessLogDao {

    int insertIfAbsent(@Param("memberId") long memberId,
                       @Param("accessDate") LocalDate accessDate,
                       @Param("firstSeenAt") OffsetDateTime firstSeenAt);
}
