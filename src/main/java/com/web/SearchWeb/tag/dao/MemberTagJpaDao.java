package com.web.SearchWeb.tag.dao;

import com.web.SearchWeb.tag.domain.MemberTag;
import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface MemberTagJpaDao extends JpaRepository<MemberTag, Long> {

    List<MemberTag> findAllByOwnerMemberIdAndDeletedAtIsNullOrderByMemberTagIdAsc(Long ownerMemberId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select t from MemberTag t where t.memberTagId = :id")
    Optional<MemberTag> findByIdForUpdate(@Param("id") Long id);

    boolean existsByOwnerMemberIdAndTagNameAndMemberTagIdNot(Long ownerMemberId, String tagName, Long memberTagId);
}
