package com.web.SearchWeb.dashboard;

import java.net.URI;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * pg-it 전용 안전장치. DB 에 어떤 쓰기도 하기 전에 일회용 대상인지 검증하고,
 * 이번 실행에만 쓰는 새 스키마를 만든다. 검증 실패 시 예외로 거부하며 아무것도 초기화하지 않는다.
 *
 * <ul>
 *   <li>PG_IT_DISPOSABLE=hermes-test</li>
 *   <li>PG_IT_URL 은 jdbc:postgresql://(127.0.0.1|localhost|[::1]):port/db, 추가 파라미터 없음</li>
 *   <li>DB 이름은 calendar_pgit 로 시작, 서버의 current_database() 도 같은 이름</li>
 *   <li>PG_IT_RUN_ID 는 [a-z0-9]{8,32}; 스키마 pgit_&lt;RUN_ID&gt;[_&lt;클래스 태그&gt;] 가 이미 있으면 거부(기존 데이터 재사용·삭제 없음)</li>
 * </ul>
 * 이후 모든 DDL·시드·TRUNCATE 는 그 새 스키마(currentSchema) 안에서만 일어난다. public 등 다른 스키마는 건드리지 않는다.
 *
 * <p>한 {@code pgIntegrationTest} 실행(같은 JVM·같은 PG_IT_RUN_ID)에서 여러 시험 클래스가 각자 새 스키마를 쓰도록
 * 클래스마다 고정 태그({@link #CLASS_TAG})를 붙인다. 기존 스키마 거부 조건은 그대로다.</p>
 */
public final class PgItGuard {

    static final Set<String> LOOPBACK = Set.of("127.0.0.1", "localhost", "[::1]");
    static final Pattern RUN_ID = Pattern.compile("[a-z0-9]{8,32}");
    static final Pattern CLASS_TAG = Pattern.compile("[a-z0-9]{1,8}");
    static final Pattern DB_NAME = Pattern.compile("calendar_pgit[a-z0-9_]{0,40}");

    public record Target(String url, String user, String password, String dbName, String schema) {
        public String schemaUrl() {
            return url + "?currentSchema=" + schema;
        }
    }

    private PgItGuard() {
    }

    /** 환경변수만 검사(네트워크 접속 없음). 스키마 pgit_&lt;RUN_ID&gt;. */
    public static Target validate(java.util.function.Function<String, String> env) {
        return validate(env, null);
    }

    /**
     * 환경변수만 검사(네트워크 접속 없음). classTag 가 있으면 스키마 pgit_&lt;RUN_ID&gt;_&lt;classTag&gt;
     * (같은 실행의 다른 시험 클래스와 스키마가 겹치지 않게 한다).
     */
    public static Target validate(java.util.function.Function<String, String> env, String classTag) {
        if (classTag != null && !CLASS_TAG.matcher(classTag).matches()) {
            throw refuse("class tag must match [a-z0-9]{1,8}");
        }
        if (!"hermes-test".equals(env.apply("PG_IT_DISPOSABLE"))) {
            throw refuse("PG_IT_DISPOSABLE must be hermes-test");
        }
        String url = env.apply("PG_IT_URL");
        String user = env.apply("PG_IT_USER");
        String password = env.apply("PG_IT_PASSWORD");
        String runId = env.apply("PG_IT_RUN_ID");
        if (url == null || user == null || user.isBlank() || password == null || password.isEmpty()) {
            throw refuse("PG_IT_URL/PG_IT_USER/PG_IT_PASSWORD required");
        }
        if (runId == null || !RUN_ID.matcher(runId).matches()) {
            throw refuse("PG_IT_RUN_ID must match [a-z0-9]{8,32}");
        }
        if (!url.startsWith("jdbc:postgresql://") || url.contains("?") || url.contains(";") || url.contains(",")) {
            throw refuse("PG_IT_URL must be a plain jdbc:postgresql://host:port/db URL");
        }
        URI uri;
        try {
            uri = URI.create(url.substring("jdbc:".length()));
        } catch (IllegalArgumentException e) {
            throw refuse("PG_IT_URL unparsable");
        }
        String host = uri.getHost();
        if (host == null || !LOOPBACK.contains(host.toLowerCase(java.util.Locale.ROOT))) {
            throw refuse("PG_IT_URL host must be loopback");
        }
        if (uri.getPort() <= 0 || uri.getUserInfo() != null) {
            throw refuse("PG_IT_URL needs explicit port and no user info");
        }
        String path = uri.getPath() == null ? "" : uri.getPath();
        String db = path.startsWith("/") ? path.substring(1) : path;
        if (!DB_NAME.matcher(db).matches()) {
            throw refuse("database name must start with calendar_pgit");
        }
        return new Target(url, user, password, db, "pgit_" + runId + (classTag == null ? "" : "_" + classTag));
    }

    /** 서버 측 확인 후 새 스키마 생성. 여기까지 통과해야 Spring 컨텍스트가 DB 를 쓴다. */
    public static Target prepare(Target t) {
        try (Connection c = DriverManager.getConnection(t.url(), t.user(), t.password())) {
            try (Statement s = c.createStatement(); ResultSet rs = s.executeQuery("select current_database()")) {
                rs.next();
                if (!t.dbName().equals(rs.getString(1))) {
                    throw refuse("server current_database differs from URL");
                }
            }
            try (PreparedStatement ps = c.prepareStatement("select 1 from pg_namespace where nspname = ?")) {
                ps.setString(1, t.schema());
                try (ResultSet rs = ps.executeQuery()) {
                    if (rs.next()) {
                        throw refuse("run schema already exists; use a new PG_IT_RUN_ID");
                    }
                }
            }
            try (Statement s = c.createStatement()) {
                // schema 이름은 RUN_ID·CLASS_TAG 정규식으로 [a-z0-9_] 만 허용되어 따옴표 식별자 안전
                s.execute("CREATE SCHEMA \"" + t.schema() + "\"");
            }
        } catch (java.sql.SQLException e) {
            throw new IllegalStateException("pg-it guard: cannot verify target (" + e.getSQLState() + ")", e);
        }
        return t;
    }

    /** TRUNCATE 직전 재확인: 현재 세션 스키마가 이번 실행 스키마여야 한다. */
    public static void assertRunSchema(String currentSchema, Target t) {
        if (!t.schema().equals(currentSchema)) {
            throw refuse("current_schema is not the run schema");
        }
    }

    private static IllegalStateException refuse(String why) {
        return new IllegalStateException("pg-it guard refused: " + why);
    }
}
