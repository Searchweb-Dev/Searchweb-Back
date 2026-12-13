package com.web.SearchWeb.admin.service;

import com.web.SearchWeb.common.time.KstDates;

import java.time.LocalDate;
import java.time.OffsetDateTime;

/**
 * 접속 날짜 상태 계산 (기술 설계 6.2절, 사용자 승인 2026-12-12: 상태 4개).
 * 1. R 없음 또는 d &lt; R 의 KST 날짜 → NOT_COLLECTED(count null)
 * 2. d = R 의 KST 날짜이고 R 이 자정이 아님 → PARTIAL(그날 관측 인원)
 * 3. 관측 0 → ZERO
 * 4. 그 외 → NORMAL
 */
public final class AccessDayStateCalculator {

    /** 나올 수 있는 상태는 이 4개뿐이다. */
    public enum AccessDayState { NORMAL, ZERO, PARTIAL, NOT_COLLECTED }

    public record Result(AccessDayState state, Long count) {
    }

    private AccessDayStateCalculator() {
    }

    public static Result of(LocalDate date, OffsetDateTime collectionStartedAt, long observed) {
        if (collectionStartedAt == null) {
            return new Result(AccessDayState.NOT_COLLECTED, null);
        }
        LocalDate rDate = KstDates.dateOf(collectionStartedAt);
        if (date.isBefore(rDate)) {
            return new Result(AccessDayState.NOT_COLLECTED, null);
        }
        if (date.equals(rDate) && !KstDates.isMidnight(collectionStartedAt)) {
            return new Result(AccessDayState.PARTIAL, observed);
        }
        if (observed == 0) {
            return new Result(AccessDayState.ZERO, 0L);
        }
        return new Result(AccessDayState.NORMAL, observed);
    }

    /** 완전 수집 첫날 B: R 이 KST 자정이면 R 의 날짜, 아니면 다음날. R 없으면 null. */
    public static LocalDate fullCollectionFrom(OffsetDateTime collectionStartedAt) {
        if (collectionStartedAt == null) {
            return null;
        }
        LocalDate rDate = KstDates.dateOf(collectionStartedAt);
        return KstDates.isMidnight(collectionStartedAt) ? rDate : rDate.plusDays(1);
    }
}
