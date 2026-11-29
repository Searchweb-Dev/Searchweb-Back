package com.web.SearchWeb.dashboard.host;

import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** 전처리·분류 규칙 단위 시험(파서 자체는 가짜). 실제 제품 파서 시험은 WebUrlCalendarHostParserTest. */
class CalendarHostNormalizerTest {

    static final class FakeParser implements CalendarHostParser {
        final List<String> seen = new ArrayList<>();
        final Map<String, ParsedUrl> table;

        FakeParser(Map<String, ParsedUrl> table) {
            this.table = table;
        }

        @Override
        public ParsedUrl parse(String url) {
            seen.add(url);
            if (url.contains("boom")) {
                throw new IllegalStateException("unexpected internal error");
            }
            return table.get(url);
        }

        @Override
        public String id() {
            return "fake";
        }
    }

    @Test
    void trimsQuotesAndAddsHttpsWhenNoScheme() {
        FakeParser p = new FakeParser(Map.of("https://example.com/a",
                new CalendarHostParser.ParsedUrl("https:", "example.com")));
        CalendarHostNormalizer n = CalendarHostNormalizer.withParser(p);
        CalendarHostNormalizer.HostKey key = n.normalize(7, "  \"example.com/a\"  ");
        assertThat(p.seen).containsExactly("https://example.com/a");
        assertThat(key.key()).isEqualTo("host:example.com");
        assertThat(key.host()).isEqualTo("example.com");
    }

    @Test
    void keepsExistingSchemeAndRejectsNonHttp() {
        FakeParser p = new FakeParser(Map.of(
                "ftp://example.com/", new CalendarHostParser.ParsedUrl("ftp:", "example.com"),
                "http://x.test./", new CalendarHostParser.ParsedUrl("http:", "x.test.")));
        CalendarHostNormalizer n = CalendarHostNormalizer.withParser(p);
        assertThat(n.normalize(1, "ftp://example.com/").key()).isEqualTo("invalid:1");
        assertThat(n.normalize(2, "http://x.test./").key()).isEqualTo("host:x.test");
    }

    @Test
    void parseFailureAndBlankAreInvalidPerBookmark() {
        CalendarHostNormalizer n = CalendarHostNormalizer.withParser(new FakeParser(Map.of()));
        assertThat(n.normalize(10, "https://[::1/").key()).isEqualTo("invalid:10");
        assertThat(n.normalize(11, "  ").key()).isEqualTo("invalid:11");
        assertThat(n.normalize(12, null).valid()).isFalse();
    }

    @Test
    void unexpectedParserErrorIsNotAbsorbedAsInvalid() {
        CalendarHostNormalizer n = CalendarHostNormalizer.withParser(new FakeParser(Map.of()));
        assertThatThrownBy(() -> n.normalize(1, "https://boom.example/")).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void unavailableWithoutParser() {
        CalendarHostNormalizer n = CalendarHostNormalizer.withParser(null);
        assertThat(n.isAvailable()).isFalse();
        assertThatThrownBy(() -> n.normalize(1, "https://example.com")).isInstanceOf(IllegalStateException.class);
    }
}
