package com.web.SearchWeb.admin.error;

import com.web.SearchWeb.config.exception.BusinessException;
import com.web.SearchWeb.config.exception.ErrorCode;

/**
 * AdminException
 * - 관리자 조회 API 비즈니스 예외 (AdminErrorCode 의 상태·코드로 응답)
 */
public class AdminException extends BusinessException {

    private AdminException(ErrorCode errorCode) {
        super(errorCode);
    }

    public static AdminException of(ErrorCode errorCode) {
        return new AdminException(errorCode);
    }
}
