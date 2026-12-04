package com.web.SearchWeb.dashboard.error;

import com.web.SearchWeb.config.exception.BusinessException;
import com.web.SearchWeb.config.exception.ErrorCode;

/**
 * DashboardException
 * - 대시보드 달력 비즈니스 예외 (DashboardErrorCode 의 상태·코드로 응답)
 */
public class DashboardException extends BusinessException {

    private DashboardException(ErrorCode errorCode) {
        super(errorCode);
    }

    public static DashboardException of(ErrorCode errorCode) {
        return new DashboardException(errorCode);
    }
}
