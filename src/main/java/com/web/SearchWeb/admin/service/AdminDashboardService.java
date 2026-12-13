package com.web.SearchWeb.admin.service;

import com.web.SearchWeb.admin.controller.dto.AdminMemberSearchRequest;
import com.web.SearchWeb.admin.controller.dto.AdminResponses;
import com.web.SearchWeb.admin.dao.AdminDao;
import com.web.SearchWeb.admin.dao.AdminRows;
import com.web.SearchWeb.admin.dao.MemberCondition;
import com.web.SearchWeb.admin.error.AdminErrorCode;
import com.web.SearchWeb.admin.error.AdminException;
import com.web.SearchWeb.common.support.NameMasker;
import com.web.SearchWeb.common.time.KstDates;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * AdminDashboardService
 * - 관리자 이용자 현황 조회 4개 (기술 설계 5·6절). 조회 전용.
 * - 각 응답은 자기 기준 시각 T(asOf, 서버 Clock)로 계산하고, 한 응답 안의 여러 SELECT 는 같은 스냅샷(REPEATABLE_READ)에서 읽는다.
 */
@Service
public class AdminDashboardService {

    public static final Set<Integer> ALLOWED_DAYS = Set.of(7, 30, 90);
    public static final int PAGE_SIZE = 20;

    private final AdminDao dao;
    private final Clock clock;

    public AdminDashboardService(AdminDao dao, Clock clock) {
        this.dao = dao;
        this.clock = clock;
    }

    /** ① 현재 현황. */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public AdminResponses.Overview overview() {
        Instant now = clock.instant();
        LocalDate today = KstDates.dateOf(now);
        LocalDate d6 = KstDates.firstDayOfRecent(today, 7);
        LocalDate d29 = KstDates.firstDayOfRecent(today, 30);
        AdminRows.OverviewRow row = dao.selectOverview(today, d6, d29);
        OffsetDateTime r = KstDates.toKst(row.getCollectionStartedAt());
        boolean collected = r != null;
        AdminResponses.ActiveMembers active = new AdminResponses.ActiveMembers(
                new AdminResponses.ActiveRange(today, today, collected ? row.getActiveToday() : null),
                new AdminResponses.ActiveRange(d6, today, collected ? row.getActive7() : null),
                new AdminResponses.ActiveRange(d29, today, collected ? row.getActive30() : null));
        return new AdminResponses.Overview(KstDates.toKst(now), today, r,
                row.getTotalMembers(), row.getKeptLinks(), active);
    }

    /** ② 기간 지표·추이. days 는 7·30·90 만. */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public AdminResponses.Period period(String rawDays) {
        int days = requireDays(rawDays);
        Instant now = clock.instant();
        OffsetDateTime asOf = KstDates.toKst(now);
        LocalDate today = KstDates.dateOf(now);
        LocalDate from = KstDates.firstDayOfRecent(today, days);
        OffsetDateTime fromTs = KstDates.startOf(from);
        // 경계 비교는 절삭 전 실제 T 로 한다(asOf 는 표시용 초 단위).
        OffsetDateTime t = OffsetDateTime.ofInstant(now, KstDates.ZONE);

        Map<LocalDate, Long> signups = toMap(dao.selectDailySignups(fromTs, t));
        Map<LocalDate, Long> saves = toMap(dao.selectDailySaves(fromTs, t));
        Map<LocalDate, Long> access = toMap(dao.selectDailyAccess(from, today));
        // 수집 상태·B 판정은 절삭 전 원본 R 로 한다(자정 + 초 미만도 부분 수집). 응답 표시값만 초 단위.
        OffsetDateTime rawR = dao.selectCollectionStartedAt();
        OffsetDateTime r = KstDates.toKst(rawR);

        List<AdminResponses.DailyPoint> daily = new ArrayList<>(days);
        long newMembers = 0;
        long saveCount = 0;
        for (LocalDate d = from; !d.isAfter(today); d = d.plusDays(1)) {
            long s = signups.getOrDefault(d, 0L);
            long h = saves.getOrDefault(d, 0L);
            newMembers += s;
            saveCount += h;
            AccessDayStateCalculator.Result st = AccessDayStateCalculator.of(d, rawR, access.getOrDefault(d, 0L));
            daily.add(new AdminResponses.DailyPoint(d, s, h,
                    new AdminResponses.DailyAccess(st.state().name(), st.count())));
        }
        return new AdminResponses.Period(asOf, days, from, today, r,
                AccessDayStateCalculator.fullCollectionFrom(rawR), newMembers, saveCount,
                newMembers == 0 && saveCount == 0, daily);
    }

    /** ③ 활성화. */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public AdminResponses.Activation activation(String rawDays) {
        int days = requireDays(rawDays);
        Instant now = clock.instant();
        LocalDate today = KstDates.dateOf(now);
        LocalDate from = KstDates.firstDayOfRecent(today, days);
        AdminRows.ActivationRow row = dao.selectActivation(KstDates.startOf(from),
                OffsetDateTime.ofInstant(now, KstDates.ZONE));
        long c = row.getCohortSize();
        long c7 = row.getCohort7();
        AdminResponses.Rate first = new AdminResponses.Rate(row.getFirstSave(), c, percent(row.getFirstSave(), c),
                c == 0 ? "NO_SIGNUPS" : null);
        String sevenReason = c == 0 ? "NO_SIGNUPS" : (c7 == 0 ? "WAITING" : null);
        AdminResponses.SevenDayRate seven = new AdminResponses.SevenDayRate(row.getSevenDaySave(), c7,
                percent(row.getSevenDaySave(), c7), c - c7, sevenReason);
        return new AdminResponses.Activation(KstDates.toKst(now), days, from, today, c, first, seven);
    }

    /** ④ 회원 목록. 초과 페이지는 마지막 페이지로 보정한다. */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public AdminResponses.MemberPage members(AdminMemberSearchRequest request) {
        AdminMemberSearchRequest.Criteria cr = (request == null
                ? new AdminMemberSearchRequest(null, null, null, null, null) : request).toCriteria();
        Instant now = clock.instant();
        LocalDate today = KstDates.dateOf(now);
        LocalDate d6 = KstDates.firstDayOfRecent(today, 7);
        MemberCondition cond = new MemberCondition(cr.likeQuery(), cr.scope().name(), cr.blocked(),
                cr.recentAccess(), cr.recentSignup(), cr.sort().name(),
                OffsetDateTime.ofInstant(now, KstDates.ZONE), today, d6, KstDates.startOf(d6));

        long total = dao.countMembers(cond);
        int totalPages = (int) ((total + PAGE_SIZE - 1) / PAGE_SIZE);
        int page = cr.page();
        boolean adjusted = false;
        if (total == 0) {
            adjusted = page != 1;
            page = 1;
        } else if (page > totalPages) {
            page = totalPages;
            adjusted = true;
        }
        List<AdminResponses.MemberItem> items = new ArrayList<>();
        if (total > 0) {
            long offset = (long) (page - 1) * PAGE_SIZE;
            List<AdminRows.MemberRow> rows = dao.selectMembers(cond, offset, PAGE_SIZE);
            long no = offset;
            for (AdminRows.MemberRow row : rows) {
                no++;
                items.add(toItem(no, row));
            }
        }
        return new AdminResponses.MemberPage(KstDates.toKst(now), today, page, PAGE_SIZE, total, totalPages,
                adjusted, items);
    }

    private static AdminResponses.MemberItem toItem(long no, AdminRows.MemberRow row) {
        // 실명 원문은 마스킹 직후 버린다(응답·로그에 넣지 않음).
        String masked = NameMasker.mask(row.getMemberName());
        row.setMemberName(null);
        AdminResponses.LastActivity last = row.getLastActivityDate() == null ? null
                : new AdminResponses.LastActivity(row.getLastActivityDate(), row.getLastActivitySource());
        return new AdminResponses.MemberItem(no, row.getMemberId(), row.getEmail(), masked, row.getNickName(),
                KstDates.dateOf(row.getCreatedAt()), last, row.getKeptLinks(), row.getFolderCount(),
                "blocked".equals(row.getStatus()) ? "BLOCKED" : "ACTIVE");
    }

    /** 분자/분모×100, 소수 첫째 자리 HALF_UP. 분모 0 이면 null. */
    static BigDecimal percent(long numerator, long denominator) {
        if (denominator == 0) {
            return null;
        }
        return BigDecimal.valueOf(numerator).multiply(BigDecimal.valueOf(100))
                .divide(BigDecimal.valueOf(denominator), 1, RoundingMode.HALF_UP);
    }

    static int requireDays(String raw) {
        if (raw == null) {
            throw AdminException.of(AdminErrorCode.INVALID_ADMIN_PERIOD);
        }
        int days;
        try {
            days = Integer.parseInt(raw);
        } catch (NumberFormatException e) {
            throw AdminException.of(AdminErrorCode.INVALID_ADMIN_PERIOD);
        }
        if (!ALLOWED_DAYS.contains(days)) {
            throw AdminException.of(AdminErrorCode.INVALID_ADMIN_PERIOD);
        }
        return days;
    }

    private static Map<LocalDate, Long> toMap(List<AdminRows.DailyCountRow> rows) {
        Map<LocalDate, Long> map = new HashMap<>();
        for (AdminRows.DailyCountRow row : rows) {
            map.put(row.getKstDate(), row.getCount());
        }
        return map;
    }
}
