package com.web.SearchWeb.dashboard.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.YearMonth;
import java.time.format.DateTimeParseException;

/**
 * 대시보드 달력 설정.
 * app.dashboard.calendar.service-start-month=2026-06 (YearMonth, 이동 가능한 첫 달)
 * 시작 연월은 이 설정 한 곳에서만 관리한다(프런트는 /range 응답을 사용).
 */
@ConfigurationProperties(prefix = "app.dashboard.calendar")
public class CalendarProperties {

    private final YearMonth serviceStartMonth;

    /** 설정값 검증: 비어 있거나 yyyy-MM 형식이 아니면 기동을 멈춘다. */
    public CalendarProperties(String serviceStartMonth) {
        if (serviceStartMonth == null || serviceStartMonth.isBlank()) {
            throw new IllegalStateException("app.dashboard.calendar.service-start-month 설정이 필요합니다.");
        }
        try {
            this.serviceStartMonth = YearMonth.parse(serviceStartMonth.trim());
        } catch (DateTimeParseException e) {
            throw new IllegalStateException("app.dashboard.calendar.service-start-month 형식은 yyyy-MM 이어야 합니다.", e);
        }
    }

    public YearMonth getServiceStartMonth() {
        return serviceStartMonth;
    }
}
