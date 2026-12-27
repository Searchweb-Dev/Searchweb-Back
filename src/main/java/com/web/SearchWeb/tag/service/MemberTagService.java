package com.web.SearchWeb.tag.service;

import com.web.SearchWeb.tag.domain.MemberTag;
import java.util.List;

/** 모든 메서드의 memberId 는 로그인한 회원이며, 자기 태그가 아니면 403 으로 거절한다. */
public interface MemberTagService {

    Long create(Long memberId, Long ownerMemberId, String tagName);

    MemberTag get(Long memberId, Long memberTagId);

    List<MemberTag> listByOwner(Long memberId, Long ownerMemberId);

    void update(Long memberId, Long memberTagId, String tagName);

    void delete(Long memberId, Long memberTagId);
}
