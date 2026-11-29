package com.web.SearchWeb.dashboard.support;

import com.web.SearchWeb.dashboard.error.DashboardErrorCode;
import com.web.SearchWeb.dashboard.error.DashboardException;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.regex.Pattern;

/**
 * 날짜 목록 keyset 커서: (created_at 마이크로초, member_saved_link_id) 를 "micros:id" 로 만든 뒤 base64url(패딩 없음).
 * 정렬은 created_at DESC, id DESC 이므로 다음 페이지는 (created_at, id) &lt; (cursor.createdAt, cursor.id).
 */
public record CalendarCursor(OffsetDateTime createdAt, long id) {

    private static final Pattern RAW = Pattern.compile("^-?\\d{1,19}:\\d{1,19}$");
    private static final int MAX_ENCODED_LENGTH = 64;

    public static CalendarCursor of(OffsetDateTime createdAt, long id) {
        return new CalendarCursor(createdAt.truncatedTo(ChronoUnit.MICROS), id);
    }

    public String encode() {
        Instant instant = createdAt.toInstant();
        long micros = Math.addExact(Math.multiplyExact(instant.getEpochSecond(), 1_000_000L), instant.getNano() / 1_000L);
        String raw = micros + ":" + id;
        return Base64.getUrlEncoder().withoutPadding().encodeToString(raw.getBytes(StandardCharsets.US_ASCII));
    }

    /** 형식 오류는 모두 D002. null/빈 값은 호출 측에서 첫 페이지로 처리한다. */
    public static CalendarCursor decode(String encoded) {
        if (encoded == null || encoded.isEmpty() || encoded.length() > MAX_ENCODED_LENGTH) {
            throw invalid();
        }
        String raw;
        try {
            raw = new String(Base64.getUrlDecoder().decode(encoded), StandardCharsets.US_ASCII);
        } catch (IllegalArgumentException e) {
            throw invalid();
        }
        if (!RAW.matcher(raw).matches()) {
            throw invalid();
        }
        int sep = raw.indexOf(':');
        try {
            long micros = Long.parseLong(raw.substring(0, sep));
            long id = Long.parseLong(raw.substring(sep + 1));
            if (id <= 0) {
                throw invalid();
            }
            Instant instant = Instant.ofEpochSecond(Math.floorDiv(micros, 1_000_000L),
                    Math.floorMod(micros, 1_000_000L) * 1_000L);
            return new CalendarCursor(OffsetDateTime.ofInstant(instant, ZoneOffset.UTC), id);
        } catch (NumberFormatException | java.time.DateTimeException | ArithmeticException e) {
            throw invalid();
        }
    }

    private static DashboardException invalid() {
        return DashboardException.of(DashboardErrorCode.INVALID_CALENDAR_CURSOR);
    }
}
