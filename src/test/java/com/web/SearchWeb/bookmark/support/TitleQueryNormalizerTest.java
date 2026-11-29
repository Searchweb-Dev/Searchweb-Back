package com.web.SearchWeb.bookmark.support;

import com.web.SearchWeb.bookmark.controller.dto.BookmarkRequests;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.lang.reflect.Field;

import static org.assertj.core.api.Assertions.assertThat;

class TitleQueryNormalizerTest {

    @ParameterizedTest
    @CsvSource(value = {
            "'  spring  '|spring",
            "'50%'|50\\%",
            "'a_b'|a\\_b",
            "'c:\\dir'|c:\\\\dir",
            "'  여러 단어  검색 '|여러 단어  검색",
    }, delimiter = '|')
    void escapesLikeMetaCharactersAndTrims(String input, String expected) {
        assertThat(TitleQueryNormalizer.normalize(input)).isEqualTo(expected);
    }

    @Test
    void blankBecomesNull() {
        assertThat(TitleQueryNormalizer.normalize(null)).isNull();
        assertThat(TitleQueryNormalizer.normalize("")).isNull();
        assertThat(TitleQueryNormalizer.normalize("   ")).isNull();
    }

    /** 기존 My Links 검색 DTO 가 같은 정규화를 위임하는지(동작 동일 회귀). */
    @Test
    void myLinksSearchDtoDelegatesWithSameResult() throws Exception {
        for (String q : new String[]{null, "", "  ", " a%b_c\\d ", "Spring"}) {
            BookmarkRequests.SearchDto dto = new BookmarkRequests.SearchDto();
            Field f = BookmarkRequests.SearchDto.class.getDeclaredField("query");
            f.setAccessible(true);
            f.set(dto, q);
            assertThat(dto.toCommand(1L).getQuery()).isEqualTo(TitleQueryNormalizer.normalize(q));
        }
        BookmarkRequests.SearchDto dto = new BookmarkRequests.SearchDto();
        Field f = BookmarkRequests.SearchDto.class.getDeclaredField("query");
        f.setAccessible(true);
        f.set(dto, " a%b_c\\d ");
        assertThat(dto.toCommand(1L).getQuery()).isEqualTo("a\\%b\\_c\\\\d");
    }
}
