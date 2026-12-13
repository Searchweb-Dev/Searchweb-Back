package com.web.SearchWeb.admin.service;

import com.web.SearchWeb.admin.controller.dto.AdminMemberSearchRequest;
import com.web.SearchWeb.admin.controller.dto.AdminResponses;
import com.web.SearchWeb.admin.dao.AdminDao;
import com.web.SearchWeb.admin.dao.AdminRows;
import com.web.SearchWeb.admin.dao.MemberCondition;
import com.web.SearchWeb.admin.error.AdminException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** 서비스 계산 규칙(반올림·분모 0·페이지 보정·마스킹·일별 채움) — mock DAO, DB 미접속. */
@ExtendWith(MockitoExtension.class)
class AdminDashboardServiceTest {

    /** 2027-01-08 14:32:05 KST */
    static final Clock CLOCK = Clock.fixed(Instant.parse("2027-01-08T05:32:05Z"), ZoneOffset.UTC);

    @Mock AdminDao dao;
    AdminDashboardService service;

    @BeforeEach
    void setUp() {
        service = new AdminDashboardService(dao, CLOCK);
    }

    @Test
    void percentRoundsHalfUpToOneDecimal() {
        assertThat(AdminDashboardService.percent(10, 14)).isEqualByComparingTo("71.4");
        assertThat(AdminDashboardService.percent(2, 3)).isEqualByComparingTo("66.7");
        assertThat(AdminDashboardService.percent(6, 11)).isEqualByComparingTo("54.5");
        // 71.35 → 71.4 (둘째 자리 5 이상 올림): 1427/2000 = 71.35
        assertThat(AdminDashboardService.percent(1427, 2000)).isEqualByComparingTo("71.4");
        assertThat(AdminDashboardService.percent(0, 5)).isEqualByComparingTo("0.0");
        assertThat(AdminDashboardService.percent(0, 5).toPlainString()).isEqualTo("0.0");
        assertThat(AdminDashboardService.percent(3, 0)).isNull();
    }

    @Test
    void daysMustBe7_30_90() {
        assertThat(AdminDashboardService.requireDays("7")).isEqualTo(7);
        assertThat(AdminDashboardService.requireDays("90")).isEqualTo(90);
        for (String bad : new String[]{null, "", "14", "abc", "-7", "7.0", " 7"}) {
            assertThatThrownBy(() -> AdminDashboardService.requireDays(bad))
                    .isInstanceOf(AdminException.class)
                    .extracting(e -> ((AdminException) e).getErrorCode().getCode()).isEqualTo("ADM001");
        }
    }

    @Test
    void activationEmptyReasons() {
        AdminRows.ActivationRow none = new AdminRows.ActivationRow();
        when(dao.selectActivation(any(), any())).thenReturn(none);
        AdminResponses.Activation a = service.activation("30");
        assertThat(a.firstSave().ratePercent()).isNull();
        assertThat(a.firstSave().emptyReason()).isEqualTo("NO_SIGNUPS");
        assertThat(a.sevenDaySave().emptyReason()).isEqualTo("NO_SIGNUPS");

        AdminRows.ActivationRow waiting = new AdminRows.ActivationRow();
        waiting.setCohortSize(3);
        waiting.setFirstSave(1);
        when(dao.selectActivation(any(), any())).thenReturn(waiting);
        AdminResponses.Activation w = service.activation("7");
        assertThat(w.firstSave().emptyReason()).isNull();
        assertThat(w.firstSave().ratePercent()).isEqualByComparingTo("33.3");
        assertThat(w.sevenDaySave().ratePercent()).isNull();
        assertThat(w.sevenDaySave().emptyReason()).isEqualTo("WAITING");
        assertThat(w.sevenDaySave().waiting()).isEqualTo(3);

        AdminRows.ActivationRow zeroNumerator = new AdminRows.ActivationRow();
        zeroNumerator.setCohortSize(4);
        zeroNumerator.setCohort7(4);
        when(dao.selectActivation(any(), any())).thenReturn(zeroNumerator);
        AdminResponses.Activation z = service.activation("90");
        assertThat(z.firstSave().ratePercent()).isEqualByComparingTo(BigDecimal.ZERO);
        assertThat(z.firstSave().emptyReason()).isNull();
        assertThat(z.sevenDaySave().ratePercent().toPlainString()).isEqualTo("0.0");
        assertThat(z.from()).isEqualTo(LocalDate.of(2026, 10, 11));
    }

    @Test
    void periodFillsEveryDayAndStates() {
        AdminRows.DailyCountRow s = new AdminRows.DailyCountRow();
        s.setKstDate(LocalDate.of(2027, 1, 4));
        s.setCount(2);
        when(dao.selectDailySignups(any(), any())).thenReturn(List.of(s));
        when(dao.selectDailySaves(any(), any())).thenReturn(List.of());
        AdminRows.DailyCountRow acc = new AdminRows.DailyCountRow();
        acc.setKstDate(LocalDate.of(2027, 1, 4));
        acc.setCount(6);
        when(dao.selectDailyAccess(any(), any())).thenReturn(List.of(acc));
        when(dao.selectCollectionStartedAt()).thenReturn(OffsetDateTime.parse("2027-01-03T06:40:00Z")); // 01-03 15:40 KST

        AdminResponses.Period p = service.period("7");
        assertThat(p.daily()).hasSize(7);
        assertThat(p.from()).isEqualTo(LocalDate.of(2027, 1, 2));
        assertThat(p.to()).isEqualTo(LocalDate.of(2027, 1, 8));
        assertThat(p.asOf().toString()).isEqualTo("2027-01-08T14:32:05+09:00");
        assertThat(p.collectionStartedAt().toString()).isEqualTo("2027-01-03T15:40+09:00");
        assertThat(p.fullCollectionFrom()).isEqualTo(LocalDate.of(2027, 1, 4));
        assertThat(p.daily().get(0).access().state()).isEqualTo("NOT_COLLECTED");
        assertThat(p.daily().get(0).access().count()).isNull();
        assertThat(p.daily().get(1).access().state()).isEqualTo("PARTIAL");
        assertThat(p.daily().get(2).access().state()).isEqualTo("NORMAL");
        assertThat(p.daily().get(2).access().count()).isEqualTo(6L);
        assertThat(p.daily().get(3).access().state()).isEqualTo("ZERO");
        assertThat(p.newMembers()).isEqualTo(2);
        assertThat(p.saves()).isZero();
        assertThat(p.noData()).isFalse();
    }

    @Test
    void periodKeepsSubSecondRForStateButShowsSeconds() {
        when(dao.selectDailySignups(any(), any())).thenReturn(List.of());
        when(dao.selectDailySaves(any(), any())).thenReturn(List.of());
        when(dao.selectDailyAccess(any(), any())).thenReturn(List.of());
        // 2027-01-03 00:00:00.300 KST: 자정이 아니므로 그날은 부분 수집, 완전 수집은 다음날부터
        when(dao.selectCollectionStartedAt()).thenReturn(OffsetDateTime.parse("2027-01-02T15:00:00.300Z"));
        AdminResponses.Period p = service.period("7");
        assertThat(p.collectionStartedAt().toString()).isEqualTo("2027-01-03T00:00+09:00");
        assertThat(p.fullCollectionFrom()).isEqualTo(LocalDate.of(2027, 1, 4));
        assertThat(p.daily().get(1).date()).isEqualTo(LocalDate.of(2027, 1, 3));
        assertThat(p.daily().get(1).access().state()).isEqualTo("PARTIAL");

        // 정확한 자정이면 그날부터 완전 수집(기존 규칙 유지)
        when(dao.selectCollectionStartedAt()).thenReturn(OffsetDateTime.parse("2027-01-02T15:00:00Z"));
        AdminResponses.Period exact = service.period("7");
        assertThat(exact.fullCollectionFrom()).isEqualTo(LocalDate.of(2027, 1, 3));
        assertThat(exact.daily().get(1).access().state()).isEqualTo("ZERO");
    }

    @Test
    void periodNoDataIgnoresAccess() {
        when(dao.selectDailySignups(any(), any())).thenReturn(List.of());
        when(dao.selectDailySaves(any(), any())).thenReturn(List.of());
        AdminRows.DailyCountRow acc = new AdminRows.DailyCountRow();
        acc.setKstDate(LocalDate.of(2027, 1, 8));
        acc.setCount(3);
        when(dao.selectDailyAccess(any(), any())).thenReturn(List.of(acc));
        when(dao.selectCollectionStartedAt()).thenReturn(null);
        AdminResponses.Period p = service.period("30");
        assertThat(p.noData()).isTrue();
        assertThat(p.daily()).hasSize(30).allMatch(d -> d.access().state().equals("NOT_COLLECTED"));
        assertThat(p.collectionStartedAt()).isNull();
    }

    @Test
    void overviewWithoutRHasNullCounts() {
        AdminRows.OverviewRow row = new AdminRows.OverviewRow();
        row.setTotalMembers(48);
        when(dao.selectOverview(LocalDate.of(2027, 1, 8), LocalDate.of(2027, 1, 2), LocalDate.of(2026, 12, 10)))
                .thenReturn(row);
        AdminResponses.Overview o = service.overview();
        assertThat(o.collectionStartedAt()).isNull();
        assertThat(o.activeMembers().today().count()).isNull();
        assertThat(o.activeMembers().last30Days().from()).isEqualTo(LocalDate.of(2026, 12, 10));
        assertThat(o.totalMembers()).isEqualTo(48);
    }

    private AdminRows.MemberRow member(long id, String name) {
        AdminRows.MemberRow r = new AdminRows.MemberRow();
        r.setMemberId(id);
        r.setMemberName(name);
        r.setEmail("m" + id + "@example.test");
        r.setCreatedAt(OffsetDateTime.parse("2026-12-31T15:00:00Z")); // 2027-01-01 KST
        r.setStatus(id % 2 == 0 ? "blocked" : "active");
        return r;
    }

    @Test
    void membersPageAdjustNumberingAndMasking() {
        when(dao.countMembers(any())).thenReturn(48L);
        List<AdminRows.MemberRow> rows = new ArrayList<>();
        for (int i = 0; i < 8; i++) {
            rows.add(member(100 - i, "홍길동"));
        }
        when(dao.selectMembers(any(), eq(40L), eq(20))).thenReturn(rows);
        AdminResponses.MemberPage page = service.members(new AdminMemberSearchRequest(null, null, null, null, 9));
        assertThat(page.page()).isEqualTo(3);
        assertThat(page.pageAdjusted()).isTrue();
        assertThat(page.totalPages()).isEqualTo(3);
        assertThat(page.items()).hasSize(8);
        assertThat(page.items().get(0).no()).isEqualTo(41);
        assertThat(page.items().get(0).maskedName()).isEqualTo("홍*동");
        assertThat(page.items().get(0).joinedDate()).isEqualTo(LocalDate.of(2027, 1, 1));
        assertThat(page.items().get(0).status()).isEqualTo("BLOCKED");
        assertThat(page.items().get(1).status()).isEqualTo("ACTIVE");
        assertThat(page.items().get(0).lastActivity()).isNull();
        assertThat(page.items().toString()).doesNotContain("홍길동");
    }

    @Test
    void membersSecondPageStartsAt21() {
        when(dao.countMembers(any())).thenReturn(21L);
        when(dao.selectMembers(any(), eq(20L), eq(20))).thenReturn(List.of(member(1, null)));
        AdminResponses.MemberPage page = service.members(new AdminMemberSearchRequest(null, null, null, null, 2));
        assertThat(page.page()).isEqualTo(2);
        assertThat(page.pageAdjusted()).isFalse();
        assertThat(page.items().get(0).no()).isEqualTo(21);
        assertThat(page.items().get(0).maskedName()).isNull();
    }

    @Test
    void membersZeroResults() {
        when(dao.countMembers(any())).thenReturn(0L);
        AdminResponses.MemberPage page = service.members(new AdminMemberSearchRequest("x", null, null, null, 3));
        assertThat(page.page()).isEqualTo(1);
        assertThat(page.totalPages()).isZero();
        assertThat(page.items()).isEmpty();
        verify(dao, never()).selectMembers(any(), anyLong(), anyInt());
    }

    @Test
    void criteriaPassedToDao() {
        when(dao.countMembers(any())).thenReturn(0L);
        service.members(new AdminMemberSearchRequest("  a%_b  ", "EMAIL",
                new AdminMemberSearchRequest.Filters(true, true, null), "FOLDERS_ASC", 1));
        ArgumentCaptor<MemberCondition> cap = ArgumentCaptor.forClass(MemberCondition.class);
        verify(dao).countMembers(cap.capture());
        MemberCondition c = cap.getValue();
        assertThat(c.getLikeQuery()).isEqualTo("a\\%\\_b");
        assertThat(c.getScope()).isEqualTo("EMAIL");
        assertThat(c.isBlocked()).isTrue();
        assertThat(c.isRecentAccess()).isTrue();
        assertThat(c.isRecentSignup()).isFalse();
        assertThat(c.getSortKey()).isEqualTo("FOLDERS_ASC");
        assertThat(c.getToday()).isEqualTo(LocalDate.of(2027, 1, 8));
        assertThat(c.getD6()).isEqualTo(LocalDate.of(2027, 1, 2));
        assertThat(c.getD6StartTs().toInstant()).isEqualTo(Instant.parse("2027-01-01T15:00:00Z"));
    }

    @Test
    void invalidMemberRequestsAreAdm002() {
        String longQuery = "x".repeat(256);
        AdminMemberSearchRequest[] bad = {
                new AdminMemberSearchRequest(null, "NAME", null, null, null),
                new AdminMemberSearchRequest(null, null, null, "NAME_ASC", null),
                new AdminMemberSearchRequest(null, null, null, null, 0),
                new AdminMemberSearchRequest(null, null, null, null, -1),
                new AdminMemberSearchRequest(longQuery, null, null, null, null),
        };
        for (AdminMemberSearchRequest r : bad) {
            assertThatThrownBy(() -> service.members(r)).isInstanceOf(AdminException.class)
                    .extracting(e -> ((AdminException) e).getErrorCode().getCode()).isEqualTo("ADM002");
        }
        // 공백 포함 255자 초과라도 앞뒤 공백 제거 후 255자면 허용
        when(dao.countMembers(any())).thenReturn(0L);
        service.members(new AdminMemberSearchRequest("  " + "y".repeat(255) + "  ", null, null, null, null));
    }
}
