package com.web.SearchWeb.common.support;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** LIKE 검색어 정규화 공통 유틸 (기술 설계 11.1절). */
class LikeQueryNormalizerTest {

    @Test
    void nullAndBlankBecomeNull() {
        assertThat(LikeQueryNormalizer.normalize(null)).isNull();
        assertThat(LikeQueryNormalizer.normalize("")).isNull();
        assertThat(LikeQueryNormalizer.normalize("   ")).isNull();
    }

    @Test
    void trimsAndEscapesWildcards() {
        assertThat(LikeQueryNormalizer.normalize("  kim  ")).isEqualTo("kim");
        assertThat(LikeQueryNormalizer.normalize("100%")).isEqualTo("100\\%");
        assertThat(LikeQueryNormalizer.normalize("a_b")).isEqualTo("a\\_b");
        assertThat(LikeQueryNormalizer.normalize("c:\\x")).isEqualTo("c:\\\\x");
        assertThat(LikeQueryNormalizer.normalize("pct%under_score*")).isEqualTo("pct\\%under\\_score*");
    }

    @Test
    void asteriskIsPlainCharacter() {
        assertThat(LikeQueryNormalizer.normalize("*")).isEqualTo("*");
    }

    @Test
    void titleQueryNormalizerDelegatesWithSameResult() {
        for (String s : new String[]{null, "", "  ", " a%b_c\\d* "}) {
            assertThat(com.web.SearchWeb.bookmark.support.TitleQueryNormalizer.normalize(s))
                    .isEqualTo(LikeQueryNormalizer.normalize(s));
        }
    }
}
