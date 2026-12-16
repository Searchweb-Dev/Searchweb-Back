package com.web.SearchWeb.linkanalysis.domain;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class LinkAnalysisLanguageTest {

    @Test
    void parsesEnglishOnlyForExactEnIgnoringCaseAndSpaces() {
        assertThat(LinkAnalysisLanguage.from("en")).isEqualTo(LinkAnalysisLanguage.EN);
        assertThat(LinkAnalysisLanguage.from("EN")).isEqualTo(LinkAnalysisLanguage.EN);
        assertThat(LinkAnalysisLanguage.from(" en ")).isEqualTo(LinkAnalysisLanguage.EN);
    }

    @Test
    void fallsBackToKoreanForMissingOrUnknownValues() {
        assertThat(LinkAnalysisLanguage.from(null)).isEqualTo(LinkAnalysisLanguage.KO);
        assertThat(LinkAnalysisLanguage.from("")).isEqualTo(LinkAnalysisLanguage.KO);
        assertThat(LinkAnalysisLanguage.from("   ")).isEqualTo(LinkAnalysisLanguage.KO);
        assertThat(LinkAnalysisLanguage.from("ko")).isEqualTo(LinkAnalysisLanguage.KO);
        assertThat(LinkAnalysisLanguage.from("en-US")).isEqualTo(LinkAnalysisLanguage.KO);
        assertThat(LinkAnalysisLanguage.from("fr")).isEqualTo(LinkAnalysisLanguage.KO);
    }
}
