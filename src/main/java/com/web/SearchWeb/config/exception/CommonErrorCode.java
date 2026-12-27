package com.web.SearchWeb.config.exception;

import lombok.Getter;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;

@Getter
@RequiredArgsConstructor
public enum CommonErrorCode implements ErrorCode{
    UNAUTHORIZED(HttpStatus.UNAUTHORIZED, "C001", "로그인된 사용자만 접근 가능합니다."),
    INVALID_INPUT(HttpStatus.BAD_REQUEST, "C002", "입력한 내용이 올바르지 않습니다. 다시 확인해 주세요."),
    API_NOT_FOUND(HttpStatus.NOT_FOUND, "C003", "요청한 주소를 찾을 수 없습니다."),
    METHOD_NOT_ALLOWED(HttpStatus.METHOD_NOT_ALLOWED, "C004", "지원하지 않는 요청 방식입니다."),
    // 500 Internal Server Error: 서버 내부 오류
    INTERNAL_SERVER_ERROR(HttpStatus.INTERNAL_SERVER_ERROR, "C006", "서버에 오류가 발생했습니다.");

    private final HttpStatus status;
    private final String code;
    private final String message;

}
