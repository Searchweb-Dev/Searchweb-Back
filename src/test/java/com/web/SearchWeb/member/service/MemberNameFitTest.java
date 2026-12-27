package com.web.SearchWeb.member.service;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import static org.assertj.core.api.Assertions.assertThat;

/** 소셜 이름을 회원 이름 칸(20자)에 맞추는 규칙. */
class MemberNameFitTest {

    @ParameterizedTest
    @CsvSource({
            "가나다,가나다",
            "12345678901234567890,12345678901234567890",
            "123456789012345678901,12345678901234567890",
            // 서로게이트 쌍은 DB 에서 한 글자다
            "1234567890123456789😀,1234567890123456789😀",
            "1234567890123456789😀😀,1234567890123456789😀",
            // 조합된 이모지는 들어갈 자리가 없으면 통째로 뺀다
            "1234567890123456789👍🏽끝,1234567890123456789",
            "123456789012345678👨‍👩‍👧끝,123456789012345678",
            "1234567890123456789🇰🇷끝,1234567890123456789",
    })
    void fitsWithoutSplittingVisibleCharacters(String name, String expected) {
        assertThat(CustomOAuth2MemberService.fitMemberName(name)).isEqualTo(expected);
    }

    @ParameterizedTest
    @CsvSource("a,30")
    void singleOverlongCharacterIsStillCut(String base, int marks) {
        String fitted = CustomOAuth2MemberService.fitMemberName(base + "\u0301".repeat(marks));
        assertThat(fitted.codePointCount(0, fitted.length())).isEqualTo(20);
    }
}
