package com.web.SearchWeb.dashboard.support;

import com.web.SearchWeb.dashboard.error.DashboardErrorCode;
import com.web.SearchWeb.dashboard.error.DashboardException;

import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;

/**
 * KST 날짜 기준 달력 범위 계산·검증.
 * - minDate = 서비스 시작 월 1일, maxDate = KST 이번 달 말일, today = Clock 의 KST 오늘
 * - 기간 조회는 양끝 포함 1~31일, minDate ≤ from ≤ to ≤ maxDate
 * - DB 필터는 [from 00:00 KST, to+1 00:00 KST) 반열린 구간(OffsetDateTime)으로 바인딩한다.
 */
public final class KstCalendar {

    public static final ZoneId ZONE = ZoneId.of("Asia/Seoul");
    public static final int MAX_DAYS = 31;

    private final LocalDate minDate;
    private final LocalDate maxDate;
    private final LocalDate today;

    private KstCalendar(LocalDate minDate, LocalDate maxDate, LocalDate today) {
        this.minDate = minDate;
        this.maxDate = maxDate;
        this.today = today;
    }

    public static KstCalendar of(Clock clock, YearMonth serviceStartMonth) {
        LocalDate today = LocalDate.now(clock.withZone(ZONE));
        LocalDate max = YearMonth.from(today).atEndOfMonth();
        LocalDate min = serviceStartMonth.atDay(1);
        return new KstCalendar(min, max, today);
    }

    public LocalDate minDate() {
        return minDate;
    }

    public LocalDate maxDate() {
        return maxDate;
    }

    public LocalDate today() {
        return today;
    }

    /** 단일 날짜 파싱·범위 검증 (D001). */
    public LocalDate requireDate(String raw) {
        LocalDate date = parse(raw);
        if (date.isBefore(minDate) || date.isAfter(maxDate)) {
            throw DashboardException.of(DashboardErrorCode.INVALID_CALENDAR_RANGE);
        }
        return date;
    }

    /** 기간 파싱·검증 (D001). */
    public Period requirePeriod(String rawFrom, String rawTo) {
        LocalDate from = parse(rawFrom);
        LocalDate to = parse(rawTo);
        if (to.isBefore(from)
                || from.isBefore(minDate)
                || to.isAfter(maxDate)
                || ChronoUnit.DAYS.between(from, to) + 1 > MAX_DAYS) {
            throw DashboardException.of(DashboardErrorCode.INVALID_CALENDAR_RANGE);
        }
        return new Period(from, to);
    }

    private static LocalDate parse(String raw) {
        if (raw == null || raw.length() != 10) {
            throw DashboardException.of(DashboardErrorCode.INVALID_CALENDAR_RANGE);
        }
        try {
            return LocalDate.parse(raw);
        } catch (DateTimeParseException e) {
            throw DashboardException.of(DashboardErrorCode.INVALID_CALENDAR_RANGE);
        }
    }

    public static OffsetDateTime startOf(LocalDate date) {
        return date.atStartOfDay(ZONE).toOffsetDateTime();
    }

    public record Period(LocalDate from, LocalDate to) {
        public OffsetDateTime fromTs() {
            return startOf(from);
        }

        /** 배타 상한: to 다음 날 KST 00:00. */
        public OffsetDateTime toTs() {
            return startOf(to.plusDays(1));
        }
    }
}
