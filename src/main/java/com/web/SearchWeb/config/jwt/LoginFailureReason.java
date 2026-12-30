package com.web.SearchWeb.config.jwt;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpHeaders;
import org.springframework.web.util.UriComponentsBuilder;

import java.util.Locale;

/**
 * 로그인 화면으로 보내는 실패 이유. 웹(frontend/src/lib/auth/loginError.ts)과 확장(chrome-extension/src/shared/auth.js)이 이 코드에 맞는 문구를 고르므로 함께 바꿔야 한다.
 */
enum LoginFailureReason {
    LOGIN_FAILED("login_failed"),
    REQUEST_EXPIRED("request_expired"),
    EMAIL_IN_USE("email_in_use"),
    SERVER_ERROR("server_error"),
    EXTENSION_NOT_ALLOWED("extension_not_allowed"),
    /** 제공자 화면에서 취소함. 확장에만 보내고, 웹은 LOGIN_FAILED로 안내한다. */
    CANCELLED("cancelled");

    private final String code;

    LoginFailureReason(String code) {
        this.code = code;
    }

    /** 프론트엔드 콜백 주소와 같은 사이트의 로그인 화면 주소. */
    String loginUrl(String oauth2RedirectUri) {
        return loginUrl(oauth2RedirectUri, "/login");
    }

    /**
     * 허용하지 않은 확장의 안내 주소. 확장 사용자는 사이트에서 언어를 고른 적이 없을 수 있어 브라우저 첫 언어가 영어면 영어 화면으로 보낸다.
     * 사이트에서 고른 언어가 있으면 화면(bootScript.ts)이 그 언어 주소로 바꾼다.
     */
    static String extensionNotAllowedUrl(String oauth2RedirectUri, HttpServletRequest request) {
        String languages = request.getHeader(HttpHeaders.ACCEPT_LANGUAGE);
        boolean english = languages != null && languages.trim().toLowerCase(Locale.ROOT).startsWith("en");
        return EXTENSION_NOT_ALLOWED.loginUrl(oauth2RedirectUri, english ? "/en/login" : "/login");
    }

    private String loginUrl(String oauth2RedirectUri, String path) {
        return UriComponentsBuilder.fromUriString(oauth2RedirectUri)
                .replacePath(path)
                .replaceQuery(null)
                .queryParam("error", code)
                .build()
                .toUriString();
    }

    /** 확장이 시작한 로그인은 확장 주소로 이유를 돌려줘야 로그인 창이 닫히고 확장이 결과를 받는다. */
    String appendTo(String extensionRedirectUri) {
        return UriComponentsBuilder.fromUriString(extensionRedirectUri)
                .replaceQueryParam("error", code)
                .build()
                .toUriString();
    }
}
