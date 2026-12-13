package com.web.SearchWeb.admin.controller;

import com.web.SearchWeb.admin.error.AdminErrorCode;
import com.web.SearchWeb.auth.error.AuthErrorCode;
import com.web.SearchWeb.config.common.ApiResponse;
import com.web.SearchWeb.config.exception.BusinessException;
import com.web.SearchWeb.config.exception.CommonErrorCode;
import com.web.SearchWeb.config.exception.ErrorCode;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

/**
 * AdminExceptionHandler
 * - 관리자 컨트롤러 전용 예외 처리 (기술 설계 3.2·5.6절). 전역 처리기는 바꾸지 않는다.
 * - 메서드 보안 거부(AccessDeniedException)가 전역 Exception 처리(500)에 잡히지 않게 403 A005 로 고정(TD-02).
 * - 요청 형식 오류는 400 ADM002. 응답·로그에 입력값(검색어 등)을 넣지 않는다(5.5절).
 */
@Slf4j
@Order(Ordered.HIGHEST_PRECEDENCE)
@RestControllerAdvice(assignableTypes = AdminController.class)
public class AdminExceptionHandler {

    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<ApiResponse<Void>> handleAccessDenied(AccessDeniedException e) {
        return fail(AuthErrorCode.AUTH_ACCESS_DENIED);
    }

    @ExceptionHandler(BusinessException.class)
    public ResponseEntity<ApiResponse<Void>> handleBusiness(BusinessException e) {
        return fail(e.getErrorCode());
    }

    @ExceptionHandler({HttpMessageNotReadableException.class, HttpMediaTypeNotSupportedException.class,
            MethodArgumentTypeMismatchException.class, MissingServletRequestParameterException.class})
    public ResponseEntity<ApiResponse<Void>> handleBadRequest(Exception e) {
        return fail(AdminErrorCode.INVALID_ADMIN_MEMBER_QUERY);
    }

    /** 그 외 서버 오류: 500 C006. 예외 메시지(SQL 값이 섞일 수 있음)는 남기지 않고 클래스 이름만 남긴다. */
    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiResponse<Void>> handleOther(Exception e) {
        log.error("[Admin] request failed exception={}", e.getClass().getName());
        return fail(CommonErrorCode.INTERNAL_SERVER_ERROR);
    }

    private static ResponseEntity<ApiResponse<Void>> fail(ErrorCode code) {
        return ResponseEntity.status(code.getStatus()).cacheControl(CacheControl.noStore())
                .body(ApiResponse.fail(code));
    }
}
