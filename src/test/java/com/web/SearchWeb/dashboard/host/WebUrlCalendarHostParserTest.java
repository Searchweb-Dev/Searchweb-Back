package com.web.SearchWeb.dashboard.host;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.net.URL;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 제품 파서(승인 고정 JAR weburl-0.3.0-searchweb, SHA b8e434fe…fcd2)를 실제로 쓰는지와
 * 승인 경계 사례의 대표값을 확인한다. 합성 입력만.
 */
class WebUrlCalendarHostParserTest {

    private final CalendarHostNormalizer normalizer = CalendarHostNormalizer.withParser(new WebUrlCalendarHostParser());

    @Test
    void loadsPatchedUrlParserFromPinnedJar() {
        URL u = org.glavo.url.WebURL.class.getClassLoader().getResource("org/glavo/url/internal/UrlParser$1.class");
        assertThat(u).as("patched synthetic class only exists in the approved JAR").isNotNull();
        assertThat(u.toString()).contains("weburl-0.3.0-searchweb.jar!/");
        assertThat(new WebUrlCalendarHostParser().id()).isEqualTo(WebUrlCalendarHostParser.ID);
    }

    @ParameterizedTest
    @CsvSource({
            "https://xn--zz.de/, xn--zz.de",
            "https://XN--ZZ.example/, xn--zz.example",
            "https://xn--a.example/, xn--a.example",
            "https://xn--fa-hia.de/, xn--fa-hia.de",
            "https://XN--FA-HIA.de/, xn--fa-hia.de",
            "https://faß.de/, xn--fa-hia.de",
            "https://fass.de/, fass.de",
            "HTTPS://Example.COM./a, example.com",
            "example.com/path, example.com",
            "https://127.0.0.1/, 127.0.0.1",
    })
    void normalizesHosts(String url, String host) {
        CalendarHostNormalizer.HostKey k = normalizer.normalize(1L, url);
        assertThat(k.valid()).isTrue();
        assertThat(k.host()).isEqualTo(host);
    }

    @ParameterizedTest
    @CsvSource({
            "https://xn--a.ß/",
            "https://\u200D.example/",
            "https://example^example/",
            "https://exa mple.com/",
            "https://example.255/",
            "https://xn--zz.255/",
            "https://[::1/",
            "ftp://example.com/",
    })
    void syntaxFailuresAreInvalidPerBookmark(String url) {
        CalendarHostNormalizer.HostKey k = normalizer.normalize(42L, url);
        assertThat(k.valid()).isFalse();
        assertThat(k.host()).isNull();
    }
}
