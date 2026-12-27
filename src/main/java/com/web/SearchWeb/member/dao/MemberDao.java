package com.web.SearchWeb.member.dao;

import com.web.SearchWeb.member.domain.Member;
import com.web.SearchWeb.member.dto.MemberUpdateDto;

public interface MemberDao {
    //소셜 회원가입 (로그인 아이디나 이메일이 이미 있으면 저장하지 않고 0을 반환)
    public int insertSocialMember(Member member);

    //이메일 사용 여부 (이메일은 탈퇴한 회원까지 포함해 유일하다)
    public boolean existsByEmail(String email);

    //회원번호로 찾기
    public Member findByMemberId(Long memberId);

    //회원번호로 비관적 락(FOR UPDATE) 조회
    public Member findByMemberIdForUpdate(Long memberId);

    //로그인 아이디로 찾기
    public Member findByLoginId(String loginId);

    //회원 수정
    public int updateMember(Long memberId, MemberUpdateDto memberUpdateDto);

    //소셜 회원 수정
    public int updateSocialIdentity(Long memberId, Member member);
}
