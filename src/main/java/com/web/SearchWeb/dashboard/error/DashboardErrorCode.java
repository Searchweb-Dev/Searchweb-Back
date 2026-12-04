package com.web.SearchWeb.dashboard.error;

import com.web.SearchWeb.config.exception.ErrorCode;
import lombok.Getter;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;

/**
 * DashboardErrorCode
 * - 대시보드 달력 API 오류 코드 (D001 조회 범위, D002 목록 커서, D003 요청 형식)
 */
@Getter
@RequiredArgsConstructor
public enum DashboardErrorCode implements ErrorCode {
    INVALID_CALENDAR_RANGE(HttpStatus.BAD_REQUEST, "D001", "유효하지 않은 달력 조회 범위입니다."),
    INVALID_CALENDAR_CURSOR(HttpStatus.BAD_REQUEST, "D002", "유효하지 않은 목록 커서입니다."),
    INVALID_CALENDAR_REQUEST(HttpStatus.BAD_REQUEST, "D003", "유효하지 않은 달력 요청입니다.");

    private final HttpStatus status;
    private final String code;
    private final String message;
}
