package com.web.SearchWeb.common.time;

import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;

import static org.assertj.core.api.Assertions.assertThat;

/** KST 날짜 경계 (기술 설계 6.1·11.1절). */
class KstDatesTest {

    @Test
    void midnightBoundary() {
        assertThat(KstDates.dateOf(Instant.parse("2026-12-05T14:59:59Z"))).isEqualTo(LocalDate.of(2026, 12, 5));
        assertThat(KstDates.dateOf(Instant.parse("2026-12-05T15:00:00Z"))).isEqualTo(LocalDate.of(2026, 12, 6));
    }

    @Test
    void monthAndYearBoundary() {
        assertThat(KstDates.dateOf(Instant.parse("2026-11-30T15:00:00Z"))).isEqualTo(LocalDate.of(2026, 12, 1));
        assertThat(KstDates.dateOf(Instant.parse("2026-12-31T15:00:00Z"))).isEqualTo(LocalDate.of(2027, 1, 1));
        assertThat(KstDates.dateOf(Instant.parse("2026-12-31T14:59:59Z"))).isEqualTo(LocalDate.of(2026, 12, 31));
    }

    @Test
    void todayIgnoresClockZone() {
        Instant t = Instant.parse("2027-01-08T05:32:05Z"); // 14:32:05 KST
        assertThat(KstDates.today(Clock.fixed(t, ZoneOffset.UTC))).isEqualTo(LocalDate.of(2027, 1, 8));
        assertThat(KstDates.today(Clock.fixed(t, ZoneId.of("America/Los_Angeles")))).isEqualTo(LocalDate.of(2027, 1, 8));
    }

    @Test
    void startOfRecentNDays() {
        LocalDate today = LocalDate.of(2027, 1, 8);
        assertThat(KstDates.firstDayOfRecent(today, 7)).isEqualTo(LocalDate.of(2027, 1, 2));
        assertThat(KstDates.firstDayOfRecent(today, 30)).isEqualTo(LocalDate.of(2026, 12, 10));
        assertThat(KstDates.firstDayOfRecent(today, 90)).isEqualTo(LocalDate.of(2026, 10, 11));
        assertThat(KstDates.startOf(LocalDate.of(2026, 12, 10)).toString()).isEqualTo("2026-12-10T00:00+09:00");
        assertThat(KstDates.startOf(LocalDate.of(2026, 12, 10)).toInstant()).isEqualTo(Instant.parse("2026-12-09T15:00:00Z"));
    }

    @Test
    void toKstTruncatesToSeconds() {
        assertThat(KstDates.toKst(Instant.parse("2027-01-08T05:32:05.987Z")).toString())
                .isEqualTo("2027-01-08T14:32:05+09:00");
        assertThat(KstDates.toKst((OffsetDateTime) null)).isNull();
    }

    @Test
    void midnightCheck() {
        assertThat(KstDates.isMidnight(OffsetDateTime.parse("2026-12-21T15:00:00Z"))).isTrue();
        assertThat(KstDates.isMidnight(OffsetDateTime.parse("2026-12-22T06:40:00Z"))).isFalse();
    }
}
