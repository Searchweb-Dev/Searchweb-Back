package com.web.SearchWeb.bookmark;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.web.SearchWeb.auth.service.AuthService;
import com.web.SearchWeb.auth.service.ExtensionAuthCodeService;
import com.web.SearchWeb.config.jwt.JwtUtils;
import com.web.SearchWeb.dashboard.PgItGuard;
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
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 링크·태그·로그인 API 를 실제 HTTP(RANDOM_PORT, 실제 보안 필터·JWT) + 격리 PostgreSQL 로 확인한다.
 * 실행 전제는 PgItGuard 와 같다. 데이터는 전부 합성값이다.
 */
@Tag("pg-it")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.profiles.active=pgit",
        "spring.datasource.driver-class-name=org.postgresql.Driver",
        "jwt.secret=" + LinkOwnershipPgIntegrationTest.SECRET,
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
})
class LinkOwnershipPgIntegrationTest {

    static final String SECRET = "cGctaXQtb25seS10ZXN0LXNlY3JldC1rZXktMzItYnl0ZXMtbWluIQ==";
    static PgItGuard.Target target;
    static boolean schemaLoaded;

    @DynamicPropertySource
    static void datasource(DynamicPropertyRegistry r) {
        target = PgItGuard.prepare(PgItGuard.validate(System::getenv, "lnk"));
        r.add("spring.datasource.url", target::schemaUrl);
        r.add("spring.datasource.username", target::user);
        r.add("spring.datasource.password", target::password);
    }

    @Autowired TestRestTemplate http;
    @Autowired JdbcTemplate jdbc;
    @Autowired DataSource dataSource;
    @Autowired JwtUtils jwtUtils;
    @Autowired AuthService authService;
    @Autowired ExtensionAuthCodeService codeService;
    final ObjectMapper om = new ObjectMapper();

    long a;
    long b;
    long folderA;
    long folderB;

    @BeforeEach
    void reset() throws Exception {
        if (!schemaLoaded) {
            try (Connection c = dataSource.getConnection()) {
                ScriptUtils.executeSqlScript(c, new ClassPathResource("db/init_postgres.sql"));
            }
            schemaLoaded = true;
        }
        PgItGuard.assertRunSchema(jdbc.queryForObject("select current_schema()", String.class), target);
        jdbc.execute("TRUNCATE refresh_token, member_saved_link_tag, member_saved_link, member_tag, member_folder, link, member CASCADE");
        a = member("a@l.test");
        b = member("b@l.test");
        folderA = folder(a, "A폴더");
        folderB = folder(b, "B폴더");
    }

    // ---------- 도우미 ----------

    long member(String email) {
        return jdbc.queryForObject("INSERT INTO member(email) VALUES (?) RETURNING member_id", Long.class, email);
    }

    long folder(long owner, String name) {
        return jdbc.queryForObject("INSERT INTO member_folder(owner_member_id, folder_name) VALUES (?,?) RETURNING member_folder_id",
                Long.class, owner, name);
    }

    /** 예전 기준으로 이미 저장돼 있던 링크. */
    long legacyLink(long creator, String canonical, String original, String domain) {
        return jdbc.queryForObject("INSERT INTO link(canonical_url, original_url, domain, primary_category_id, created_by_member_id) "
                + "VALUES (?,?,?,1,?) RETURNING link_id", Long.class, canonical, original, domain, creator);
    }

    long legacySave(long member, long folder, long link) {
        return jdbc.queryForObject("INSERT INTO member_saved_link(link_id, member_folder_id, display_title, created_by_member_id) "
                + "VALUES (?,?,'old',?) RETURNING member_saved_link_id", Long.class, link, folder, member);
    }

    ResponseEntity<String> call(Long member, HttpMethod method, String path, Object body) throws Exception {
        HttpHeaders h = new HttpHeaders();
        if (member != null) h.setBearerAuth(jwtUtils.generateAccessToken(member, "ROLE_USER"));
        h.setContentType(MediaType.APPLICATION_JSON);
        return http.exchange(URI.create(http.getRootUri() + path), method,
                new HttpEntity<>(body == null ? null : om.writeValueAsString(body), h), String.class);
    }

    void expect(int status, Long member, HttpMethod method, String path, Object body) throws Exception {
        ResponseEntity<String> res = call(member, method, path, body);
        assertThat(res.getStatusCode().value()).as(method + " " + path + " " + res.getBody()).isEqualTo(status);
    }

    JsonNode data(Long member, HttpMethod method, String path, Object body) throws Exception {
        ResponseEntity<String> res = call(member, method, path, body);
        assertThat(res.getStatusCode().is2xxSuccessful()).as(method + " " + path + " " + res.getBody()).isTrue();
        return om.readTree(res.getBody()).get("data");
    }

    JsonNode save(long member, long folder, String url) throws Exception {
        return data(member, HttpMethod.POST, "/api/bookmarks", Map.of("displayTitle", "t", "url", url, "tags", "one",
                "folderTarget", Map.of("type", "EXISTING", "memberFolderId", folder)));
    }

    long saveNew(long member, long folder, String url) throws Exception {
        JsonNode saved = save(member, folder, url);
        assertThat(saved.get("created").asBoolean()).as(url).isTrue();
        return saved.get("bookmarkId").asLong();
    }

    String openedUrl(long member, long bookmarkId) throws Exception {
        return data(member, HttpMethod.GET, "/api/bookmarks/" + bookmarkId, null).at("/link/originalUrl").asText();
    }

    Map<String, Object> edit(Long folder, String title) {
        Map<String, Object> m = new HashMap<>();
        m.put("memberFolderId", folder);
        m.put("displayTitle", title);
        m.put("note", "changed");
        m.put("tags", "two");
        return m;
    }

    String row(long bookmarkId) {
        return jdbc.queryForObject("SELECT concat_ws('|', s.display_title, s.note, s.member_folder_id, s.deleted_at IS NULL, "
                + "(SELECT string_agg(t.tag_name, ',') FROM member_saved_link_tag st JOIN member_tag t USING (member_tag_id) "
                + " WHERE st.member_saved_link_id = s.member_saved_link_id AND st.deleted_at IS NULL)) "
                + "FROM member_saved_link s WHERE member_saved_link_id = ?", String.class, bookmarkId);
    }

    // ---------- 링크 수정·조회·삭제 ----------

    @Test
    void onlyOwnerCanEditBookmark() throws Exception {
        long mine = saveNew(a, folderA, "https://l.test/a");
        String before = row(mine);
        for (String path : new String[]{"/api/bookmarks/" + mine, "/myPage/" + b + "/bookmark/" + mine}) {
            for (Long folder : new Long[]{folderB, folderA, null}) {
                expect(403, b, HttpMethod.PUT, path, edit(folder, "hacked"));
            }
            assertThat(row(mine)).isEqualTo(before);
        }
        expect(403, b, HttpMethod.PUT, "/myPage/" + a + "/bookmark/" + mine, edit(folderB, "hacked"));
        assertThat(row(mine)).isEqualTo(before);
    }

    @Test
    void bookmarkMovesOnlyToOwnActiveFolder() throws Exception {
        long own = saveNew(b, folderB, "https://l.test/b");
        String before = row(own);
        long deleted = folder(b, "삭제됨");
        jdbc.update("UPDATE member_folder SET deleted_at = now() WHERE member_folder_id = ?", deleted);
        for (String path : new String[]{"/api/bookmarks/" + own, "/myPage/" + b + "/bookmark/" + own}) {
            expect(403, b, HttpMethod.PUT, path, edit(folderA, "x"));
            expect(404, b, HttpMethod.PUT, path, edit(deleted, "x"));
            assertThat(row(own)).isEqualTo(before);
        }
        long second = folder(b, "둘째");
        expect(200, b, HttpMethod.PUT, "/api/bookmarks/" + own, edit(second, "moved"));
        assertThat(row(own)).isEqualTo("moved|changed|" + second + "|t|two");
        expect(200, b, HttpMethod.PUT, "/myPage/" + b + "/bookmark/" + own, edit(null, "kept"));
        assertThat(row(own)).isEqualTo("kept|changed|" + second + "|t|two");
    }

    @Test
    void missingOrForeignBookmarkIsNot500() throws Exception {
        long mine = saveNew(a, folderA, "https://l.test/a");
        String path = "/api/bookmarks/" + mine;
        expect(403, b, HttpMethod.GET, path, null);
        expect(403, b, HttpMethod.DELETE, path, null);
        expect(403, b, HttpMethod.PATCH, path + "/read", null);
        expect(200, a, HttpMethod.DELETE, path, null);
        for (String gone : new String[]{path, "/api/bookmarks/999999999"}) {
            for (long who : new long[]{a, b}) {
                expect(404, who, HttpMethod.GET, gone, null);
                expect(404, who, HttpMethod.DELETE, gone, null);
                expect(404, who, HttpMethod.PATCH, gone + "/read", null);
                expect(404, who, HttpMethod.PUT, gone, edit(null, "x"));
            }
        }
    }

    // ---------- 링크 주소 ----------

    @Test
    void differentAddressesAreSavedSeparately() throws Exception {
        String[] urls = {"https://l.test/p", "https://l.test/p?id=1", "https://l.test/p?id=2", "https://l.test:8443/p",
                "https://l.test/p#one", "https://l.test/p#two"};
        for (String url : urls) {
            assertThat(openedUrl(a, saveNew(a, folderA, url))).isEqualTo(url);
        }
        for (String url : urls) {
            assertThat(save(a, folderA, url).get("created").asBoolean()).as(url).isFalse();
            assertThat(call(a, HttpMethod.GET, "/api/bookmarks/check?url=" + java.net.URLEncoder.encode(url, "UTF-8"), null).getBody()).isEqualTo("true");
        }
        assertThat(save(a, folderA, "https://l.test/p?utm_source=x&fbclid=1&gclid=2").get("created").asBoolean()).isFalse();
        assertThat(call(a, HttpMethod.GET, "/api/bookmarks/check?url=https://l.test/p?id=3", null).getBody()).isEqualTo("false");
    }

    @Test
    void longAddressIsSavedWhole() throws Exception {
        StringBuilder random = new StringBuilder();
        new java.util.Random(1).ints(4000, 0, 36).forEach(i -> random.append(Character.forDigit(i, 36)));
        String url = "https://l.test/p?q=" + random;
        url = url.substring(0, 2000);
        assertThat(openedUrl(a, saveNew(a, folderA, url))).isEqualTo(url);
        String longHost = "https://" + random.substring(0, 300) + "/p";
        assertThat(openedUrl(a, saveNew(a, folderA, longHost))).isEqualTo(longHost);
    }

    @Test
    void ownLegacyLinkIsReusedAndOthersAreSeparated() throws Exception {
        long link = legacyLink(a, "https://l.test/p", "https://l.test/p?id=1", "l.test");
        long old = legacySave(a, folderA, link);

        // 다른 회원이 새 기준으로 먼저 저장해도, 본인의 예전 링크를 다시 저장하면 새로 생기지 않는다
        saveNew(b, folderB, "https://l.test/p?id=1");
        JsonNode again = save(a, folderA, "https://l.test/p?id=1");
        assertThat(again.get("created").asBoolean()).isFalse();
        assertThat(again.get("bookmarkId").asLong()).isEqualTo(old);

        assertThat(openedUrl(a, saveNew(a, folderA, "https://l.test/p?id=2"))).isEqualTo("https://l.test/p?id=2");
        // 예전 링크가 차지한 쿼리 없는 주소도 저장한 그대로 열린다
        assertThat(openedUrl(a, saveNew(a, folderA, "https://l.test/p"))).isEqualTo("https://l.test/p");
        assertThat(save(a, folderA, "https://l.test/p").get("created").asBoolean()).isFalse();
        assertThat(openedUrl(b, saveNew(b, folderB, "https://l.test/p"))).isEqualTo("https://l.test/p");
        assertThat(openedUrl(a, old)).isEqualTo("https://l.test/p?id=1");
    }

    /** 함께 쓰던 예전 링크도 경로의 인코딩만 다르면 다시 저장할 때 하나 더 생기지 않는다. (C4) */
    @Test
    void sharedLegacyLinkWithEncodedPathIsReused() throws Exception {
        String url = "https://l.test/%ED%95%9C%EA%B8%80";
        long shared = legacyLink(a, "https://l.test/한글", url, "l.test");
        long old = legacySave(b, folderB, shared);
        JsonNode again = save(b, folderB, url);
        assertThat(again.get("created").asBoolean()).isFalse();
        assertThat(again.get("bookmarkId").asLong()).isEqualTo(old);

        // 본인이 만든 예전 링크라도 원본 주소에 쿼리가 있으면 다른 링크다
        String other = "https://l.test/%ED%95%9C";
        legacySave(a, folderA, legacyLink(a, "https://l.test/한", other + "?id=1", "l.test"));
        assertThat(openedUrl(a, saveNew(a, folderA, other))).isEqualTo(other);

        // 쿼리가 있거나 디코딩하면 뜻이 달라지는 주소는 다른 링크다
        saveNew(b, folderB, url + "?id=1");
        long slash = legacyLink(a, "https://l.test/x/y", "https://l.test/x/y", "l.test");
        legacySave(b, folderB, slash);
        saveNew(b, folderB, "https://l.test/x%2Fy");
    }

    @Test
    void originalAddressIsReturnedOnlyToItsCreator() throws Exception {
        assertSeparate("https://l.test/p?token=aaa", "https://l.test/p?token=bbb", "https://l.test/p?token=bbb");
        reset();
        assertSeparate("https://l.test/p?id=1&utm_source=aaa", "https://l.test/p?id=1&utm_source=bbb", "https://l.test/p?id=1");
        reset();
        // 예전 기준으로 이미 함께 쓰고 있는 링크 (domain 에 주소 전체가 들어간 경우 포함)
        long shared = legacyLink(a, "https://l.test/p", "https://l.test/p?token=aaa", "https://l.test/p?token=aaa");
        long mine = legacySave(a, folderA, shared);
        long theirs = legacySave(b, folderB, shared);
        assertThat(openedUrl(a, mine)).isEqualTo("https://l.test/p?token=aaa");
        assertHidden(b, theirs, "https://l.test/p", "aaa");
    }

    private void assertSeparate(String urlA, String urlB, String seenByB) throws Exception {
        long ofA = saveNew(a, folderA, urlA);
        long ofB = saveNew(b, folderB, urlB);
        assertThat(openedUrl(a, ofA)).isEqualTo(urlA);
        assertHidden(b, ofB, seenByB, "aaa");
    }

    /** 목록, 단건, 읽음 처리, 옛 경로, 달력 어디에도 다른 회원의 값이 없다. */
    private void assertHidden(long member, long bookmarkId, String expectedUrl, String secret) throws Exception {
        assertThat(openedUrl(member, bookmarkId)).isEqualTo(expectedUrl);
        String today = LocalDate.now(ZoneId.of("Asia/Seoul")).toString();
        Map<String, HttpMethod> paths = new java.util.LinkedHashMap<>();
        paths.put("/api/bookmarks", HttpMethod.GET);
        paths.put("/api/bookmarks/" + bookmarkId, HttpMethod.GET);
        paths.put("/api/bookmarks/" + bookmarkId + "/read", HttpMethod.PATCH);
        paths.put("/myPage/" + member + "/bookmarks", HttpMethod.GET);
        paths.put("/myPage/" + member + "/bookmark/" + bookmarkId, HttpMethod.GET);
        paths.put("/api/dashboard/calendar/summary?from=" + today + "&to=" + today, HttpMethod.GET);
        paths.put("/api/dashboard/calendar/days/" + today + "/links", HttpMethod.GET);
        for (Map.Entry<String, HttpMethod> p : paths.entrySet()) {
            ResponseEntity<String> res = call(member, p.getValue(), p.getKey(), null);
            assertThat(res.getStatusCode().value()).as(p.getKey() + res.getBody()).isEqualTo(200);
            assertThat(res.getBody()).as(p.getKey()).contains("l.test").doesNotContain(secret);
        }
    }

    // ---------- 태그 ----------

    @Test
    void tagsAreAccessibleOnlyToOwner() throws Exception {
        long tag = data(a, HttpMethod.POST, "/api/tags", Map.of("ownerMemberId", a, "tagName", "mine")).asLong();
        expect(403, b, HttpMethod.GET, "/api/tags/owners/" + a, null);
        expect(403, b, HttpMethod.GET, "/api/tags/" + tag, null);
        expect(403, b, HttpMethod.POST, "/api/tags", Map.of("ownerMemberId", a, "tagName", "x"));
        expect(403, b, HttpMethod.PUT, "/api/tags/" + tag, Map.of("tagName", "x"));
        expect(403, b, HttpMethod.DELETE, "/api/tags/" + tag, null);
        assertThat(jdbc.queryForList("SELECT owner_member_id || ':' || tag_name FROM member_tag", String.class)).containsExactly(a + ":mine");

        assertThat(data(a, HttpMethod.GET, "/api/tags/owners/" + a, null)).hasSize(1);
        assertThat(data(a, HttpMethod.GET, "/api/tags/" + tag, null).get("tagName").asText()).isEqualTo("mine");
        expect(200, a, HttpMethod.PUT, "/api/tags/" + tag, Map.of("tagName", "renamed"));
        assertThat(jdbc.queryForObject("SELECT tag_name FROM member_tag", String.class)).isEqualTo("renamed");
        expect(200, a, HttpMethod.DELETE, "/api/tags/" + tag, null);
        expect(404, a, HttpMethod.GET, "/api/tags/" + tag, null);
        expect(200, a, HttpMethod.DELETE, "/api/tags/" + tag, null);
    }

    /** 이미 있는 이름은 그 태그를 돌려주고, 지운 태그는 링크를 남긴 채 연결만 풀며, 같은 이름을 다시 만들면 되살린다. (C14) */
    @Test
    void usedTagCanBeDeletedAndRevived() throws Exception {
        long bookmark = saveNew(a, folderA, "https://l.test/a"); // 태그 one
        long tag = jdbc.queryForObject("SELECT member_tag_id FROM member_tag", Long.class);
        Map<String, Object> create = Map.of("ownerMemberId", a, "tagName", " one ");
        assertThat(data(a, HttpMethod.POST, "/api/tags", create).asLong()).isEqualTo(tag);

        expect(200, a, HttpMethod.DELETE, "/api/tags/" + tag, null);
        assertThat(row(bookmark)).isEqualTo("t|" + folderA + "|t");
        assertThat(data(a, HttpMethod.GET, "/api/tags/owners/" + a, null)).isEmpty();
        expect(404, a, HttpMethod.GET, "/api/tags/" + tag, null);
        expect(404, a, HttpMethod.PUT, "/api/tags/" + tag, Map.of("tagName", "x"));

        assertThat(data(a, HttpMethod.POST, "/api/tags", create).asLong()).isEqualTo(tag);
        assertThat(data(a, HttpMethod.GET, "/api/tags/owners/" + a, null)).hasSize(1);
        assertThat(row(bookmark)).as("되살려도 예전 연결은 돌아오지 않는다").isEqualTo("t|" + folderA + "|t");

        long other = data(a, HttpMethod.POST, "/api/tags", Map.of("ownerMemberId", a, "tagName", "other")).asLong();
        expectError(409, "T004", HttpMethod.PUT, "/api/tags/" + other, Map.of("tagName", "one"));
        expect(200, a, HttpMethod.PUT, "/api/tags/" + other, Map.of("tagName", "other"));
    }

    /** 태그는 쉼표로만 나눈다. (C10) */
    @Test
    void tagWithSpaceStaysOneAndSurvivesOtherEdits() throws Exception {
        long bookmark = data(a, HttpMethod.POST, "/api/bookmarks", Map.of("displayTitle", "t", "url", "https://l.test/a",
                "tags", "machine learning, 머신 러닝,, machine learning ",
                "folderTarget", Map.of("type", "EXISTING", "memberFolderId", folderA))).get("bookmarkId").asLong();
        assertThat(tagsOf(bookmark)).containsExactlyInAnyOrder("machine learning", "머신 러닝");
        String path = "/api/bookmarks/" + bookmark;
        expect(200, a, HttpMethod.PUT, path, Map.of("note", "n"));
        assertThat(tagsOf(bookmark)).containsExactlyInAnyOrder("machine learning", "머신 러닝");
        expect(200, a, HttpMethod.PUT, path, Map.of("tags", "machine learning, new one"));
        assertThat(tagsOf(bookmark)).containsExactlyInAnyOrder("machine learning", "new one");
        expect(200, a, HttpMethod.PUT, path, Map.of("tags", ""));
        assertThat(tagsOf(bookmark)).isEmpty();
    }

    private java.util.List<String> tagsOf(long bookmarkId) throws Exception {
        java.util.List<String> names = new java.util.ArrayList<>();
        data(a, HttpMethod.GET, "/api/bookmarks/" + bookmarkId, null).get("tags").forEach(t -> names.add(t.asText()));
        return names;
    }

    // ---------- 수정 요청과 입력 오류 ----------

    /** 보내지 않은 항목은 그대로 두고, null 로 보낸 메모와 분류는 비운다. (C2) */
    @Test
    void updateKeepsFieldsThatWereNotSent() throws Exception {
        long bookmark = saveNew(a, folderA, "https://l.test/a");
        String path = "/api/bookmarks/" + bookmark;
        expect(200, a, HttpMethod.PUT, path, Map.of("note", "memo", "primaryCategoryId", 1));
        expect(200, a, HttpMethod.PUT, path, Map.of("displayTitle", "new"));
        assertThat(row(bookmark)).isEqualTo("new|memo|" + folderA + "|t|one");
        assertThat(category(bookmark)).isEqualTo(1);
        expect(200, a, HttpMethod.PUT, "/myPage/" + a + "/bookmark/" + bookmark, Map.of("displayTitle", "newer"));
        assertThat(row(bookmark)).isEqualTo("newer|memo|" + folderA + "|t|one");

        Map<String, Object> clear = new HashMap<>();
        clear.put("note", null);
        clear.put("primaryCategoryId", null);
        expect(200, a, HttpMethod.PUT, path, clear);
        assertThat(row(bookmark)).isEqualTo("newer|" + folderA + "|t|one");
        assertThat(category(bookmark)).isNull();
    }

    private Integer category(long bookmarkId) {
        return jdbc.queryForObject("SELECT primary_category_id FROM member_saved_link WHERE member_saved_link_id = ?", Integer.class, bookmarkId);
    }

    /** 잘못된 입력은 400, 없는 주소는 404, 허용되지 않은 메서드는 405 이고 아무것도 저장되지 않는다. (C16) */
    @Test
    void invalidInputIsNot500() throws Exception {
        long bookmark = saveNew(a, folderA, "https://l.test/a");
        String path = "/api/bookmarks/" + bookmark;
        String before = row(bookmark);
        String title256 = "가".repeat(256);
        String tag51 = "가".repeat(51);

        expectError(400, "B005", HttpMethod.POST, "/api/bookmarks", create("https://l.test/x", title256, null));
        expectError(400, "T003", HttpMethod.POST, "/api/bookmarks", create("https://l.test/x", "t", "ok, " + tag51));
        expectError(400, "C002", HttpMethod.POST, "/api/bookmarks", create(null, "t", null));
        expectError(400, "C002", HttpMethod.POST, "/api/bookmarks", create("https://l.test/x", null, null));
        expectError(400, "C002", HttpMethod.POST, "/api/bookmarks", create("https://l.test/x", " ", null));
        expectError(400, "C002", HttpMethod.POST, "/api/bookmarks", Map.of("displayTitle", "t", "url", "https://l.test/x"));
        expectError(400, "C002", HttpMethod.POST, "/api/bookmarks", "not an object");
        expectError(400, "B005", HttpMethod.PUT, path, Map.of("displayTitle", title256));
        expectError(400, "T003", HttpMethod.PUT, path, Map.of("displayTitle", "x", "tags", tag51));
        expectError(400, "C002", HttpMethod.PUT, path, Map.of("displayTitle", " "));
        expectError(400, "C002", HttpMethod.PUT, path, Map.of("primaryCategoryId", 3_000_000_000L));
        expectError(400, "T003", HttpMethod.POST, "/api/tags", Map.of("ownerMemberId", a, "tagName", tag51));
        expectError(400, "C002", HttpMethod.POST, "/api/tags", Map.of("ownerMemberId", a, "tagName", " "));
        expectError(400, "C002", HttpMethod.GET, "/api/bookmarks/abc", null);
        expectError(400, "C002", HttpMethod.GET, "/api/bookmarks?limit=abc", null);
        expectError(400, "C002", HttpMethod.GET, "/api/bookmarks/check", null);
        expectError(404, "C003", HttpMethod.GET, "/api/no-such-path", null);
        ResponseEntity<String> notAllowed = expectError(405, "C004", HttpMethod.DELETE, "/api/bookmarks", null);
        assertThat(notAllowed.getHeaders().getAllow()).contains(HttpMethod.GET, HttpMethod.POST);
        assertThat(row(bookmark)).isEqualTo(before);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM member_saved_link", Long.class)).isEqualTo(1);

        // 길이 한도까지는 저장된다
        expect(201, a, HttpMethod.POST, "/api/bookmarks", create("https://l.test/x", "가".repeat(255), "가".repeat(50)));

        // 같은 링크가 있는 폴더로 옮기면 이미 있다고 알려 준다
        long second = folder(a, "둘째");
        saveNew(a, second, "https://l.test/a");
        expectError(409, "B001", HttpMethod.PUT, path, Map.of("memberFolderId", second));
    }

    private Map<String, Object> create(String url, String title, String tags) {
        Map<String, Object> m = new HashMap<>();
        m.put("url", url);
        m.put("displayTitle", title);
        m.put("tags", tags);
        m.put("folderTarget", Map.of("type", "EXISTING", "memberFolderId", folderA));
        return m;
    }

    private ResponseEntity<String> expectError(int status, String code, HttpMethod method, String path, Object body) throws Exception {
        ResponseEntity<String> res = call(a, method, path, body);
        assertThat(res.getStatusCode().value()).as(method + " " + path + " " + res.getBody()).isEqualTo(status);
        assertThat(om.readTree(res.getBody()).at("/error/code").asText()).as(path).isEqualTo(code);
        return res;
    }

    // ---------- 목록과 검색 ----------

    /** API 를 거치지 않고 저장일을 정해 넣는다. */
    private long seed(long member, long folder, String title, String note, String url, int daysAgo) {
        long link = legacyLink(member, url, url, "l.test");
        return jdbc.queryForObject("INSERT INTO member_saved_link(link_id, member_folder_id, display_title, note, created_by_member_id, created_at) "
                + "VALUES (?,?,?,?,?, now() - make_interval(days => ?)) RETURNING member_saved_link_id",
                Long.class, link, folder, title, note, member, daysAgo);
    }

    private JsonNode list(long member, String query) throws Exception {
        return data(member, HttpMethod.GET, "/api/bookmarks" + query, null);
    }

    private java.util.List<String> titles(JsonNode page) {
        java.util.List<String> titles = new java.util.ArrayList<>();
        page.get("bookmarks").forEach(b -> titles.add(b.get("displayTitle").asText()));
        return titles;
    }

    /** 저장일이나 제목 순서로 나오고, 내용을 고쳐도 순서가 그대로다. (C12, L22) */
    @Test
    void listIsSortedBySavedDateOrTitle() throws Exception {
        seed(a, folderA, "banana", null, "https://l.test/1", 3);
        long middle = seed(a, folderA, "Apple", null, "https://l.test/2", 2);
        seed(a, folderA, "cherry", null, "https://l.test/3", 1);
        expect(200, a, HttpMethod.PUT, "/api/bookmarks/" + middle, Map.of("note", "changed"));

        assertThat(titles(list(a, ""))).containsExactly("cherry", "Apple", "banana");
        assertThat(titles(list(a, "?sort=Newest"))).containsExactly("cherry", "Apple", "banana");
        assertThat(titles(list(a, "?sort=Oldest"))).containsExactly("banana", "Apple", "cherry");
        assertThat(titles(list(a, "?sort=Alphabetical"))).containsExactly("Apple", "banana", "cherry");
    }

    /** 저장일과 제목이 모두 같아도 쪽을 나눠 읽을 때 빠지거나 겹치지 않는다. */
    @Test
    void pagesNeitherSkipNorRepeat() throws Exception {
        java.util.Set<Long> saved = new java.util.HashSet<>();
        for (int i = 0; i < 25; i++) saved.add(seed(a, folderA, "same", null, "https://l.test/" + i, 0));
        jdbc.update("UPDATE member_saved_link SET created_at = now()");
        for (String sort : new String[]{"Newest", "Oldest", "Alphabetical"}) {
            java.util.List<Long> read = new java.util.ArrayList<>();
            for (int offset = 0; offset < 25; offset += 10) {
                list(a, "?sort=" + sort + "&limit=10&offset=" + offset).get("bookmarks").forEach(b -> read.add(b.get("bookmarkId").asLong()));
            }
            assertThat(read).as(sort).hasSize(25).doesNotHaveDuplicates().containsAll(saved);
        }
    }

    /** 제목, 메모, 주소, 태그로 찾는다. 달력은 제목만 찾는다. (C30) */
    @Test
    void searchCoversTitleNoteAddressAndTag() throws Exception {
        long second = folder(a, "둘째");
        seed(a, folderA, "Kiwi title", null, "https://l.test/1", 0);
        seed(a, folderA, "by note", "about KIWI 100%", "https://l.test/2", 0);
        seed(a, second, "by address", null, "https://l.test/3?q=kiwi", 0);
        long tagged = seed(a, second, "by tag", null, "https://l.test/4", 0);
        expect(200, a, HttpMethod.PUT, "/api/bookmarks/" + tagged, Map.of("tags", "kiwi fruit, green"));
        seed(a, folderA, "other", "none", "https://l.test/5", 0);

        JsonNode found = list(a, "?query=kiwi");
        assertThat(titles(found)).containsExactlyInAnyOrder("Kiwi title", "by note", "by address", "by tag");
        assertThat(found.get("totalCount").asInt()).isEqualTo(4);
        assertThat(found.get("matchingFolderIds")).extracting(JsonNode::asLong).containsExactlyInAnyOrder(folderA, second);
        assertThat(titles(list(a, "?query=100%25"))).containsExactly("by note");
        assertThat(titles(list(a, "?query=kiwi&folderId=" + second))).containsExactlyInAnyOrder("by address", "by tag");
        assertThat(titles(list(b, "?query=kiwi"))).isEmpty();

        String today = LocalDate.now(ZoneId.of("Asia/Seoul")).toString();
        assertThat(data(a, HttpMethod.GET, "/api/dashboard/calendar/days/" + today + "/links?query=kiwi", null).get("totalCount").asInt()).isEqualTo(1);
    }

    /** 주소 검색도 본인에게 보이는 주소로만 한다. */
    @Test
    void searchUsesOnlyTheAddressShownToTheMember() throws Exception {
        long shared = legacyLink(a, "https://l.test/p", "https://l.test/p?token=aaa", "l.test");
        legacySave(a, folderA, shared);
        legacySave(b, folderB, shared);
        assertThat(list(a, "?query=aaa").get("totalCount").asInt()).isEqualTo(1);
        assertThat(list(b, "?query=aaa").get("totalCount").asInt()).isZero();
        assertThat(list(b, "?query=l.test/p").get("totalCount").asInt()).isEqualTo(1);
    }

    /** 태그 중 하나라도 붙은 링크를 전체에서 찾고 개수도 맞는다. (C13) */
    @Test
    void tagFilterLooksAtEveryLink() throws Exception {
        long oldest = 0;
        for (int i = 0; i < 130; i++) {
            long id = seed(a, folderA, "t" + i, null, "https://l.test/" + i, 130 - i);
            if (i == 5) oldest = id;
            if (i == 129) expect(200, a, HttpMethod.PUT, "/api/bookmarks/" + id, Map.of("tags", "rare tag, 둘째"));
        }
        expect(200, a, HttpMethod.PUT, "/api/bookmarks/" + oldest, Map.of("tags", "rare tag"));

        JsonNode rare = list(a, "?tags=rare%20tag");
        assertThat(titles(rare)).containsExactly("t129", "t5");
        assertThat(rare.get("totalCount").asInt()).isEqualTo(2);
        assertThat(rare.at("/bookmarks/0/tags")).hasSize(2);
        assertThat(titles(list(a, "?tags=%EB%91%98%EC%A7%B8&tags=none"))).containsExactly("t129");
        assertThat(list(a, "?tags=rare%20tag&tags=%EB%91%98%EC%A7%B8").get("totalCount").asInt()).isEqualTo(2);
        assertThat(list(a, "?tags=rare").get("totalCount").asInt()).isZero();
        assertThat(list(a, "?tags=").get("totalCount").asInt()).isEqualTo(130);
    }

    /** 삭제된 폴더에 남은 링크는 목록과 개수에서 빠지고 데이터는 남는다. 하위 폴더의 링크는 보인다. (L21) */
    @Test
    void linksLeftInDeletedFolderAreNotListed() throws Exception {
        seed(a, folderA, "kept", null, "https://l.test/1", 0);
        long gone = folder(a, "삭제됨");
        seed(a, gone, "left", null, "https://l.test/2", 0);
        jdbc.update("UPDATE member_folder SET deleted_at = now() WHERE member_folder_id = ?", gone);
        JsonNode all = list(a, "");
        assertThat(titles(all)).containsExactly("kept");
        assertThat(all.get("totalCount").asInt()).isEqualTo(1);
        assertThat(all.get("matchingFolderIds")).extracting(JsonNode::asLong).containsExactly(folderA);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM member_saved_link WHERE deleted_at IS NULL", Long.class)).isEqualTo(2);

        long child = jdbc.queryForObject("INSERT INTO member_folder(owner_member_id, parent_folder_id, folder_name) VALUES (?,?,'하위') "
                + "RETURNING member_folder_id", Long.class, a, folderA);
        seed(a, child, "in child", null, "https://l.test/3", 0);
        assertThat(list(a, "").get("totalCount").asInt()).isEqualTo(2);
    }

    // ---------- 폴더 ----------

    /** 미분류 폴더만 "미분류"로 되돌릴 수 있다. (C31) */
    @Test
    void unorganizedFolderCanGetItsNameBack() throws Exception {
        long system = data(a, HttpMethod.GET, "/api/folders/me/root", null).findValuesAsText("folderType").indexOf("UNORGANIZED");
        long id = data(a, HttpMethod.GET, "/api/folders/me/root", null).get((int) system).get("memberFolderId").asLong();
        String path = "/api/folders/" + id;
        expect(200, a, HttpMethod.PUT, path, Map.of("folderName", "기본함"));
        expect(200, a, HttpMethod.PUT, path, Map.of("folderName", " 미분류 "));
        expect(200, a, HttpMethod.PUT, path, Map.of("folderName", "미분류", "description", "d"));
        assertThat(data(a, HttpMethod.GET, path, null).get("folderName").asText()).isEqualTo("미분류");
        expect(400, a, HttpMethod.PUT, "/api/folders/" + folderA, Map.of("folderName", "미분류"));
        expect(400, a, HttpMethod.POST, "/api/folders", Map.of("folderName", "미분류"));
    }

    /** 여러 회원이 동시에 처음 접속하고 저장해도 모두 성공하고, 미분류 폴더는 회원마다 하나다. */
    @Test
    void manyMembersStartAtOnce() throws Exception {
        java.util.List<java.util.concurrent.Callable<Integer>> requests = new java.util.ArrayList<>();
        for (int i = 0; i < 40; i++) {
            long member = member("m" + i + "@l.test");
            Map<String, Object> body = Map.of("displayTitle", "t", "url", "https://l.test/m" + i, "folderTarget", Map.of("type", "UNORGANIZED"));
            requests.add(() -> call(member, HttpMethod.POST, "/api/bookmarks", body).getStatusCode().value());
            for (String path : new String[]{"/api/folders/me/root", "/api/folders/me/pinned"}) {
                requests.add(() -> call(member, HttpMethod.GET, path, null).getStatusCode().value());
            }
        }
        java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(requests.size());
        try {
            java.util.List<Integer> statuses = new java.util.ArrayList<>();
            for (java.util.concurrent.Future<Integer> f : pool.invokeAll(requests, 20, java.util.concurrent.TimeUnit.SECONDS)) {
                statuses.add(f.isCancelled() ? 0 : f.get());
            }
            assertThat(statuses).allMatch(status -> status == 200 || status == 201);
        } finally {
            pool.shutdownNow();
        }
        assertThat(jdbc.queryForObject("SELECT count(*) FROM member_folder WHERE folder_type = 'UNORGANIZED'", Long.class)).isEqualTo(40);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM member_saved_link", Long.class)).isEqualTo(40);
    }

    // ---------- 동시에 일어나는 수정과 삭제 ----------

    /**
     * 다른 요청이 끝나기 전에 요청을 보내, 겹치는 순간을 정확히 만든다.
     * first 를 실행한 채 request 를 보내고, request 가 기다리기 시작하면 then 까지 실행하고 커밋한다.
     */
    private ResponseEntity<String> whileRunning(Sql first, Sql then, java.util.concurrent.Callable<ResponseEntity<String>> request) throws Exception {
        java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newSingleThreadExecutor();
        try (Connection other = dataSource.getConnection()) {
            other.setAutoCommit(false);
            try {
                first.run(other);
                java.util.concurrent.Future<ResponseEntity<String>> response = pool.submit(request);
                for (int i = 0; i < 100 && !response.isDone() && !someoneWaitsForLock(); i++) Thread.sleep(50);
                then.run(other);
                other.commit();
                return response.get(10, java.util.concurrent.TimeUnit.SECONDS);
            } finally {
                other.rollback();
                other.setAutoCommit(true);
            }
        } finally {
            pool.shutdownNow();
        }
    }

    private interface Sql {
        void run(Connection c) throws java.sql.SQLException;
    }

    private static void sql(Connection c, String statement, Object... args) throws java.sql.SQLException {
        try (java.sql.PreparedStatement s = c.prepareStatement(statement)) {
            for (int i = 0; i < args.length; i++) s.setObject(i + 1, args[i]);
            s.execute();
        }
    }

    private boolean someoneWaitsForLock() {
        return jdbc.queryForObject("SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'", Long.class) > 0;
    }

    private ResponseEntity<String> whileDeletingFolder(long folder, java.util.concurrent.Callable<ResponseEntity<String>> request) throws Exception {
        return whileRunning(
                c -> sql(c, "SELECT 1 FROM member_folder WHERE member_folder_id = ? FOR UPDATE", folder),
                c -> {
                    sql(c, "UPDATE member_saved_link SET deleted_at = now() WHERE member_folder_id = ?", folder);
                    sql(c, "UPDATE member_folder SET deleted_at = now() WHERE member_folder_id = ?", folder);
                },
                request);
    }

    /** 폴더를 삭제하는 중에 링크를 옮기거나 저장해도, 링크가 삭제된 폴더에 남아 보이지 않게 되지 않는다. */
    @Test
    void linkIsNeverPutInFolderBeingDeleted() throws Exception {
        long bookmark = saveNew(a, folderA, "https://l.test/a");
        String before = row(bookmark);
        long target = folder(a, "지울 폴더");
        ResponseEntity<String> moved = whileDeletingFolder(target,
                () -> call(a, HttpMethod.PUT, "/api/bookmarks/" + bookmark, edit(target, "moved")));
        assertThat(moved.getStatusCode().value()).as(moved.getBody()).isEqualTo(404);
        assertThat(row(bookmark)).isEqualTo(before);

        long second = folder(a, "지울 폴더2");
        ResponseEntity<String> saved = whileDeletingFolder(second, () -> call(a, HttpMethod.POST, "/api/bookmarks", Map.of("displayTitle", "t",
                "url", "https://l.test/b", "folderTarget", Map.of("type", "EXISTING", "memberFolderId", second))));
        assertThat(saved.getStatusCode().value()).as(saved.getBody()).isEqualTo(404);

        // 이름으로 저장하면 같은 이름의 폴더를 새로 만들어 넣는다
        long third = folder(a, "이름");
        ResponseEntity<String> named = whileDeletingFolder(third, () -> call(a, HttpMethod.POST, "/api/bookmarks", Map.of("displayTitle", "named",
                "url", "https://l.test/c", "folderTarget", Map.of("type", "CREATE_IF_ABSENT", "folderName", "이름"))));
        assertThat(named.getStatusCode().value()).as(named.getBody()).isEqualTo(201);
        assertThat(titles(list(a, ""))).containsExactly("named", "t");
    }

    /** 태그를 삭제하는 중에 그 태그가 붙은 링크를 고쳐도 서로 기다리다 실패하지 않는다. */
    @Test
    void tagDeleteAndBookmarkEditDoNotBlockEachOther() throws Exception {
        long bookmark = saveNew(a, folderA, "https://l.test/a"); // 태그 one
        long tag = jdbc.queryForObject("SELECT member_tag_id FROM member_tag", Long.class);
        ResponseEntity<String> edited = whileRunning(
                c -> sql(c, "SELECT 1 FROM member_tag WHERE member_tag_id = ? FOR UPDATE", tag),
                c -> {
                    sql(c, "UPDATE member_saved_link_tag SET deleted_at = now() WHERE member_tag_id = ?", tag);
                    sql(c, "UPDATE member_tag SET deleted_at = now() WHERE member_tag_id = ?", tag);
                },
                () -> call(a, HttpMethod.PUT, "/api/bookmarks/" + bookmark, Map.of("tags", "two, one")));
        assertThat(edited.getStatusCode().value()).as(edited.getBody()).isEqualTo(200);
        assertThat(tagsOf(bookmark)).containsExactly("one", "two");
    }

    // ---------- 서버가 접속하는 주소 ----------

    @Test
    void analysisRejectsInternalAddress() throws Exception {
        for (String url : new String[]{"http://127.0.0.1/", "http://localhost/", "http://10.0.0.1/", "http://169.254.169.254/", "http://[::1]/"}) {
            ResponseEntity<String> res = call(a, HttpMethod.POST, "/api/link-analysis/analyze", Map.of("url", url));
            assertThat(res.getStatusCode().value()).as(url).isEqualTo(400);
            assertThat(res.getBody()).contains("LA005");
        }
    }

    // ---------- 로그인 ----------

    @Test
    void blockedMemberCannotLoginOrRefreshUntilRestored() throws Exception {
        String web = authService.issueRefreshToken(a);
        String extension = authService.issueTokenPairWithoutRevoking(a).getRefreshToken();
        jdbc.update("UPDATE member SET status = 'blocked' WHERE member_id = ?", a);

        assertBlocked(webRefresh(web));
        assertBlocked(call(null, HttpMethod.POST, "/api/auth/extension/refresh", Map.of("refreshToken", extension)));
        assertBlocked(call(null, HttpMethod.POST, "/api/auth/extension/exchange", Map.of("code", codeService.issueCode(a))));
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> authService.issueRefreshToken(a)).hasMessageContaining("제한된");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM refresh_token WHERE member_id = ?", Long.class, a)).isEqualTo(2);

        jdbc.update("UPDATE member SET status = 'active' WHERE member_id = ?", a);
        assertThat(webRefresh(web).getStatusCode().value()).isEqualTo(200);
        expect(200, null, HttpMethod.POST, "/api/auth/extension/refresh", Map.of("refreshToken", extension));
        expect(200, null, HttpMethod.POST, "/api/auth/extension/exchange", Map.of("code", codeService.issueCode(a)));
    }

    /** 로그아웃하면 그 로그인에서 갱신한 토큰까지 모두 못 쓰고, 다른 로그인은 남는다. */
    @Test
    void logoutEndsWholeSessionEvenWhileRefreshing() throws Exception {
        String other = authService.issueTokenPairWithoutRevoking(a).getRefreshToken();
        String old = authService.issueTokenPairWithoutRevoking(a).getRefreshToken();
        String renewed = authService.refresh(old).getRefreshToken();
        expect(200, null, HttpMethod.POST, "/api/auth/extension/logout", Map.of("refreshToken", old));
        expect(401, null, HttpMethod.POST, "/api/auth/extension/refresh", Map.of("refreshToken", renewed));
        expect(200, null, HttpMethod.POST, "/api/auth/extension/refresh", Map.of("refreshToken", other));

        jdbc.update("DELETE FROM refresh_token");
        String token = authService.issueTokenPairWithoutRevoking(a).getRefreshToken();
        ResponseEntity<String> res = whileRunning(
                c -> sql(c, "SELECT 1 FROM member WHERE member_id = ? FOR UPDATE", a),
                c -> sql(c, "INSERT INTO refresh_token(member_id, session_id, version, token_hash, expires_at, created_at) "
                        + "SELECT member_id, session_id, 2, 'renewed', expires_at, now() FROM refresh_token"),
                () -> call(null, HttpMethod.POST, "/api/auth/extension/logout", Map.of("refreshToken", token)));
        assertThat(res.getStatusCode().value()).as(res.getBody()).isEqualTo(200);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM refresh_token", Long.class)).isZero();
    }

    private void assertBlocked(ResponseEntity<String> res) {
        assertThat(res.getStatusCode().value()).as(res.getBody()).isEqualTo(403);
        assertThat(res.getBody()).contains("A008");
    }

    private ResponseEntity<String> webRefresh(String token) {
        HttpHeaders h = new HttpHeaders();
        h.add(HttpHeaders.COOKIE, "refreshToken=" + token);
        return http.exchange(URI.create(http.getRootUri() + "/api/auth/refresh"), HttpMethod.POST, new HttpEntity<>(h), String.class);
    }
}
