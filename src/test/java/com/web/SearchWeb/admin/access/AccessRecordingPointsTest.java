package com.web.SearchWeb.admin.access;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.web.SearchWeb.auth.controller.ExtensionAuthController;
import com.web.SearchWeb.auth.controller.dto.AuthRequests;
import com.web.SearchWeb.auth.controller.dto.AuthResponses;
import com.web.SearchWeb.auth.error.AuthErrorCode;
import com.web.SearchWeb.auth.error.AuthException;
import com.web.SearchWeb.auth.service.AuthService;
import com.web.SearchWeb.auth.service.ExtensionAuthCodeService;
import com.web.SearchWeb.config.jwt.JwtProperties;
import com.web.SearchWeb.config.jwt.OAuth2SuccessHandler;
import com.web.SearchWeb.config.security.ExtensionClients;
import com.web.SearchWeb.config.security.HttpCookieOAuth2AuthorizationRequestRepository;
import com.web.SearchWeb.member.dto.CustomOAuth2Member;
import com.web.SearchWeb.member.dto.Response.OAuth2Response;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.test.util.ReflectionTestUtils;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/**
 * AC-08a 접속 기록 지점(구현 리뷰 보강): 웹 로그인 성공·확장 프로그램 교환·확장 갱신 성공에서 기록기 1회,
 * 실패 경로(허용되지 않은 리다이렉트·교환 코드 무효·갱신 토큰 무효)에서는 0회.
 * 기록기는 대역(mock)으로 두고 호출만 확인한다(실제 DB 기록·동시 요청 1행은 AdminPgIntegrationTest 담당).
 */
class AccessRecordingPointsTest {

    private static final String WEB = "http://localhost:4000/auth/callback";
    private static final String EXT = "https://abcdefghijklmnop.chromiumapp.org/";

    private static final String STORE_ID = "mhbdhnlhgcnibghjipemhoccomepodce";

    private AuthService authService;
    private ExtensionAuthCodeService codeService;
    private AccessRecorder recorder;
    private OAuth2SuccessHandler handler;
    private ExtensionAuthController extension;

    @BeforeEach
    void setUp() {
        authService = mock(AuthService.class);
        codeService = mock(ExtensionAuthCodeService.class);
        recorder = mock(AccessRecorder.class);
        JwtProperties props = new JwtProperties("x".repeat(44), 60_000, 600_000, "/api/auth");
        HttpCookieOAuth2AuthorizationRequestRepository requests = mock(HttpCookieOAuth2AuthorizationRequestRepository.class);
        when(requests.loadRedirectUri(any())).thenCallRealMethod();
        handler = new OAuth2SuccessHandler(authService, codeService, props, requests, recorder, new ObjectMapper(),
                new ExtensionClients(STORE_ID, EXT, ""));
        ReflectionTestUtils.setField(handler, "oauth2RedirectUri", WEB);
        ReflectionTestUtils.setField(handler, "cookieSecure", false);
        extension = new ExtensionAuthController(authService, codeService, recorder);
    }

    private TestingAuthenticationToken auth(long memberId) {
        OAuth2Response res = mock(OAuth2Response.class);
        when(res.getProvider()).thenReturn("google");
        return new TestingAuthenticationToken(new CustomOAuth2Member(res, "ROLE_USER", memberId), null);
    }

    private MockHttpServletRequest requestWithRedirect(String redirect) {
        MockHttpServletRequest req = new MockHttpServletRequest();
        if (redirect != null) {
            req.setCookies(new Cookie(HttpCookieOAuth2AuthorizationRequestRepository.REDIRECT_URI_PARAM_COOKIE_NAME, redirect));
        }
        return req;
    }

    @Test
    void webLoginSuccessRecordsOnce() throws Exception {
        when(authService.issueRefreshToken(7L)).thenReturn("refresh-token-value-0123456789");
        MockHttpServletResponse res = new MockHttpServletResponse();
        handler.onAuthenticationSuccess(requestWithRedirect(null), res, auth(7L));
        verify(recorder).record(7L);
        verify(recorder, never()).recordAccessToken(anyString());
        assertThat(res.getRedirectedUrl()).startsWith(WEB);
        assertThat(res.getHeader("Set-Cookie")).contains("refreshToken=");
    }

    @Test
    void webLoginWithDisallowedRedirectDoesNotRecord() throws Exception {
        MockHttpServletResponse res = new MockHttpServletResponse();
        handler.onAuthenticationSuccess(requestWithRedirect("https://evil.example.com/cb"), res, auth(7L));
        verifyNoInteractions(recorder);
        verify(authService, never()).issueRefreshToken(anyLong());
        assertThat(res.getRedirectedUrl()).contains("error=invalid_redirect_uri");
    }

    @Test
    void extensionRedirectIssuesCodeOnlyAndRecordsAtExchange() throws Exception {
        when(codeService.issueCode(7L)).thenReturn("code-1");
        MockHttpServletResponse res = new MockHttpServletResponse();
        handler.onAuthenticationSuccess(requestWithRedirect(EXT), res, auth(7L));
        // 코드 발급 단계는 아직 로그인 완료가 아니다 → 교환 성공 때 기록
        verifyNoInteractions(recorder);
        assertThat(res.getRedirectedUrl()).contains("code=code-1");
    }

    @Test
    void storeExtensionIsAllowedWithoutEnvironmentSetting() throws Exception {
        when(codeService.issueCode(7L)).thenReturn("code-1");
        MockHttpServletResponse res = new MockHttpServletResponse();
        handler.onAuthenticationSuccess(requestWithRedirect("https://" + STORE_ID + ".chromiumapp.org/callback"), res, auth(7L));
        assertThat(res.getRedirectedUrl()).startsWith("https://" + STORE_ID + ".chromiumapp.org/callback?").contains("code=code-1");
    }

    @Test
    void unknownExtensionGoesToLoginWithReason() throws Exception {
        MockHttpServletResponse res = new MockHttpServletResponse();
        handler.onAuthenticationSuccess(requestWithRedirect("https://unknownextension.chromiumapp.org/callback"), res, auth(7L));
        assertThat(res.getRedirectedUrl()).isEqualTo("http://localhost:4000/login?error=extension_not_allowed");

        MockHttpServletRequest english = requestWithRedirect("https://unknownextension.chromiumapp.org/callback");
        english.addHeader("Accept-Language", "en-US,en;q=0.9,ko;q=0.8");
        MockHttpServletResponse englishRes = new MockHttpServletResponse();
        handler.onAuthenticationSuccess(english, englishRes, auth(7L));
        assertThat(englishRes.getRedirectedUrl()).isEqualTo("http://localhost:4000/en/login?error=extension_not_allowed");
        verifyNoInteractions(authService, codeService, recorder);
    }

    @Test
    void serverErrorDuringExtensionLoginReturnsToExtension() throws Exception {
        when(codeService.issueCode(7L)).thenThrow(new IllegalStateException("down"));
        MockHttpServletResponse res = new MockHttpServletResponse();
        handler.onAuthenticationSuccess(requestWithRedirect(EXT), res, auth(7L));
        assertThat(res.getRedirectedUrl()).isEqualTo(EXT + "?error=server_error");
    }

    @Test
    void blockedMemberGets403WithoutTokenOrRecord() throws Exception {
        doThrow(AuthException.of(AuthErrorCode.AUTH_MEMBER_BLOCKED)).when(authService).validateNotBlocked(7L);
        for (String redirect : new String[]{null, EXT}) {
            MockHttpServletResponse res = new MockHttpServletResponse();
            handler.onAuthenticationSuccess(requestWithRedirect(redirect), res, auth(7L));
            assertThat(res.getStatus()).isEqualTo(403);
            assertThat(res.getContentAsString()).contains("A008");
            assertThat(res.getRedirectedUrl()).isNull();
            assertThat(res.getHeader("Set-Cookie")).isNull();
        }
        verify(authService, never()).issueRefreshToken(anyLong());
        verifyNoInteractions(codeService, recorder);
    }

    @Test
    void memberBlockedWhileIssuingTokenAlsoGets403() throws Exception {
        when(authService.issueRefreshToken(7L)).thenThrow(AuthException.of(AuthErrorCode.AUTH_MEMBER_BLOCKED));
        MockHttpServletResponse res = new MockHttpServletResponse();
        handler.onAuthenticationSuccess(requestWithRedirect(null), res, auth(7L));
        assertThat(res.getStatus()).isEqualTo(403);
        assertThat(res.getContentAsString()).contains("A008");
        assertThat(res.getHeader("Set-Cookie")).isNull();
        verifyNoInteractions(recorder);
    }

    @Test
    void serverErrorWhileIssuingTokenGoesToLoginWithReason() throws Exception {
        when(authService.issueRefreshToken(7L)).thenThrow(new IllegalStateException("db down"));
        MockHttpServletResponse res = new MockHttpServletResponse();
        handler.onAuthenticationSuccess(requestWithRedirect(null), res, auth(7L));
        assertThat(res.getRedirectedUrl()).isEqualTo("http://localhost:4000/login?error=server_error");
        verifyNoInteractions(recorder);
    }

    @Test
    void extensionExchangeSuccessRecordsOnce() {
        when(codeService.consumeCode("code-1")).thenReturn(7L);
        when(authService.issueTokenPairWithoutRevoking(7L))
                .thenReturn(AuthResponses.TokenPair.builder().accessToken("a").refreshToken("r").build());
        AuthRequests.ExtensionCodeExchange body = new AuthRequests.ExtensionCodeExchange();
        ReflectionTestUtils.setField(body, "code", "code-1");
        assertThat(extension.exchange(body).getStatusCode().is2xxSuccessful()).isTrue();
        verify(recorder).record(7L);
    }

    @Test
    void extensionExchangeWithInvalidCodeDoesNotRecord() {
        when(codeService.consumeCode(any())).thenThrow(AuthException.of(AuthErrorCode.AUTH_INVALID_REDIRECT_URI));
        AuthRequests.ExtensionCodeExchange body = new AuthRequests.ExtensionCodeExchange();
        ReflectionTestUtils.setField(body, "code", "bad");
        assertThatThrownBy(() -> extension.exchange(body)).isInstanceOf(AuthException.class);
        verifyNoInteractions(recorder);
    }

    @Test
    void extensionRefreshSuccessRecordsAccessTokenOnce() {
        when(authService.refresh("r1"))
                .thenReturn(AuthResponses.TokenPair.builder().accessToken("access-2").refreshToken("r2").build());
        AuthRequests.ExtensionRefresh body = new AuthRequests.ExtensionRefresh();
        ReflectionTestUtils.setField(body, "refreshToken", "r1");
        assertThat(extension.refresh(body).getStatusCode().is2xxSuccessful()).isTrue();
        verify(recorder).recordAccessToken("access-2");
        verify(recorder, never()).record(anyLong());
    }

    @Test
    void extensionRefreshFailureDoesNotRecord() {
        when(authService.refresh(any())).thenThrow(AuthException.of(AuthErrorCode.AUTH_INVALID_REDIRECT_URI));
        AuthRequests.ExtensionRefresh body = new AuthRequests.ExtensionRefresh();
        ReflectionTestUtils.setField(body, "refreshToken", "bad");
        assertThatThrownBy(() -> extension.refresh(body)).isInstanceOf(AuthException.class);
        verifyNoInteractions(recorder);
    }
}
