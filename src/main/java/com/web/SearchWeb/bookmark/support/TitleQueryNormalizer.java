package com.web.SearchWeb.bookmark.support;

/**
 * 표시 제목 검색어 정규화.
 * - 앞뒤 공백 제거, 빈 값은 null
 * - LIKE 리터럴 검색을 위해 \ % _ 를 \ 로 이스케이프 (SQL 측 ESCAPE '\')
 * My Links 검색(BookmarkRequests.SearchDto)과 대시보드 달력 검색이 같은 의미를 갖도록 공유한다.
 */
public final class TitleQueryNormalizer {

    private TitleQueryNormalizer() {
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
