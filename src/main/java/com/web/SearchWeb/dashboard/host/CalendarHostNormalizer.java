package com.web.SearchWeb.dashboard.host;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.util.regex.Pattern;

/**
 * 집계(summary)와 목록(links)이 공유하는 단일 호스트 정규화 (설계 2부 3.3절).
 *
 * <ol>
 *   <li>앞뒤 공백·따옴표 제거, {@code scheme://} 가 없으면 https:// 보완 (frontend favicon.ts 와 같은 전처리)</li>
 *   <li>WHATWG 파서({@link CalendarHostParser})로 파싱, http/https 와 비어 있지 않은 호스트만 성공</li>
 *   <li>루트 점 제거. 성공 키 {@code host:<host>}, 실제 파싱 불가만 {@code invalid:<bookmarkId>}</li>
 * </ol>
 * 파서 구현이 없으면 {@link #isAvailable()} 가 false 이며 호출 측은 대표 사이트를 미확인으로 처리한다.
 * 호스트 키는 DB 에 저장하지 않는다.
 */
@Component
public class CalendarHostNormalizer {

    private static final Pattern EDGE = Pattern.compile("^[\\s\"'`]+|[\\s\"'`]+$");
    private static final Pattern HAS_SCHEME = Pattern.compile("^[a-zA-Z][a-zA-Z0-9+.-]*://.*", Pattern.DOTALL);

    private final CalendarHostParser parser;

    /** 파서 빈이 없으면 null 로 두고, 대표 사이트는 미확인으로 응답한다. */
    @Autowired
    public CalendarHostNormalizer(ObjectProvider<CalendarHostParser> parser) {
        this.parser = parser.getIfAvailable();
    }

    /** 테스트·조립용. */
    public static CalendarHostNormalizer withParser(CalendarHostParser parser) {
        return new CalendarHostNormalizer(parser);
    }

    private CalendarHostNormalizer(CalendarHostParser parser) {
        this.parser = parser;
    }

    /** 대표 사이트 계산 가능 여부(파서 설정 여부). */
    public boolean isAvailable() {
        return parser != null;
    }

    /** 보고용 파서 식별자, 파서가 없으면 null. */
    public String parserId() {
        return parser == null ? null : parser.id();
    }

    /**
     * 저장 건 URL 을 집계·목록 공용 호스트 키로 정규화
     * @throws IllegalStateException 파서가 없는데 호출한 경우(호출 측 버그)
     */
    public HostKey normalize(long bookmarkId, String originalUrl) {
        if (parser == null) {
            throw new IllegalStateException("calendar host parser is not configured");
        }
        String host = hostOf(originalUrl);
        return host == null ? HostKey.invalid(bookmarkId) : HostKey.host(host);
    }

    /** 위 1~3단계 적용. http/https 호스트가 아니거나 파싱 불가면 null. */
    private String hostOf(String input) {
        if (input == null) {
            return null;
        }
        String s = EDGE.matcher(input.trim()).replaceAll("");
        if (s.isEmpty()) {
            return null;
        }
        if (!HAS_SCHEME.matcher(s).matches()) {
            s = "https://" + s;
        }
        CalendarHostParser.ParsedUrl parsed = parser.parse(s);
        if (parsed == null) {
            return null;
        }
        String protocol = parsed.protocol();
        if (!"http:".equals(protocol) && !"https:".equals(protocol)) {
            return null;
        }
        String h = parsed.hostname();
        if (h == null || h.isEmpty()) {
            return null;
        }
        if (h.endsWith(".")) {
            h = h.substring(0, h.length() - 1);
        }
        return h.isEmpty() ? null : h;
    }

    /**
     * @param key 같은 사이트 판정용 키(host:… 또는 invalid:…)
     * @param host 응답용 호스트, 실제 파싱 불가면 null
     */
    public record HostKey(String key, String host) {
        static HostKey host(String host) {
            return new HostKey("host:" + host, host);
        }

        static HostKey invalid(long bookmarkId) {
            return new HostKey("invalid:" + bookmarkId, null);
        }

        public boolean valid() {
            return host != null;
        }
    }
}
