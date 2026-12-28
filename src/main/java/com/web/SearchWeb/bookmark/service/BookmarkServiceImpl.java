package com.web.SearchWeb.bookmark.service;

import com.web.SearchWeb.bookmark.controller.dto.BookmarkSearchResponse;
import com.web.SearchWeb.bookmark.dao.BookmarkDao;
import com.web.SearchWeb.bookmark.domain.Bookmark;
import com.web.SearchWeb.bookmark.domain.Link;
import com.web.SearchWeb.bookmark.service.command.BookmarkSearchCommand;
import com.web.SearchWeb.bookmark.service.command.BookmarkUpdateCommand;
import com.web.SearchWeb.bookmark.support.LinkUrlNormalizer;
import com.web.SearchWeb.bookmark.service.command.BookmarkFolderTarget;
import com.web.SearchWeb.bookmark.controller.dto.BookmarkCreateResponse;

import lombok.extern.slf4j.Slf4j;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.web.SearchWeb.bookmark.error.BookmarkErrorCode;
import com.web.SearchWeb.bookmark.error.BookmarkException;
import com.web.SearchWeb.config.exception.CommonErrorCode;

import com.web.SearchWeb.bookmark.dto.MemberTagResultDto;
import com.web.SearchWeb.folder.service.MemberFolderService;
import com.web.SearchWeb.linkanalysis.service.LinkMetadataExtractor;
import com.web.SearchWeb.tag.support.TagNames;

import java.util.List;

@Service
@Slf4j
public class BookmarkServiceImpl implements BookmarkService {

    private static final int LINK_TEXT_MAX_LENGTH = 255; // link.title, link.domain 칸 길이
    private static final int TITLE_MAX_LENGTH = 255; // member_saved_link.display_title 칸 길이

    private final BookmarkDao bookmarkDao;
    private final LinkMetadataExtractor linkMetadataExtractor;
    private final MemberFolderService memberFolderService;

    @Autowired
    public BookmarkServiceImpl(BookmarkDao bookmarkDao, LinkMetadataExtractor linkMetadataExtractor, MemberFolderService memberFolderService) {
        this.bookmarkDao = bookmarkDao;
        this.linkMetadataExtractor = linkMetadataExtractor;
        this.memberFolderService = memberFolderService;
    }


    /**
     * 단일 트랜잭션에서 폴더를 확정하고 북마크를 저장합니다.
     */
    @Override
    @Transactional
    public BookmarkCreateResponse insertBookmark(Long memberId, String url, String displayTitle, String note,
                                               Long primaryCategoryId, String tags, BookmarkFolderTarget folderTarget) {
        validateTitle(displayTitle);
        List<String> tagNames = tags == null ? List.of() : TagNames.parse(tags);

        // 요청으로 전달된 폴더 타겟을 바탕으로 실제 저장될 폴더 ID를 확정
        Long resolvedFolderId = resolveMemberFolderId(memberId, folderTarget);

        // 링크 조회 또는 생성
        Link link = getOrCreateLink(url, memberId);

        // Entity 생성
        Bookmark bookmark = Bookmark.builder()
                .linkId(link.getLinkId())
                .memberFolderId(resolvedFolderId)
                .displayTitle(displayTitle)
                .note(note)
                .primaryCategoryId(primaryCategoryId)
                .createdByMemberId(memberId)
                .build();

        int insertedCount = bookmarkDao.insertBookmark(bookmark);
        if (insertedCount == 0) {
            Long existingBookmarkId = bookmarkDao.selectActiveBookmarkId(
                    memberId,
                    resolvedFolderId,
                    link.getLinkId()
            );
            if (existingBookmarkId == null) {
                throw BookmarkException.of(CommonErrorCode.INTERNAL_SERVER_ERROR);
            }
            return new BookmarkCreateResponse(existingBookmarkId, false, resolvedFolderId);
        }

        Long bookmarkId = bookmark.getBookmarkId();
        if (bookmarkId == null) {
            throw BookmarkException.of(CommonErrorCode.INTERNAL_SERVER_ERROR);
        }

        attachTags(bookmarkId, getOrCreateTagIds(memberId, tagNames));
        return new BookmarkCreateResponse(bookmarkId, true, resolvedFolderId);
    }

    
    private Long resolveMemberFolderId(Long memberId, BookmarkFolderTarget folderTarget) {
        if (folderTarget == null) {
            throw BookmarkException.of(BookmarkErrorCode.INVALID_FOLDER_TARGET);
        }

        return switch (folderTarget.type()) {
            case EXISTING -> memberFolderService
                    .getForSavingLink(memberId, folderTarget.memberFolderId())
                    .getMemberFolderId();
            case CREATE_IF_ABSENT -> memberFolderService
                    .getOrCreateRootFolderIdIgnoreCase(memberId, folderTarget.folderName());
            case UNORGANIZED -> memberFolderService.getOrCreateUnorganizedFolderId(memberId);
        };
    }


    /**
     *  북마크 단일 조회
     */
    @Override
    public Bookmark selectBookmark(Long memberId, Long bookmarkId) {
        Bookmark bookmark = bookmarkDao.selectBookmark(memberId, bookmarkId);
        if (bookmark == null) {
            // 상세 조회를 통한 원인 파악 (404 vs 403)
            validateBookmarkOwner(bookmarkId, memberId);
            // 위에서 예외가 발생하지 않았다면 (그럴 리 없지만) 기본 NotFound 처리
            throw BookmarkException.of(BookmarkErrorCode.BOOKMARK_NOT_FOUND);
        }
        return bookmark;
    }


    /**
     *  북마크 목록 조회 (검색 결과 및 매칭 폴더 포함)
     */
    @Override
    public BookmarkSearchResponse selectBookmarkList(BookmarkSearchCommand command) {
        List<Bookmark> bookmarks = bookmarkDao.selectBookmarkList(command);
        List<Long> matchingFolderIds = bookmarkDao.selectMatchingFolderIds(command);
        int totalCount = bookmarkDao.countBookmarkList(command);
        
        return BookmarkSearchResponse.builder()
                .bookmarks(bookmarks)
                .matchingFolderIds(matchingFolderIds)
                .totalCount(totalCount)
                .build();
    }


    /**
     *  북마크 수정
     */
    @Override
    @Transactional
    public Long updateBookmark(Long memberId, Long bookmarkId, BookmarkUpdateCommand command) {
        // 0. 소유자 확인: 자기 북마크를 자기 폴더로만 옮길 수 있다 (폴더 값이 없으면 기존 폴더 유지)
        validateBookmarkOwner(bookmarkId, memberId);
        if (command.memberFolderId() != null) {
            memberFolderService.getForSavingLink(memberId, command.memberFolderId());
        }
        if (command.displayTitle() != null) {
            validateTitle(command.displayTitle());
        }
        List<String> tagNames = command.tags() == null ? null : TagNames.parse(command.tags());

        // 1. 북마크 기본 정보 수정
        int result;
        try {
            result = bookmarkDao.updateBookmark(memberId, bookmarkId, command);
        } catch (DuplicateKeyException e) {
            // 옮기려는 폴더에 같은 링크가 이미 있다
            throw BookmarkException.of(BookmarkErrorCode.DUPLICATE_BOOKMARK);
        }
        if (result == 0) {
            // 수정 실패 시 원인 파악 (404 vs 403)
            validateBookmarkOwner(bookmarkId, memberId);
            throw BookmarkException.of(BookmarkErrorCode.BOOKMARK_NOT_FOUND);
        }

        // 2. 태그 수정: 기존 연결을 지우고 보낸 태그만 다시 연결한다 (빈 문자열이면 모든 태그 제거)
        if (tagNames != null) {
            // 태그 삭제와 같은 순서(태그, 연결)로 잠가야 서로 기다리다 실패하지 않는다
            List<Long> tagIds = getOrCreateTagIds(memberId, tagNames);
            bookmarkDao.deleteBookmarkTags(bookmarkId, memberId);
            attachTags(bookmarkId, tagIds);
        }
        return bookmarkId;
    }


    /**
     *  북마크 조회 기록 (view_count 증가, last_viewed_at 업데이트)
     */
    @Override
    @Transactional
    public Bookmark recordView(Long memberId, Long bookmarkId) {
        int affected = bookmarkDao.incrementViewCount(bookmarkId, memberId);
        if (affected == 0) {
            // 업데이트 실패 시 원인 파악 (404 vs 403)
            validateBookmarkOwner(bookmarkId, memberId);
            throw BookmarkException.of(BookmarkErrorCode.BOOKMARK_NOT_FOUND);
        }
        return bookmarkDao.selectBookmark(memberId, bookmarkId);
    }


    /**
     *  북마크 삭제 (soft delete)
     */
    @Override
    @Transactional
    public Long deleteBookmark(Long memberId, Long bookmarkId) {
        // 1. 북마크 삭제 (Soft Delete)
        int result = bookmarkDao.deleteBookmark(memberId, bookmarkId);

        if (result == 0) {
            // 삭제 실패 시 원인 파악 (404 vs 403)
            validateBookmarkOwner(bookmarkId, memberId);
            throw BookmarkException.of(BookmarkErrorCode.BOOKMARK_NOT_FOUND);
        }

        // 2. 관련 태그 관계 삭제 (Soft Delete)
        bookmarkDao.deleteBookmarkTags(bookmarkId, memberId);

        return bookmarkId;
    }




    /**
     *  북마크 소유권 및 존재 여부 검증 (에러 구분용)
     */
    private void validateBookmarkOwner(Long bookmarkId, Long memberId) {
        Bookmark bookmark = bookmarkDao.findById(bookmarkId);
        if (bookmark == null || bookmark.getDeletedAt() != null) {
            throw BookmarkException.of(BookmarkErrorCode.BOOKMARK_NOT_FOUND);
        }
        if (!bookmark.getCreatedByMemberId().equals(memberId)) {
            throw BookmarkException.of(BookmarkErrorCode.ACCESS_DENIED);
        }
    }


    // ========== Helper Methods ==========
    /**
     *  링크 조회 또는 생성 (URL 정규화)
     */
    @Override
    @Transactional
    public Link getOrCreateLink(String url, Long createdByMemberId) {
        // 저장된 링크 중 같은 주소가 있으면 재사용
        LinkLookup lookup = lookUpLink(url, createdByMemberId);
        if (lookup.link() != null) {
            return lookup.link();
        }

        // 새 링크 생성
        String host = LinkUrlNormalizer.hostOf(url);
        Link newLink = Link.builder()
                .canonicalUrl(lookup.canonicalUrl())
                .originalUrl(url)
                .domain(truncate(host != null ? host : lookup.canonicalUrl()))
                .title(truncate(url))  // 기본값, 나중에 메타데이터 추출로 업데이트
                .primaryCategoryId(1L)  // 기본 카테고리
                .createdByMemberId(createdByMemberId)
                .build();

        bookmarkDao.insertLink(newLink);
        return newLink;
    }


    /**
     *  북마크 존재 여부 확인 (URL 기반)
     */
    @Override
    public boolean checkBookmarkExistsByUrl(Long memberId, String url) {
        Link link = lookUpLink(url, memberId).link();
        return link != null && bookmarkDao.checkBookmarkExistsByUrl(memberId, link.getCanonicalUrl()) > 0;
    }


    /**
     * 회원이 저장하려는 주소와 같은 링크를 찾는다.
     *
     * 예전에는 쿼리·포트·프래그먼트가 다른 주소도 링크 하나로 합쳐 저장했다. 원본 주소(originalUrl)는 링크를 만든
     * 회원에게만 보여 주므로, 만든 회원 본인이면 원본 주소까지 같은지 확인하고 재사용한다.
     */
    private LinkLookup lookUpLink(String url, Long memberId) {
        String canonicalUrl = LinkUrlNormalizer.normalize(url);

        // 1. 본인이 예전 기준으로 저장한 같은 주소가 있으면 그 링크를 쓴다 (중복 저장 방지)
        String legacyUrl = LinkUrlNormalizer.legacyNormalize(url);
        if (!legacyUrl.equals(canonicalUrl)) {
            Link legacyLink = bookmarkDao.selectLinkByCanonicalUrl(legacyUrl);
            if (legacyLink != null && isCreator(legacyLink, memberId) && hasSameOriginal(legacyLink, canonicalUrl)) {
                return new LinkLookup(canonicalUrl, legacyLink);
            }
            // 다른 회원이 만든 링크를 함께 쓰던 경우: 경로의 인코딩만 다르면 같은 주소이므로 이미 저장한 링크를 쓴다
            // (본인이 만든 링크는 위에서 원본 주소가 다르다고 확인됐으므로 쓰지 않는다)
            if (legacyLink != null && !isCreator(legacyLink, memberId) && LinkUrlNormalizer.differsOnlyByPathEncoding(url)
                    && bookmarkDao.checkBookmarkExistsByUrl(memberId, legacyUrl) > 0
                    && bookmarkDao.checkBookmarkExistsByUrl(memberId, canonicalUrl) == 0) {
                return new LinkLookup(canonicalUrl, legacyLink);
            }
        }

        // 2. 새 기준으로 찾는다
        Link link = bookmarkDao.selectLinkByCanonicalUrl(canonicalUrl);
        if (link != null && isCreator(link, memberId) && !hasSameOriginal(link, canonicalUrl)) {
            // 본인이 예전에 ?id=1 을 저장하며 만든 링크가 쿼리 없는 주소를 차지한 경우다. 그대로 쓰면 ?id=1 이 열리므로
            // 따로 만든다. 표준 주소는 유일해야 해서, 정규화 결과에는 나오지 않는 빈 프래그먼트를 붙여 구분한다.
            canonicalUrl += "#";
            link = bookmarkDao.selectLinkByCanonicalUrl(canonicalUrl);
        }
        return new LinkLookup(canonicalUrl, link);
    }

    private boolean isCreator(Link link, Long memberId) {
        return memberId != null && memberId.equals(link.getCreatedByMemberId());
    }

    private boolean hasSameOriginal(Link link, String canonicalUrl) {
        return canonicalUrl.equals(LinkUrlNormalizer.normalize(link.getOriginalUrl()));
    }

    /** @param canonicalUrl 새로 만들 때 쓸 표준 주소, @param link 재사용할 링크(없으면 null) */
    private record LinkLookup(String canonicalUrl, Link link) {
    }

    /** DB 의 글자 수 기준(코드 포인트)으로 자른다. */
    private String truncate(String value) {
        if (value == null || value.codePointCount(0, value.length()) <= LINK_TEXT_MAX_LENGTH) {
            return value;
        }
        return value.substring(0, value.offsetByCodePoints(0, LINK_TEXT_MAX_LENGTH));
    }

    
    /**
     *  URL 제목 분석
     */
    @Override
    public String extractTitle(String url) {
        return linkMetadataExtractor.extract(url).getTitle();
    }

    private void validateTitle(String displayTitle) {
        if (displayTitle == null || displayTitle.isBlank()) {
            throw BookmarkException.of(CommonErrorCode.INVALID_INPUT);
        }
        if (displayTitle.codePointCount(0, displayTitle.length()) > TITLE_MAX_LENGTH) {
            throw BookmarkException.of(BookmarkErrorCode.TITLE_TOO_LONG);
        }
    }

    /** 태그를 만들거나 되살린다. 동시에 저장해도 서로 기다리지 않도록 항상 이름순으로 처리한다. */
    private List<Long> getOrCreateTagIds(Long memberId, List<String> tagNames) {
        if (tagNames.isEmpty()) return List.of();

        return bookmarkDao.insertAndSelectTags(memberId, tagNames.stream().sorted().toList()).stream()
                .map(MemberTagResultDto::getMemberTagId)
                .toList();
    }

    private void attachTags(Long bookmarkId, List<Long> tagIds) {
        if (!tagIds.isEmpty()) bookmarkDao.insertBookmarkTags(bookmarkId, tagIds);
    }
}
