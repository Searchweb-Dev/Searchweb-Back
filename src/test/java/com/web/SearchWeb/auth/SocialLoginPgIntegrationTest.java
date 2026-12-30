package com.web.SearchWeb.auth;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import com.web.SearchWeb.auth.service.AuthService;
import com.web.SearchWeb.config.jwt.JwtUtils;
import com.web.SearchWeb.dashboard.PgItGuard;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.init.ScriptUtils;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.web.util.UriComponentsBuilder;

import javax.sql.DataSource;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.sql.Connection;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 소셜 로그인의 시작부터 콜백까지를 실제 HTTP + 격리 PostgreSQL 로 확인한다. 소셜 제공자만 시험용 서버로 대신한다.
 * 실행 전제는 PgItGuard 와 같다. 데이터는 전부 합성값이다.
 */
@ExtendWith(OutputCaptureExtension.class)
@Tag("pg-it")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.profiles.active=pgit",
        "spring.datasource.driver-class-name=org.postgresql.Driver",
        "jwt.secret=" + SocialLoginPgIntegrationTest.SECRET,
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
        "spring.security.oauth2.client.registration.google.redirect-uri=http://localhost/login/oauth2/code/google",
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
class SocialLoginPgIntegrationTest {

    static final String SECRET = "cGctaXQtb25seS10ZXN0LXNlY3JldC1rZXktMzItYnl0ZXMtbWluIQ==";
    private static final String STORE_ID = "mhbdhnlhgcnibghjipemhoccomepodce";
    private static final String STORE_EXTENSION = "https://" + STORE_ID + ".chromiumapp.org/callback";
    private static final String OTHER_EXTENSION = "https://abcdefghijklmnopabcdefghijklmnop.chromiumapp.org/callback";
    private static final String LOGIN = "http://localhost:4000/login?error=";
    private static final String CALLBACK = "http://localhost:4000/auth/callback";
    static final ObjectMapper om = new ObjectMapper();
    static PgItGuard.Target target;
    static boolean schemaLoaded;
    static HttpServer provider;
    static volatile Map<String, Object> profile;

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry r) throws IOException {
        target = PgItGuard.prepare(PgItGuard.validate(System::getenv, "login"));
        r.add("spring.datasource.url", target::schemaUrl);
        r.add("spring.datasource.username", target::user);
        r.add("spring.datasource.password", target::password);

        provider = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        provider.createContext("/token", ex -> reply(ex, Map.of("access_token", "t", "token_type", "Bearer", "expires_in", 60)));
        provider.createContext("/me", ex -> reply(ex, profile));
        provider.start();
        String base = "http://127.0.0.1:" + provider.getAddress().getPort();
        r.add("spring.security.oauth2.client.provider.google.token-uri", () -> base + "/token");
        r.add("spring.security.oauth2.client.provider.google.user-info-uri", () -> base + "/me");
    }

    private static void reply(com.sun.net.httpserver.HttpExchange ex, Map<String, Object> body) throws IOException {
        byte[] bytes = om.writeValueAsBytes(body);
        ex.getResponseHeaders().add("Content-Type", "application/json");
        ex.sendResponseHeaders(200, bytes.length);
        ex.getResponseBody().write(bytes);
        ex.close();
    }

    @AfterAll
    static void stopProvider() {
        provider.stop(0);
    }

    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;
    @Autowired DataSource dataSource;
    @Autowired JwtUtils jwtUtils;
    @Autowired AuthService authService;
    final HttpClient http = HttpClient.newHttpClient(); // 리다이렉트를 따라가지 않는다

    @BeforeEach
    void reset() throws Exception {
        if (!schemaLoaded) {
            try (Connection c = dataSource.getConnection()) {
                ScriptUtils.executeSqlScript(c, new ClassPathResource("db/init_postgres.sql"));
            }
            schemaLoaded = true;
        }
        PgItGuard.assertRunSchema(jdbc.queryForObject("select current_schema()", String.class), target);
        jdbc.execute("TRUNCATE refresh_token, member_folder, member CASCADE");
    }

    // ---------- 도우미 ----------

    private void profile(String id, String name, String email) {
        profile = Map.of("sub", id, "name", name, "email", email);
    }

    /** 로그인 버튼부터 콜백까지 진행하고 마지막 응답을 돌려준다. */
    private HttpResponse<String> login() throws Exception {
        return login(null);
    }

    private HttpResponse<String> login(String redirectUri) throws Exception {
        return login(redirectUri, "code=c");
    }

    /** result: 제공자가 콜백에 붙이는 결과 (code=… 또는 error=…) */
    private HttpResponse<String> login(String redirectUri, String result) throws Exception {
        HttpResponse<String> start = get("/oauth2/authorization/google" + (redirectUri == null ? "" : "?redirect_uri=" + redirectUri), null);
        String location = start.headers().firstValue("Location").orElseThrow();
        String state = UriComponentsBuilder.fromUriString(location).build().getQueryParams().getFirst("state");
        String cookies = start.headers().allValues("Set-Cookie").stream()
                .map(c -> c.split(";", 2)[0]).collect(Collectors.joining("; "));
        return get("/login/oauth2/code/google?" + result + "&state=" + state, cookies);
    }

    private HttpResponse<String> get(String path, String cookies) throws Exception {
        HttpRequest.Builder b = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path));
        if (cookies != null) b.header("Cookie", cookies);
        return http.send(b.build(), HttpResponse.BodyHandlers.ofString());
    }

    private int refresh(String token, boolean extension) throws Exception {
        HttpRequest.Builder b = HttpRequest.newBuilder(URI.create("http://localhost:" + port
                + (extension ? "/api/auth/extension/refresh" : "/api/auth/refresh")));
        if (extension) {
            b.header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(om.writeValueAsString(Map.of("refreshToken", token))));
        } else {
            b.header("Cookie", "refreshToken=" + token).POST(HttpRequest.BodyPublishers.noBody());
        }
        return http.send(b.build(), HttpResponse.BodyHandlers.ofString()).statusCode();
    }

    private int exchange(String code, String origin) throws Exception {
        HttpRequest request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/auth/extension/exchange"))
                .header("Content-Type", "application/json")
                .header("Origin", origin)
                .POST(HttpRequest.BodyPublishers.ofString(om.writeValueAsString(Map.of("code", code))))
                .build();
        return http.send(request, HttpResponse.BodyHandlers.ofString()).statusCode();
    }

    private static String location(HttpResponse<String> res) {
        assertThat(res.statusCode()).as(res.body()).isEqualTo(302);
        return res.headers().firstValue("Location").orElseThrow();
    }

    private String memberName() {
        return jdbc.queryForObject("SELECT member_name FROM member", String.class);
    }

    // ---------- 가입 ----------

    @Test
    void longNameCanSignUpAndLoginAgain() throws Exception {
        profile("1", "가나다라마바사아자차카타파하거너더러머버서어", "long@s.test");
        assertThat(location(login())).startsWith(CALLBACK).contains("auth_event=sign_up");
        assertThat(memberName()).isEqualTo("가나다라마바사아자차카타파하거너더러머버");
        String updatedAt = jdbc.queryForObject("SELECT updated_at::text FROM member", String.class);

        assertThat(location(login())).startsWith(CALLBACK).contains("auth_event=login");
        // 잘린 이름과 비교하므로 로그인할 때마다 회원 정보를 고치지 않는다
        assertThat(jdbc.queryForObject("SELECT updated_at::text FROM member", String.class)).isEqualTo(updatedAt);

        profile("1", "1234567890123456789👨‍👩‍👧 끝", "long@s.test");
        assertThat(location(login())).startsWith(CALLBACK);
        assertThat(memberName()).isEqualTo("1234567890123456789");
    }

    @Test
    void signUpLeavesNoWarningAndFirstVisitShowsOneUnorganizedFolder(CapturedOutput output) throws Exception {
        profile("1", "회원", "new@s.test");
        assertThat(location(login())).startsWith(CALLBACK);
        assertThat(output.getAll()).doesNotContain("default folder creation failed");

        long memberId = jdbc.queryForObject("SELECT member_id FROM member", Long.class);
        HttpRequest folders = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/folders/me/root"))
                .header("Authorization", "Bearer " + jwtUtils.generateAccessToken(memberId, "ROLE_USER")).build();
        JsonNode data = om.readTree(http.send(folders, HttpResponse.BodyHandlers.ofString()).body()).get("data");
        assertThat(data).hasSize(1);
        assertThat(data.get(0).get("folderType").asText()).isEqualTo("UNORGANIZED");
    }

    // ---------- 실패 이유 ----------

    @Test
    void emailOfAnotherAccountIsReportedAndNotMerged() throws Exception {
        jdbc.update("INSERT INTO member(email, login_id, password_hash, member_name) VALUES ('same@s.test', 'kakao9', 'x', '먼저')");
        profile("1", "나중", "same@s.test");
        assertThat(location(login())).isEqualTo(LOGIN + "email_in_use");
        assertThat(jdbc.queryForList("SELECT login_id FROM member", String.class)).isEqualTo(List.of("kakao9"));
    }

    @Test
    void existingMemberKeepsOldEmailWhenNewOneIsTaken() throws Exception {
        profile("1", "회원", "mine@s.test");
        login();
        jdbc.update("INSERT INTO member(email, login_id, password_hash) VALUES ('taken@s.test', 'kakao9', 'x')");
        profile("1", "새이름", "taken@s.test");
        assertThat(location(login())).startsWith(CALLBACK);
        assertThat(jdbc.queryForObject("SELECT email || '|' || member_name FROM member WHERE login_id = 'google1'", String.class))
                .isEqualTo("mine@s.test|새이름");
    }

    @Test
    void expiredRequestAndServerErrorAreDistinguished() throws Exception {
        assertThat(location(get("/login/oauth2/code/google?code=c&state=s", null))).isEqualTo(LOGIN + "request_expired");

        profile("1", "회원", "x".repeat(300) + "@s.test"); // 이메일 칸(255자)을 넘겨 DB 오류를 낸다
        assertThat(location(login())).isEqualTo(LOGIN + "server_error");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM member", Long.class)).isZero();
    }

    // ---------- 확장 로그인 ----------

    @Test
    void storeExtensionLogsInWithoutEnvironmentSetting() throws Exception {
        profile("1", "회원", "ext@s.test");
        String redirect = location(login(STORE_EXTENSION));
        assertThat(redirect).startsWith(STORE_EXTENSION + "?");
        String code = UriComponentsBuilder.fromUriString(redirect).build().getQueryParams().getFirst("code");

        assertThat(exchange(code, "chrome-extension://" + STORE_ID)).isEqualTo(200);
    }

    @Test
    void otherExtensionCannotLogIn() throws Exception {
        profile("1", "회원", "ext@s.test");
        assertThat(location(login(OTHER_EXTENSION))).isEqualTo(LOGIN + "extension_not_allowed");
        assertThat(exchange("any", "chrome-extension://abcdefghijklmnopabcdefghijklmnop")).isEqualTo(403);
    }

    @Test
    void failedExtensionLoginReturnsToExtension() throws Exception {
        jdbc.update("INSERT INTO member(email, login_id, password_hash, member_name) VALUES ('same@s.test', 'kakao9', 'x', '먼저')");
        profile("1", "나중", "same@s.test");
        assertThat(location(login(STORE_EXTENSION))).isEqualTo(STORE_EXTENSION + "?error=email_in_use");
    }

    @Test
    void cancelledLoginTellsExtensionButWebKeepsGeneralReason() throws Exception {
        assertThat(location(login(STORE_EXTENSION, "error=access_denied"))).isEqualTo(STORE_EXTENSION + "?error=cancelled");
        assertThat(location(login(OTHER_EXTENSION, "error=access_denied"))).isEqualTo(LOGIN + "extension_not_allowed");
        assertThat(location(login(null, "error=access_denied"))).isEqualTo(LOGIN + "login_failed");
    }

    // ---------- 웹과 확장 세션 ----------

    @Test
    void webLoginKeepsExtensionSessionAndEndsOtherWebSessions() throws Exception {
        long member = jdbc.queryForObject("INSERT INTO member(email) VALUES ('e@s.test') RETURNING member_id", Long.class);
        String oldWeb = authService.issueRefreshToken(member);
        String extension = authService.issueTokenPairWithoutRevoking(member).getRefreshToken();
        String rotated = authService.refresh(extension).getRefreshToken();
        assertThat(jdbc.queryForObject("SELECT max(length(session_id)) FROM refresh_token", Integer.class)).isEqualTo(36);

        String newWeb = authService.issueRefreshToken(member);

        assertThat(refresh(oldWeb, false)).isEqualTo(401);
        assertThat(refresh(newWeb, false)).isEqualTo(200);
        assertThat(refresh(rotated, true)).isEqualTo(200);
    }

    @Test
    void concurrentLoginAndRefreshDoNotDeadlock() throws Exception {
        long member = jdbc.queryForObject("INSERT INTO member(email) VALUES ('c@s.test') RETURNING member_id", Long.class);
        var pool = java.util.concurrent.Executors.newFixedThreadPool(2);
        try {
            for (int i = 0; i < 40; i++) {
                String token = authService.issueRefreshToken(member);
                var refreshed = pool.submit(() -> refresh(token, false));
                var loggedIn = pool.submit(() -> authService.issueRefreshToken(member));
                assertThat(loggedIn.get()).isNotBlank();
                assertThat(refreshed.get()).isIn(200, 401);
            }
        } finally {
            pool.shutdownNow();
        }
    }
}
