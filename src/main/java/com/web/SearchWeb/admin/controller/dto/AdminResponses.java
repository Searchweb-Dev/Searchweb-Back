package com.web.SearchWeb.admin.controller.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;

/**
 * 관리자 조회 API 응답 (기술 설계 5.1~5.4절).
 * - 시각은 KST(+09:00) 오프셋 포함 ISO, 날짜는 YYYY-MM-DD(KST)
 * - 회원 목록에는 실명 원문 필드가 없다(maskedName 만).
 */
public final class AdminResponses {

    private AdminResponses() {
    }

    /** 고정 구간 접속자 수. 접속 기록 시작 R 이 없으면 count 는 null. */
    public record ActiveRange(LocalDate from, LocalDate to, Long count) {
    }

    public record ActiveMembers(ActiveRange today, ActiveRange last7Days, ActiveRange last30Days) {
    }

    /** ① 현재 현황. */
    public record Overview(OffsetDateTime asOf, LocalDate today, OffsetDateTime collectionStartedAt,
                           long totalMembers, long keptLinks, ActiveMembers activeMembers) {
    }

    /** 일별 접속 상태(4개)와 관측 인원. NOT_COLLECTED 면 count null. */
    public record DailyAccess(String state, Long count) {
    }

    public record DailyPoint(LocalDate date, long newMembers, long saves, DailyAccess access) {
    }

    /** ② 기간 지표·추이. */
    public record Period(OffsetDateTime asOf, int days, LocalDate from, LocalDate to,
                         OffsetDateTime collectionStartedAt, LocalDate fullCollectionFrom,
                         long newMembers, long saves, boolean noData, List<DailyPoint> daily) {
    }

    public record Rate(long numerator, long denominator, BigDecimal ratePercent, String emptyReason) {
    }

    public record SevenDayRate(long numerator, long denominator, BigDecimal ratePercent, long waiting,
                               String emptyReason) {
    }

    /** ③ 활성화. */
    public record Activation(OffsetDateTime asOf, int days, LocalDate from, LocalDate to, long cohortSize,
                             Rate firstSave, SevenDayRate sevenDaySave) {
    }

    public record LastActivity(LocalDate date, String source) {
    }

    public record MemberItem(long no, long memberId, String email, String maskedName, String nickname,
                             LocalDate joinedDate, LastActivity lastActivity, long keptLinks, long folders,
                             String status) {
    }

    /** ④ 회원 목록. */
    public record MemberPage(OffsetDateTime asOf, LocalDate today, int page, int pageSize, long totalCount,
                             int totalPages, boolean pageAdjusted, List<MemberItem> items) {
    }
}
