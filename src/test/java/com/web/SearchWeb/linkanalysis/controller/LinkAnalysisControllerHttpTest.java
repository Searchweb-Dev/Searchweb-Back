package com.web.SearchWeb.linkanalysis.controller;

import com.web.SearchWeb.config.jwt.JwtMemberPrincipal;
import com.web.SearchWeb.config.security.CurrentMemberIdArgumentResolver;
import com.web.SearchWeb.config.security.GlobalExceptionHandler;
import com.web.SearchWeb.linkanalysis.domain.LinkAnalysisLanguage;
import com.web.SearchWeb.linkanalysis.domain.LinkAnalysisResult;
import com.web.SearchWeb.linkanalysis.service.LinkAnalysisService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 링크 분석 요청 본문의 language 필드 역직렬화 (MockMvc 단독 설정, 보안 필터·DB 미포함)
 */
class LinkAnalysisControllerHttpTest {

    private static final String URL = "https://example.com/page";

    private LinkAnalysisService service;
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        service = mock(LinkAnalysisService.class);
        when(service.analyze(anyLong(), anyString(), any())).thenReturn(LinkAnalysisResult.builder()
                .title("Example - page")
                .description("desc")
                .suggestedTags(List.of(LinkAnalysisResult.SuggestedTag.builder().tagName("docs").isExisting(false).build()))
                .build());
        mvc = MockMvcBuilders.standaloneSetup(new LinkAnalysisController(service))
                .setControllerAdvice(new GlobalExceptionHandler())
                .setCustomArgumentResolvers(new CurrentMemberIdArgumentResolver())
                .build();
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                new JwtMemberPrincipal(1L, "ROLE_USER"), null, List.of(new SimpleGrantedAuthority("ROLE_USER"))));
    }

    @AfterEach
    void clear() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void englishLanguageIsPassedToService() throws Exception {
        perform("{\"url\":\"" + URL + "\",\"language\":\"en\"}");
        verify(service).analyze(eq(1L), eq(URL), eq(LinkAnalysisLanguage.EN));
    }

    @Test
    void englishWithSpacesAndCaseIsPassedAsEnglish() throws Exception {
        perform("{\"url\":\"" + URL + "\",\"language\":\" EN \"}");
        verify(service).analyze(eq(1L), eq(URL), eq(LinkAnalysisLanguage.EN));
    }

    @Test
    void missingLanguageFallsBackToKorean() throws Exception {
        perform("{\"url\":\"" + URL + "\"}");
        verify(service).analyze(eq(1L), eq(URL), eq(LinkAnalysisLanguage.KO));
    }

    @Test
    void unknownOrNullLanguageFallsBackToKoreanWithoutValidationError() throws Exception {
        perform("{\"url\":\"" + URL + "\",\"language\":\"fr\"}");
        perform("{\"url\":\"" + URL + "\",\"language\":null}");
        verify(service, org.mockito.Mockito.times(2)).analyze(eq(1L), eq(URL), eq(LinkAnalysisLanguage.KO));
    }

    private void perform(String body) throws Exception {
        mvc.perform(post("/api/link-analysis/analyze").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.title").value("Example - page"))
                .andExpect(jsonPath("$.data.suggestedTags[0].tagName").value("docs"));
    }
}
