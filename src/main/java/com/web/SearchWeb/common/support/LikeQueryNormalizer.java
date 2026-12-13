package com.web.SearchWeb.common.support;

/**
 * LikeQueryNormalizer
 * - LIKE 부분 일치 검색어 정규화 공통 유틸 (기술 설계 7.3절 A안)
 * - 앞뒤 공백 제거, 빈 값은 null
 * - LIKE 리터럴 검색을 위해 \ % _ 를 \ 로 이스케이프 (SQL 측 ESCAPE '\'), * 는 원래 일반 문자
 */
public final class LikeQueryNormalizer {

    private LikeQueryNormalizer() {
    }

    public static String normalize(String query) {
        if (query == null) {
            return null;
        }
        String trimmed = query.trim();
        if (trimmed.isEmpty()) {
            return null;
        }
        return trimmed
                .replace("\\", "\\\\")
                .replace("%", "\\%")
                .replace("_", "\\_");
    }
}
