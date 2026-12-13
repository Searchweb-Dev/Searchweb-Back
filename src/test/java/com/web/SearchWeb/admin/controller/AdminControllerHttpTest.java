package com.web.SearchWeb.admin.controller;

import com.web.SearchWeb.admin.dao.AdminDao;
import com.web.SearchWeb.admin.dao.AdminRows;
import com.web.SearchWeb.admin.service.AdminDashboardService;
import com.web.SearchWeb.config.security.GlobalExceptionHandler;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.MediaType;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;

import java.lang.reflect.Method;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 관리자 컨트롤러 바인딩·오류 코드·응답 형태 (MockMvc, 실제 서비스 + mock DAO).
 * 보안 필터·JDBC 미포함 → 실제 HTTP+격리 PG 증거가 아니다(AdminPgIntegrationTest 별도).
 */
@ExtendWith(MockitoExtension.class)
class AdminControllerHttpTest {

    static final Clock CLOCK = Clock.fixed(Instant.parse("2027-01-08T05:32:05Z"), ZoneOffset.UTC);

    @Mock AdminDao dao;
    MockMvc mvc;

    /** 앱(Spring Boot JacksonAutoConfiguration)과 같게 날짜를 ISO 문자열로 쓰는 변환기. standalone 기본값은 숫자 타임스탬프다. */
    static org.springframework.http.converter.json.MappingJackson2HttpMessageConverter bootLikeJson() {
        return new org.springframework.http.converter.json.MappingJackson2HttpMessageConverter(
                org.springframework.http.converter.json.Jackson2ObjectMapperBuilder.json()
                        .featuresToDisable(com.fasterxml.jackson.databind.SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)
                        .build());
    }

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.standaloneSetup(new AdminController(new AdminDashboardService(dao, CLOCK)))
                .setControllerAdvice(new AdminExceptionHandler(), new GlobalExceptionHandler())
                .setMessageConverters(bootLikeJson())
                .build();
    }

    @Test
    void onlyFourReadEndpointsAndClassLevelAdminCheck() {
        PreAuthorize pre = AdminController.class.getAnnotation(PreAuthorize.class);
        assertThat(pre).isNotNull();
        assertThat(pre.value()).isEqualTo("hasRole('ADMIN')");
        assertThat(AdminController.class.getAnnotation(RequestMapping.class).value()).containsExactly("/api/admin");
        Set<String> mappings = new TreeSet<>();
        for (Method m : AdminController.class.getDeclaredMethods()) {
            if (m.isAnnotationPresent(GetMapping.class)) {
                mappings.add("GET " + m.getAnnotation(GetMapping.class).value()[0]);
            }
            if (m.isAnnotationPresent(PostMapping.class)) {
                mappings.add("POST " + m.getAnnotation(PostMapping.class).value()[0]);
            }
            assertThat(m.isAnnotationPresent(PutMapping.class) || m.isAnnotationPresent(PatchMapping.class)
                    || m.isAnnotationPresent(DeleteMapping.class)).as(m.getName()).isFalse();
        }
        assertThat(mappings).containsExactly("GET /activation", "GET /overview", "GET /period",
                "POST /members/search");
    }

    @Test
    void methodSecurityDenialBecomes403NotServerError() throws Exception {
        AdminDashboardService denying = mock(AdminDashboardService.class);
        when(denying.overview()).thenThrow(new AccessDeniedException("denied"));
        MockMvc m = MockMvcBuilders.standaloneSetup(new AdminController(denying))
                .setControllerAdvice(new AdminExceptionHandler(), new GlobalExceptionHandler())
                .build();
        m.perform(get("/api/admin/overview"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.data").value(nullValue()))
                .andExpect(jsonPath("$.error.code").value("A005"));
    }

    @Test
    void invalidDaysIs400Adm001() throws Exception {
        for (String q : List.of("", "?days=14", "?days=abc", "?days=")) {
            mvc.perform(get("/api/admin/period" + q))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error.code").value("ADM001"));
            mvc.perform(get("/api/admin/activation" + q))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error.code").value("ADM001"));
        }
        verifyNoInteractions(dao);
    }

    @Test
    void invalidMemberBodiesAre400Adm002WithoutEchoingInput() throws Exception {
        String[] bodies = {
                "{\"scope\":\"NAME\",\"query\":\"secret-query\"}",
                "{\"sort\":\"PASSWORD\"}",
                "{\"page\":0}",
                "{\"page\":\"abc\"}",
                "{not json",
                "{\"query\":\"" + "q".repeat(256) + "\"}",
        };
        for (String body : bodies) {
            String res = mvc.perform(post("/api/admin/members/search").contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error.code").value("ADM002"))
                    .andReturn().getResponse().getContentAsString();
            assertThat(res).doesNotContain("secret-query").doesNotContain("PASSWORD");
        }
        mvc.perform(post("/api/admin/members/search"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("ADM002"));
        verifyNoInteractions(dao);
    }

    @Test
    void responsesAreNoStoreAndShapeMatchesContract() throws Exception {
        AdminRows.OverviewRow row = new AdminRows.OverviewRow();
        row.setTotalMembers(48);
        row.setKeptLinks(1535);
        when(dao.selectOverview(any(), any(), any())).thenReturn(row);
        mvc.perform(get("/api/admin/overview"))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.data.asOf").value("2027-01-08T14:32:05+09:00"))
                .andExpect(jsonPath("$.data.today").value("2027-01-08"))
                .andExpect(jsonPath("$.data.collectionStartedAt").value(nullValue()))
                .andExpect(jsonPath("$.data.totalMembers").value(48))
                .andExpect(jsonPath("$.data.keptLinks").value(1535))
                .andExpect(jsonPath("$.data.activeMembers.last7Days.from").value("2027-01-02"))
                .andExpect(jsonPath("$.data.activeMembers.last7Days.count").value(nullValue()));

        when(dao.countMembers(any())).thenReturn(1L);
        AdminRows.MemberRow m = new AdminRows.MemberRow();
        m.setMemberId(31);
        m.setEmail("very.long.address.for.layout.check+relink-admin@mail.example.org");
        m.setMemberName("홍길동");
        m.setNickName("nick_31");
        m.setCreatedAt(java.time.OffsetDateTime.parse("2026-11-02T01:00:00Z"));
        m.setStatus("active");
        m.setKeptLinks(1203);
        m.setFolderCount(11);
        m.setLastActivityDate(LocalDate.of(2027, 1, 7));
        m.setLastActivitySource("ACCESS");
        when(dao.selectMembers(any(), org.mockito.ArgumentMatchers.anyLong(), org.mockito.ArgumentMatchers.anyInt()))
                .thenReturn(List.of(m));
        String body = mvc.perform(post("/api/admin/members/search").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.data.page").value(1))
                .andExpect(jsonPath("$.data.pageSize").value(20))
                .andExpect(jsonPath("$.data.items[0].no").value(1))
                .andExpect(jsonPath("$.data.items[0].maskedName").value("홍*동"))
                .andExpect(jsonPath("$.data.items[0].joinedDate").value("2026-11-02"))
                .andExpect(jsonPath("$.data.items[0].lastActivity.source").value("ACCESS"))
                .andExpect(jsonPath("$.data.items[0].status").value("ACTIVE"))
                .andReturn().getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
        assertThat(body).doesNotContain("홍길동").doesNotContain("memberName");
        List<String> fields = Arrays.asList("no", "memberId", "email", "maskedName", "nickname", "joinedDate",
                "lastActivity", "keptLinks", "folders", "status");
        com.fasterxml.jackson.databind.JsonNode item = new com.fasterxml.jackson.databind.ObjectMapper()
                .readTree(body).path("data").path("items").get(0);
        List<String> actual = new java.util.ArrayList<>();
        item.fieldNames().forEachRemaining(actual::add);
        assertThat(actual).containsExactlyInAnyOrderElementsOf(fields);
    }
}
