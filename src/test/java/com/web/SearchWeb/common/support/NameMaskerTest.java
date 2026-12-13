package com.web.SearchWeb.common.support;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import static org.assertj.core.api.Assertions.assertThat;

/** 명세 2.2절 마스킹 예시 전부 + 결합 문자·이모지·국기·자모 분리형 (기술 설계 6.5절, TD-07). */
class NameMaskerTest {

    @ParameterizedTest(name = "[{index}] ''{0}'' -> ''{1}''")
    @CsvSource(delimiter = '|', quoteCharacter = '"', value = {
            "홍|*",
            "홍길|홍*",
            "홍길동|홍*동",
            "남궁민수|남**수",
            "Alice|A***e",
            "Kim Min Su|K** *** *u",
            "\" 홍길동 \"|홍*동",
    })
    void specExamples(String raw, String expected) {
        assertThat(NameMasker.mask(raw)).isEqualTo(expected);
    }

    @Test
    void nullEmptyBlankAreNull() {
        assertThat(NameMasker.mask(null)).isNull();
        assertThat(NameMasker.mask("")).isNull();
        assertThat(NameMasker.mask("   ")).isNull();
        assertThat(NameMasker.mask("\t\u3000 ")).isNull();
    }

    @Test
    void twoLettersWithInnerSpaceKeepsSpace() {
        assertThat(NameMasker.mask("A B")).isEqualTo("A *");
    }

    @Test
    void combiningMarkIsOneLetter() {
        // e + U+0301 (결합 악센트) 는 한 글자
        String eAcute = "e\u0301";
        assertThat(NameMasker.mask("J" + eAcute + "r")).isEqualTo("J*r");
        assertThat(NameMasker.mask(eAcute + "va")).isEqualTo(eAcute + "*a");
    }

    @Test
    void zwjFamilyEmojiIsOneLetter() {
        String family = "\uD83D\uDC68\u200D\uD83D\uDC69\u200D\uD83D\uDC67"; // 👨‍👩‍👧
        assertThat(NameMasker.mask(family + "가나")).isEqualTo(family + "*나");
        assertThat(NameMasker.mask("가" + family + "나")).isEqualTo("가*나");
        assertThat(NameMasker.mask(family)).isEqualTo("*");
    }

    @Test
    void flagIsOneLetter() {
        String kr = "\uD83C\uDDF0\uD83C\uDDF7"; // 🇰🇷 (지역 표시 2개)
        assertThat(NameMasker.mask(kr + "Kim")).isEqualTo(kr + "**m");
        assertThat(NameMasker.mask("A" + kr)).isEqualTo("A*");
    }

    @Test
    void skinToneModifierIsOneLetter() {
        String wave = "\uD83D\uDC4B\uD83C\uDFFD"; // 👋🏽
        assertThat(NameMasker.mask("a" + wave + "b")).isEqualTo("a*b");
    }

    @Test
    void decomposedHangulJamoIsOneLetterPerSyllable() {
        // ᄒ ᅩ ᆼ (홍, 자모 분리형) + ᄀ ᅵ ᆯ (길) + ᄃ ᅩ ᆼ (동)
        String hong = "\u1112\u1169\u11BC";
        String gil = "\u1100\u1175\u11AF";
        String dong = "\u1103\u1169\u11BC";
        assertThat(NameMasker.mask(hong + gil + dong)).isEqualTo(hong + "*" + dong);
    }

    @Test
    void originalNeverAppearsForThreeLetters() {
        String masked = NameMasker.mask("홍길동");
        assertThat(masked).doesNotContain("길");
    }
}
