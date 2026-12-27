package com.web.SearchWeb.bookmark.service.command;

/**
 * 북마크 수정 값. memberFolderId, displayTitle, tags 는 null 이면 기존 값을 유지한다.
 *
 * @param noteSent     메모를 보냈는지. true 이면 note 가 null 이어도 그대로 저장해 비운다
 * @param categorySent 분류를 보냈는지. true 이면 primaryCategoryId 가 null 이어도 그대로 저장해 비운다
 */
public record BookmarkUpdateCommand(
        Long memberFolderId,
        String displayTitle,
        boolean noteSent,
        String note,
        boolean categorySent,
        Long primaryCategoryId,
        String tags
) {
}
