package com.web.SearchWeb.dashboard;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.web.SearchWeb.config.jwt.JwtUtils;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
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
import java.sql.Connection;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 실제 HTTP(RANDOM_PORT, 실제 보안 필터·JWT) + 격리 PostgreSQL(현 DDL init_postgres.sql) 통합 시험. 기술 설계 7.2절.
 *
 * <p><b>실행 전제(안전장치):</b> 일회용 격리 PostgreSQL(hermes-test-* 컨테이너) 전용. 환경변수
 * {@code PG_IT_URL}, {@code PG_IT_USER}, {@code PG_IT_PASSWORD}, 그리고 파괴적 초기화 동의 표시
 * {@code PG_IT_DISPOSABLE=hermes-test} 가 모두 있어야 실행된다. 시작 시 DDL 을 적재하고 테이블을 TRUNCATE 한다.
 * 운영·공용 DB 에는 절대 사용하지 않는다.</p>
 *
 * <p>실행: {@code ./gradlew pgIntegrationTest [-PpgItJvmTimezone=America/Los_Angeles]}</p>
 */
@Tag("pg-it")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.profiles.active=pgit",
        "spring.datasource.driver-class-name=org.postgresql.Driver",
        "jwt.secret=cGctaXQtb25seS10ZXN0LXNlY3JldC1rZXktMzItYnl0ZXMtbWluIQ==",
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
        // 작업 49 후속: 프로필 pgit 에는 local/dev/prod 의 OAuth redirect-uri 가 없어 ClientRegistration 생성 실패
        // (redirectUri cannot be empty). 합성 루프백 값만 명시한다. 외부 OAuth 호출은 시험에서 일어나지 않는다.
        "spring.security.oauth2.client.registration.naver.redirect-uri=http://localhost/pg-it/oauth2/code/naver",
        "spring.security.oauth2.client.registration.google.redirect-uri=http://localhost/pg-it/oauth2/code/google",
        "spring.security.oauth2.client.registration.kakao.redirect-uri=http://localhost/pg-it/oauth2/code/kakao",
        // 기본 설정의 나머지 필수 자리표시자(값 없는 ${...})를 합성값으로 채운다.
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
class DashboardCalendarProductParserPgIntegrationTest {

    static PgItGuard.Target target;

    /** R1-07: 같은 pgIntegrationTest 실행(같은 PG_IT_RUN_ID)의 다른 pg-it 클래스와 스키마를 나누는 고정 태그. */
    static final String PG_IT_CLASS_TAG = "prod";

    /** 안전장치 검증·런 전용 스키마 생성이 끝나기 전에는 Spring 데이터소스 값을 등록하지 않는다(작업 49). */
    @DynamicPropertySource
    static void datasource(DynamicPropertyRegistry r) {
        target = PgItGuard.prepare(PgItGuard.validate(System::getenv, PG_IT_CLASS_TAG));
        r.add("spring.datasource.url", target::schemaUrl);
        r.add("spring.datasource.username", target::user);
        r.add("spring.datasource.password", target::password);
    }

    /*
     * [작업 55] 시험 대역 없음: 제품 컨텍스트의 @Component WebUrlCalendarHostParser(빌드 시 SHA 고정 JAR
     * libs/weburl/weburl-0.3.0-searchweb.jar)를 그대로 사용한다. 시험 전용 파서 설정을 두지 않는다.
     */

    @Autowired com.web.SearchWeb.dashboard.host.CalendarHostNormalizer hostNormalizer;

    /** 실제 제품 컨텍스트가 제품 파서(고정 JAR)를 쓰는지 확인(다른 파서 대체 방지). */
    @Test
    void contextUsesPatchedWebUrlParser() {
        assertThat(hostNormalizer.isAvailable()).isTrue();
        assertThat(hostNormalizer.parserId()).isEqualTo(com.web.SearchWeb.dashboard.host.WebUrlCalendarHostParser.ID);
        java.net.URL u = org.glavo.url.WebURL.class.getClassLoader().getResource("org/glavo/url/internal/UrlParser$1.class");
        assertThat(u).isNotNull();
        assertThat(u.toString()).contains("weburl-0.3.0-searchweb.jar!/");
    }

    /* 작업 49 의 합성 URI 파서 설정(SyntheticHostParserConfig)은 이 overlay 에서 삭제했다. */

    @Autowired TestRestTemplate http;
    @Autowired JdbcTemplate jdbc;
    @Autowired DataSource dataSource;
    @Autowired JwtUtils jwtUtils;
    final ObjectMapper om = new ObjectMapper();

    static boolean schemaLoaded;
    long memberA;
    long memberB;
    long folderA1;
    long folderA2;
    long folderB1;
    long deletedFolderA;
    long unorganizedA;
    long tagA1;
    long tagA2;

    @BeforeEach
    void reset() throws Exception {
        if (!schemaLoaded) {
            try (Connection c = dataSource.getConnection()) {
                ScriptUtils.executeSqlScript(c, new ClassPathResource("db/init_postgres.sql"));
            }
            schemaLoaded = true;
        }
        PgItGuard.assertRunSchema(jdbc.queryForObject("select current_schema()", String.class), target);
        jdbc.execute("TRUNCATE member_saved_link_tag, member_saved_link, member_tag, member_folder, link, member RESTART IDENTITY CASCADE");
        memberA = jdbc.queryForObject("INSERT INTO member(email, nick_name) VALUES ('a@pg-it.test','A') RETURNING member_id", Long.class);
        memberB = jdbc.queryForObject("INSERT INTO member(email, nick_name) VALUES ('b@pg-it.test','B') RETURNING member_id", Long.class);
        folderA1 = folder(memberA, "같은이름", "CUSTOM", false);
        // 실제 스키마 uq_member_folder_root_name_ci: 활성 루트 폴더 이름은 회원별 대소문자 무시 유일.
        // 동명 폴더 ID 분리 의도는 유지하되, 두 번째는 다른 부모(folderA1 하위)의 동명 폴더로 둔다(작업 49 runner3).
        folderA2 = jdbc.queryForObject("INSERT INTO member_folder(owner_member_id, folder_name, folder_type, parent_folder_id) "
                + "VALUES (?, '같은이름', 'CUSTOM', ?) RETURNING member_folder_id", Long.class, memberA, folderA1);
        unorganizedA = folder(memberA, "미분류", "UNORGANIZED", false);
        deletedFolderA = folder(memberA, "삭제됨", "CUSTOM", true);
        folderB1 = folder(memberB, "B폴더", "CUSTOM", false);
        tagA1 = jdbc.queryForObject("INSERT INTO member_tag(owner_member_id, tag_name) VALUES (?, 'zeta') RETURNING member_tag_id", Long.class, memberA);
        tagA2 = jdbc.queryForObject("INSERT INTO member_tag(owner_member_id, tag_name) VALUES (?, 'alpha') RETURNING member_tag_id", Long.class, memberA);
    }

    private long folder(long owner, String name, String type, boolean deleted) {
        return jdbc.queryForObject("INSERT INTO member_folder(owner_member_id, folder_name, folder_type, deleted_at) "
                + "VALUES (?,?,?," + (deleted ? "now()" : "NULL") + ") RETURNING member_folder_id", Long.class, owner, name, type);
    }

    private long link(String url) {
        return jdbc.queryForObject("INSERT INTO link(canonical_url, original_url, primary_category_id) VALUES (?,?,1) "
                + "ON CONFLICT (canonical_url) DO UPDATE SET updated_at = now() RETURNING link_id", Long.class, url, url);
    }

    private long save(long member, long folder, String url, String title, String createdAtUtc) {
        return jdbc.queryForObject("INSERT INTO member_saved_link(link_id, member_folder_id, display_title, created_at, created_by_member_id) "
                + "VALUES (?,?,?,?::timestamptz,?) RETURNING member_saved_link_id", Long.class,
                link(url), folder, title, createdAtUtc, member);
    }

    private JsonNode get(long member, String path) throws Exception {
        ResponseEntity<String> res = exchange(member, path);
        assertThat(res.getStatusCode().value()).as(path + " " + res.getBody()).isEqualTo(200);
        return om.readTree(res.getBody()).get("data");
    }

    private ResponseEntity<String> exchange(Long member, String path) {
        HttpHeaders h = new HttpHeaders();
        if (member != null) {
            h.setBearerAuth(jwtUtils.generateAccessToken(member, "ROLE_USER"));
        }
        return http.exchange(URI.create(http.getRootUri() + path), HttpMethod.GET, new HttpEntity<>(h), String.class);
    }

    private String errorCode(ResponseEntity<String> res) throws Exception {
        return om.readTree(res.getBody()).path("error").path("code").asText();
    }

    // (3) 14:59:59Z / 15:00:00Z 는 KST 전날/다음날로 분리 (JVM 시간대와 무관해야 함: -PpgItJvmTimezone 로 반복)
    @Test
    void kstDayBoundary() throws Exception {
        save(memberA, folderA1, "https://a.test/1", "before", "2026-11-20T14:59:59Z");
        save(memberA, folderA1, "https://a.test/2", "after", "2026-11-20T15:00:00Z");
        JsonNode s = get(memberA, "/api/dashboard/calendar/summary?from=2026-11-20&to=2026-11-21");
        assertThat(s.get("days").get(0).get("count").asLong()).isEqualTo(1);
        assertThat(s.get("days").get(1).get("count").asLong()).isEqualTo(1);
        JsonNode l = get(memberA, "/api/dashboard/calendar/days/2026-11-21/links");
        assertThat(l.get("items").get(0).get("title").asText()).isEqualTo("after");
        assertThat(l.get("items").get(0).get("createdAt").asText()).isEqualTo("2026-11-21T00:00:00+09:00");
    }

    // (1) 태그 여러 개 1건은 1행, 태그 이름순 / AC-05d 삭제 폴더의 활성 저장 건 제외 / 삭제 저장 건 제외
    @Test
    void tagsDoNotMultiplyRowsAndDeletedFolderExcluded() throws Exception {
        long id = save(memberA, folderA1, "https://t.test/", "tagged", "2026-11-19T01:00:00Z");
        jdbc.update("INSERT INTO member_saved_link_tag(member_saved_link_id, member_tag_id) VALUES (?,?),(?,?)", id, tagA1, id, tagA2);
        save(memberA, deletedFolderA, "https://gone.test/", "in deleted folder", "2026-11-19T02:00:00Z");
        long del = save(memberA, folderA1, "https://del.test/", "deleted", "2026-11-19T03:00:00Z");
        jdbc.update("UPDATE member_saved_link SET deleted_at = now() WHERE member_saved_link_id = ?", del);

        JsonNode s = get(memberA, "/api/dashboard/calendar/summary?from=2026-11-19&to=2026-11-19");
        assertThat(s.get("days").get(0).get("count").asLong()).isEqualTo(1);
        JsonNode l = get(memberA, "/api/dashboard/calendar/days/2026-11-19/links");
        assertThat(l.get("totalCount").asLong()).isEqualTo(1);
        assertThat(l.get("items")).hasSize(1);
        assertThat(l.get("items").get(0).get("tags").toString()).isEqualTo("[\"alpha\",\"zeta\"]");
        JsonNode f = get(memberA, "/api/dashboard/calendar/days/2026-11-19/folders");
        assertThat(f.get("totalCount").asLong()).isEqualTo(1);
    }

    // (4) 회원 분리·타인 폴더 403·무인증/위조 401, 요청 파라미터의 회원 ID 무시
    @Test
    void memberIsolationAndAuth() throws Exception {
        save(memberA, folderA1, "https://a.test/", "A", "2026-11-18T01:00:00Z");
        save(memberB, folderB1, "https://b.test/", "B", "2026-11-18T01:00:00Z");
        JsonNode lb = get(memberB, "/api/dashboard/calendar/days/2026-11-18/links?memberId=" + memberA);
        assertThat(lb.get("totalCount").asLong()).isEqualTo(1);
        assertThat(lb.get("items").get(0).get("title").asText()).isEqualTo("B");

        ResponseEntity<String> forbidden = exchange(memberA, "/api/dashboard/calendar/days/2026-11-18/links?folderId=" + folderB1);
        assertThat(forbidden.getStatusCode().value()).isEqualTo(403);
        assertThat(errorCode(forbidden)).isEqualTo("F003");

        assertThat(exchange(null, "/api/dashboard/calendar/range").getStatusCode().value()).isEqualTo(401);
        HttpHeaders h = new HttpHeaders();
        h.setBearerAuth("not.a.valid-token");
        ResponseEntity<String> forged = http.exchange(URI.create(http.getRootUri() + "/api/dashboard/calendar/range"),
                HttpMethod.GET, new HttpEntity<>(h), String.class);
        assertThat(forged.getStatusCode().value()).isEqualTo(401);

        JsonNode deleted = get(memberA, "/api/dashboard/calendar/days/2026-11-18/links?folderId=" + deletedFolderA);
        assertThat(deleted.get("totalCount").asLong()).isZero();
    }

    // (5) 250건 → 100/100/50, 동률 created_at 은 ID 내림차순, 중복·누락 0, 총수/집계/칩 합 일치
    @Test
    void pagingTwoHundredFiftyWithTies() throws Exception {
        List<Long> ids = new ArrayList<>();
        for (int i = 0; i < 250; i++) {
            long folder = i % 3 == 0 ? folderA2 : (i % 3 == 1 ? folderA1 : unorganizedA);
            String ts = OffsetDateTime.parse("2026-11-17T00:00:00Z").plusSeconds(i / 2).toString(); // 2건씩 동률
            ids.add(save(memberA, folder, "https://p.test/" + i, "page " + i, ts));
        }
        Set<Long> seen = new HashSet<>();
        List<Integer> sizes = new ArrayList<>();
        String cursor = null;
        long prevTs = Long.MAX_VALUE;
        long prevId = Long.MAX_VALUE;
        do {
            JsonNode page = get(memberA, "/api/dashboard/calendar/days/2026-11-17/links"
                    + (cursor == null ? "" : "?cursor=" + cursor));
            assertThat(page.get("totalCount").asLong()).isEqualTo(250);
            sizes.add(page.get("items").size());
            for (JsonNode it : page.get("items")) {
                long id = it.get("bookmarkId").asLong();
                long ts = OffsetDateTime.parse(it.get("createdAt").asText()).toInstant().toEpochMilli();
                assertThat(ts < prevTs || (ts == prevTs && id < prevId)).as("order at " + id).isTrue();
                prevTs = ts;
                prevId = id;
                assertThat(seen.add(id)).as("duplicate " + id).isTrue();
            }
            cursor = page.get("nextCursor").isNull() ? null : page.get("nextCursor").asText();
        } while (cursor != null);
        assertThat(sizes).containsExactly(100, 100, 50);
        assertThat(seen).containsExactlyInAnyOrderElementsOf(ids);

        JsonNode s = get(memberA, "/api/dashboard/calendar/summary?from=2026-11-17&to=2026-11-17");
        assertThat(s.get("days").get(0).get("count").asLong()).isEqualTo(250);
        JsonNode f = get(memberA, "/api/dashboard/calendar/days/2026-11-17/folders");
        long sum = 0;
        for (JsonNode c : f.get("folders")) {
            sum += c.get("count").asLong();
            JsonNode one = get(memberA, "/api/dashboard/calendar/days/2026-11-17/links?folderId=" + c.get("folderId").asLong());
            assertThat(one.get("totalCount").asLong()).isEqualTo(c.get("count").asLong());
        }
        assertThat(sum).isEqualTo(250);
        assertThat(f.get("totalCount").asLong()).isEqualTo(250);
        // 동명 폴더는 ID 로 분리, 최신 등장 순 (가장 최신 i=249 → unorganized? 249%3==0 → folderA2)
        assertThat(f.get("folders").get(0).get("folderId").asLong()).isEqualTo(folderA2);
        assertThat(f.get("folders")).hasSize(3);
    }

    // (6) % _ \ 리터럴·대소문자·공백 trim, URL/태그/폴더명만 일치는 제외
    @Test
    void titleSearchIsLiteralAndTitleOnly() throws Exception {
        save(memberA, folderA1, "https://s.test/1", "50% Off_Sale \\ Path", "2026-11-16T01:00:00Z");
        save(memberA, folderA1, "https://s.test/2", "500 offxsale", "2026-11-16T02:00:00Z");
        save(memberA, folderA1, "https://percent.test/50%", "no match title", "2026-11-16T03:00:00Z");
        assertThat(get(memberA, "/api/dashboard/calendar/days/2026-11-16/links?query=" + enc(" 50% OFF_ ")).get("totalCount").asLong()).isEqualTo(1);
        assertThat(get(memberA, "/api/dashboard/calendar/days/2026-11-16/links?query=" + enc("\\ path")).get("totalCount").asLong()).isEqualTo(1);
        assertThat(get(memberA, "/api/dashboard/calendar/days/2026-11-16/links?query=percent").get("totalCount").asLong()).isZero();
        assertThat(get(memberA, "/api/dashboard/calendar/days/2026-11-16/links?query=" + enc("같은이름")).get("totalCount").asLong()).isZero();
        JsonNode s = get(memberA, "/api/dashboard/calendar/summary?from=2026-11-16&to=2026-11-16&query=" + enc("_"));
        assertThat(s.get("days").get(0).get("count").asLong()).isEqualTo(1);
    }

    private static String enc(String s) {
        return java.net.URLEncoder.encode(s, java.nio.charset.StandardCharsets.UTF_8);
    }

    // (7) 범위 밖·역전·32일·잘못된 날짜/커서/folder → 400, 500 없음
    @Test
    void invalidRequestsAre400() throws Exception {
        String[][] cases = {
                {"/api/dashboard/calendar/summary?from=2026-11-10&to=2026-11-09", "D001"},
                {"/api/dashboard/calendar/summary?from=2026-05-01&to=2026-05-02", "D001"},
                {"/api/dashboard/calendar/summary?from=2026-10-01&to=2026-11-01", "D001"},
                {"/api/dashboard/calendar/days/2026-02-30/links", "D001"},
                {"/api/dashboard/calendar/days/2026-11-17/links?cursor=%25%25", "D002"},
                {"/api/dashboard/calendar/days/2026-11-17/links?cursor=" + Base64.getUrlEncoder().withoutPadding().encodeToString("1:1".getBytes()), "D002"},
                {"/api/dashboard/calendar/days/2026-11-17/links?folderId=abc", "D003"},
        };
        for (String[] c : cases) {
            ResponseEntity<String> res = exchange(memberA, c[0]);
            assertThat(res.getStatusCode().value()).as(c[0]).isEqualTo(400);
            assertThat(errorCode(res)).as(c[0]).isEqualTo(c[1]);
        }
    }

    // (8) 아이콘: 실제 HTTP+PG 에서 같은 host 1그룹, 최신 등장 순 최대 4개 + 초과 true, count 는 전체 행, 문법 실패는 건별 invalid
    @Test
    void representativeSitesGroupedByHostLatestFirst() throws Exception {
        save(memberA, folderA1, "https://d.test/old", "d", "2026-11-15T01:00:00Z");
        save(memberA, folderA1, "https://A.test/1", "a-old", "2026-11-15T02:00:00Z");
        save(memberA, folderA2, "https://c.test/", "c", "2026-11-15T03:00:00Z");
        save(memberA, folderA1, "http://b.test/x", "b", "2026-11-15T04:00:00Z");
        save(memberA, unorganizedA, "https://a.test/2", "a-new", "2026-11-15T05:00:00Z");
        save(memberA, folderA1, "https://e.test/", "e", "2026-11-15T06:00:00Z");
        save(memberA, folderA1, "https://x.test/one", "solo", "2026-11-14T01:00:00Z");
        save(memberA, folderA1, "https://bad host.test/", "bad", "2026-11-14T02:00:00Z");

        JsonNode s = get(memberA, "/api/dashboard/calendar/summary?from=2026-11-14&to=2026-11-15");
        assertThat(s.get("hostsAvailable").asBoolean()).isTrue();
        JsonNode d14 = s.get("days").get(0);
        JsonNode d15 = s.get("days").get(1);
        assertThat(d15.get("count").asLong()).isEqualTo(6);
        List<String> hosts = new ArrayList<>();
        d15.get("sites").forEach(n -> hosts.add(n.get("host").asText()));
        assertThat(hosts).containsExactly("e.test", "a.test", "b.test", "c.test");
        assertThat(d15.get("hasMoreSites").asBoolean()).isTrue();

        assertThat(d14.get("count").asLong()).isEqualTo(2);
        assertThat(d14.get("sites")).hasSize(2);
        assertThat(d14.get("sites").get(0).get("host").isNull()).as("invalid → host null").isTrue();
        assertThat(d14.get("sites").get(1).get("host").asText()).isEqualTo("x.test");
        assertThat(d14.get("hasMoreSites").asBoolean()).isFalse();

        JsonNode l = get(memberA, "/api/dashboard/calendar/days/2026-11-15/links");
        assertThat(l.get("hostsAvailable").asBoolean()).isTrue();
        assertThat(l.get("items").get(1).get("host").asText()).isEqualTo("a.test");
        JsonNode l14 = get(memberA, "/api/dashboard/calendar/days/2026-11-14/links");
        assertThat(l14.get("items").get(0).get("host").isNull()).isTrue();
        assertThat(l14.get("totalCount").asLong()).isEqualTo(2);
    }

    // (9) [작업 51] ASCII A-label 대소문자·Unicode 동치와 깨진 ASCII A-label(현행 WHATWG ASCII 예외)을 실제 응답에서 확인
    @Test
    void asciiALabelCaseEquivalenceInRealResponse() throws Exception {
        save(memberA, folderA1, "https://xn--fa-hia.de/a", "alabel-lower", "2026-11-13T01:00:00Z");
        save(memberA, folderA1, "https://XN--FA-HIA.de/b", "alabel-upper", "2026-11-13T02:00:00Z");
        save(memberA, folderA2, "https://fa\u00df.de/c", "unicode", "2026-11-13T03:00:00Z");
        save(memberA, folderA1, "https://fass.de/", "fass", "2026-11-13T04:00:00Z");
        save(memberA, unorganizedA, "https://xn--zz.de/x", "broken-lower", "2026-11-13T05:00:00Z");
        save(memberA, folderA1, "https://XN--ZZ.de/y", "broken-upper", "2026-11-13T06:00:00Z");

        JsonNode s = get(memberA, "/api/dashboard/calendar/summary?from=2026-11-13&to=2026-11-13");
        assertThat(s.get("hostsAvailable").asBoolean()).isTrue();
        JsonNode day = s.get("days").get(0);
        assertThat(day.get("count").asLong()).isEqualTo(6);
        List<String> hosts = new ArrayList<>();
        day.get("sites").forEach(n -> hosts.add(n.get("host").isNull() ? null : n.get("host").asText()));
        // 최신 등장 순: xn--zz.de(2건 1그룹) → fass.de → xn--fa-hia.de(A-label 대소문자 + faß.de 1그룹)
        assertThat(hosts).containsExactly("xn--zz.de", "fass.de", "xn--fa-hia.de");
        assertThat(day.get("hasMoreSites").asBoolean()).isFalse();

        JsonNode l = get(memberA, "/api/dashboard/calendar/days/2026-11-13/links");
        List<String> itemHosts = new ArrayList<>();
        l.get("items").forEach(n -> itemHosts.add(n.get("title").asText() + "=" + n.get("host").asText()));
        assertThat(itemHosts).containsExactly(
                "broken-upper=xn--zz.de", "broken-lower=xn--zz.de", "fass=fass.de",
                "unicode=xn--fa-hia.de", "alabel-upper=xn--fa-hia.de", "alabel-lower=xn--fa-hia.de");
    }

    // (2) 같은 폴더 POST 2회 → 2회차 created=false, 달력 개수·created_at 불변 / 다른 폴더는 각 1건
    @Test
    void duplicatePostDoesNotChangeCalendarCount() throws Exception {
        String body = "{\"url\":\"https://dup.test/x\",\"displayTitle\":\"dup\",\"primaryCategoryId\":1,"
                + "\"folderTarget\":{\"type\":\"EXISTING\",\"memberFolderId\":" + folderA1 + "}}";
        HttpHeaders h = new HttpHeaders();
        h.setBearerAuth(jwtUtils.generateAccessToken(memberA, "ROLE_USER"));
        h.setContentType(MediaType.APPLICATION_JSON);
        ResponseEntity<String> first = http.exchange(URI.create(http.getRootUri() + "/api/bookmarks"), HttpMethod.POST, new HttpEntity<>(body, h), String.class);
        ResponseEntity<String> second = http.exchange(URI.create(http.getRootUri() + "/api/bookmarks"), HttpMethod.POST, new HttpEntity<>(body, h), String.class);
        assertThat(first.getStatusCode().value()).as(first.getBody()).isEqualTo(201);
        assertThat(second.getStatusCode().value()).as(second.getBody()).isEqualTo(200);
        assertThat(om.readTree(second.getBody()).path("data").path("created").asBoolean()).isFalse();
        String other = body.replace(String.valueOf(folderA1), String.valueOf(folderA2));
        http.exchange(URI.create(http.getRootUri() + "/api/bookmarks"), HttpMethod.POST, new HttpEntity<>(other, h), String.class);
        String today = get(memberA, "/api/dashboard/calendar/range").get("today").asText();
        JsonNode l = get(memberA, "/api/dashboard/calendar/days/" + today + "/links");
        assertThat(l.get("totalCount").asLong()).isEqualTo(2);
    }
}
