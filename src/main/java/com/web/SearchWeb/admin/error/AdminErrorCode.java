package com.web.SearchWeb.admin.error;

import com.web.SearchWeb.config.exception.ErrorCode;
import lombok.Getter;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;

/**
 * AdminErrorCode
 * - 관리자 조회 API 요청 오류 코드 (기술 설계 5.6절). 응답 메시지에 입력값을 넣지 않는다.
 */
@Getter
@RequiredArgsConstructor
public enum AdminErrorCode implements ErrorCode {
    INVALID_ADMIN_PERIOD(HttpStatus.BAD_REQUEST, "ADM001", "유효하지 않은 조회 기간입니다."),
    INVALID_ADMIN_MEMBER_QUERY(HttpStatus.BAD_REQUEST, "ADM002", "유효하지 않은 회원 목록 조회 요청입니다.");

    private final HttpStatus status;
    private final String code;
    private final String message;
}
