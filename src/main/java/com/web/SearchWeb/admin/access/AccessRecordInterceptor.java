package com.web.SearchWeb.admin.access;

import com.web.SearchWeb.config.jwt.JwtMemberPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;

/**
 * AccessRecordInterceptor
 * - 보안 필터(권한 검사)를 통과해 컨트롤러 메서드에 도달한 인증 API 요청을 접속으로 기록한다(기술 설계 4.2절, Q-01).
 * - 401·403 요청은 보안 필터에서 끝나 여기 도달하지 않는다. 인증 주체(JwtMemberPrincipal)가 없으면 기록하지 않는다.
 * - 로그아웃 경로는 등록 단계(WebMvcConfig)에서 제외한다. 기록 결과와 무관하게 요청은 항상 계속된다.
 */
@Component
public class AccessRecordInterceptor implements HandlerInterceptor {

    private final AccessRecorder recorder;

    public AccessRecordInterceptor(AccessRecorder recorder) {
        this.recorder = recorder;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        try {
            if (handler instanceof HandlerMethod) {
                Authentication auth = SecurityContextHolder.getContext().getAuthentication();
                if (auth != null && auth.isAuthenticated() && auth.getPrincipal() instanceof JwtMemberPrincipal p) {
                    recorder.record(p.memberId());
                }
            }
        } catch (RuntimeException ignored) {
            // 기록 실패가 요청 결과에 영향을 주지 않게 한다(AccessRecorder 가 이미 오류 로그를 남김).
        }
        return true;
    }
}
