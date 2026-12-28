package com.web.SearchWeb.tag.service;

import com.web.SearchWeb.bookmark.dao.BookmarkDao;
import com.web.SearchWeb.tag.dao.MemberTagJpaDao;
import com.web.SearchWeb.tag.domain.MemberTag;
import com.web.SearchWeb.tag.error.TagErrorCode;
import com.web.SearchWeb.tag.error.TagException;
import com.web.SearchWeb.tag.support.TagNames;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class MemberTagServiceImpl implements MemberTagService {

    private final MemberTagJpaDao memberTagJpaDao;
    private final BookmarkDao bookmarkDao;

    @Override
    @Transactional
    public Long create(Long memberId, Long ownerMemberId, String tagName) {
        validateOwner(memberId, ownerMemberId);
        // 이미 있는 이름이면 그 태그를, 지운 이름이면 되살린 태그를 돌려준다
        return bookmarkDao.insertAndSelectTags(ownerMemberId, List.of(TagNames.normalize(tagName)))
            .get(0)
            .getMemberTagId();
    }

    @Override
    @Transactional(readOnly = true)
    public MemberTag get(Long memberId, Long memberTagId) {
        return getOwnedTag(memberId, memberTagId);
    }

    @Override
    @Transactional(readOnly = true)
    public List<MemberTag> listByOwner(Long memberId, Long ownerMemberId) {
        validateOwner(memberId, ownerMemberId);
        return memberTagJpaDao.findAllByOwnerMemberIdAndDeletedAtIsNullOrderByMemberTagIdAsc(ownerMemberId);
    }

    @Override
    @Transactional
    public void update(Long memberId, Long memberTagId, String tagName) {
        MemberTag tag = getOwnedTag(memberId, memberTagId);
        String newName = TagNames.normalize(tagName);
        // 지운 태그도 이름을 차지하고 있어 함께 확인한다
        if (memberTagJpaDao.existsByOwnerMemberIdAndTagNameAndMemberTagIdNot(tag.getOwnerMemberId(), newName, memberTagId)) {
            throw new TagException(TagErrorCode.DUPLICATE_TAG_NAME);
        }

        tag.changeName(newName);
    }

    @Override
    @Transactional
    public void delete(Long memberId, Long memberTagId) {
        // 이미 없는 태그의 삭제는 성공으로 본다
        // 태그 행을 먼저 잠가, 동시에 다른 링크에 붙인 연결까지 함께 뗀다
        memberTagJpaDao.findByIdForUpdate(memberTagId).ifPresent(tag -> {
            validateOwner(memberId, tag.getOwnerMemberId());
            if (!tag.isDeleted()) {
                bookmarkDao.deleteTagFromBookmarks(memberId, memberTagId);
                tag.softDelete(memberId);
            }
        });
    }

    private MemberTag getOwnedTag(Long memberId, Long memberTagId) {
        MemberTag tag = memberTagJpaDao.findById(memberTagId)
            .filter(found -> !found.isDeleted())
            .orElseThrow(TagException.NotFound::new);
        validateOwner(memberId, tag.getOwnerMemberId());
        return tag;
    }

    private void validateOwner(Long memberId, Long ownerMemberId) {
        if (memberId == null || !memberId.equals(ownerMemberId)) {
            throw new TagException.Forbidden();
        }
    }
}
