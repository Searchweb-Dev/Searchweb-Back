package com.web.SearchWeb.bookmark.support;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import static org.assertj.core.api.Assertions.assertThat;

class LinkUrlNormalizerTest {

    @ParameterizedTest
    @CsvSource({
            "https://a.test/p?id=1, https://a.test/p?id=2",
            "https://a.test/p?a=1&b=2, https://a.test/p?b=2&a=1",
            "https://a.test/p, https://a.test:8443/p",
            "https://a.test/p#one, https://a.test/p#two",
            "https://a.test/a%2Fb, https://a.test/a/b",
            "https://a.test/p?q=a%26b, https://a.test/p?q=a&b",
            "https://a.test/P, https://a.test/p",
    })
    void differentAddressesStayDifferent(String left, String right) {
        assertThat(LinkUrlNormalizer.normalize(left)).isNotEqualTo(LinkUrlNormalizer.normalize(right));
    }

    @ParameterizedTest
    @CsvSource({
            "https://a.test/p?utm_source=x&utm_medium=y, https://a.test/p",
            "https://a.test/p?id=1&fbclid=abc, https://a.test/p?id=1",
            "https://a.test/p?gclid=abc&id=1#top, https://a.test/p?id=1#top",
            "https://a.test/p?UTM_Source=x, https://a.test/p",
            "HTTPS://A.Test:443/p/, https://a.test/p",
            "http://a.test:80/p?#, http://a.test/p",
            "'  https://a.test/p  ', https://a.test/p",
            "a.test:8080/p, https://a.test:8080/p",
            "http://[::1]:8080/p, http://[::1]:8080/p",
            "https://a.test/p?a=1|2&utm_source=x, https://a.test/p?a=1|2",
            "https://a.test/?&a=1&&b, https://a.test/?&a=1&&b",
            "mailto:me@a.test, mailto:me@a.test",
    })
    void normalizes(String input, String expected) {
        assertThat(LinkUrlNormalizer.normalize(input)).isEqualTo(expected);
        // 정규화한 값을 다시 정규화해도 같다
        assertThat(LinkUrlNormalizer.normalize(expected)).isEqualTo(expected);
    }

    @Test
    void blankBecomesEmpty() {
        assertThat(LinkUrlNormalizer.normalize(null)).isEmpty();
        assertThat(LinkUrlNormalizer.normalize("  ")).isEmpty();
        assertThat(LinkUrlNormalizer.hostOf(null)).isNull();
    }

    @Test
    void extractsHostEvenWhenJavaUriCannot() {
        assertThat(LinkUrlNormalizer.hostOf("https://User@My_Host.test:81/p?a=1|2")).isEqualTo("my_host.test");
        assertThat(LinkUrlNormalizer.hostOf("https://한글.test/p")).isEqualTo("한글.test");
        assertThat(LinkUrlNormalizer.hostOf("mailto:me@a.test")).isNull();
    }

    /** 이미 저장된 링크를 찾기 위한 값이므로 예전 결과와 달라지면 안 된다. */
    @ParameterizedTest
    @CsvSource({
            "https://A.test:8443/p/?id=1&v=x#f, https://a.test/p?v=x",
            "https://a.test/%ED%95%9C, https://a.test/한",
            "https://a.test/p?a=1|2, https://a.test/p?a=1|2",
            "https://a.test/, https://a.test/",
            "https://a.test, https://a.test",
    })
    void legacyValueIsUnchanged(String input, String expected) {
        assertThat(LinkUrlNormalizer.legacyNormalize(input)).isEqualTo(expected);
    }

    @Test
    void detectsAddressesThatDifferOnlyByPathEncoding() {
        for (String url : new String[]{"https://a.test/%ED%95%9C", "https://A.test/a%20b/", "https://a.test/%7Eme?utm_source=x"}) {
            assertThat(LinkUrlNormalizer.differsOnlyByPathEncoding(url)).as(url).isTrue();
        }
        for (String url : new String[]{"https://a.test/x%2Fy", "https://a.test/x%3Fy", "https://a.test/%25ED", "https://a.test/%ED%95%9C?id=1",
                "https://a.test:8443/%ED%95%9C", "https://a.test/%ED%95%9C#a", "https://u:p@a.test/%ED%95%9C", "https://a.test/x/../%ED%95%9C", "https://a.test/%80", "bad url", ""}) {
            assertThat(LinkUrlNormalizer.differsOnlyByPathEncoding(url)).as(url).isFalse();
        }
    }
}
