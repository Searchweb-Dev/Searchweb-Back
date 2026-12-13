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
        // 권한 검사를 통과한 인증 API 요청을 접속으로 기록 (관리자 이용자 현황).
        // 로그아웃은 기록하지 않는다. 토큰 갱신·확장 프로그램 코드 교환은 실패해도 Bearer 만으로 여기 도달할 수 있으므로
        // 인터셉터에서 빼고, 성공했을 때 각 컨트롤러가 기록한다(갱신 실패는 기록하지 않음).
        registry.addInterceptor(accessRecordInterceptor)
                .addPathPatterns("/api/**")
                .excludePathPatterns("/api/auth/logout", "/api/auth/extension/logout",
                        "/api/auth/refresh", "/api/auth/extension/refresh", "/api/auth/extension/exchange");
    }
}
