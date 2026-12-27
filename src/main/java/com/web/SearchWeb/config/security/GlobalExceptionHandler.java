package com.web.SearchWeb.config.security;

import com.web.SearchWeb.config.common.ApiResponse;
import com.web.SearchWeb.config.exception.BusinessException;
import com.web.SearchWeb.config.exception.CommonErrorCode;
import com.web.SearchWeb.config.exception.ErrorCode;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.TypeMismatchException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.BindException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.ServletRequestBindingException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.servlet.NoHandlerFoundException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

@RestControllerAdvice
@Slf4j
public class GlobalExceptionHandler {

    // FolderException, MemberException 등 모든 비즈니스 예외가 이 메서드 하나로 들어옵니다.
    @ExceptionHandler(BusinessException.class)
    protected ResponseEntity<ApiResponse<Void>> handleBusinessException(BusinessException e) {
        ErrorCode errorCode = e.getErrorCode();

        // 로그에는 어떤 도메인에서 예외가 났는지 클래스명과 메시지를 찍어줍니다.
        log.warn("BusinessException [{}]: {}", e.getClass().getSimpleName(), errorCode.getMessage());

        return ResponseEntity
            .status(errorCode.getStatus())
            .body(ApiResponse.fail(errorCode));
    }

    // 잘못된 입력(400): 검증 실패, 읽을 수 없는 본문, 타입이 다른 값, 빠진 필수 값
    @ExceptionHandler({BindException.class, HttpMessageNotReadableException.class, TypeMismatchException.class,
            ServletRequestBindingException.class, HttpMediaTypeNotSupportedException.class})
    protected ResponseEntity<ApiResponse<Void>> handleInvalidInput(Exception e) {
        // 예외 메시지에는 사용자가 입력한 값이 섞일 수 있어 클래스 이름만 남긴다.
        log.warn("Invalid request: {}", e.getClass().getSimpleName());
        return fail(CommonErrorCode.INVALID_INPUT);
    }

    // 없는 주소(404)
    @ExceptionHandler({NoResourceFoundException.class, NoHandlerFoundException.class})
    protected ResponseEntity<ApiResponse<Void>> handleNotFound(Exception e) {
        return fail(CommonErrorCode.API_NOT_FOUND);
    }

    // 허용되지 않은 메서드(405)
    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    protected ResponseEntity<ApiResponse<Void>> handleMethodNotAllowed(HttpRequestMethodNotSupportedException e) {
        return ResponseEntity
            .status(HttpStatus.METHOD_NOT_ALLOWED)
            .headers(e.getHeaders()) // Allow 헤더
            .body(ApiResponse.fail(CommonErrorCode.METHOD_NOT_ALLOWED));
    }

    private static ResponseEntity<ApiResponse<Void>> fail(ErrorCode errorCode) {
        return ResponseEntity.status(errorCode.getStatus()).body(ApiResponse.fail(errorCode));
    }

    // 그 외 예상치 못한 서버 에러(500) 처리
    @ExceptionHandler(Exception.class)
    protected ResponseEntity<ApiResponse<Void>> handleException(Exception e) {
        log.error("Internal Server Error", e);
        return ResponseEntity
            .status(HttpStatus.INTERNAL_SERVER_ERROR)
            .body(ApiResponse.fail(CommonErrorCode.INTERNAL_SERVER_ERROR));
    }
}
