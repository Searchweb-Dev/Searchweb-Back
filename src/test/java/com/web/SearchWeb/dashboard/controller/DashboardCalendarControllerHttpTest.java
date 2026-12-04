package com.web.SearchWeb.dashboard.controller;

import com.web.SearchWeb.config.jwt.JwtMemberPrincipal;
import com.web.SearchWeb.config.security.CurrentMemberIdArgumentResolver;
import com.web.SearchWeb.config.security.GlobalExceptionHandler;
import com.web.SearchWeb.dashboard.config.CalendarProperties;
import com.web.SearchWeb.dashboard.dao.CalendarDao;
import com.web.SearchWeb.dashboard.dao.CalendarRows;
import com.web.SearchWeb.dashboard.host.CalendarHostNormalizer;
import com.web.SearchWeb.dashboard.service.CalendarService;
import com.web.SearchWeb.dashboard.support.CalendarCursor;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 요청 바인딩·검증·오류 코드·응답 JSON 형태 (MockMvc, 실제 서비스 + mock DAO, DB 미접속).
 * 보안 필터 체인·JDBC 는 포함하지 않는다 → 실제 HTTP+격리 PG 증거가 아니다(pg-it 별도).
 */
@ExtendWith(MockitoExtension.class)
class DashboardCalendarControllerHttpTest {

    @Mock
    CalendarDao dao;
    MockMvc mvc;

    // 2026-11-22 09:00 KST
    static final Clock CLOCK = Clock.fixed(Instant.parse("2026-11-22T00:00:00Z"), ZoneOffset.UTC);

    @BeforeEach
    void setup() {
        CalendarService service = new CalendarService(dao, CalendarHostNormalizer.withParser(null),
                new CalendarProperties("2026-06"), CLOCK);
        mvc = MockMvcBuilders.standaloneSetup(new DashboardCalendarController(service))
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
    void range() throws Exception {
        mvc.perform(get("/api/dashboard/calendar/range"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.timezone").value("Asia/Seoul"))
                .andExpect(jsonPath("$.data.minDate").value("2026-06-01"))
                .andExpect(jsonPath("$.data.maxDate").value("2026-11-30"))
                .andExpect(jsonPath("$.data.today").value("2026-11-22"));
    }

    @Test
    void summaryBindsKstBoundsAndEscapedQueryForAuthenticatedMemberOnly() throws Exception {
        CalendarRows.SummaryRow r = new CalendarRows.SummaryRow();
        r.setKstDate(java.time.LocalDate.of(2026, 11, 21));
        r.setBookmarkId(5L);
        r.setCreatedAt(OffsetDateTime.parse("2026-11-21T14:59:59Z"));
        r.setOriginalUrl("https://a.test/");
        when(dao.selectSummaryCandidates(eq(1L), any(), any(), any())).thenReturn(List.of(r));

        mvc.perform(get("/api/dashboard/calendar/summary")
                        .param("from", "2026-11-16").param("to", "2026-11-22")
                        .param("query", "  50%_off ").param("memberId", "999"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.from").value("2026-11-16"))
                .andExpect(jsonPath("$.data.hostsAvailable").value(false))
                .andExpect(jsonPath("$.data.days.length()").value(7))
                .andExpect(jsonPath("$.data.days[5].date").value("2026-11-21"))
                .andExpect(jsonPath("$.data.days[5].count").value(1))
                .andExpect(jsonPath("$.data.days[5].sites").value(nullValue()))
                .andExpect(jsonPath("$.data.days[5].hasMoreSites").value(nullValue()));

        ArgumentCaptor<OffsetDateTime> fromTs = ArgumentCaptor.forClass(OffsetDateTime.class);
        ArgumentCaptor<OffsetDateTime> toTs = ArgumentCaptor.forClass(OffsetDateTime.class);
        verify(dao).selectSummaryCandidates(eq(1L), fromTs.capture(), toTs.capture(), eq("50\\%\\_off"));
        assertThat(fromTs.getValue().toInstant()).isEqualTo(Instant.parse("2026-11-15T15:00:00Z"));
        assertThat(toTs.getValue().toInstant()).isEqualTo(Instant.parse("2026-11-22T15:00:00Z"));
    }

    @Test
    void summaryRangeErrorsAre400D001WithoutQuery() throws Exception {
        String[][] bad = {{"2026-11-10", "2026-11-09"}, {"2026-10-01", "2026-11-01"}, {"2026-05-31", "2026-06-01"},
                {"2026-12-01", "2026-12-02"}, {"2026-11-31", "2026-11-30"}, {null, "2026-11-02"}};
        for (String[] b : bad) {
            var req = get("/api/dashboard/calendar/summary");
            if (b[0] != null) {
                req.param("from", b[0]);
            }
            req.param("to", b[1]);
            mvc.perform(req).andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.success").value(false))
                    .andExpect(jsonPath("$.error.code").value("D001"));
        }
        verifyNoInteractions(dao);
    }

    private static CalendarRows.DayLinkRow linkRow(long id, OffsetDateTime createdAt) {
        CalendarRows.DayLinkRow r = new CalendarRows.DayLinkRow();
        r.setBookmarkId(id);
        r.setTitle(id % 2 == 0 ? "" : "Title " + id);
        r.setOriginalUrl("https://site" + id + ".test/x");
        r.setCreatedAt(createdAt);
        r.setFolderId(3L);
        r.setFolderName("F");
        r.setFolderType("CUSTOM");
        return r;
    }

    @Test
    void dayLinksPagesWith101LookaheadAndCursorOfHundredthRow() throws Exception {
        List<CalendarRows.DayLinkRow> rows = new ArrayList<>();
        OffsetDateTime base = OffsetDateTime.parse("2026-11-21T14:00:00Z");
        for (int i = 0; i < 101; i++) {
            rows.add(linkRow(500 - i, base.minusSeconds(i)));
        }
        when(dao.countDayLinks(eq(1L), any(), any(), isNull(), isNull())).thenReturn(250L);
        when(dao.selectDayLinks(eq(1L), any(), any(), isNull(), isNull(), isNull(), isNull(), eq(101)))
                .thenReturn(rows);
        when(dao.selectTagsForBookmarks(eq(1L), any())).thenAnswer(inv -> {
            CalendarRows.TagRow t = new CalendarRows.TagRow();
            t.setBookmarkId(499L);
            t.setTagName("alpha");
            return List.of(t);
        });

        String expectedCursor = CalendarCursor.of(base.minusSeconds(99), 401).encode();
        mvc.perform(get("/api/dashboard/calendar/days/2026-11-21/links"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.date").value("2026-11-21"))
                .andExpect(jsonPath("$.data.totalCount").value(250))
                .andExpect(jsonPath("$.data.items.length()").value(100))
                .andExpect(jsonPath("$.data.hasMore").value(true))
                .andExpect(jsonPath("$.data.nextCursor").value(expectedCursor))
                .andExpect(jsonPath("$.data.items[0].bookmarkId").value(500))
                .andExpect(jsonPath("$.data.items[0].title").value("https://site500.test/x"))
                .andExpect(jsonPath("$.data.items[0].createdAt").value("2026-11-21T23:00:00+09:00"))
                .andExpect(jsonPath("$.data.items[0].host").value(nullValue()))
                .andExpect(jsonPath("$.data.items[0].domain").value(nullValue()))
                .andExpect(jsonPath("$.data.items[1].title").value("Title 499"))
                .andExpect(jsonPath("$.data.items[1].tags[0]").value("alpha"))
                .andExpect(jsonPath("$.data.items[0].folder.folderId").value(3));
    }

    @Test
    void dayLinksSecondPagePassesCursorAndEndsWithoutNextCursor() throws Exception {
        OffsetDateTime t = OffsetDateTime.parse("2026-11-21T10:00:00.123456Z");
        String cursor = CalendarCursor.of(t, 401).encode();
        when(dao.countDayLinks(anyLong(), any(), any(), any(), any())).thenReturn(150L);
        when(dao.selectDayLinks(eq(1L), any(), any(), isNull(), isNull(), any(), eq(401L), eq(101)))
                .thenReturn(List.of(linkRow(400, t.minusSeconds(1))));
        mvc.perform(get("/api/dashboard/calendar/days/2026-11-21/links").param("cursor", cursor))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items.length()").value(1))
                .andExpect(jsonPath("$.data.hasMore").value(false))
                .andExpect(jsonPath("$.data.nextCursor").value(nullValue()));
    }

    @Test
    void cursorErrorsAre400D002() throws Exception {
        // 형식 오류
        mvc.perform(get("/api/dashboard/calendar/days/2026-11-21/links").param("cursor", "%%%"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error.code").value("D002"));
        // 다른 날짜의 시각
        String otherDay = CalendarCursor.of(OffsetDateTime.parse("2026-11-21T15:00:00Z"), 1).encode();
        mvc.perform(get("/api/dashboard/calendar/days/2026-11-21/links").param("cursor", otherDay))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error.code").value("D002"));
        verify(dao, never()).selectDayLinks(anyLong(), any(), any(), any(), any(), any(), any(), anyInt());
    }

    @Test
    void folderIdNotNumberIs400D003() throws Exception {
        mvc.perform(get("/api/dashboard/calendar/days/2026-11-21/links").param("folderId", "abc"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("D003"));
        verifyNoInteractions(dao);
    }

    @Test
    void otherMembersActiveFolderIs403F003() throws Exception {
        when(dao.selectActiveFolderOwner(77L)).thenReturn(2L);
        mvc.perform(get("/api/dashboard/calendar/days/2026-11-21/links").param("folderId", "77"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("F003"));
        verify(dao, never()).countDayLinks(anyLong(), any(), any(), any(), any());
    }

    @Test
    void missingOrDeletedFolderIsEmpty200() throws Exception {
        when(dao.selectActiveFolderOwner(78L)).thenReturn(null);
        mvc.perform(get("/api/dashboard/calendar/days/2026-11-21/links").param("folderId", "78"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalCount").value(0))
                .andExpect(jsonPath("$.data.items").isEmpty())
                .andExpect(jsonPath("$.data.hasMore").value(false));
    }

    @Test
    void futureDayThisMonthIs200AndNextMonthIs400() throws Exception {
        when(dao.countDayLinks(anyLong(), any(), any(), any(), any())).thenReturn(0L);
        when(dao.selectDayLinks(anyLong(), any(), any(), any(), any(), any(), any(), anyInt())).thenReturn(List.of());
        mvc.perform(get("/api/dashboard/calendar/days/2026-11-30/links"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.totalCount").value(0));
        mvc.perform(get("/api/dashboard/calendar/days/2026-12-01/links"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error.code").value("D001"));
        mvc.perform(get("/api/dashboard/calendar/days/2026-12-01/folders"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error.code").value("D001"));
    }

    @Test
    void folderCountsSumToTotalInServerOrder() throws Exception {
        CalendarRows.FolderCountRow a = new CalendarRows.FolderCountRow();
        a.setFolderId(9L);
        a.setFolderName("같은이름");
        a.setFolderType("CUSTOM");
        a.setCount(3L);
        CalendarRows.FolderCountRow b = new CalendarRows.FolderCountRow();
        b.setFolderId(4L);
        b.setFolderName("같은이름");
        b.setFolderType("UNORGANIZED");
        b.setCount(2L);
        when(dao.selectDayFolderCounts(eq(1L), any(), any(), eq("x"))).thenReturn(List.of(a, b));
        mvc.perform(get("/api/dashboard/calendar/days/2026-11-21/folders").param("query", " x "))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalCount").value(5))
                .andExpect(jsonPath("$.data.folders[0].folderId").value(9))
                .andExpect(jsonPath("$.data.folders[1].folderType").value("UNORGANIZED"));
    }

    @Test
    void unexpectedErrorIs500C006() throws Exception {
        when(dao.selectDayFolderCounts(anyLong(), any(), any(), any())).thenThrow(new IllegalStateException("db"));
        mvc.perform(get("/api/dashboard/calendar/days/2026-11-21/folders"))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.error.code").value("C006"));
    }
}
