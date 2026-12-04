package com.web.SearchWeb.dashboard.support;

import com.web.SearchWeb.dashboard.error.DashboardException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.nio.charset.StandardCharsets;
import java.time.OffsetDateTime;
import java.util.Base64;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class CalendarCursorTest {

    @Test
    void roundTripKeepsMicrosecondsAndId() {
        OffsetDateTime t = OffsetDateTime.parse("2026-11-21T23:59:59.123456+09:00");
        CalendarCursor c = CalendarCursor.of(t, 4242L);
        CalendarCursor back = CalendarCursor.decode(c.encode());
        assertThat(back.createdAt().toInstant()).isEqualTo(t.toInstant());
        assertThat(back.id()).isEqualTo(4242L);
        assertThat(c.encode()).doesNotContain("=").doesNotContain("+").doesNotContain("/");
    }

    @Test
    void nanosAreTruncatedToMicros() {
        OffsetDateTime t = OffsetDateTime.parse("2026-11-21T10:00:00.123456789Z");
        assertThat(CalendarCursor.decode(CalendarCursor.of(t, 1L).encode()).createdAt().getNano())
                .isEqualTo(123456000);
    }

    private static String b64(String raw) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(raw.getBytes(StandardCharsets.US_ASCII));
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "!!!", "abc", "MTIzNDU", "bm9wZQ"})
    void rejectsMalformed(String encoded) {
        assertThatThrownBy(() -> CalendarCursor.decode(encoded))
                .isInstanceOf(DashboardException.class)
                .extracting(e -> ((DashboardException) e).getErrorCode().getCode()).isEqualTo("D002");
    }

    @Test
    void rejectsBadPartsAndOverflow() {
        for (String raw : new String[]{"1:0", "1:-5", "x:1", "1:", ":1", "99999999999999999999:1",
                "1:99999999999999999999", "1:2:3"}) {
            assertThatThrownBy(() -> CalendarCursor.decode(b64(raw))).as(raw).isInstanceOf(DashboardException.class);
        }
        assertThatThrownBy(() -> CalendarCursor.decode("A".repeat(65))).isInstanceOf(DashboardException.class);
    }
}
