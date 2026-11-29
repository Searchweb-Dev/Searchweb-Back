package com.web.SearchWeb.dashboard;

import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** pg-it 안전장치의 환경 검증(접속 없음). */
class PgItGuardTest {

    private static Map<String, String> ok() {
        Map<String, String> m = new HashMap<>();
        m.put("PG_IT_DISPOSABLE", "hermes-test");
        m.put("PG_IT_URL", "jdbc:postgresql://127.0.0.1:55448/calendar_pgit");
        m.put("PG_IT_USER", "pgit");
        m.put("PG_IT_PASSWORD", "synthetic");
        m.put("PG_IT_RUN_ID", "run49abc1");
        return m;
    }

    @Test
    void acceptsLoopbackDisposableTarget() {
        PgItGuard.Target t = PgItGuard.validate(ok()::get);
        assertThat(t.schema()).isEqualTo("pgit_run49abc1");
        assertThat(t.schemaUrl()).isEqualTo("jdbc:postgresql://127.0.0.1:55448/calendar_pgit?currentSchema=pgit_run49abc1");
    }

    private static void refused(String key, String value) {
        Map<String, String> m = ok();
        if (value == null) m.remove(key); else m.put(key, value);
        assertThatThrownBy(() -> PgItGuard.validate(m::get)).isInstanceOf(IllegalStateException.class)
                .hasMessageStartingWith("pg-it guard refused");
    }

    @Test
    void refusesUnsafeTargets() {
        refused("PG_IT_DISPOSABLE", null);
        refused("PG_IT_DISPOSABLE", "yes");
        refused("PG_IT_URL", "jdbc:postgresql://db.example.test:5432/calendar_pgit");
        refused("PG_IT_URL", "jdbc:postgresql://10.0.0.5:5432/calendar_pgit");
        refused("PG_IT_URL", "jdbc:postgresql://127.0.0.1:55448/searchweb");
        refused("PG_IT_URL", "jdbc:postgresql://127.0.0.1:55448/calendar_pgit?currentSchema=public");
        refused("PG_IT_URL", "jdbc:postgresql://127.0.0.1,db.example.test:5432/calendar_pgit");
        refused("PG_IT_URL", "jdbc:postgresql://127.0.0.1/calendar_pgit");
        refused("PG_IT_URL", "jdbc:mysql://127.0.0.1:3306/calendar_pgit");
        refused("PG_IT_RUN_ID", null);
        refused("PG_IT_RUN_ID", "short");
        refused("PG_IT_RUN_ID", "Bad\"Id1234");
        refused("PG_IT_PASSWORD", null);
        refused("PG_IT_USER", " ");
    }

    @Test
    void schemaCheckBeforeTruncate() {
        PgItGuard.Target t = PgItGuard.validate(ok()::get);
        PgItGuard.assertRunSchema("pgit_run49abc1", t);
        assertThatThrownBy(() -> PgItGuard.assertRunSchema("public", t)).isInstanceOf(IllegalStateException.class);
    }

    /** R1-07: 같은 실행(같은 PG_IT_RUN_ID)의 두 pg-it 클래스는 서로 다른 새 스키마를 쓴다. */
    @Test
    void classTagsGiveDistinctSchemasInOneRun() {
        PgItGuard.Target cal = PgItGuard.validate(ok()::get, DashboardCalendarPgIntegrationTest.PG_IT_CLASS_TAG);
        PgItGuard.Target prod = PgItGuard.validate(ok()::get, DashboardCalendarProductParserPgIntegrationTest.PG_IT_CLASS_TAG);
        assertThat(cal.schema()).isEqualTo("pgit_run49abc1_cal");
        assertThat(prod.schema()).isEqualTo("pgit_run49abc1_prod");
        assertThat(cal.schemaUrl()).endsWith("?currentSchema=pgit_run49abc1_cal");
        assertThatThrownBy(() -> PgItGuard.assertRunSchema("pgit_run49abc1", cal)).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void refusesUnsafeClassTag() {
        for (String bad : new String[] {"", "Cal", "a_b", "x\"y", "toolongtag"}) {
            assertThatThrownBy(() -> PgItGuard.validate(ok()::get, bad)).isInstanceOf(IllegalStateException.class)
                    .hasMessageStartingWith("pg-it guard refused");
        }
    }
}
