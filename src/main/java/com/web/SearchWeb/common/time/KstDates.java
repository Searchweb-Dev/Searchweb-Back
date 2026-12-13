package com.web.SearchWeb.common.time;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;

/**
 * KstDates
 * - 한국 시간(Asia/Seoul) 날짜 계산 공통 유틸 (기술 설계 7.3절 A안)
 * - 서버 Clock 의 시간대·JVM 기본 시간대와 무관하게 항상 KST 날짜로 계산한다.
 */
public final class KstDates {

    public static final ZoneId ZONE = ZoneId.of("Asia/Seoul");

    private KstDates() {
    }

    /** Clock 현재 시각의 KST 오늘. */
    public static LocalDate today(Clock clock) {
        return dateOf(clock.instant());
    }

    /** 시각의 KST 날짜. */
    public static LocalDate dateOf(Instant instant) {
        return instant.atZone(ZONE).toLocalDate();
    }

    /** 시각의 KST 날짜(오프셋 무관). */
    public static LocalDate dateOf(OffsetDateTime time) {
        return dateOf(time.toInstant());
    }

    /** 해당 날짜의 KST 00:00 시각. */
    public static OffsetDateTime startOf(LocalDate date) {
        return date.atStartOfDay(ZONE).toOffsetDateTime();
    }

    /** 시각을 KST 오프셋(+09:00) 표기로 바꾼다(초 미만 절삭). */
    public static OffsetDateTime toKst(Instant instant) {
        return instant.truncatedTo(ChronoUnit.SECONDS).atZone(ZONE).toOffsetDateTime();
    }

    /** 시각을 KST 오프셋(+09:00) 표기로 바꾼다(초 미만 절삭). null 은 null. */
    public static OffsetDateTime toKst(OffsetDateTime time) {
        return time == null ? null : toKst(time.toInstant());
    }

    /** KST 오늘을 포함한 최근 N일의 첫 날짜(D-(N-1)). */
    public static LocalDate firstDayOfRecent(LocalDate today, int days) {
        return today.minusDays(days - 1L);
    }

    /** 시각이 KST 자정(00:00:00.000)인지. */
    public static boolean isMidnight(OffsetDateTime time) {
        return time.toInstant().equals(startOf(dateOf(time)).toInstant());
    }
}
