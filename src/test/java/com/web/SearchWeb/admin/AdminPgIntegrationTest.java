package com.web.SearchWeb.admin;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.web.SearchWeb.admin.access.AccessLogWriter;
import com.web.SearchWeb.admin.access.AccessRecorder;
import com.web.SearchWeb.auth.service.AuthService;
import com.web.SearchWeb.config.jwt.JwtUtils;
import com.web.SearchWeb.dashboard.PgItGuard;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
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
import org.springframework.test.util.ReflectionTestUtils;

import javax.sql.DataSource;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 관리자 이용자 현황 — 실제 HTTP(RANDOM_PORT, 실제 보안 필터·JWT) + 격리 PostgreSQL 통합 시험 (기술 설계 11.2절).
 *
 * <p><b>실행 전제(안전장치):</b> 일회용 격리 PostgreSQL(hermes-test-* 컨테이너) 전용. PgItGuard 와 같은 조건
 * ({@code PG_IT_DISPOSABLE=hermes-test}, 루프백 URL, DB 이름 calendar_pgit*, 새 실행 스키마)에서만 실행된다.
 * 데이터는 전부 합성값이며 운영·공용 DB 에는 절대 사용하지 않는다.</p>
 *
 * <p>서버 Clock 을 2027-01-08 14:32:05 KST 로 고정(필요한 시험만 바꾼 뒤 되돌림). JWT 만료 판정은 실제 시각을 쓴다.</p>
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
class AdminPgIntegrationTest {

    static final String SECRET = "cGctaXQtb25seS10ZXN0LXNlY3JldC1rZXktMzItYnl0ZXMtbWluIQ==";
    static final String PG_IT_CLASS_TAG = "adm";
    /** 2027-01-08 14:32:05 KST */
    static final Instant T = Instant.parse("2027-01-08T05:32:05Z");

    static PgItGuard.Target target;

    @DynamicPropertySource
    static void datasource(DynamicPropertyRegistry r) {
        target = PgItGuard.prepare(PgItGuard.validate(System::getenv, PG_IT_CLASS_TAG));
        r.add("spring.datasource.url", target::schemaUrl);
        r.add("spring.datasource.username", target::user);
        r.add("spring.datasource.password", target::password);
    }

    /** 시험에서 바꿀 수 있는 서버 시계. */
    public static class MutableClock extends Clock {
        volatile Instant now = T;

        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    }

    @TestConfiguration
    static class ClockConfig {
        @Primary
        @Bean
        MutableClock adminTestClock() {
            return new MutableClock();
        }
    }

    @Autowired TestRestTemplate http;
    @Autowired JdbcTemplate jdbc;
    @Autowired DataSource dataSource;
    @Autowired JwtUtils jwtUtils;
    @Autowired MutableClock clock;
    @Autowired AuthService authService;
    @Autowired AccessLogWriter accessLogWriter;
    @Autowired AccessRecorder accessRecorder;
    final ObjectMapper om = new ObjectMapper();

    static boolean schemaLoaded;
    static int seq;
    ListAppender<ILoggingEvent> accessLogs;
    Logger accessLogger;

    @BeforeEach
    void reset() throws Exception {
        if (!schemaLoaded) {
            try (Connection c = dataSource.getConnection()) {
                ScriptUtils.executeSqlScript(c, new ClassPathResource("db/init_postgres.sql"));
            }
            schemaLoaded = true;
        }
        PgItGuard.assertRunSchema(jdbc.queryForObject("select current_schema()", String.class), target);
        clock.now = T;
        // RESTART IDENTITY 를 쓰지 않는다: 회원 ID 가 시험마다 새로 나와 접속 기록 메모리 표시와 겹치지 않는다.
        jdbc.execute("TRUNCATE member_daily_access, refresh_token, member_saved_link_tag, member_saved_link, member_tag, "
                + "member_folder, link, member CASCADE");
        accessLogger = (Logger) LoggerFactory.getLogger(AccessRecorder.class);
        accessLogs = new ListAppender<>();
        accessLogs.start();
        accessLogger.addAppender(accessLogs);
    }

    @AfterEach
    void tearDown() {
        accessLogger.detachAppender(accessLogs);
        clock.now = T;
    }

    // ---------- 합성 데이터 도우미 ----------

    long member(String email, String nick, String name, String role, String status, String createdAtUtc, boolean deleted) {
        return jdbc.queryForObject("INSERT INTO member(email, nick_name, member_name, role, status, created_at, deleted_at) "
                        + "VALUES (?,?,?,?,?,?::timestamptz," + (deleted ? "'2027-01-07T00:00:00Z'" : "NULL") + ") RETURNING member_id",
                Long.class, email, nick, name, role, status, createdAtUtc);
    }

    long user(String email, String createdAtUtc) {
        return member(email, null, null, "ROLE_USER", "active", createdAtUtc, false);
    }

    long folder(long owner, String type, boolean deleted) {
        return jdbc.queryForObject("INSERT INTO member_folder(owner_member_id, folder_name, folder_type, deleted_at) "
                        + "VALUES (?,?,?," + (deleted ? "now()" : "NULL") + ") RETURNING member_folder_id",
                Long.class, owner, "f" + (++seq), type);
    }

    long link() {
        String url = "https://pg-it.test/" + (++seq);
        return jdbc.queryForObject("INSERT INTO link(canonical_url, original_url, primary_category_id) VALUES (?,?,1) RETURNING link_id",
                Long.class, url, url);
    }

    long save(long createdBy, long folderId, String createdAtUtc, boolean deleted) {
        return jdbc.queryForObject("INSERT INTO member_saved_link(link_id, member_folder_id, display_title, created_at, created_by_member_id, deleted_at) "
                        + "VALUES (?,?,'t',?::timestamptz,?," + (deleted ? "now()" : "NULL") + ") RETURNING member_saved_link_id",
                Long.class, link(), folderId, createdAtUtc, createdBy);
    }

    void access(long memberId, String date, String firstSeenUtc) {
        jdbc.update("INSERT INTO member_daily_access(member_id, access_date, first_seen_at) VALUES (?,?::date,?::timestamptz)",
                memberId, date, firstSeenUtc);
    }

    String token(long memberId, String role) {
        return jwtUtils.generateAccessToken(memberId, role);
    }

    String admin(long memberId) {
        return token(memberId, "ROLE_ADMIN");
    }

    String expiredToken(long memberId, String role) {
        Date past = new Date(System.currentTimeMillis() - 3_600_000L);
        return Jwts.builder().subject(String.valueOf(memberId)).claim("role", role)
                .issuedAt(new Date(past.getTime() - 60_000L)).expiration(past)
                .signWith(Keys.hmacShaKeyFor(Base64.getDecoder().decode(SECRET))).compact();
    }

    String noRoleToken(long memberId) {
        return Jwts.builder().subject(String.valueOf(memberId))
                .issuedAt(new Date()).expiration(new Date(System.currentTimeMillis() + 600_000L))
                .signWith(Keys.hmacShaKeyFor(Base64.getDecoder().decode(SECRET))).compact();
    }

    ResponseEntity<String> call(HttpMethod method, String path, String bearer, String jsonBody) {
        HttpHeaders h = new HttpHeaders();
        if (bearer != null) {
            h.setBearerAuth(bearer);
        }
        if (jsonBody != null) {
            h.setContentType(MediaType.APPLICATION_JSON);
        }
        return http.exchange(URI.create(http.getRootUri() + path), method, new HttpEntity<>(jsonBody, h), String.class);
    }

    JsonNode ok(HttpMethod method, String path, String bearer, String body) throws Exception {
        ResponseEntity<String> res = call(method, path, bearer, body);
        assertThat(res.getStatusCode().value()).as(path + " " + res.getBody()).isEqualTo(200);
        return om.readTree(res.getBody()).get("data");
    }

    JsonNode overview(String bearer) throws Exception {
        return ok(HttpMethod.GET, "/api/admin/overview", bearer, null);
    }

    JsonNode period(String bearer, int days) throws Exception {
        return ok(HttpMethod.GET, "/api/admin/period?days=" + days, bearer, null);
    }

    JsonNode activation(String bearer, int days) throws Exception {
        return ok(HttpMethod.GET, "/api/admin/activation?days=" + days, bearer, null);
    }

    JsonNode members(String bearer, String body) throws Exception {
        return ok(HttpMethod.POST, "/api/admin/members/search", bearer, body);
    }

    List<Long> ids(JsonNode page) {
        List<Long> out = new ArrayList<>();
        page.get("items").forEach(i -> out.add(i.get("memberId").asLong()));
        return out;
    }

    JsonNode day(JsonNode period, String date) {
        for (JsonNode d : period.get("daily")) {
            if (d.get("date").asText().equals(date)) {
                return d;
            }
        }
        throw new AssertionError("no day " + date);
    }

    long accessRows(long memberId) {
        return jdbc.queryForObject("SELECT count(*) FROM member_daily_access WHERE member_id = ?", Long.class, memberId);
    }

    /** 비동기 기록을 기다린다(최대 10초). */
    void awaitAccessRows(long memberId, long expected) throws InterruptedException {
        long until = System.currentTimeMillis() + 10_000;
        while (System.currentTimeMillis() < until && accessRows(memberId) < expected) {
            Thread.sleep(50);
        }
        assertThat(accessRows(memberId)).as("access rows of member").isEqualTo(expected);
    }

    String errorCode(ResponseEntity<String> res) throws Exception {
        return om.readTree(res.getBody()).path("error").path("code").asText();
    }

    // ---------- 시험 ----------

    /** AC-01c: 4개 API × (토큰 없음 401 A001 / 만료 401 A002 / 위조·role 없음 401 A003 / ROLE_USER 403 A005 / ROLE_ADMIN 200), 데이터 미반환. */
    @Test
    void authMatrix() throws Exception {
        long adm = member("adm@pg-it.test", "adm", null, "ROLE_ADMIN", "active", "2026-12-01T00:00:00Z", false);
        long usr = user("usr@pg-it.test", "2026-12-01T00:00:00Z");
        Map<String, String[]> apis = new LinkedHashMap<>();
        apis.put("overview", new String[]{"GET", "/api/admin/overview", null});
        apis.put("period", new String[]{"GET", "/api/admin/period?days=30", null});
        apis.put("activation", new String[]{"GET", "/api/admin/activation?days=30", null});
        apis.put("members", new String[]{"POST", "/api/admin/members/search", "{\"query\":\"usr\"}"});
        for (String[] api : apis.values()) {
            HttpMethod m = HttpMethod.valueOf(api[0]);
            Object[][] cases = {
                    {null, 401, "A001"},
                    {expiredToken(adm, "ROLE_ADMIN"), 401, "A002"},
                    {"not.a.valid-token", 401, "A003"},
                    {noRoleToken(adm), 401, "A003"},
                    {token(usr, "ROLE_USER"), 403, "A005"},
            };
            for (Object[] c : cases) {
                ResponseEntity<String> res = call(m, api[1], (String) c[0], api[2]);
                assertThat(res.getStatusCode().value()).as(api[1] + " " + c[2]).isEqualTo(c[1]);
                JsonNode body = om.readTree(res.getBody());
                assertThat(body.path("error").path("code").asText()).as(api[1]).isEqualTo(c[2]);
                assertThat(body.path("data").isNull() || body.path("data").isMissingNode()).isTrue();
                assertThat(res.getBody()).doesNotContain("usr@pg-it.test");
            }
            ResponseEntity<String> okRes = call(m, api[1], admin(adm), api[2]);
            assertThat(okRes.getStatusCode().value()).as(api[1]).isEqualTo(200);
            assertThat(okRes.getHeaders().getCacheControl()).contains("no-store");
        }
        // URL 규칙이 막는다: ROLE_USER 의 403 요청은 컨트롤러·인터셉터에 도달하지 않아 접속 기록이 없다.
        // 완료 기준: 권한 행렬이 끝난 뒤 새 회원의 정상 요청 기록이 보이면(작업 스레드 1개, FIFO) 앞서 제출된 작업도 모두 끝난 것이다.
        long probe = user("probe@pg-it.test", "2026-12-01T00:00:00Z");
        ok(HttpMethod.GET, "/api/auth/member", token(probe, "ROLE_USER"), null);
        awaitAccessRows(probe, 1);
        assertThat(accessRows(adm)).isEqualTo(1);
        assertThat(accessRows(usr)).isZero();
        // 잘못된 기간·본문은 400 (관리자)
        assertThat(errorCode(call(HttpMethod.GET, "/api/admin/period?days=14", admin(adm), null))).isEqualTo("ADM001");
        assertThat(errorCode(call(HttpMethod.POST, "/api/admin/members/search", admin(adm), "{\"page\":0}"))).isEqualTo("ADM002");
    }

    /**
     * AC-02a·02c·03a·08a·08b·05f: 관리자·탈퇴 제외 접속자, R 이전 미수집, R 날짜 부분 수집, 0 / 정상,
     * 최근 7일 접속 카드 = 필터 결과 수, 최근 7일 가입 = 기간 7일 신규 가입, 차단 필터에 관리자 포함, role 변경 후 재계산.
     */
    @Test
    void aggregatesAdminExclusionAndFilterConsistency() throws Exception {
        long u1 = member("u1@pg-it.test", "u1", null, "ROLE_USER", "active", "2026-12-01T00:00:00Z", false);
        long u2 = member("u2@pg-it.test", "u2", null, "ROLE_USER", "blocked", "2027-01-05T01:00:00Z", false);
        long adm = member("adm@pg-it.test", "adm", null, "ROLE_ADMIN", "blocked", "2026-12-15T00:00:00Z", false);
        long del = member("del@pg-it.test", "del", null, "ROLE_USER", "blocked", "2027-01-06T00:00:00Z", true);
        long u3 = member("u3@pg-it.test", "u3", null, "ROLE_USER", "active", "2027-01-08T05:00:00Z", false);
        long future = member("fut@pg-it.test", "fut", null, "ROLE_USER", "active", "2027-01-08T06:00:00Z", false);
        // R = 관리자 행의 2026-12-22 15:40 KST (R 은 관리자·탈퇴 회원 행도 포함한 표 전체 최솟값)
        access(adm, "2026-12-22", "2026-12-22T06:40:00Z");
        access(adm, "2026-12-25", "2026-12-25T01:00:00Z");
        access(adm, "2027-01-08", "2027-01-08T01:00:00Z");
        access(u1, "2026-12-23", "2026-12-23T01:00:00Z");
        access(u1, "2027-01-02", "2027-01-02T01:00:00Z");
        access(u1, "2027-01-08", "2027-01-08T02:00:00Z");
        access(u2, "2027-01-07", "2027-01-07T01:00:00Z");
        access(del, "2027-01-08", "2027-01-08T03:00:00Z");
        String a = admin(adm);

        JsonNode o = overview(a);
        assertThat(o.get("asOf").asText()).isEqualTo("2027-01-08T14:32:05+09:00");
        assertThat(o.get("today").asText()).isEqualTo("2027-01-08");
        assertThat(o.get("collectionStartedAt").asText()).isEqualTo("2026-12-22T15:40:00+09:00");
        assertThat(o.get("totalMembers").asLong()).isEqualTo(5); // u1 u2 adm u3 future (탈퇴 제외)
        assertThat(o.at("/activeMembers/today/count").asLong()).isEqualTo(1);   // u1
        assertThat(o.at("/activeMembers/last7Days/count").asLong()).isEqualTo(2); // u1 u2
        assertThat(o.at("/activeMembers/last7Days/from").asText()).isEqualTo("2027-01-02");
        assertThat(o.at("/activeMembers/last30Days/count").asLong()).isEqualTo(2);
        assertThat(o.at("/activeMembers/last30Days/from").asText()).isEqualTo("2026-12-10");

        JsonNode p30 = period(a, 30);
        assertThat(p30.get("daily")).hasSize(30);
        assertThat(p30.get("from").asText()).isEqualTo("2026-12-10");
        assertThat(p30.get("to").asText()).isEqualTo("2027-01-08");
        assertThat(p30.get("fullCollectionFrom").asText()).isEqualTo("2026-12-23");
        assertThat(day(p30, "2026-12-21").at("/access/state").asText()).isEqualTo("NOT_COLLECTED");
        assertThat(day(p30, "2026-12-21").at("/access/count").isNull()).isTrue();
        assertThat(day(p30, "2026-12-10").at("/access/state").asText()).isEqualTo("NOT_COLLECTED");
        assertThat(day(p30, "2026-12-22").at("/access/state").asText()).isEqualTo("PARTIAL");
        assertThat(day(p30, "2026-12-22").at("/access/count").asLong()).isZero(); // 관리자만 → 0
        assertThat(day(p30, "2026-12-23").at("/access/state").asText()).isEqualTo("NORMAL");
        assertThat(day(p30, "2026-12-24").at("/access/state").asText()).isEqualTo("ZERO");
        assertThat(day(p30, "2026-12-25").at("/access/state").asText()).isEqualTo("ZERO");
        assertThat(day(p30, "2027-01-08").at("/access/count").asLong()).isEqualTo(1);
        List<String> states = new ArrayList<>();
        p30.get("daily").forEach(d -> states.add(d.at("/access/state").asText()));
        assertThat(states).allMatch(s -> List.of("NORMAL", "ZERO", "PARTIAL", "NOT_COLLECTED").contains(s));
        assertThat(p30.get("newMembers").asLong()).isEqualTo(3); // u2 adm u3 (탈퇴·미래 제외)

        JsonNode p7 = period(a, 7);
        assertThat(p7.get("daily")).hasSize(7);
        assertThat(p7.get("newMembers").asLong()).isEqualTo(2); // u2 u3

        // 90일(구현 리뷰 보강): 칸 90개, from = D-89, to = 오늘, 날짜 엄격한 오름차순·하루 간격
        JsonNode p90 = period(a, 90);
        assertThat(p90.get("daily")).hasSize(90);
        assertThat(p90.get("from").asText()).isEqualTo("2026-10-11");
        assertThat(p90.get("to").asText()).isEqualTo("2027-01-08");
        List<LocalDate> dates90 = new ArrayList<>();
        p90.get("daily").forEach(d -> dates90.add(LocalDate.parse(d.get("date").asText())));
        assertThat(dates90.get(0)).isEqualTo(LocalDate.parse("2026-10-11"));
        assertThat(dates90.get(89)).isEqualTo(LocalDate.parse("2027-01-08"));
        for (int i = 1; i < dates90.size(); i++) {
            assertThat(dates90.get(i)).isEqualTo(dates90.get(i - 1).plusDays(1));
        }

        JsonNode recentAccess = members(a, "{\"filters\":{\"recentAccess\":true}}");
        assertThat(recentAccess.get("totalCount").asLong()).isEqualTo(o.at("/activeMembers/last7Days/count").asLong());
        assertThat(ids(recentAccess)).containsExactlyInAnyOrder(u1, u2);
        JsonNode recentSignup = members(a, "{\"filters\":{\"recentSignup\":true}}");
        assertThat(recentSignup.get("totalCount").asLong()).isEqualTo(p7.get("newMembers").asLong());
        assertThat(ids(recentSignup)).containsExactlyInAnyOrder(u2, u3);
        JsonNode blocked = members(a, "{\"filters\":{\"blocked\":true}}");
        assertThat(ids(blocked)).containsExactlyInAnyOrder(u2, adm); // 탈퇴 차단 회원 제외, 관리자 차단 포함
        JsonNode all = members(a, "{}");
        assertThat(ids(all)).containsExactlyInAnyOrder(u1, u2, adm, u3, future).doesNotContain(del);

        // 조회 시점 기준: 관리자 → 일반으로 바꾸면 과거 접속자 집계가 다시 계산된다
        jdbc.update("UPDATE member SET role = 'ROLE_USER' WHERE member_id = ?", adm);
        JsonNode o2 = overview(a);
        assertThat(o2.at("/activeMembers/today/count").asLong()).isEqualTo(2);
        JsonNode p30b = period(a, 30);
        assertThat(day(p30b, "2026-12-22").at("/access/count").asLong()).isEqualTo(1);
        assertThat(day(p30b, "2026-12-25").at("/access/state").asText()).isEqualTo("NORMAL");
        assertThat(members(a, "{\"filters\":{\"recentAccess\":true}}").get("totalCount").asLong()).isEqualTo(3);
    }

    /** AC-03b: KST 자정 경계(14:59:59Z/15:00:00Z)로 전날/당일, 기간 첫날 00:00 포함, T 이후 제외. JVM 시간대는 실행 속성으로 바꿔 반복. */
    @Test
    void kstMidnightBoundary() throws Exception {
        long adm = member("adm@pg-it.test", null, null, "ROLE_ADMIN", "active", "2026-11-01T00:00:00Z", false);
        long s1 = user("s1@pg-it.test", "2027-01-03T14:59:59Z");
        long s2 = user("s2@pg-it.test", "2027-01-03T15:00:00Z");
        user("edge-in@pg-it.test", "2027-01-01T15:00:00Z");   // 01-02 00:00 KST: 7일 첫날 포함
        user("edge-out@pg-it.test", "2027-01-01T14:59:59Z");  // 01-01 23:59:59 KST: 7일 밖
        long f1 = folder(s1, "CUSTOM", false);
        save(s1, f1, "2027-01-03T14:59:59Z", false);
        save(s1, f1, "2027-01-03T15:00:00Z", false);
        save(s1, f1, "2027-01-08T05:32:06Z", false); // T 이후: 제외
        JsonNode p7 = period(admin(adm), 7);
        assertThat(day(p7, "2027-01-03").get("newMembers").asLong()).isEqualTo(1);
        assertThat(day(p7, "2027-01-04").get("newMembers").asLong()).isEqualTo(1);
        assertThat(day(p7, "2027-01-02").get("newMembers").asLong()).isEqualTo(1);
        assertThat(day(p7, "2027-01-03").get("saves").asLong()).isEqualTo(1);
        assertThat(day(p7, "2027-01-04").get("saves").asLong()).isEqualTo(1);
        assertThat(day(p7, "2027-01-08").get("saves").asLong()).isZero();
        assertThat(p7.get("newMembers").asLong()).isEqualTo(3);
        assertThat(p7.get("saves").asLong()).isEqualTo(2);
        assertThat(members(admin(adm), "{\"filters\":{\"recentSignup\":true}}").get("totalCount").asLong()).isEqualTo(3);
        JsonNode list = members(admin(adm), "{\"query\":\"s1@\"}");
        assertThat(list.at("/items/0/joinedDate").asText()).isEqualTo("2027-01-03");
        assertThat(members(admin(adm), "{\"query\":\"s2@\"}").at("/items/0/joinedDate").asText()).isEqualTo("2027-01-04");
        assertThat(list.at("/items/0/memberId").asLong()).isEqualTo(s1);
        assertThat(s2).isPositive();
        // 정상 0건 판단: 기간 내 가입·저장 모두 0 → noData (90일 중 다른 데이터가 있으므로 false)
        assertThat(period(admin(adm), 90).get("noData").asBoolean()).isFalse();
    }

    /** R-01·AC-08b: 접속 행 0 → R 없음·전부 미수집·카드 null·최근 7일 접속 0 → 첫 인증 요청 뒤 R = 그 행의 first_seen_at. */
    @Test
    void noAccessRowsThenFirstAccessSetsR() throws Exception {
        long adm = member("adm@pg-it.test", null, null, "ROLE_ADMIN", "active", "2026-11-01T00:00:00Z", false);
        long u = user("u@pg-it.test", "2026-11-01T00:00:00Z");
        // 관리자 조회 자체도 접속으로 기록된다(회원·날짜당 첫 요청 1회). 그 기록이 끝나기를 기다린 뒤 지워 R 없음 상태를 만든다.
        // 같은 날 같은 관리자의 이후 요청은 메모리 확인으로 다시 쓰지 않는다.
        JsonNode p = period(admin(adm), 7);
        awaitAccessRows(adm, 1);
        jdbc.update("DELETE FROM member_daily_access");
        JsonNode o = overview(admin(adm));
        assertThat(o.get("collectionStartedAt").isNull()).isTrue();
        assertThat(o.at("/activeMembers/today/count").isNull()).isTrue();
        assertThat(o.at("/activeMembers/last30Days/count").isNull()).isTrue();
        JsonNode p2 = period(admin(adm), 30);
        assertThat(p2.get("collectionStartedAt").isNull()).isTrue();
        assertThat(p2.get("fullCollectionFrom").isNull()).isTrue();
        p2.get("daily").forEach(d -> {
            assertThat(d.at("/access/state").asText()).isEqualTo("NOT_COLLECTED");
            assertThat(d.at("/access/count").isNull()).isTrue();
        });
        assertThat(p.get("daily")).hasSize(7);
        JsonNode filter = members(admin(adm), "{\"filters\":{\"recentAccess\":true}}");
        assertThat(filter.get("totalCount").asLong()).isZero();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM member_daily_access", Long.class)).isZero();

        // 다른 날로 시계를 옮겨 메모리 표시와 무관하게 첫 기록을 만든다: 2027-01-09 10:00:00 KST
        clock.now = Instant.parse("2027-01-09T01:00:00Z");
        ok(HttpMethod.GET, "/api/auth/member", token(u, "ROLE_USER"), null);
        awaitAccessRows(u, 1);
        assertThat(jdbc.queryForObject("SELECT first_seen_at FROM member_daily_access WHERE member_id = ?",
                OffsetDateTime.class, u).toInstant()).isEqualTo(Instant.parse("2027-01-09T01:00:00Z"));
        JsonNode o3 = overview(admin(adm));
        assertThat(o3.get("collectionStartedAt").asText()).isEqualTo("2027-01-09T10:00:00+09:00");
        assertThat(o3.at("/activeMembers/today/count").asLong()).isEqualTo(1); // u (관리자 제외)
        JsonNode p3 = period(admin(adm), 7);
        assertThat(day(p3, "2027-01-09").at("/access/state").asText()).isEqualTo("PARTIAL");
        assertThat(day(p3, "2027-01-09").at("/access/count").asLong()).isEqualTo(1);
        assertThat(day(p3, "2027-01-08").at("/access/state").asText()).isEqualTo("NOT_COLLECTED");
    }

    /** AC-05a·05b: 탈퇴 제외·차단 포함, 마스킹 예시 전부, 응답 JSON 에 실명 원문 없음, 실명 검색 0건, 링크 제목·URL 없음. */
    @Test
    void memberListMaskingAndPrivacy() throws Exception {
        long adm = member("adm@pg-it.test", "admnick", null, "ROLE_ADMIN", "active", "2026-11-01T00:00:00Z", false);
        String[][] names = {
                {"홍", "*"}, {"홍길", "홍*"}, {"홍길동", "홍*동"}, {"남궁민수", "남**수"}, {"Alice", "A***e"},
                {"Kim Min Su", "K** *** *u"}, {" 홍길동 ", "홍*동"}, {null, null}, {"", null}, {"   ", null},
        };
        Map<Long, String> expected = new LinkedHashMap<>();
        int i = 0;
        for (String[] n : names) {
            long id = member("p" + (i++) + "@pg-it.test", "nick" + i, n[0], "ROLE_USER",
                    i % 2 == 0 ? "blocked" : "active", "2026-12-0" + (i % 9 + 1) + "T00:00:00Z", false);
            expected.put(id, n[1]);
        }
        long gone = member("gone@pg-it.test", "gonenick", "탈퇴자", "ROLE_USER", "active", "2026-12-01T00:00:00Z", true);
        long f = folder(expected.keySet().iterator().next(), "CUSTOM", false);
        save(expected.keySet().iterator().next(), f, "2027-01-01T00:00:00Z", false);
        String a = admin(adm);
        ResponseEntity<String> raw = call(HttpMethod.POST, "/api/admin/members/search", a, "{}");
        String body = new String(raw.getBody().getBytes(StandardCharsets.UTF_8), StandardCharsets.UTF_8);
        for (String forbidden : List.of("홍길동", "남궁민수", "Alice", "Kim Min Su", "탈퇴자", "gone@pg-it.test",
                "pg-it.test/", "member_name", "memberName", "display_title")) {
            assertThat(body).as(forbidden).doesNotContain(forbidden);
        }
        JsonNode page = om.readTree(body).get("data");
        assertThat(page.get("totalCount").asLong()).isEqualTo(11);
        assertThat(ids(page)).doesNotContain(gone);
        page.get("items").forEach(item -> {
            long id = item.get("memberId").asLong();
            if (expected.containsKey(id)) {
                String exp = expected.get(id);
                if (exp == null) {
                    assertThat(item.get("maskedName").isNull()).as("id " + id).isTrue();
                } else {
                    assertThat(item.get("maskedName").asText()).as("id " + id).isEqualTo(exp);
                }
            }
        });
        // 차단 회원 포함·상태 값
        assertThat(page.findValuesAsText("status")).contains("BLOCKED", "ACTIVE");
        // 실명으로는 검색되지 않는다(원문·마스킹 모두)
        assertThat(members(a, "{\"query\":\"홍길동\"}").get("totalCount").asLong()).isZero();
        assertThat(members(a, "{\"query\":\"길\"}").get("totalCount").asLong()).isZero();
        assertThat(members(a, "{\"query\":\"홍*동\"}").get("totalCount").asLong()).isZero();
        assertThat(members(a, "{\"query\":\"Alice\",\"scope\":\"ALL\"}").get("totalCount").asLong()).isZero();
    }

    /** AC-05c·05e: % _ * 일반 문자, 대소문자 무시, 범위별(이메일·닉네임·둘 다). */
    @Test
    void searchSpecialCharsCaseAndScope() throws Exception {
        long adm = member("adm@pg-it.test", null, null, "ROLE_ADMIN", "active", "2026-11-01T00:00:00Z", false);
        long pct = member("pct%under_score*@x.test", "plain", null, "ROLE_USER", "active", "2026-12-01T00:00:00Z", false);
        long look = member("pctAunderBscoreC@x.test", "other", null, "ROLE_USER", "active", "2026-12-01T00:00:00Z", false);
        long upper = member("UPPER.Case@X.test", "Star*Nick", null, "ROLE_USER", "active", "2026-12-01T00:00:00Z", false);
        long scoped = member("nickmail@x.test", "mailnick", null, "ROLE_USER", "active", "2026-12-01T00:00:00Z", false);
        String a = admin(adm);
        assertThat(ids(members(a, "{\"query\":\"pct%under_score*\"}"))).containsExactly(pct);
        assertThat(ids(members(a, "{\"query\":\"%\"}"))).containsExactly(pct);
        assertThat(ids(members(a, "{\"query\":\"_\"}"))).containsExactly(pct);
        assertThat(ids(members(a, "{\"query\":\"*\"}"))).containsExactlyInAnyOrder(pct, upper);
        assertThat(ids(members(a, "{\"query\":\"  upper.case  \"}"))).containsExactly(upper);
        assertThat(ids(members(a, "{\"query\":\"STAR*\",\"scope\":\"NICKNAME\"}"))).containsExactly(upper);
        assertThat(ids(members(a, "{\"query\":\"star\",\"scope\":\"EMAIL\"}"))).isEmpty();
        assertThat(ids(members(a, "{\"query\":\"nickmail\",\"scope\":\"EMAIL\"}"))).containsExactly(scoped);
        assertThat(ids(members(a, "{\"query\":\"nickmail\",\"scope\":\"NICKNAME\"}"))).isEmpty();
        assertThat(ids(members(a, "{\"query\":\"mailnick\",\"scope\":\"NICKNAME\"}"))).containsExactly(scoped);
        assertThat(ids(members(a, "{\"query\":\"mailnick\",\"scope\":\"EMAIL\"}"))).isEmpty();
        assertThat(ids(members(a, "{\"query\":\"nick\",\"scope\":\"ALL\"}"))).containsExactlyInAnyOrder(upper, scoped);
        assertThat(ids(members(a, "{\"query\":\"   \"}"))).hasSize(5); // 공백만 → 검색 없음
        assertThat(look).isPositive();
    }

    /** AC-05f: 필터 3종 각각·쌍·셋·검색과 함께 → 수작업 기대 집합과 일치(AND). */
    @Test
    void filtersCombineWithAnd() throws Exception {
        long adminViewer = member("viewer@pg-it.test", null, null, "ROLE_ADMIN", "active", "2026-11-01T00:00:00Z", false);
        long a = member("a@f.test", null, null, "ROLE_USER", "blocked", "2027-01-05T00:00:00Z", false);
        long b = member("b@f.test", null, null, "ROLE_USER", "blocked", "2026-12-01T00:00:00Z", false);
        long c = member("c@f.test", null, null, "ROLE_USER", "blocked", "2027-01-06T00:00:00Z", false);
        long d = member("d@f.test", null, null, "ROLE_USER", "active", "2027-01-07T00:00:00Z", false);
        long e = member("e@f.test", null, null, "ROLE_USER", "active", "2026-12-01T00:00:00Z", false);
        long x = member("x@f.test", null, null, "ROLE_ADMIN", "blocked", "2027-01-05T00:00:00Z", false);
        access(a, "2027-01-06", "2027-01-06T00:00:00Z");
        access(b, "2027-01-02", "2027-01-02T00:00:00Z");
        access(d, "2027-01-08", "2027-01-08T00:00:00Z");
        access(x, "2027-01-08", "2027-01-08T00:00:01Z");
        access(e, "2027-01-01", "2026-12-31T16:00:00Z"); // 7일 밖
        String t = admin(adminViewer);
        assertThat(ids(members(t, "{\"filters\":{\"blocked\":true}}"))).containsExactlyInAnyOrder(a, b, c, x);
        assertThat(ids(members(t, "{\"filters\":{\"recentAccess\":true}}"))).containsExactlyInAnyOrder(a, b, d);
        assertThat(ids(members(t, "{\"filters\":{\"recentSignup\":true}}"))).containsExactlyInAnyOrder(a, c, d, x);
        assertThat(ids(members(t, "{\"filters\":{\"blocked\":true,\"recentAccess\":true}}"))).containsExactlyInAnyOrder(a, b);
        assertThat(ids(members(t, "{\"filters\":{\"blocked\":true,\"recentSignup\":true}}"))).containsExactlyInAnyOrder(a, c, x);
        assertThat(ids(members(t, "{\"filters\":{\"recentAccess\":true,\"recentSignup\":true}}"))).containsExactlyInAnyOrder(a, d);
        assertThat(ids(members(t, "{\"filters\":{\"blocked\":true,\"recentAccess\":true,\"recentSignup\":true}}"))).containsExactly(a);
        assertThat(ids(members(t, "{\"query\":\"a@f\",\"filters\":{\"blocked\":true,\"recentAccess\":true,\"recentSignup\":true}}"))).containsExactly(a);
        assertThat(ids(members(t, "{\"query\":\"b@f\",\"filters\":{\"blocked\":true,\"recentAccess\":true,\"recentSignup\":true}}"))).isEmpty();
        assertThat(members(t, "{\"query\":\"b@f\",\"filters\":{\"recentSignup\":true}}").get("totalPages").asInt()).isZero();
        assertThat(ids(members(t, "{\"filters\":{\"blocked\":false,\"recentAccess\":false,\"recentSignup\":false}}"))).hasSize(7);
    }

    /** 정렬 8종: 동률 회원 ID 내림차순, 활동 없음 양방향 마지막, 출처가 섞여도 표시 날짜로 정렬, 접속 출처 우선. */
    @Test
    void sortEightWays() throws Exception {
        long m1 = user("m1@s.test", "2026-12-01T00:00:00Z");
        long m2 = user("m2@s.test", "2026-12-02T00:00:00Z");
        long m3 = user("m3@s.test", "2026-12-03T00:00:00Z");
        long m4 = user("m4@s.test", "2026-12-03T00:00:00Z");
        long m5 = user("m5@s.test", "2026-12-04T00:00:00Z");
        long f1 = folder(m1, "CUSTOM", false);
        save(m1, f1, "2027-01-01T00:00:00Z", false);
        save(m1, f1, "2027-01-07T00:00:00Z", false); // 접속(01-05)이 있으면 저장일보다 접속일 우선
        access(m1, "2027-01-05", "2027-01-05T00:00:00Z");
        long f2a = folder(m2, "CUSTOM", false);
        folder(m2, "CUSTOM", false);
        folder(m2, "UNORGANIZED", false);
        save(m2, f2a, "2027-01-01T00:00:00Z", false);
        save(m2, f2a, "2027-01-05T16:00:00Z", false); // 01-06 01:00 KST → SAVE 01-06
        long f4 = folder(m4, "CUSTOM", false);
        for (int i = 0; i < 5; i++) {
            save(m4, f4, "2026-12-20T00:00:00Z", false);
        }
        access(m4, "2027-01-06", "2027-01-06T00:00:00Z");
        folder(m5, "CUSTOM", false);
        long viewer = member("viewer@s.test", null, null, "ROLE_ADMIN", "active", "2026-11-01T00:00:00Z", false);
        String t = admin(viewer);
        String q = "\"query\":\"@s.test\",\"scope\":\"EMAIL\"";
        // viewer 는 query 로 제외(이메일에 @s.test 포함 → 포함되므로 별도 필터): viewer 이메일도 @s.test → 기대값에 포함하지 않도록 아래에서 제거
        jdbc.update("UPDATE member SET email = 'viewer@other.test' WHERE member_id = ?", viewer);
        Map<String, List<Long>> expected = new LinkedHashMap<>();
        expected.put("JOINED_DESC", List.of(m5, m4, m3, m2, m1));
        expected.put("JOINED_ASC", List.of(m1, m2, m4, m3, m5));
        expected.put("LAST_ACTIVITY_DESC", List.of(m4, m2, m1, m5, m3));
        expected.put("LAST_ACTIVITY_ASC", List.of(m1, m4, m2, m5, m3));
        expected.put("KEPT_LINKS_DESC", List.of(m4, m2, m1, m5, m3));
        expected.put("KEPT_LINKS_ASC", List.of(m5, m3, m2, m1, m4));
        expected.put("FOLDERS_DESC", List.of(m2, m5, m4, m1, m3));
        expected.put("FOLDERS_ASC", List.of(m3, m5, m4, m1, m2));
        for (Map.Entry<String, List<Long>> e : expected.entrySet()) {
            JsonNode page = members(t, "{" + q + ",\"sort\":\"" + e.getKey() + "\"}");
            assertThat(ids(page)).as(e.getKey()).containsExactlyElementsOf(e.getValue());
        }
        JsonNode byId = members(t, "{" + q + "}");
        byId.get("items").forEach(item -> {
            long id = item.get("memberId").asLong();
            if (id == m1) {
                assertThat(item.at("/lastActivity/date").asText()).isEqualTo("2027-01-05");
                assertThat(item.at("/lastActivity/source").asText()).isEqualTo("ACCESS");
                assertThat(item.get("keptLinks").asLong()).isEqualTo(2);
                assertThat(item.get("folders").asLong()).isEqualTo(1);
            } else if (id == m2) {
                assertThat(item.at("/lastActivity/date").asText()).isEqualTo("2027-01-06");
                assertThat(item.at("/lastActivity/source").asText()).isEqualTo("SAVE");
                assertThat(item.get("folders").asLong()).isEqualTo(3);
            } else if (id == m3 || id == m5) {
                assertThat(item.get("lastActivity").isNull()).isTrue();
            }
        });
    }

    /** No. 순번·20명 고정·초과 페이지 보정·0건 (AC-05a·명세 4.2 페이지). */
    @Test
    void pagingNumberingAndAdjust() throws Exception {
        long viewer = member("viewer@other.test", null, null, "ROLE_ADMIN", "active", "2026-11-01T00:00:00Z", false);
        for (int i = 0; i < 21; i++) {
            user(String.format("pg%02d@p.test", i), "2026-12-01T00:00:" + String.format("%02d", i) + "Z");
        }
        String t = admin(viewer);
        String q = "\"query\":\"@p.test\"";
        JsonNode p1 = members(t, "{" + q + "}");
        assertThat(p1.get("pageSize").asInt()).isEqualTo(20);
        assertThat(p1.get("totalCount").asLong()).isEqualTo(21);
        assertThat(p1.get("totalPages").asInt()).isEqualTo(2);
        assertThat(p1.get("items")).hasSize(20);
        assertThat(p1.at("/items/0/no").asLong()).isEqualTo(1);
        assertThat(p1.at("/items/19/no").asLong()).isEqualTo(20);
        JsonNode p2 = members(t, "{" + q + ",\"page\":2}");
        assertThat(p2.get("items")).hasSize(1);
        assertThat(p2.at("/items/0/no").asLong()).isEqualTo(21);
        assertThat(p2.get("pageAdjusted").asBoolean()).isFalse();
        JsonNode over = members(t, "{" + q + ",\"page\":7}");
        assertThat(over.get("page").asInt()).isEqualTo(2);
        assertThat(over.get("pageAdjusted").asBoolean()).isTrue();
        assertThat(over.at("/items/0/no").asLong()).isEqualTo(21);
        JsonNode none = members(t, "{\"query\":\"nobody-here\",\"page\":3}");
        assertThat(none.get("page").asInt()).isEqualTo(1);
        assertThat(none.get("totalPages").asInt()).isZero();
        assertThat(none.get("totalCount").asLong()).isZero();
        assertThat(none.get("items")).isEmpty();
    }

    /** 부풀림·삭제: 태그 여러 개 1건, 삭제 폴더 잔류 저장 S 제외·H 포함, 다른 회원 폴더 저장 제외, 탈퇴 회원 제외, 미분류 생성 없음. */
    @Test
    void inflationDeletionAndNoUnorganizedSideEffect() throws Exception {
        long viewer = member("viewer@other.test", null, null, "ROLE_ADMIN", "active", "2026-11-01T00:00:00Z", false);
        long x = user("x@i.test", "2026-11-01T00:00:00Z");
        long y = user("y@i.test", "2026-11-01T00:00:00Z");
        long z = member("z@i.test", null, null, "ROLE_USER", "active", "2026-11-01T00:00:00Z", true);
        long noFolder = user("nofolder@i.test", "2026-11-01T00:00:00Z");
        long f = folder(x, "CUSTOM", false);
        long u = folder(x, "UNORGANIZED", false);
        long fd = folder(x, "CUSTOM", true);
        long fy = folder(y, "CUSTOM", false);
        long fz = folder(z, "CUSTOM", false);
        long s1 = save(x, f, "2027-01-02T00:00:00Z", false);
        long tag1 = jdbc.queryForObject("INSERT INTO member_tag(owner_member_id, tag_name) VALUES (?, 't1') RETURNING member_tag_id", Long.class, x);
        long tag2 = jdbc.queryForObject("INSERT INTO member_tag(owner_member_id, tag_name) VALUES (?, 't2') RETURNING member_tag_id", Long.class, x);
        long tag3 = jdbc.queryForObject("INSERT INTO member_tag(owner_member_id, tag_name) VALUES (?, 't3') RETURNING member_tag_id", Long.class, x);
        jdbc.update("INSERT INTO member_saved_link_tag(member_saved_link_id, member_tag_id) VALUES (?,?),(?,?),(?,?)",
                s1, tag1, s1, tag2, s1, tag3);
        save(x, u, "2027-01-03T00:00:00Z", false);
        save(x, fd, "2027-01-06T16:00:00Z", false); // 삭제 폴더의 활성 저장: S 제외, H 포함(01-07 KST)
        save(x, f, "2027-01-04T00:00:00Z", true);   // 삭제 저장: S 제외, H 포함
        save(x, fy, "2027-01-08T00:00:00Z", false); // 다른 회원 소유 폴더: S·H 모두 제외
        save(z, fz, "2027-01-05T00:00:00Z", false); // 탈퇴 회원: 제외
        long foldersBefore = jdbc.queryForObject("SELECT count(*) FROM member_folder", Long.class);
        String t = admin(viewer);
        JsonNode o = overview(t);
        assertThat(o.get("keptLinks").asLong()).isEqualTo(2);
        JsonNode p = period(t, 30);
        assertThat(p.get("saves").asLong()).isEqualTo(4);
        assertThat(day(p, "2027-01-07").get("saves").asLong()).isEqualTo(1);
        assertThat(day(p, "2027-01-08").get("saves").asLong()).isZero();
        activation(t, 30);
        JsonNode list = members(t, "{\"query\":\"@i.test\",\"scope\":\"EMAIL\"}");
        assertThat(ids(list)).containsExactlyInAnyOrder(x, y, noFolder);
        list.get("items").forEach(item -> {
            if (item.get("memberId").asLong() == x) {
                assertThat(item.get("keptLinks").asLong()).isEqualTo(2);
                assertThat(item.get("folders").asLong()).isEqualTo(2);
                assertThat(item.at("/lastActivity/date").asText()).isEqualTo("2027-01-07");
                assertThat(item.at("/lastActivity/source").asText()).isEqualTo("SAVE");
            }
            if (item.get("memberId").asLong() == noFolder) {
                assertThat(item.get("folders").asLong()).isZero();
                assertThat(item.get("keptLinks").asLong()).isZero();
            }
        });
        long foldersAfter = jdbc.queryForObject("SELECT count(*) FROM member_folder", Long.class);
        assertThat(foldersAfter).isEqualTo(foldersBefore);
    }

    /** AC-04a·04b·04c: 가입 전 저장 제외, 삭제 후에도 인정, 168시간 정각 포함·1초 뒤 제외, 대기, 분모 0 두 이유, 반올림. */
    @Test
    void activationCohort() throws Exception {
        long viewer = member("viewer@other.test", null, null, "ROLE_ADMIN", "active", "2026-10-01T00:00:00Z", false);
        long c1 = user("c1@a.test", "2026-12-20T00:00:00Z");
        long c2 = user("c2@a.test", "2026-12-20T00:00:00Z");
        long c3 = user("c3@a.test", "2026-12-20T00:00:00Z");
        long c4 = user("c4@a.test", "2026-12-20T00:00:00Z");
        long c5 = user("c5@a.test", "2027-01-05T00:00:00Z");
        long c6 = user("c6@a.test", "2026-11-01T00:00:00Z");
        long c7 = user("c7@a.test", "2027-01-01T05:32:05Z"); // 정확히 T-168h → C7 포함
        save(c1, folder(c1, "CUSTOM", false), "2026-12-19T23:59:59Z", false); // 가입 전 저장
        save(c2, folder(c2, "CUSTOM", false), "2026-12-27T00:00:00Z", false); // +168h 정각
        save(c3, folder(c3, "CUSTOM", false), "2026-12-27T00:00:01Z", false); // +168h+1s
        save(c4, folder(c4, "CUSTOM", true), "2026-12-26T23:59:59Z", true);   // 삭제 폴더·삭제 저장
        save(c5, folder(c5, "CUSTOM", false), "2027-01-06T00:00:00Z", false); // 대기
        save(c6, folder(c6, "CUSTOM", false), "2026-12-25T00:00:00Z", false); // 코호트 밖
        String t = admin(viewer);
        JsonNode a30 = activation(t, 30);
        assertThat(a30.get("cohortSize").asLong()).isEqualTo(6); // c1 c2 c3 c4 c5 c7
        assertThat(a30.at("/firstSave/numerator").asLong()).isEqualTo(4); // c2 c3 c4 c5
        assertThat(a30.at("/firstSave/denominator").asLong()).isEqualTo(6);
        assertThat(a30.at("/firstSave/ratePercent").decimalValue()).isEqualByComparingTo("66.7");
        assertThat(a30.at("/sevenDaySave/denominator").asLong()).isEqualTo(5); // c1 c2 c3 c4 c7
        assertThat(a30.at("/sevenDaySave/numerator").asLong()).isEqualTo(2);   // c2 c4
        assertThat(a30.at("/sevenDaySave/ratePercent").decimalValue()).isEqualByComparingTo("40.0");
        assertThat(a30.at("/sevenDaySave/waiting").asLong()).isEqualTo(1);    // c5
        assertThat(a30.at("/sevenDaySave/emptyReason").isNull()).isTrue();
        JsonNode a7 = activation(t, 7);
        assertThat(a7.get("cohortSize").asLong()).isEqualTo(1); // c5
        assertThat(a7.at("/sevenDaySave/denominator").asLong()).isZero();
        assertThat(a7.at("/sevenDaySave/ratePercent").isNull()).isTrue();
        assertThat(a7.at("/sevenDaySave/emptyReason").asText()).isEqualTo("WAITING");
        assertThat(a7.at("/sevenDaySave/waiting").asLong()).isEqualTo(1);
        assertThat(a7.at("/firstSave/ratePercent").decimalValue()).isEqualByComparingTo("100.0");
        jdbc.update("UPDATE member SET created_at = '2026-10-01T00:00:00Z' WHERE member_id = ?", c5);
        JsonNode empty = activation(t, 7);
        assertThat(empty.get("cohortSize").asLong()).isZero();
        assertThat(empty.at("/firstSave/emptyReason").asText()).isEqualTo("NO_SIGNUPS");
        assertThat(empty.at("/sevenDaySave/emptyReason").asText()).isEqualTo("NO_SIGNUPS");
        assertThat(empty.at("/firstSave/ratePercent").isNull()).isTrue();
        assertThat(c7).isPositive();
    }

    /** I-01: 7일 = 168시간(일광절약 전환을 낀 가입도 7×24시간). LA 시간대 JVM 실행에서 '7 days' 였다면 1시간 어긋난다. */
    @Test
    void sevenDayWindowIs168HoursAcrossDst() throws Exception {
        long viewer = member("viewer@other.test", null, null, "ROLE_ADMIN", "active", "2026-10-01T00:00:00Z", false);
        clock.now = Instant.parse("2027-03-21T00:00:00Z");
        // 미국 일광절약 전환(2027-03-14) 직전 가입
        long exact = user("exact@d.test", "2027-03-13T10:00:00Z");
        long after = user("after@d.test", "2027-03-13T10:00:00Z");
        long before = user("before@d.test", "2027-03-13T10:00:00Z");
        save(exact, folder(exact, "CUSTOM", false), "2027-03-20T10:00:00Z", false);  // +168h 정각: 포함
        save(after, folder(after, "CUSTOM", false), "2027-03-20T10:00:01Z", false);  // +168h+1s: 제외
        save(before, folder(before, "CUSTOM", false), "2027-03-20T09:30:00Z", false); // '7 days'(LA)면 제외될 시각: 포함
        JsonNode a7 = activation(admin(viewer), 30);
        assertThat(a7.get("cohortSize").asLong()).isEqualTo(3);
        assertThat(a7.at("/sevenDaySave/denominator").asLong()).isEqualTo(3);
        assertThat(a7.at("/sevenDaySave/numerator").asLong()).isEqualTo(2);
    }

    /** AC-09b·7.5절: 기존 API 대표 묶음 — 비로그인 401, 인증 회원 200 (보안 규칙·인터셉터 추가 뒤에도 유지). */
    @Test
    void existingApisKeepAuthBehaviour() throws Exception {
        long u = user("legacy@l.test", "2026-11-01T00:00:00Z");
        List<String> paths = List.of("/api/auth/member", "/api/dashboard/calendar/range", "/api/folders/me/root",
                "/api/tags/owners/" + u, "/api/bookmarks");
        for (String p : paths) {
            assertThat(call(HttpMethod.GET, p, null, null).getStatusCode().value()).as(p).isEqualTo(401);
            assertThat(call(HttpMethod.GET, p, token(u, "ROLE_USER"), null).getStatusCode().value()).as(p).isEqualTo(200);
        }
    }

    /** 기록 시점: 갱신 성공 1행, 갱신 실패 0행, 401·403 0행, 로그아웃 0행, 일반 인증 API 1행, 관리자 API 1행(집계에서만 제외). */
    @Test
    void accessRecordingPoints() throws Exception {
        long refresher = user("refresher@r.test", "2026-11-01T00:00:00Z");
        long forbidden = user("forbidden@r.test", "2026-11-01T00:00:00Z");
        long expired = user("expired@r.test", "2026-11-01T00:00:00Z");
        long leaver = user("leaver@r.test", "2026-11-01T00:00:00Z");
        long normal = user("normal@r.test", "2026-11-01T00:00:00Z");
        long webRefreshFail = user("web-refresh-fail@r.test", "2026-11-01T00:00:00Z");
        long extRefreshFail = user("ext-refresh-fail@r.test", "2026-11-01T00:00:00Z");
        long exchangeFail = user("exchange-fail@r.test", "2026-11-01T00:00:00Z");
        long adm = member("adm@r.test", null, null, "ROLE_ADMIN", "active", "2026-11-01T00:00:00Z", false);

        String rt = authService.issueRefreshToken(refresher);
        HttpHeaders h = new HttpHeaders();
        h.add(HttpHeaders.COOKIE, "refreshToken=" + rt);
        ResponseEntity<String> refreshed = http.exchange(URI.create(http.getRootUri() + "/api/auth/refresh"),
                HttpMethod.POST, new HttpEntity<>(h), String.class);
        assertThat(refreshed.getStatusCode().value()).isEqualTo(200);
        HttpHeaders bad = new HttpHeaders();
        bad.add(HttpHeaders.COOKIE, "refreshToken=not-a-token");
        ResponseEntity<String> failed = http.exchange(URI.create(http.getRootUri() + "/api/auth/refresh"),
                HttpMethod.POST, new HttpEntity<>(bad), String.class);
        assertThat(failed.getStatusCode().value()).isEqualTo(401);
        assertThat(call(HttpMethod.GET, "/api/admin/overview", token(forbidden, "ROLE_USER"), null).getStatusCode().value()).isEqualTo(403);
        assertThat(call(HttpMethod.GET, "/api/auth/member", expiredToken(expired, "ROLE_USER"), null).getStatusCode().value()).isEqualTo(401);
        String leaverRt = authService.issueRefreshToken(leaver);
        HttpHeaders lh = new HttpHeaders();
        lh.setBearerAuth(token(leaver, "ROLE_USER"));
        lh.add(HttpHeaders.COOKIE, "refreshToken=" + leaverRt);
        assertThat(http.exchange(URI.create(http.getRootUri() + "/api/auth/logout"), HttpMethod.POST,
                new HttpEntity<>(lh), String.class).getStatusCode().value()).isEqualTo(200);
        // 유효한 Bearer 가 붙어 있어도 갱신·교환이 실패하면 기록하지 않는다(인터셉터 제외, 성공 때만 컨트롤러가 기록)
        HttpHeaders wb = new HttpHeaders();
        wb.setBearerAuth(token(webRefreshFail, "ROLE_USER"));
        wb.add(HttpHeaders.COOKIE, "refreshToken=not-a-token");
        assertThat(http.exchange(URI.create(http.getRootUri() + "/api/auth/refresh"), HttpMethod.POST,
                new HttpEntity<>(wb), String.class).getStatusCode().value()).isEqualTo(401);
        assertThat(call(HttpMethod.POST, "/api/auth/extension/refresh", token(extRefreshFail, "ROLE_USER"),
                "{\"refreshToken\":\"not-a-token\"}").getStatusCode().value()).isEqualTo(401);
        assertThat(call(HttpMethod.POST, "/api/auth/extension/exchange", token(exchangeFail, "ROLE_USER"),
                "{\"code\":\"not-a-code\"}").getStatusCode().value()).isEqualTo(401);
        ok(HttpMethod.GET, "/api/auth/member", token(normal, "ROLE_USER"), null);
        overview(admin(adm));

        // 작업 스레드는 1개(FIFO): 마지막에 넣은 기록이 보이면 앞의 기록도 처리된 것이다
        awaitAccessRows(adm, 1);
        awaitAccessRows(normal, 1);
        awaitAccessRows(refresher, 1);
        assertThat(accessRows(forbidden)).isZero();
        assertThat(accessRows(expired)).isZero();
        assertThat(accessRows(leaver)).isZero();
        assertThat(accessRows(webRefreshFail)).isZero();
        assertThat(accessRows(extRefreshFail)).isZero();
        assertThat(accessRows(exchangeFail)).isZero();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM member_daily_access", Long.class)).isEqualTo(3);
        // 관리자 행은 있지만 오늘 접속자에서 빠진다
        assertThat(overview(admin(adm)).at("/activeMembers/today/count").asLong()).isEqualTo(2);
        assertThat(jdbc.queryForObject("SELECT access_date FROM member_daily_access WHERE member_id = ?", LocalDate.class, normal))
                .isEqualTo(LocalDate.of(2027, 1, 8));
    }

    /**
     * AC-09b·4.4절: 접속 기록 쓰기가 실패해도 로그인(갱신)·기존 API 결과가 같고, 개인정보 없는 오류 로그만 남으며 DB 에 실패를 쓰지 않는다.
     * 기록이 정상으로 돌아오면 같은 날 다음 요청이 다시 기록한다.
     */
    @Test
    void accessWriteFailureDoesNotAffectLoginOrApis() throws Exception {
        long u = member("victim@w.test", "victimnick", "피해자", "ROLE_USER", "active", "2026-11-01T00:00:00Z", false);
        String bearer = token(u, "ROLE_USER");
        List<String> paths = List.of("/api/auth/member", "/api/dashboard/calendar/range", "/api/folders/me/root",
                "/api/tags/owners/" + u, "/api/bookmarks");
        Map<String, String> normalBodies = new LinkedHashMap<>();
        for (String p : paths) {
            ResponseEntity<String> r = call(HttpMethod.GET, p, bearer, null);
            assertThat(r.getStatusCode().value()).as(p).isEqualTo(200);
            normalBodies.put(p, r.getBody());
        }
        awaitAccessRows(u, 1);
        assertThat(accessLogs.list).isEmpty();

        // 다음 날(2027-01-09 09:00 KST)로 옮기고 표를 숨겨 쓰기가 실패하게 한다
        clock.now = Instant.parse("2027-01-09T00:00:00Z");
        jdbc.execute("ALTER TABLE member_daily_access RENAME TO member_daily_access_off");
        try {
            String rt = authService.issueRefreshToken(u);
            HttpHeaders h = new HttpHeaders();
            h.add(HttpHeaders.COOKIE, "refreshToken=" + rt);
            ResponseEntity<String> refreshed = http.exchange(URI.create(http.getRootUri() + "/api/auth/refresh"),
                    HttpMethod.POST, new HttpEntity<>(h), String.class);
            assertThat(refreshed.getStatusCode().value()).isEqualTo(200);
            assertThat(om.readTree(refreshed.getBody()).at("/data/accessToken").asText()).isNotBlank();
            for (String p : paths) {
                ResponseEntity<String> r = call(HttpMethod.GET, p, bearer, null);
                assertThat(r.getStatusCode().value()).as(p).isEqualTo(200);
                // 달력 범위 응답의 today 는 서버 시계(하루 옮김)를 따르므로 그 값만 맞춰 비교한다
                String expected = normalBodies.get(p).replace("\"today\":\"2027-01-08\"", "\"today\":\"2027-01-09\"");
                assertThat(r.getBody()).as(p).isEqualTo(expected);
            }
            // 마지막 요청이 제출한 기록 작업까지 끝난 뒤에 표를 복구한다(단일 작업 스레드에 완료 신호를 넣고 기다림)
            drainAccessQueue();
        } finally {
            jdbc.execute("ALTER TABLE member_daily_access_off RENAME TO member_daily_access");
        }
        assertThat(accessLogs.list).isNotEmpty();
        for (ILoggingEvent e : accessLogs.list) {
            // 허용된 메시지 틀과 인자(날짜·실패 종류·예외 클래스 이름)만 남는다 — 회원 ID 등 다른 값은 인자로도 없다
            String line = e.getFormattedMessage();
            assertThat(line).matches("\\[AccessLog\\] record failed date=2027-01-09 kind=WRITE_ERROR exception=[\\w.$]+");
            assertThat(e.getMessage()).isEqualTo("[AccessLog] record failed date={} kind={} exception={}");
            Object[] args = e.getArgumentArray();
            assertThat(args).hasSize(3);
            assertThat(args[0]).isEqualTo(LocalDate.of(2027, 1, 9));
            assertThat(args[1]).isEqualTo("WRITE_ERROR");
            assertThat(args[2]).isInstanceOf(String.class);
            assertThat((String) args[2]).matches("[\\w.$]+");
            assertThat(line).doesNotContain("victim").doesNotContain("피해자")
                    .doesNotContain("member_daily_access").doesNotContain("SELECT").doesNotContain("INSERT");
            assertThat(e.getThrowableProxy()).isNull();
        }
        // DB 에는 실패를 기록하지 않는다(그날 행 없음, 실패 기록용 표도 없음) — 복구 전 제출된 작업은 모두 끝났다
        assertThat(jdbc.queryForObject("SELECT count(*) FROM member_daily_access WHERE access_date = '2027-01-09'", Long.class)).isZero();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM information_schema.tables WHERE table_schema = current_schema() "
                + "AND table_name LIKE 'member_daily_access%'", Long.class)).isEqualTo(1);
        // 복구 뒤 같은 날 다음 요청이 다시 기록한다(이 요청이 만든 행)
        ok(HttpMethod.GET, "/api/auth/member", bearer, null);
        drainAccessQueue();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM member_daily_access WHERE member_id = ? AND access_date = '2027-01-09'",
                Long.class, u)).isEqualTo(1);
        assertThat(accessRows(u)).isEqualTo(2);
    }

    /** 단일 기록 작업 스레드(FIFO)에 빈 작업을 넣고 끝날 때까지 기다린다 → 그 전에 제출된 기록 작업이 모두 끝났다. */
    void drainAccessQueue() throws Exception {
        ExecutorService executor = (ExecutorService) ReflectionTestUtils.getField(accessRecorder, "executor");
        assertThat(executor).isNotNull();
        executor.submit(() -> { }).get(10, TimeUnit.SECONDS);
    }

    /** 동시 요청 20개 → 같은 회원·날짜 1행 (메모리 확인 + ON CONFLICT DO NOTHING), 쓰기 직접 동시 호출도 1행·첫 시각 유지. */
    @Test
    void concurrentRequestsMakeOneRow() throws Exception {
        long u = user("con@c.test", "2026-11-01T00:00:00Z");
        String bearer = token(u, "ROLE_USER");
        clock.now = Instant.parse("2027-01-10T00:00:00Z");
        ExecutorService pool = Executors.newFixedThreadPool(20);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<Integer>> results = new ArrayList<>();
        for (int i = 0; i < 20; i++) {
            results.add(pool.submit(() -> {
                start.await();
                return call(HttpMethod.GET, "/api/auth/member", bearer, null).getStatusCode().value();
            }));
        }
        start.countDown();
        for (Future<Integer> f : results) {
            assertThat(f.get(30, TimeUnit.SECONDS)).isEqualTo(200);
        }
        awaitAccessRows(u, 1);
        Thread.sleep(300);
        assertThat(accessRows(u)).isEqualTo(1);

        // DB 수준: 같은 회원·날짜를 20번 동시에 써도 1행, 첫 시각은 바뀌지 않는다
        long w = user("con2@c.test", "2026-11-01T00:00:00Z");
        CountDownLatch go = new CountDownLatch(1);
        List<Future<?>> writes = new ArrayList<>();
        for (int i = 0; i < 20; i++) {
            final int k = i;
            writes.add(pool.submit(() -> {
                go.await();
                accessLogWriter.write(w, LocalDate.of(2027, 1, 10),
                        OffsetDateTime.parse("2027-01-10T00:00:00Z").plusSeconds(k));
                return null;
            }));
        }
        go.countDown();
        for (Future<?> f : writes) {
            f.get(30, TimeUnit.SECONDS);
        }
        pool.shutdown();
        assertThat(accessRows(w)).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT first_seen_at FROM member_daily_access WHERE member_id = ?",
                OffsetDateTime.class, w).toInstant()).isBetween(Instant.parse("2027-01-10T00:00:00Z"),
                Instant.parse("2027-01-10T00:00:19Z"));
        accessLogWriter.write(w, LocalDate.of(2027, 1, 10), OffsetDateTime.parse("2027-01-10T09:00:00Z"));
        assertThat(jdbc.queryForObject("SELECT first_seen_at FROM member_daily_access WHERE member_id = ?",
                OffsetDateTime.class, w).toInstant()).isBefore(Instant.parse("2027-01-10T00:00:20Z"));
    }

    /** AC-06a: role 변경 → 기존 토큰은 이전 권한, 갱신 후 새 권한 (Q-05). */
    @Test
    void roleChangeAppliesAfterRefresh() throws Exception {
        long p = user("promote@r.test", "2026-11-01T00:00:00Z");
        String oldToken = token(p, "ROLE_USER");
        assertThat(call(HttpMethod.GET, "/api/admin/overview", oldToken, null).getStatusCode().value()).isEqualTo(403);
        jdbc.update("UPDATE member SET role = 'ROLE_ADMIN' WHERE member_id = ?", p);
        assertThat(call(HttpMethod.GET, "/api/admin/overview", oldToken, null).getStatusCode().value()).isEqualTo(403);
        String rt = authService.issueRefreshToken(p);
        HttpHeaders h = new HttpHeaders();
        h.add(HttpHeaders.COOKIE, "refreshToken=" + rt);
        ResponseEntity<String> refreshed = http.exchange(URI.create(http.getRootUri() + "/api/auth/refresh"),
                HttpMethod.POST, new HttpEntity<>(h), String.class);
        String newToken = om.readTree(refreshed.getBody()).at("/data/accessToken").asText();
        assertThat(call(HttpMethod.GET, "/api/admin/overview", newToken, null).getStatusCode().value()).isEqualTo(200);
        // 강등: 기존 관리자 토큰은 만료 전까지 유효(즉시 회수 보장 안 함), 갱신 후 403
        jdbc.update("UPDATE member SET role = 'ROLE_USER' WHERE member_id = ?", p);
        assertThat(call(HttpMethod.GET, "/api/admin/overview", newToken, null).getStatusCode().value()).isEqualTo(200);
        String rt2 = authService.issueRefreshToken(p);
        HttpHeaders h2 = new HttpHeaders();
        h2.add(HttpHeaders.COOKIE, "refreshToken=" + rt2);
        String demoted = om.readTree(http.exchange(URI.create(http.getRootUri() + "/api/auth/refresh"),
                HttpMethod.POST, new HttpEntity<>(h2), String.class).getBody()).at("/data/accessToken").asText();
        assertThat(call(HttpMethod.GET, "/api/admin/overview", demoted, null).getStatusCode().value()).isEqualTo(403);
    }
}
