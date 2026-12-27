package com.web.SearchWeb.tag.service;

import com.web.SearchWeb.tag.dao.MemberTagJpaDao;
import com.web.SearchWeb.tag.domain.MemberTag;
import com.web.SearchWeb.tag.error.TagException;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class MemberTagServiceImpl implements MemberTagService {

    private final MemberTagJpaDao memberTagJpaDao;

    @Override
    @Transactional
    public Long create(Long memberId, Long ownerMemberId, String tagName) {
        validateOwner(memberId, ownerMemberId);
        validateTagName(tagName);

        if (memberTagJpaDao.existsByOwnerMemberIdAndTagName(ownerMemberId, tagName)) {
            throw new IllegalArgumentException("Tag already exists.");
        }

        MemberTag tag = MemberTag.builder()
            .ownerMemberId(ownerMemberId)
            .tagName(tagName)
            .build();

        return memberTagJpaDao.save(tag).getMemberTagId();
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
        return memberTagJpaDao.findAllByOwnerMemberId(ownerMemberId);
    }

    @Override
    @Transactional
    public void update(Long memberId, Long memberTagId, String tagName) {
        MemberTag tag = getOwnedTag(memberId, memberTagId);
        validateTagName(tagName);

        tag.changeName(tagName);
    }

    @Override
    @Transactional
    public void delete(Long memberId, Long memberTagId) {
        // 이미 없는 태그의 삭제는 성공으로 본다
        memberTagJpaDao.findById(memberTagId).ifPresent(tag -> {
            validateOwner(memberId, tag.getOwnerMemberId());
            memberTagJpaDao.delete(tag);
        });
    }

    private MemberTag getOwnedTag(Long memberId, Long memberTagId) {
        MemberTag tag = memberTagJpaDao.findById(memberTagId)
            .orElseThrow(TagException.NotFound::new);
        validateOwner(memberId, tag.getOwnerMemberId());
        return tag;
    }

    private void validateOwner(Long memberId, Long ownerMemberId) {
        if (memberId == null || !memberId.equals(ownerMemberId)) {
            throw new TagException.Forbidden();
        }
    }

    private void validateTagName(String tagName) {
        if (tagName == null || tagName.isBlank()) {
            throw new IllegalArgumentException("tagName must not be blank");
        }
    }
}
