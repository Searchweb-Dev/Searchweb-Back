package com.web.SearchWeb.bookmark.support;

import com.web.SearchWeb.common.support.LikeQueryNormalizer;

/**
 * 표시 제목 검색어 정규화.
 * - 앞뒤 공백 제거, 빈 값은 null
 * - LIKE 리터럴 검색을 위해 \ % _ 를 \ 로 이스케이프 (SQL 측 ESCAPE '\')
 * My Links 검색(BookmarkRequests.SearchDto)과 대시보드 달력 검색이 같은 의미를 갖도록 공유한다.
 */
public final class TitleQueryNormalizer {

    private TitleQueryNormalizer() {
    }

    /** 규칙 본문은 공통 유틸 LikeQueryNormalizer 에 있고 여기서는 위임만 한다. */
    public static String normalize(String query) {
        return LikeQueryNormalizer.normalize(query);
    }
}
