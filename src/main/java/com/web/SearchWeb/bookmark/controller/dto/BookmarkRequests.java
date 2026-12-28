package com.web.SearchWeb.bookmark.controller.dto;

import com.web.SearchWeb.bookmark.service.command.BookmarkFolderTarget;
import com.web.SearchWeb.bookmark.service.command.BookmarkSearchCommand;
import com.web.SearchWeb.bookmark.service.command.BookmarkUpdateCommand;
import com.web.SearchWeb.bookmark.support.TitleQueryNormalizer;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.AccessLevel;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.List;

/**
 * Bookmark controller request DTOs.
 */
public class BookmarkRequests {

    @Getter
    @NoArgsConstructor
    @AllArgsConstructor
    public static class CreateDto {
        @NotBlank
        private String displayTitle;
        @NotBlank
        private String url;
        private String note;
        @Max(Integer.MAX_VALUE)
        private Long primaryCategoryId;
        private String tags;

        @Valid
        @NotNull
        private FolderTargetDto folderTarget;
    }

    /**
     * 북마크 생성 API 요청 시 폴더 처리 방식을 전달받는 DTO.
     */
    @Getter
    @NoArgsConstructor
    @AllArgsConstructor
    public static class FolderTargetDto {
        private String type;           // EXISTING, CREATE_IF_ABSENT, UNORGANIZED
        private Long memberFolderId;   // EXISTING인 경우의 대상 폴더 ID
        private String folderName;     // CREATE_IF_ABSENT인 경우 생성할 폴더 이름

        /**
         * DTO 객체를 비즈니스 검증 논리를 담고 있는 도메인 레코드 객체로 변환.
         */
        public BookmarkFolderTarget toCommand() {
            return BookmarkFolderTarget.from(type, memberFolderId, folderName);
        }
    }

    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    public static class SearchDto {
        private static final int DEFAULT_LIMIT = 100;
        private static final int MAX_LIMIT = 200;

        private Long folderId;
        private String sort = "Newest";
        private String query;
        private Long categoryId;
        private List<String> tags;
        private Boolean unreadOnly;
        private Boolean savedTodayOnly;
        private Integer limit;
        private Integer offset;

        public BookmarkSearchCommand toCommand(Long memberId) {
            return BookmarkSearchCommand.builder()
                    .memberId(memberId)
                    .folderId(this.folderId)
                    .sort(this.sort)
                    .query(normalizeQuery(this.query))
                    .categoryId(this.categoryId)
                    .tags(this.tags)
                    .unreadOnly(Boolean.TRUE.equals(this.unreadOnly))
                    .savedTodayOnly(Boolean.TRUE.equals(this.savedTodayOnly))
                    .limit(normalizeLimit(this.limit))
                    .offset(normalizeOffset(this.offset))
                    .build();
        }

        private static int normalizeLimit(Integer limit) {
            if (limit == null) {
                return DEFAULT_LIMIT;
            }
            return Math.max(1, Math.min(limit, MAX_LIMIT));
        }

        private static int normalizeOffset(Integer offset) {
            if (offset == null) {
                return 0;
            }
            return Math.max(0, offset);
        }

        private static String normalizeQuery(String query) {
            return TitleQueryNormalizer.normalize(query);
        }
    }

    /**
     * 북마크 수정 요청. 보내지 않은 항목은 기존 값을 유지한다.
     * 메모와 분류는 null 을 보내면 비운다는 뜻이라, setter 로 "보냈는지"를 함께 기록한다.
     */
    @Getter
    @NoArgsConstructor
    public static class UpdateDto {
        private Long memberFolderId;
        private String displayTitle;
        private String note;
        @Max(Integer.MAX_VALUE)
        private Long primaryCategoryId;
        private String tags;
        @Getter(AccessLevel.NONE)
        private boolean noteSent;
        @Getter(AccessLevel.NONE)
        private boolean categorySent;

        public void setNote(String note) {
            this.note = note;
            this.noteSent = true;
        }

        public void setPrimaryCategoryId(Long primaryCategoryId) {
            this.primaryCategoryId = primaryCategoryId;
            this.categorySent = true;
        }

        public BookmarkUpdateCommand toCommand() {
            return new BookmarkUpdateCommand(memberFolderId, displayTitle, noteSent, note,
                    categorySent, primaryCategoryId, tags);
        }
    }
}
