package com.web.SearchWeb.dashboard.error;

import com.web.SearchWeb.config.exception.BusinessException;
import com.web.SearchWeb.config.exception.ErrorCode;

public class DashboardException extends BusinessException {

    private DashboardException(ErrorCode errorCode) {
        super(errorCode);
    }

    public static DashboardException of(ErrorCode errorCode) {
        return new DashboardException(errorCode);
    }
}
