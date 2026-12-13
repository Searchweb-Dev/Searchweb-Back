package com.web.SearchWeb.admin.controller;

import com.web.SearchWeb.admin.controller.dto.AdminMemberSearchRequest;
import com.web.SearchWeb.admin.controller.dto.AdminResponses;
import com.web.SearchWeb.admin.service.AdminDashboardService;
import com.web.SearchWeb.config.common.ApiResponse;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * AdminController
 * - 관리자 이용자 현황 조회 API 4개 (기술 설계 5절). 조회 전용 — 회원·권한 변경 경로 없음(AC-06b).
 * - URL 규칙(/api/admin/** hasRole ADMIN)과 메서드 보안을 이중으로 둔다(TD-01).
 * - 모든 응답 Cache-Control: no-store.
 */
@RestController
@RequestMapping("/api/admin")
@PreAuthorize("hasRole('ADMIN')")
public class AdminController {

    private final AdminDashboardService service;

    public AdminController(AdminDashboardService service) {
        this.service = service;
    }

    /** ① 현재 현황 */
    @GetMapping("/overview")
    public ResponseEntity<ApiResponse<AdminResponses.Overview>> overview() {
        return ok(service.overview());
    }

    /** ② 기간 지표·추이 (days = 7|30|90) */
    @GetMapping("/period")
    public ResponseEntity<ApiResponse<AdminResponses.Period>> period(
            @RequestParam(required = false) String days) {
        return ok(service.period(days));
    }

    /** ③ 활성화 (days = 7|30|90) */
    @GetMapping("/activation")
    public ResponseEntity<ApiResponse<AdminResponses.Activation>> activation(
            @RequestParam(required = false) String days) {
        return ok(service.activation(days));
    }

    /** ④ 회원 목록 — 검색어가 주소·접근 기록에 남지 않도록 본문으로 받는다(Q-09). */
    @PostMapping("/members/search")
    public ResponseEntity<ApiResponse<AdminResponses.MemberPage>> members(
            @RequestBody AdminMemberSearchRequest request) {
        return ok(service.members(request));
    }

    private static <T> ResponseEntity<ApiResponse<T>> ok(T body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(ApiResponse.success(body));
    }
}
