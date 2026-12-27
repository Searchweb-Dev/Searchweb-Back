package com.web.SearchWeb.member.service;

import com.web.SearchWeb.auth.error.AuthErrorCode;
import com.web.SearchWeb.member.dao.MemberDao;
import com.web.SearchWeb.member.domain.Member;
import com.web.SearchWeb.member.dto.CustomOAuth2Member;
import com.web.SearchWeb.member.dto.Response.GoogleResponse;
import com.web.SearchWeb.member.dto.Response.KakaoResponse;
import com.web.SearchWeb.member.dto.Response.NaverResponse;
import com.web.SearchWeb.member.dto.Response.OAuth2Response;
import com.web.SearchWeb.member.error.MemberErrorCode;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.oauth2.client.userinfo.DefaultOAuth2UserService;
import org.springframework.security.oauth2.client.userinfo.OAuth2UserRequest;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Objects;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 소셜 로그인(OAuth2) 사용자 정보 처리 및 DB 동기화 서비스.
 * -DefaultOAuth2UserService를 상속받아 소셜 서비스로부터 받은 유저 데이터를 가공함.
 */
@Slf4j
@Service
public class CustomOAuth2MemberService extends DefaultOAuth2UserService {

    /** 이미 다른 소셜 계정으로 가입된 이메일일 때의 오류 코드. OAuth2FailureHandler 가 안내 코드로 바꾼다. */
    public static final String EMAIL_IN_USE = "email_in_use";

    private static final int MEMBER_NAME_MAX_LENGTH = 20; // member.member_name 칸의 글자 수
    private static final Pattern VISIBLE_CHARACTER = Pattern.compile("\\X"); // 이모지 조합까지 묶은, 눈에 보이는 글자 하나

    private final MemberDao memberDao;

    public CustomOAuth2MemberService(MemberDao memberDao) {
        this.memberDao = memberDao;
    }

    
    /**
     * OAuth2 로그인 성공 시 호출되어 사용자 정보를 로드하고 DB와 동기화함.
     */
    @Override
    @Transactional
    public OAuth2User loadUser(OAuth2UserRequest userRequest) throws OAuth2AuthenticationException {
        // 부모 클래스의 메서드를 호출하여 기본적인 사용자 정보를 가져옴
        OAuth2User oAuth2User = super.loadUser(userRequest);
        String registrationId = userRequest.getClientRegistration().getRegistrationId();
        OAuth2Response oAuth2Response = null;

        if ("naver".equals(registrationId)) {
            oAuth2Response = new NaverResponse(oAuth2User.getAttributes());
        }
        else if ("google".equals(registrationId)) {
            oAuth2Response = new GoogleResponse(oAuth2User.getAttributes());
        }
        else if ("kakao".equals(registrationId)) {
            oAuth2Response = new KakaoResponse(oAuth2User.getAttributes());
        }
        else {
            throw new OAuth2AuthenticationException(
                    new OAuth2Error("unsupported_provider"), AuthErrorCode.AUTH_UNSUPPORTED_PROVIDER.getMessage()
            );
        }

        // 로그인 ID 생성 (제공자 + 소셜 고유 ID 조합)
        String loginId = oAuth2Response.getProvider() + oAuth2Response.getProviderId();
        String socialName = fitMemberName(oAuth2Response.getName() != null ? oAuth2Response.getName() : "Unknown");
        String socialEmail = oAuth2Response.getEmail();
        
        // 기존 가입 여부 확인
        Member existMember = memberDao.findByLoginId(loginId);
        String role = "ROLE_USER";
        Long memberId;
        boolean newMember = false;

        // 사용자가 존재하지 않으면 회원가입하고, 사용자가  이미 존재한다면 업데이트
        if (existMember == null) {
            Member member = Member.builder()
                    .email(socialEmail)
                    .loginId(loginId)
                    .passwordHash(UUID.randomUUID().toString()) // 소셜 로그인이므로 더미 패스워드 설정
                    .memberName(socialName)
                    .role(role)           
                    .build();

            if (memberDao.insertSocialMember(member) > 0) {
                existMember = member;
                newMember = true;
            } else {
                // 같은 계정의 동시 가입이면 먼저 가입된 회원을 쓴다
                existMember = memberDao.findByLoginId(loginId);
                if (existMember == null) {
                    throw signUpConflict(socialEmail);
                }
            }
            // 미분류 폴더는 첫 조회나 첫 저장 때 만들어진다. 여기서는 회원이 아직 커밋되지 않아 만들 수 없다.
        }
        else {
            // 소셜 제공자 정보가 실제로 바뀐 경우에만 최소 필드만 동기화(변경감지)
            syncSocialIdentityIfChanged(existMember, socialName, socialEmail);
        }

        role = existMember.getRole();
        memberId = existMember.getMemberId();

        // 인증 객체로 사용할 CustomOAuth2Member 반환
        return new CustomOAuth2Member(oAuth2Response, role, memberId, newMember);
    }


    /**
     * 가입하지 못한 이유를 구분한다. 이메일이 같아도 계정을 자동으로 합치지 않는다.
     */
    private OAuth2AuthenticationException signUpConflict(String socialEmail) {
        if (socialEmail != null && memberDao.existsByEmail(socialEmail)) {
            return new OAuth2AuthenticationException(new OAuth2Error(EMAIL_IN_USE), "이미 가입된 이메일입니다.");
        }
        return new OAuth2AuthenticationException(
                new OAuth2Error("social_login_failed"), MemberErrorCode.MEMBER_SOCIAL_LOGIN_FAILED.getMessage());
    }


    /**
     * 이름을 DB 칸 길이에 맞춘다. 조합된 이모지가 중간에 잘리지 않게 눈에 보이는 글자 단위로 담는다.
     */
    static String fitMemberName(String name) {
        if (name.codePointCount(0, name.length()) <= MEMBER_NAME_MAX_LENGTH) {
            return name;
        }
        int end = 0;
        Matcher matcher = VISIBLE_CHARACTER.matcher(name);
        while (matcher.find() && name.codePointCount(0, matcher.end()) <= MEMBER_NAME_MAX_LENGTH) {
            end = matcher.end();
        }
        // 첫 글자 하나가 칸보다 긴 경우에만 글자 중간에서 자른다
        return name.substring(0, end > 0 ? end : name.offsetByCodePoints(0, MEMBER_NAME_MAX_LENGTH));
    }


    /**
     * 소셜 서비스의 최신 정보(이름, 이메일)와 기존 DB 정보를 비교하여 변경된 경우에만 업데이트를 수행
     */
    private void syncSocialIdentityIfChanged(Member existMember, String socialName, String socialEmail) {
        if (socialEmail != null && !socialEmail.equals(existMember.getEmail()) && memberDao.existsByEmail(socialEmail)) {
            // 바뀐 이메일을 다른 회원이 쓰고 있으면 로그인을 막지 않고 기존 이메일을 유지한다
            log.warn("이미 사용 중인 이메일이라 동기화하지 않음: memberId={}", existMember.getMemberId());
            socialEmail = existMember.getEmail();
        }
        boolean memberNameChanged = !Objects.equals(existMember.getMemberName(), socialName);
        boolean emailChanged = !Objects.equals(existMember.getEmail(), socialEmail);

        if (memberNameChanged || emailChanged) {
            existMember.setMemberName(socialName);
            existMember.setEmail(socialEmail);
            // 변경된 정보 DB 반영
            memberDao.updateSocialIdentity(existMember.getMemberId(), existMember);
        }
    }
}
