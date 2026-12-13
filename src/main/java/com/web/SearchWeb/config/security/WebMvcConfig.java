package com.web.SearchWeb.config.security;

import com.web.SearchWeb.admin.access.AccessRecordInterceptor;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.util.List;


/**
 * Spring MVC 확장 설정.
 * - 컨트롤러 파라미터를 커스텀 방식으로 해석하는 resolver를 등록.
 */
@Configuration
public class WebMvcConfig implements WebMvcConfigurer {

    private final AccessRecordInterceptor accessRecordInterceptor;

    public WebMvcConfig(AccessRecordInterceptor accessRecordInterceptor) {
        this.accessRecordInterceptor = accessRecordInterceptor;
    }

    @Override
    public void addArgumentResolvers(List<HandlerMethodArgumentResolver> resolvers) {
        // @CurrentMemberId가 붙은 파라미터를 만나면 현재 로그인 사용자 ID를 주입.
        resolvers.add(new CurrentMemberIdArgumentResolver());
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        // 권한 검사를 통과한 인증 API 요청을 접속으로 기록 (관리자 이용자 현황, 로그아웃 제외).
        registry.addInterceptor(accessRecordInterceptor)
                .addPathPatterns("/api/**")
                .excludePathPatterns("/api/auth/logout", "/api/auth/extension/logout");
    }
}
