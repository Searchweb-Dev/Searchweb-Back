package com.web.SearchWeb.admin.dao;

import lombok.Getter;

import java.time.LocalDate;
import java.time.OffsetDateTime;

/**
 * 회원 목록 SQL 바인딩 조건. 정렬은 고정 키(sortKey)로만 SQL 조각을 고른다(사용자 문자열을 SQL 에 넣지 않음).
 * - likeQuery 는 LikeQueryNormalizer 로 이스케이프된 값(ESCAPE '\')
 * - scope: ALL / EMAIL / NICKNAME
 */
@Getter
public class MemberCondition {

    private final String likeQuery;
    private final String scope;
    private final boolean blocked;
    private final boolean recentAccess;
    private final boolean recentSignup;
    private final String sortKey;
    /** 조회 기준 시각 T. */
    private final OffsetDateTime asOf;
    /** KST 오늘 D. */
    private final LocalDate today;
    /** D-6 (최근 7일 첫날). */
    private final LocalDate d6;
    /** D-6 00:00 KST. */
    private final OffsetDateTime d6StartTs;

    public MemberCondition(String likeQuery, String scope, boolean blocked, boolean recentAccess,
                           boolean recentSignup, String sortKey, OffsetDateTime asOf, LocalDate today,
                           LocalDate d6, OffsetDateTime d6StartTs) {
        this.likeQuery = likeQuery;
        this.scope = scope;
        this.blocked = blocked;
        this.recentAccess = recentAccess;
        this.recentSignup = recentSignup;
        this.sortKey = sortKey;
        this.asOf = asOf;
        this.today = today;
        this.d6 = d6;
        this.d6StartTs = d6StartTs;
    }
}
