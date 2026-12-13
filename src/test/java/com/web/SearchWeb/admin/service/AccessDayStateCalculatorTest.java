package com.web.SearchWeb.admin.service;

import com.web.SearchWeb.admin.service.AccessDayStateCalculator.AccessDayState;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.Arrays;

import static org.assertj.core.api.Assertions.assertThat;

/** 접속 날짜 상태 4개 (기술 설계 6.2·11.1절, 사용자 승인 2026-12-12). */
class AccessDayStateCalculatorTest {

    static final OffsetDateTime R_MID_DAY = OffsetDateTime.parse("2026-12-22T15:40:00+09:00");
    static final OffsetDateTime R_MIDNIGHT = OffsetDateTime.parse("2026-12-22T00:00:00+09:00");

    @Test
    void onlyFourStatesExist() {
        assertThat(Arrays.stream(AccessDayState.values()).map(Enum::name))
                .containsExactly("NORMAL", "ZERO", "PARTIAL", "NOT_COLLECTED");
    }

    @Test
    void noR_allNotCollected() {
        var r = AccessDayStateCalculator.of(LocalDate.of(2027, 1, 8), null, 5);
        assertThat(r.state()).isEqualTo(AccessDayState.NOT_COLLECTED);
        assertThat(r.count()).isNull();
        assertThat(AccessDayStateCalculator.fullCollectionFrom(null)).isNull();
    }

    @Test
    void beforeR_notCollectedWithoutCount() {
        var r = AccessDayStateCalculator.of(LocalDate.of(2026, 12, 21), R_MID_DAY, 0);
        assertThat(r.state()).isEqualTo(AccessDayState.NOT_COLLECTED);
        assertThat(r.count()).isNull();
    }

    @Test
    void rDateMidDay_partial() {
        var r = AccessDayStateCalculator.of(LocalDate.of(2026, 12, 22), R_MID_DAY, 4);
        assertThat(r.state()).isEqualTo(AccessDayState.PARTIAL);
        assertThat(r.count()).isEqualTo(4L);
        assertThat(AccessDayStateCalculator.fullCollectionFrom(R_MID_DAY)).isEqualTo(LocalDate.of(2026, 12, 23));
    }

    @Test
    void rDateMidnight_noPartial() {
        var r = AccessDayStateCalculator.of(LocalDate.of(2026, 12, 22), R_MIDNIGHT, 4);
        assertThat(r.state()).isEqualTo(AccessDayState.NORMAL);
        assertThat(AccessDayStateCalculator.fullCollectionFrom(R_MIDNIGHT)).isEqualTo(LocalDate.of(2026, 12, 22));
        var zero = AccessDayStateCalculator.of(LocalDate.of(2026, 12, 21), R_MIDNIGHT, 0);
        assertThat(zero.state()).isEqualTo(AccessDayState.NOT_COLLECTED);
    }

    @Test
    void rDateUtcOffsetIsJudgedInKst() {
        // 2026-12-21T15:00Z = 2026-12-22 00:00 KST (자정)
        OffsetDateTime rUtc = OffsetDateTime.parse("2026-12-21T15:00:00Z");
        assertThat(AccessDayStateCalculator.of(LocalDate.of(2026, 12, 22), rUtc, 3).state()).isEqualTo(AccessDayState.NORMAL);
        assertThat(AccessDayStateCalculator.of(LocalDate.of(2026, 12, 21), rUtc, 3).state()).isEqualTo(AccessDayState.NOT_COLLECTED);
    }

    @Test
    void afterR_zeroAndNormal() {
        var zero = AccessDayStateCalculator.of(LocalDate.of(2027, 1, 1), R_MID_DAY, 0);
        assertThat(zero.state()).isEqualTo(AccessDayState.ZERO);
        assertThat(zero.count()).isZero();
        var normal = AccessDayStateCalculator.of(LocalDate.of(2027, 1, 4), R_MID_DAY, 6);
        assertThat(normal.state()).isEqualTo(AccessDayState.NORMAL);
        assertThat(normal.count()).isEqualTo(6L);
    }
}
