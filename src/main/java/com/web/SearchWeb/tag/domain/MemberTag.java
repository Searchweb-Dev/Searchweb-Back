package com.web.SearchWeb.tag.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.OffsetDateTime;
import lombok.AccessLevel;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@AllArgsConstructor
@Builder
@Entity
@Table(name = "member_tag")
public class MemberTag {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "member_tag_id")
    private Long memberTagId;
    @Column(name = "owner_member_id")
    private Long ownerMemberId;
    @Column(name = "tag_name")
    private String tagName;
    @Column(name = "deleted_at")
    private OffsetDateTime deletedAt;
    @Column(name = "deleted_by_member_id")
    private Long deletedByMemberId;

    public boolean isDeleted() {
        return deletedAt != null;
    }

    public void softDelete(Long memberId) {
        this.deletedAt = OffsetDateTime.now();
        this.deletedByMemberId = memberId;
    }

    public void changeName(String tagName) {
        if (tagName == null || tagName.isBlank()) {
            throw new IllegalArgumentException("tagName must not be blank");
        }
        this.tagName = tagName;
    }
}
