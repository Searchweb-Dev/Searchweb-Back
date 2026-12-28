package com.web.SearchWeb.config.jwt;

import org.springframework.web.util.UriComponentsBuilder;

/**
 * 로그인 화면으로 보내는 실패 이유. 화면(frontend/src/lib/auth/loginError.ts)이 이 코드에 맞는 문구를 고르므로 함께 바꿔야 한다.
 */
enum LoginFailureReason {
    LOGIN_FAILED("login_failed"),
    REQUEST_EXPIRED("request_expired"),
    EMAIL_IN_USE("email_in_use"),
    SERVER_ERROR("server_error");

    private final String code;

    LoginFailureReason(String code) {
        this.code = code;
    }

    /** 프론트엔드 콜백 주소와 같은 사이트의 로그인 화면 주소. */
    String loginUrl(String oauth2RedirectUri) {
        return UriComponentsBuilder.fromUriString(oauth2RedirectUri)
                .replacePath("/login")
                .replaceQuery(null)
                .queryParam("error", code)
                .build()
                .toUriString();
    }
}
