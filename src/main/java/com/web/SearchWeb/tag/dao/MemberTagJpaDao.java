package com.web.SearchWeb.tag.dao;

import com.web.SearchWeb.tag.domain.MemberTag;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface MemberTagJpaDao extends JpaRepository<MemberTag, Long> {

    List<MemberTag> findAllByOwnerMemberIdAndDeletedAtIsNullOrderByMemberTagIdAsc(Long ownerMemberId);

    boolean existsByOwnerMemberIdAndTagNameAndMemberTagIdNot(Long ownerMemberId, String tagName, Long memberTagId);
}
