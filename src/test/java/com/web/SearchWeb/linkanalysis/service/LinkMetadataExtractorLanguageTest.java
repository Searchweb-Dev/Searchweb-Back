package com.web.SearchWeb.linkanalysis.service;

import com.web.SearchWeb.linkanalysis.domain.LinkAnalysisLanguage;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class LinkMetadataExtractorLanguageTest {

    @Test
    void koreanKeepsExistingAcceptLanguage() {
        assertThat(LinkMetadataExtractor.acceptLanguageFor(LinkAnalysisLanguage.KO))
                .isEqualTo("ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7");
    }

    @Test
    void englishPrefersEnglishPages() {
        assertThat(LinkMetadataExtractor.acceptLanguageFor(LinkAnalysisLanguage.EN))
                .isEqualTo("en-US,en;q=0.9,ko;q=0.5");
    }
}
