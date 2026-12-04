package com.web.SearchWeb.dashboard.service;

import com.web.SearchWeb.dashboard.controller.dto.CalendarResponses;
import com.web.SearchWeb.dashboard.dao.CalendarRows;
import com.web.SearchWeb.dashboard.host.CalendarHostNormalizer;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * summary 조립 (설계 2부 2.2·3.2절).
 * - 요청 기간의 모든 날짜를 정확히 1번 포함, 오늘(KST) 이후 날짜는 0건·아이콘 없음
 * - count 는 모든 행, sites 는 최신순 첫 등장 고유 그룹 최대 4개, 다섯 번째 고유 그룹이 있으면 hasMoreSites
 * - 5개를 채운 날짜는 추가 호스트 분석을 생략(count 는 계속 증가)
 * - 파서 미설정이면 sites/hasMoreSites 는 null(미확인), count 는 정상 계산
 */
public final class CalendarSummaryAssembler {

    static final int MAX_SITES = 4;

    private CalendarSummaryAssembler() {
    }

    /**
     * 기간의 날짜별 요약(Day) 목록 조립
     * - rowsNewestFirst 는 created_at DESC, id DESC 순이어야 대표 사이트가 최신 저장 순서가 된다.
     */
    public static List<CalendarResponses.Day> assemble(LocalDate from, LocalDate to, LocalDate today,
                                                       List<CalendarRows.SummaryRow> rowsNewestFirst,
                                                       CalendarHostNormalizer normalizer) {
        boolean hosts = normalizer.isAvailable();
        Map<LocalDate, Acc> byDate = new HashMap<>();
        for (CalendarRows.SummaryRow row : rowsNewestFirst) {
            LocalDate date = row.getKstDate();
            if (date == null || date.isBefore(from) || date.isAfter(to) || date.isAfter(today)) {
                continue;
            }
            Acc acc = byDate.computeIfAbsent(date, d -> new Acc());
            acc.count++;
            // [핵심] 고유 그룹이 5개(대표 4개 + 더 있음 판정용 1개) 모인 날짜는 호스트 분석을 생략
            if (hosts && acc.keys.size() <= MAX_SITES) {
                CalendarHostNormalizer.HostKey key = normalizer.normalize(row.getBookmarkId(), row.getOriginalUrl());
                if (acc.keys.add(key.key()) && acc.sites.size() < MAX_SITES) {
                    acc.sites.add(new CalendarResponses.Site(key.host(), key.valid() ? row.getFaviconUrl() : null));
                }
            }
        }
        List<CalendarResponses.Day> days = new ArrayList<>();
        for (LocalDate d = from; !d.isAfter(to); d = d.plusDays(1)) {
            Acc acc = d.isAfter(today) ? null : byDate.get(d);
            long count = acc == null ? 0 : acc.count;
            if (!hosts) {
                days.add(new CalendarResponses.Day(d.toString(), count, null, null));
            } else if (acc == null) {
                days.add(new CalendarResponses.Day(d.toString(), 0, List.of(), false));
            } else {
                days.add(new CalendarResponses.Day(d.toString(), count, List.copyOf(acc.sites),
                        acc.keys.size() > MAX_SITES));
            }
        }
        return days;
    }

    /** 날짜별 누적값: 저장 수, 고유 호스트 키(최대 5개), 대표 사이트(최대 4개) */
    private static final class Acc {
        long count;
        final Set<String> keys = new LinkedHashSet<>();
        final List<CalendarResponses.Site> sites = new ArrayList<>();
    }
}
