package com.web.SearchWeb.config.jwt;

import com.web.SearchWeb.config.security.ExtensionClients;
import com.web.SearchWeb.config.security.HttpCookieOAuth2AuthorizationRequestRepository;
import com.web.SearchWeb.member.service.CustomOAuth2MemberService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.authentication.InternalAuthenticationServiceException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.core.OAuth2ErrorCodes;
import org.springframework.security.web.authentication.SimpleUrlAuthenticationFailureHandler;
import org.springframework.stereotype.Component;

import java.io.IOException;

/**
 * OAuth2 인증 실패 처리를 담당하는 핸들러 클래스.
 * 예외 발생 시 사용자를 프론트엔드 로그인 페이지로 리다이렉트하고 실패 이유 코드를 전달함.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class OAuth2FailureHandler extends SimpleUrlAuthenticationFailureHandler {

    // 인증 요청 시 생성된 쿠키(State 등) 관리 및 삭제를 위한 저장소
    private final HttpCookieOAuth2AuthorizationRequestRepository authorizationRequestRepository;

    private final ExtensionClients extensionClients;

    // 프론트엔드 리다이렉트 기본 URI (application.yml 설정 값)
    @Value("${app.oauth2.redirect-uri}")
    private String oauth2RedirectUri;

    /**
     * OAuth2 인증 실패 시 호출되는 메서드.
     * 
     * @param request       HTTP 요청
     * @param response      HTTP 응답
     * @param exception     발생한 인증 예외
     * @throws IOException  입출력 예외
     */
    @Override
    public void onAuthenticationFailure(HttpServletRequest request, HttpServletResponse response, AuthenticationException exception) throws IOException {
        LoginFailureReason reason = reasonOf(exception);
        if (reason == LoginFailureReason.SERVER_ERROR) {
            log.error("OAuth2 로그인 처리 중 서버 오류", exception);
        } else if (reason != LoginFailureReason.REQUEST_EXPIRED) {
            // 내부 정보는 화면에 보내지 않고 서버 로그에만 남긴다
            log.warn("OAuth2 인증 실패: {}", exception.getLocalizedMessage());
        }

        // 실패 후 이동할 주소: 확장 로그인이면 확장으로, 아니면 프론트엔드 /login 페이지로 정해진 오류 코드만 전달
        String savedUri = authorizationRequestRepository.loadRedirectUri(request);
        String targetUrl;
        if (extensionClients.isAllowedRedirectUri(savedUri)) {
            targetUrl = (isCancelled(exception) ? LoginFailureReason.CANCELLED : reason).appendTo(savedUri);
        } else if (extensionClients.isExtensionRedirectUri(savedUri)) {
            targetUrl = LoginFailureReason.extensionNotAllowedUrl(oauth2RedirectUri, request);
        } else {
            targetUrl = reason.loginUrl(oauth2RedirectUri);
        }

        // 인증 과정에서 사용된 임시 쿠키(State, Redirect URI 등) 삭제
        authorizationRequestRepository.removeAuthorizationRequestCookies(request, response);

        // 설정된 타겟 URL로 리다이렉트 수행
        getRedirectStrategy().sendRedirect(request, response, targetUrl);
    }

    private boolean isCancelled(AuthenticationException exception) {
        return exception instanceof OAuth2AuthenticationException oauth2Exception
                && OAuth2ErrorCodes.ACCESS_DENIED.equals(oauth2Exception.getError().getErrorCode());
    }

    private LoginFailureReason reasonOf(AuthenticationException exception) {
        if (exception instanceof InternalAuthenticationServiceException) {
            return LoginFailureReason.SERVER_ERROR;
        }
        if (exception instanceof OAuth2AuthenticationException oauth2Exception) {
            return switch (oauth2Exception.getError().getErrorCode()) {
                case "authorization_request_not_found" -> LoginFailureReason.REQUEST_EXPIRED;
                case CustomOAuth2MemberService.EMAIL_IN_USE -> LoginFailureReason.EMAIL_IN_USE;
                default -> LoginFailureReason.LOGIN_FAILED;
            };
        }
        return LoginFailureReason.LOGIN_FAILED;
    }
}
