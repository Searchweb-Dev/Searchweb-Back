package com.web.SearchWeb.admin.controller.dto;

import com.web.SearchWeb.admin.error.AdminErrorCode;
import com.web.SearchWeb.admin.error.AdminException;
import com.web.SearchWeb.common.support.LikeQueryNormalizer;

/**
 * 회원 목록 조회 요청 본문 (기술 설계 5.4절, POST — 검색어를 주소·접근 기록에 남기지 않음).
 * - 모든 값은 생략 가능. 검증 실패는 400 ADM002 (응답·로그에 입력값을 넣지 않음).
 */
public record AdminMemberSearchRequest(String query, String scope, Filters filters, String sort, Integer page) {

    public static final int MAX_QUERY_LENGTH = 255;

    public record Filters(Boolean blocked, Boolean recentAccess, Boolean recentSignup) {
    }

    public enum Scope { ALL, EMAIL, NICKNAME }

    /** 정렬 8종. 서버에서 고정 SQL 조각으로만 바뀐다. */
    public enum Sort {
        JOINED_DESC, JOINED_ASC,
        LAST_ACTIVITY_DESC, LAST_ACTIVITY_ASC,
        KEPT_LINKS_DESC, KEPT_LINKS_ASC,
        FOLDERS_DESC, FOLDERS_ASC
    }

    /** 검증·정규화된 조건. */
    public record Criteria(String likeQuery, Scope scope, boolean blocked, boolean recentAccess,
                           boolean recentSignup, Sort sort, int page) {
    }

    public Criteria toCriteria() {
        String trimmed = query == null ? null : query.trim();
        if (trimmed != null && trimmed.length() > MAX_QUERY_LENGTH) {
            throw invalid();
        }
        Scope sc = parse(Scope.class, scope, Scope.ALL);
        Sort so = parse(Sort.class, sort, Sort.JOINED_DESC);
        int p = page == null ? 1 : page;
        if (p < 1) {
            throw invalid();
        }
        Filters f = filters == null ? new Filters(null, null, null) : filters;
        return new Criteria(LikeQueryNormalizer.normalize(trimmed), sc,
                Boolean.TRUE.equals(f.blocked()), Boolean.TRUE.equals(f.recentAccess()),
                Boolean.TRUE.equals(f.recentSignup()), so, p);
    }

    private static <E extends Enum<E>> E parse(Class<E> type, String raw, E fallback) {
        if (raw == null) {
            return fallback;
        }
        try {
            return Enum.valueOf(type, raw);
        } catch (IllegalArgumentException e) {
            throw invalid();
        }
    }

    private static AdminException invalid() {
        return AdminException.of(AdminErrorCode.INVALID_ADMIN_MEMBER_QUERY);
    }
}
