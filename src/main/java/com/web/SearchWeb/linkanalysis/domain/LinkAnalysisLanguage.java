package com.web.SearchWeb.linkanalysis.domain;

import java.util.Locale;

/**
 * AI 링크 분석 결과 언어
 * - 요청 본문의 language 값이 정확히 "en"(공백·대소문자 무시)일 때만 영어, 그 밖은 한국어
 */
public enum LinkAnalysisLanguage {
    KO,
    EN;

    /**
     *  요청 값 → 분석 언어
     */
    public static LinkAnalysisLanguage from(String raw) {
        // [핵심] 알 수 없는 값도 오류 없이 한국어로 처리(구버전 확장 호환)
        if (raw == null) return KO;
        return "en".equals(raw.strip().toLowerCase(Locale.ROOT)) ? EN : KO;
    }
}
