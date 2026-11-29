package com.web.SearchWeb.dashboard.controller;

import com.web.SearchWeb.config.common.ApiResponse;
import com.web.SearchWeb.config.security.CurrentMemberId;
import com.web.SearchWeb.dashboard.controller.dto.CalendarResponses;
import com.web.SearchWeb.dashboard.error.DashboardErrorCode;
import com.web.SearchWeb.dashboard.service.CalendarService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

/**
 * DashboardCalendarController
 * - 저장 링크 달력 API (설계 2부 2절). 모두 인증 GET, 회원 ID 는 인증 주체에서만 받는다.
 */
@RestController
@RequestMapping("/api/dashboard/calendar")
public class DashboardCalendarController {

    private final CalendarService calendarService;

    public DashboardCalendarController(CalendarService calendarService) {
        this.calendarService = calendarService;
    }

    /**
     *  달력 조회 범위(오늘·이동 가능 기간) 조회
     */
    @GetMapping("/range")
    public ResponseEntity<ApiResponse<CalendarResponses.RangeResponse>> range(@CurrentMemberId Long memberId) {
        return ResponseEntity.ok(ApiResponse.success(calendarService.range()));
    }

    /**
     *  기간별 날짜 요약 조회 (날짜별 저장 수·대표 사이트, 최대 31일)
     */
    @GetMapping("/summary")
    public ResponseEntity<ApiResponse<CalendarResponses.SummaryResponse>> summary(
            @CurrentMemberId Long memberId,
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to,
            @RequestParam(required = false) String query) {
        return ResponseEntity.ok(ApiResponse.success(calendarService.summary(memberId, from, to, query)));
    }

    /**
     *  선택 날짜의 저장 링크 목록 조회 (100건 단위 커서 페이지)
     */
    @GetMapping("/days/{date}/links")
    public ResponseEntity<ApiResponse<CalendarResponses.DayLinksResponse>> dayLinks(
            @CurrentMemberId Long memberId,
            @PathVariable String date,
            @RequestParam(required = false) String query,
            @RequestParam(required = false) Long folderId,
            @RequestParam(required = false) String cursor) {
        return ResponseEntity.ok(ApiResponse.success(
                calendarService.dayLinks(memberId, date, query, folderId, cursor)));
    }

    /**
     *  선택 날짜의 폴더별 저장 수 조회 (폴더 칩)
     */
    @GetMapping("/days/{date}/folders")
    public ResponseEntity<ApiResponse<CalendarResponses.DayFoldersResponse>> dayFolders(
            @CurrentMemberId Long memberId,
            @PathVariable String date,
            @RequestParam(required = false) String query) {
        return ResponseEntity.ok(ApiResponse.success(calendarService.dayFolders(memberId, date, query)));
    }

    /**
     *  요청 파라미터 바인딩 오류 처리
     * - folderId 숫자 아님 등 바인딩 오류 → 400 D003 (전역 처리기는 변경하지 않음).
     */
    @ExceptionHandler({MethodArgumentTypeMismatchException.class, MissingServletRequestParameterException.class})
    public ResponseEntity<ApiResponse<Void>> handleBinding(Exception e) {
        DashboardErrorCode code = DashboardErrorCode.INVALID_CALENDAR_REQUEST;
        return ResponseEntity.status(code.getStatus()).body(ApiResponse.fail(code));
    }
}
