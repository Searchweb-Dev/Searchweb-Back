package com.web.SearchWeb.dashboard.support;

import com.web.SearchWeb.dashboard.error.DashboardException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.YearMonth;
import java.time.ZoneOffset;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class KstCalendarTest {

    private static final YearMonth START = YearMonth.of(2026, 6);

    private static KstCalendar at(String instant) {
        return KstCalendar.of(Clock.fixed(Instant.parse(instant), ZoneOffset.UTC), START);
    }

    @Test
    void rangeUsesKstTodayAndCurrentKstMonthEnd() {
        // 2026-11-30T15:00Z == 2026-12-01 00:00 KST → 달이 바뀐다
        KstCalendar beforeMidnight = at("2026-11-30T14:59:59Z");
        assertThat(beforeMidnight.today()).isEqualTo(LocalDate.of(2026, 11, 30));
        assertThat(beforeMidnight.maxDate()).isEqualTo(LocalDate.of(2026, 11, 30));
        assertThat(beforeMidnight.minDate()).isEqualTo(LocalDate.of(2026, 6, 1));

        KstCalendar afterMidnight = at("2026-11-30T15:00:00Z");
        assertThat(afterMidnight.today()).isEqualTo(LocalDate.of(2026, 12, 1));
        assertThat(afterMidnight.maxDate()).isEqualTo(LocalDate.of(2026, 12, 31));
    }

    @Test
    void periodBindsHalfOpenKstBoundaries() {
        KstCalendar.Period p = at("2026-11-22T00:00:00Z").requirePeriod("2026-11-01", "2026-11-30");
        assertThat(p.fromTs()).isEqualTo(OffsetDateTime.parse("2026-11-01T00:00+09:00"));
        assertThat(p.toTs()).isEqualTo(OffsetDateTime.parse("2026-12-01T00:00+09:00"));
        // 14:59:59Z 는 같은 KST 날(23:59:59), 15:00:00Z 는 다음 KST 날(00:00)
        KstCalendar.Period day = new KstCalendar.Period(LocalDate.of(2026, 11, 21), LocalDate.of(2026, 11, 21));
        Instant inside = Instant.parse("2026-11-21T14:59:59Z");
        Instant next = Instant.parse("2026-11-21T15:00:00Z");
        assertThat(!inside.isBefore(day.fromTs().toInstant()) && inside.isBefore(day.toTs().toInstant())).isTrue();
        assertThat(next.isBefore(day.toTs().toInstant())).isFalse();
    }

    @Test
    void acceptsFullMonthAndThirtyOneDays() {
        KstCalendar cal = at("2026-10-15T00:00:00Z");
        assertThat(cal.requirePeriod("2026-10-01", "2026-10-31").to()).isEqualTo(LocalDate.of(2026, 10, 31));
        assertThat(cal.requirePeriod("2026-06-01", "2026-06-01").from()).isEqualTo(LocalDate.of(2026, 6, 1));
    }

    @ParameterizedTest
    @CsvSource({
            "2026-11-10,2026-11-09",   // 역전
            "2026-10-01,2026-11-01",   // 32일
            "2026-05-31,2026-06-01",   // 서비스 시작 이전
            "2026-11-30,2026-12-01",   // 다음 달
            "2026-02-30,2026-03-01",   // 존재하지 않는 날짜
            "2026-11-1,2026-11-02",    // 형식
            "20261101,2026-11-02",
    })
    void rejectsInvalidPeriods(String from, String to) {
        KstCalendar cal = at("2026-11-22T00:00:00Z");
        assertThatThrownBy(() -> cal.requirePeriod(from, to))
                .isInstanceOf(DashboardException.class)
                .extracting(e -> ((DashboardException) e).getErrorCode().getCode()).isEqualTo("D001");
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"2026-12-01", "2026-05-31", "x", "2026-11-22T00:00"})
    void rejectsInvalidSingleDate(String raw) {
        KstCalendar cal = at("2026-11-22T00:00:00Z");
        assertThatThrownBy(() -> cal.requireDate(raw)).isInstanceOf(DashboardException.class);
    }

    @Test
    void futureDayInCurrentMonthIsAllowed() {
        assertThat(at("2026-11-22T00:00:00Z").requireDate("2026-11-30")).isEqualTo(LocalDate.of(2026, 11, 30));
    }

    @Test
    void leapYearFebruary() {
        KstCalendar cal = KstCalendar.of(Clock.fixed(Instant.parse("2028-02-10T00:00:00Z"), ZoneOffset.UTC), START);
        assertThat(cal.maxDate()).isEqualTo(LocalDate.of(2028, 2, 29));
        assertThat(cal.requirePeriod("2028-02-01", "2028-02-29").to()).isEqualTo(LocalDate.of(2028, 2, 29));
    }
}
