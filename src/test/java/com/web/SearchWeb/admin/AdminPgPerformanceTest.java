package com.web.SearchWeb.admin;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.web.SearchWeb.config.jwt.JwtUtils;
import com.web.SearchWeb.dashboard.PgItGuard;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.init.ScriptUtils;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import javax.sql.DataSource;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 관리자 API 성능 실측 (AC-09a, 기술 설계 11.2절 "성능"): 앱 포함(실제 HTTP·보안 필터·JSON) API 별 50회 p95.
 * 합성 데이터: 회원 50(관리자 2·차단 3·탈퇴 2), 폴더 550, 공용 링크 60,000, 저장 약 16만 건, 접속 기록 수백 행.
 * 측정 위치: 격리 PostgreSQL 컨테이너와 같은 네트워크 공간의 시험 JVM(루프백, 네트워크 지연 없음). 결과 파일: build/admin-perf.txt
 */
@Tag("pg-it")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.profiles.active=pgit",
        "spring.datasource.driver-class-name=org.postgresql.Driver",
        "jwt.secret=" + AdminPgIntegrationTest.SECRET,
        "jwt.access-token-expiry=600000",
        "jwt.refresh-token-expiry=600000",
        "app.oauth2.redirect-uri=http://localhost:4000/auth/callback",
        "app.cookie.secure=false",
        "spring.ai.enabled.openai=false",
        "spring.ai.enabled.gemini=false",
        "spring.ai.enabled.groq=true",
        "spring.ai.groq.api-key=pg-it-dummy",
        "spring.ai.groq.chat.options.model=dummy",
        "spring.ai.groq.chat.options.temperature=0",
        "spring.ai.openai.api-key=pg-it-dummy",
        "spring.ai.google.genai.api-key=pg-it-dummy",
        "NAVER_CLIENT_ID=x", "NAVER_CLIENT_SECRET=x", "GOOGLE_CLIENT_ID=x", "GOOGLE_CLIENT_SECRET=x",
        "KAKAO_CLIENT_ID=x", "KAKAO_CLIENT_SECRET=x",
        "spring.security.oauth2.client.registration.naver.redirect-uri=http://localhost/pg-it/oauth2/code/naver",
        "spring.security.oauth2.client.registration.google.redirect-uri=http://localhost/pg-it/oauth2/code/google",
        "spring.security.oauth2.client.registration.kakao.redirect-uri=http://localhost/pg-it/oauth2/code/kakao",
        "SPRING_PROFILES_ACTIVE=pgit", "SPRING_DATASOURCE_DRIVER_CLASS_NAME=org.postgresql.Driver",
        "OPENAI_CHAT_MODEL=dummy", "OPENAI_CHAT_TEMPERATURE=0",
        "GEMINI_CHAT_MODEL=dummy", "GEMINI_CHAT_TEMPERATURE=0",
        "GROQ_CHAT_MODEL=dummy", "GROQ_CHAT_TEMPERATURE=0",
        "JWT_ACCESS_TOKEN_EXPIRY=600000", "JWT_REFRESH_TOKEN_EXPIRY=600000",
        "spring.ai.google.genai.chat.options.model=dummy",
        "spring.ai.google.genai.chat.options.temperature=0",
        "spring.ai.openai.chat.options.model=dummy",
        "spring.ai.openai.chat.options.temperature=0",
        "app.dashboard.calendar.service-start-month=2026-06",
})
class AdminPgPerformanceTest {

    static final Instant T = AdminPgIntegrationTest.T;
    static PgItGuard.Target target;

    @DynamicPropertySource
    static void datasource(DynamicPropertyRegistry r) {
        target = PgItGuard.prepare(PgItGuard.validate(System::getenv, "admperf"));
        r.add("spring.datasource.url", target::schemaUrl);
        r.add("spring.datasource.username", target::user);
        r.add("spring.datasource.password", target::password);
    }

    @TestConfiguration
    static class ClockConfig {
        @Primary
        @Bean
        Clock perfClock() {
            return Clock.fixed(T, ZoneOffset.UTC);
        }
    }

    @Autowired TestRestTemplate http;
    @Autowired JdbcTemplate jdbc;
    @Autowired DataSource dataSource;
    @Autowired JwtUtils jwtUtils;
    final ObjectMapper om = new ObjectMapper();

    void seed() throws Exception {
        try (Connection c = dataSource.getConnection()) {
            ScriptUtils.executeSqlScript(c, new ClassPathResource("db/init_postgres.sql"));
        }
        PgItGuard.assertRunSchema(jdbc.queryForObject("select current_schema()", String.class), target);
        String t = "timestamptz '2027-01-08 05:32:05+00'";
        jdbc.update("INSERT INTO member(email, nick_name, member_name, role, status, created_at, deleted_at) "
                + "SELECT 'perf' || g || '@perf.test', 'nick' || g, '이름' || g, "
                + "CASE WHEN g <= 2 THEN 'ROLE_ADMIN' ELSE 'ROLE_USER' END, "
                + "CASE WHEN g IN (3,4,5) THEN 'blocked' ELSE 'active' END, "
                + t + " - (g * interval '2 days 3 hours'), "
                + "CASE WHEN g IN (49,50) THEN timestamptz '2027-01-07 00:00:00+00' END FROM generate_series(1,50) g");
        jdbc.update("INSERT INTO member_folder(owner_member_id, folder_name, folder_type, deleted_at) "
                + "SELECT m.member_id, 'pf' || k, CASE WHEN k = 1 THEN 'UNORGANIZED' ELSE 'CUSTOM' END, "
                + "CASE WHEN k = 11 AND m.member_id % 5 = 0 THEN now() END "
                + "FROM member m CROSS JOIN generate_series(1,11) k ORDER BY m.member_id, k");
        jdbc.update("INSERT INTO link(canonical_url, original_url, primary_category_id) "
                + "SELECT 'https://perf.test/' || g, 'https://perf.test/' || g, 1 FROM generate_series(1,60000) g");
        jdbc.update("INSERT INTO member_saved_link(link_id, member_folder_id, display_title, created_at, created_by_member_id, deleted_at) "
                + "SELECT lmin.id + ((m.rn * 7919 + i) % 60000), m.fids[1 + (i % 11)], 't', "
                + "m.created_at + (" + t + " - m.created_at) * (i::float8 / m.n), m.member_id, "
                + "CASE WHEN i % 6 = 0 THEN now() END "
                + "FROM (SELECT mb.member_id, mb.created_at, row_number() OVER (ORDER BY mb.member_id) AS rn, "
                + "             500 + ((row_number() OVER (ORDER BY mb.member_id)) * 1103) % 5500 AS n, "
                + "             (SELECT array_agg(f.member_folder_id ORDER BY f.member_folder_id) FROM member_folder f "
                + "               WHERE f.owner_member_id = mb.member_id) AS fids FROM member mb) m "
                + "CROSS JOIN LATERAL generate_series(1, m.n::int) i "
                + "CROSS JOIN (SELECT min(link_id) AS id FROM link) lmin");
        jdbc.update("INSERT INTO member_daily_access(member_id, access_date, first_seen_at) "
                + "SELECT m.member_id, d::date, (d::date::timestamp AT TIME ZONE 'Asia/Seoul') "
                + "  + CASE WHEN d::date = date '2026-12-22' THEN interval '15 hours 40 minutes' ELSE interval '10 hours' END "
                + "  + (m.member_id % 7) * interval '1 minute' "
                + "FROM member m CROSS JOIN generate_series(date '2026-12-22', date '2027-01-08', interval '1 day') d "
                + "WHERE (m.member_id + extract(day FROM d)::int) % 3 <> 0");
        jdbc.execute("ANALYZE");
    }

    long ms(HttpMethod m, String path, String bearer, String body) {
        HttpHeaders h = new HttpHeaders();
        h.setBearerAuth(bearer);
        if (body != null) {
            h.setContentType(MediaType.APPLICATION_JSON);
        }
        long start = System.nanoTime();
        ResponseEntity<String> res = http.exchange(URI.create(http.getRootUri() + path), m, new HttpEntity<>(body, h), String.class);
        long elapsed = System.nanoTime() - start;
        assertThat(res.getStatusCode().value()).as(path).isEqualTo(200);
        return elapsed;
    }

    static double pct(List<Long> sorted, double p) {
        int idx = (int) Math.ceil(p * sorted.size()) - 1;
        return sorted.get(Math.max(0, idx)) / 1_000_000.0;
    }

    @Test
    void p95OfEachApiWithAppIncluded() throws Exception {
        long seedStart = System.nanoTime();
        seed();
        long seedMs = (System.nanoTime() - seedStart) / 1_000_000;
        Map<String, Long> counts = new LinkedHashMap<>();
        counts.put("members", jdbc.queryForObject("SELECT count(*) FROM member", Long.class));
        counts.put("folders", jdbc.queryForObject("SELECT count(*) FROM member_folder", Long.class));
        counts.put("links", jdbc.queryForObject("SELECT count(*) FROM link", Long.class));
        counts.put("saves", jdbc.queryForObject("SELECT count(*) FROM member_saved_link", Long.class));
        counts.put("activeSaves", jdbc.queryForObject("SELECT count(*) FROM member_saved_link WHERE deleted_at IS NULL", Long.class));
        counts.put("accessRows", jdbc.queryForObject("SELECT count(*) FROM member_daily_access", Long.class));
        long adminId = jdbc.queryForObject("SELECT min(member_id) FROM member WHERE role = 'ROLE_ADMIN'", Long.class);
        String bearer = jwtUtils.generateAccessToken(adminId, "ROLE_ADMIN");

        Map<String, String[]> apis = new LinkedHashMap<>();
        apis.put("overview", new String[]{"GET", "/api/admin/overview", null});
        apis.put("period90", new String[]{"GET", "/api/admin/period?days=90", null});
        apis.put("activation90", new String[]{"GET", "/api/admin/activation?days=90", null});
        apis.put("membersDefault", new String[]{"POST", "/api/admin/members/search", "{}"});
        apis.put("membersSearchFiltersLastActivity", new String[]{"POST", "/api/admin/members/search",
                "{\"query\":\"perf\",\"filters\":{\"recentAccess\":true},\"sort\":\"LAST_ACTIVITY_DESC\"}"});
        apis.put("membersKeptAscPage3", new String[]{"POST", "/api/admin/members/search",
                "{\"sort\":\"KEPT_LINKS_ASC\",\"page\":3}"});
        apis.put("membersSpecialChars", new String[]{"POST", "/api/admin/members/search",
                "{\"query\":\"pct%under_score*\"}"});

        StringBuilder out = new StringBuilder();
        out.append("# admin API latency (app included: HTTP loopback + security filters + JSON), 50 runs each after 5 warm-up\n");
        out.append("seed_ms=").append(seedMs).append(' ').append(counts).append('\n');
        out.append("jvm_tz=").append(java.util.TimeZone.getDefault().getID())
                .append(" cpus=").append(Runtime.getRuntime().availableProcessors()).append('\n');
        out.append("loadavg_before_measure=").append(loadavg()).append('\n');
        double worstP95 = 0;
        for (Map.Entry<String, String[]> e : apis.entrySet()) {
            HttpMethod m = HttpMethod.valueOf(e.getValue()[0]);
            for (int i = 0; i < 5; i++) {
                ms(m, e.getValue()[1], bearer, e.getValue()[2]);
            }
            List<Long> samples = new ArrayList<>();
            for (int i = 0; i < 50; i++) {
                samples.add(ms(m, e.getValue()[1], bearer, e.getValue()[2]));
            }
            Collections.sort(samples);
            double p50 = pct(samples, 0.50);
            double p95 = pct(samples, 0.95);
            double max = samples.get(samples.size() - 1) / 1_000_000.0;
            worstP95 = Math.max(worstP95, p95);
            out.append(String.format("%-34s n=50 p50=%.1fms p95=%.1fms max=%.1fms%n", e.getKey(), p50, p95, max));
        }
        JsonNode sample = om.readTree(http.exchange(URI.create(http.getRootUri() + "/api/admin/overview"), HttpMethod.GET,
                new HttpEntity<>(authHeaders(bearer)), String.class).getBody()).get("data");
        out.append("overview_sample totalMembers=").append(sample.get("totalMembers").asLong())
                .append(" keptLinks=").append(sample.get("keptLinks").asLong())
                .append(" R=").append(sample.get("collectionStartedAt").asText()).append('\n');
        out.append(String.format("worst_p95=%.1fms fail_limit<2000ms -> %s, reference_target<1000ms -> %s%n", worstP95,
                worstP95 < 2000 ? "PASS_LIMIT" : "OVER_LIMIT", worstP95 < 1000 ? "MET" : "NOT_MET"));
        out.append("loadavg_after_measure=").append(loadavg()).append('\n');
        out.append(dbBreakdown());
        Path file = Path.of("build", "admin-perf.txt");
        Files.createDirectories(file.getParent());
        Files.writeString(file, out.toString(), StandardCharsets.UTF_8);
        System.out.println(out);
        assertThat(counts.get("saves")).isGreaterThan(100_000L);
        // 실패 기준: API p95 2,000ms (사용자 결정 decisions.md 2026-12-12 15:5x KST — 성능 판정은 명세 Q-06 화면 3초,
        // API p95 1초는 참고 목표, 중대량 조회는 API p95 2초까지 허용). 1초 참고 목표 충족 여부는 결과 파일 worst_p95 줄에 기록.
        assertThat(worstP95).as("API p95 (ms)").isLessThan(2000.0);
    }

    /** 원인 분석: 기간(90일) API 가 실행하는 쿼리별 DB 시간(앱 제외, JDBC 직접 20회) + 저장 쿼리 실행 계획. */
    String dbBreakdown() {
        String from = "timestamptz '2026-10-11 00:00:00+09'";
        String asOf = "timestamptz '2027-01-08 14:32:05+09'";
        Map<String, String> qs = new LinkedHashMap<>();
        qs.put("period.signups", "SELECT (created_at AT TIME ZONE 'Asia/Seoul')::date, count(*) FROM member WHERE deleted_at IS NULL"
                + " AND created_at >= " + from + " AND created_at <= " + asOf + " GROUP BY 1");
        qs.put("period.saves", "SELECT (msl.created_at AT TIME ZONE 'Asia/Seoul')::date, count(*) FROM member_saved_link msl"
                + " JOIN member_folder mf ON mf.member_folder_id = msl.member_folder_id AND mf.owner_member_id = msl.created_by_member_id"
                + " JOIN member m ON m.member_id = msl.created_by_member_id AND m.deleted_at IS NULL"
                + " WHERE msl.created_at >= " + from + " AND msl.created_at <= " + asOf + " GROUP BY 1");
        qs.put("period.access", "SELECT a.access_date, count(DISTINCT a.member_id) FROM member_daily_access a JOIN member m"
                + " ON m.member_id = a.member_id WHERE m.deleted_at IS NULL AND m.role <> 'ROLE_ADMIN'"
                + " AND a.access_date BETWEEN date '2026-10-11' AND date '2027-01-08' GROUP BY 1");
        qs.put("period.collectionStart", "SELECT min(first_seen_at) FROM member_daily_access");
        StringBuilder sb = new StringBuilder("# DB-only per query (JDBC direct, 5 warm-up + 20 runs)\n");
        for (Map.Entry<String, String> q : qs.entrySet()) {
            for (int i = 0; i < 5; i++) {
                jdbc.queryForList(q.getValue());
            }
            List<Long> s = new ArrayList<>();
            for (int i = 0; i < 20; i++) {
                long t0 = System.nanoTime();
                jdbc.queryForList(q.getValue());
                s.add(System.nanoTime() - t0);
            }
            Collections.sort(s);
            sb.append(String.format("%-24s p50=%.1fms p95=%.1fms%n", q.getKey(), pct(s, 0.5), pct(s, 0.95)));
        }
        sb.append("# EXPLAIN (ANALYZE, BUFFERS) period.saves\n");
        jdbc.queryForList("EXPLAIN (ANALYZE, BUFFERS) " + qs.get("period.saves"), String.class)
                .forEach(line -> sb.append(line).append('\n'));
        return sb.toString();
    }

    /** 호스트 부하 평균(컨테이너는 호스트 커널의 /proc/loadavg 를 본다). */
    static String loadavg() {
        try {
            return Files.readString(Path.of("/proc/loadavg")).trim();
        } catch (Exception e) {
            return "unavailable";
        }
    }

    HttpHeaders authHeaders(String bearer) {
        HttpHeaders h = new HttpHeaders();
        h.setBearerAuth(bearer);
        return h;
    }
}
