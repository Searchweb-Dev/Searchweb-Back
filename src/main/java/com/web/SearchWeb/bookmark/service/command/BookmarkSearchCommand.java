package com.web.SearchWeb.bookmark.service.command;

import lombok.AccessLevel;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.util.List;

/**
 * Bookmark 검색 요청 Command
 */
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@AllArgsConstructor(access = AccessLevel.PRIVATE)
@Builder
public class BookmarkSearchCommand {
    private Long memberId;                // created_by_member_id로 필터
    private Long folderId;                // member_folder_id로 필터
    private String sort;                  // 정렬 기준 (Newest, Oldest: 저장일, Alphabetical: 제목)
    private String query;                 // 검색어 (제목, 메모, 주소, 태그 검색)
    private Long categoryId;              // primary_category_id로 필터 (태그 대체)
    private List<String> tags;            // 태그 이름 중 하나라도 붙은 북마크만 조회
    private Boolean unreadOnly;           // true이면 view_count = 0 인 북마크만 조회
    private Boolean savedTodayOnly;       // true이면 오늘 생성된 북마크만 조회
    @Builder.Default
    private Integer limit = 100;          // 최대 조회 개수 (Limit)
    @Builder.Default
    private Integer offset = 0;           // 조회 시작 위치 (Offset)
}