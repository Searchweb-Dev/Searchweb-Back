package com.web.SearchWeb.dashboard.service;

import com.web.SearchWeb.dashboard.controller.dto.CalendarResponses;
import com.web.SearchWeb.dashboard.dao.CalendarRows;
import com.web.SearchWeb.dashboard.host.CalendarHostNormalizer;
import com.web.SearchWeb.dashboard.host.CalendarHostParser;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;

class CalendarSummaryAssemblerTest {

    /** 테스트용 단순 파서: "https://host/..." 의 host 를 그대로, "bad" 포함이면 파싱 실패. */
    static final class SimpleParser implements CalendarHostParser {
        final AtomicInteger calls = new AtomicInteger();

        @Override
        public ParsedUrl parse(String url) {
            calls.incrementAndGet();
            if (url.contains("bad")) {
                return null;
            }
            String rest = url.substring(url.indexOf("://") + 3);
            int slash = rest.indexOf('/');
            return new ParsedUrl(url.substring(0, url.indexOf(':') + 1), slash < 0 ? rest : rest.substring(0, slash));
        }

        @Override
        public String id() {
            return "simple";
        }
    }

    private static long seq = 1000;

    private static CalendarRows.SummaryRow row(String date, String url) {
        CalendarRows.SummaryRow r = new CalendarRows.SummaryRow();
        r.setKstDate(LocalDate.parse(date));
        r.setBookmarkId(seq--);
        r.setCreatedAt(OffsetDateTime.parse(date + "T12:00:00+09:00"));
        r.setOriginalUrl(url);
        r.setFaviconUrl("https://cdn.test/" + url.hashCode() + ".ico");
        return r;
    }

    private static final LocalDate FROM = LocalDate.of(2026, 11, 1);
    private static final LocalDate TO = LocalDate.of(2026, 11, 30);
    private static final LocalDate TODAY = LocalDate.of(2026, 11, 22);

    @Test
    void everyRequestedDateExactlyOnceAndFutureIsZero() {
        List<CalendarRows.SummaryRow> rows = List.of(
                row("2026-11-25", "https://future.test/"),   // 오늘 이후(시계 차이 가정) → 0
                row("2026-11-22", "https://a.test/"));
        List<CalendarResponses.Day> days = CalendarSummaryAssembler.assemble(FROM, TO, TODAY, rows,
                CalendarHostNormalizer.withParser(new SimpleParser()));
        assertThat(days).hasSize(30);
        assertThat(days).extracting(CalendarResponses.Day::date).doesNotHaveDuplicates()
                .startsWith("2026-11-01").endsWith("2026-11-30");
        CalendarResponses.Day d25 = days.get(24);
        assertThat(d25.count()).isZero();
        assertThat(d25.sites()).isEmpty();
        assertThat(d25.hasMoreSites()).isFalse();
        assertThat(days.get(21).count()).isEqualTo(1);
        assertThat(days.get(0).count()).isZero();
    }

    @Test
    void sameSiteFiveTimesIsOneGroupNoOverflow() {
        List<CalendarRows.SummaryRow> rows = new ArrayList<>();
        for (int i = 0; i < 5; i++) {
            rows.add(row("2026-11-10", "https://same.test/p" + i));
        }
        CalendarResponses.Day d = CalendarSummaryAssembler.assemble(FROM, TO, TODAY, rows,
                CalendarHostNormalizer.withParser(new SimpleParser())).get(9);
        assertThat(d.count()).isEqualTo(5);
        assertThat(d.sites()).extracting(CalendarResponses.Site::host).containsExactly("same.test");
        assertThat(d.hasMoreSites()).isFalse();
    }

    @Test
    void newestFirstAppearanceOrderMaxFourAndOverflowFlag() {
        List<CalendarRows.SummaryRow> rows = new ArrayList<>();
        // 최신순 입력: a,a,b,c,a,d,e,f
        for (String h : new String[]{"a", "a", "b", "c", "a", "d", "e", "f"}) {
            rows.add(row("2026-11-03", "https://" + h + ".test/"));
        }
        SimpleParser parser = new SimpleParser();
        CalendarResponses.Day d = CalendarSummaryAssembler.assemble(FROM, TO, TODAY, rows,
                CalendarHostNormalizer.withParser(parser)).get(2);
        assertThat(d.count()).isEqualTo(8);
        assertThat(d.sites()).extracting(CalendarResponses.Site::host)
                .containsExactly("a.test", "b.test", "c.test", "d.test");
        assertThat(d.hasMoreSites()).isTrue();
        // 다섯 번째 고유(e) 확인 후 f 는 분석 생략
        assertThat(parser.calls.get()).isEqualTo(7);
    }

    @Test
    void exactlyFourUniqueHasNoOverflow() {
        List<CalendarRows.SummaryRow> rows = new ArrayList<>();
        for (String h : new String[]{"a", "b", "c", "d", "d"}) {
            rows.add(row("2026-11-04", "https://" + h + ".test/"));
        }
        CalendarResponses.Day d = CalendarSummaryAssembler.assemble(FROM, TO, TODAY, rows,
                CalendarHostNormalizer.withParser(new SimpleParser())).get(3);
        assertThat(d.sites()).hasSize(4);
        assertThat(d.hasMoreSites()).isFalse();
    }

    @Test
    void eachUnparseableBookmarkIsItsOwnGroupWithNullHost() {
        List<CalendarRows.SummaryRow> rows = new ArrayList<>();
        for (int i = 0; i < 5; i++) {
            rows.add(row("2026-11-05", "https://bad/" + i));
        }
        CalendarResponses.Day d = CalendarSummaryAssembler.assemble(FROM, TO, TODAY, rows,
                CalendarHostNormalizer.withParser(new SimpleParser())).get(4);
        assertThat(d.count()).isEqualTo(5);
        assertThat(d.sites()).hasSize(4).allSatisfy(s -> {
            assertThat(s.host()).isNull();
            assertThat(s.faviconUrl()).isNull();
        });
        assertThat(d.hasMoreSites()).isTrue();
    }

    @Test
    void withoutParserCountsStillComputedButSitesUnknown() {
        List<CalendarRows.SummaryRow> rows = List.of(row("2026-11-06", "https://a.test/"),
                row("2026-11-06", "https://b.test/"));
        List<CalendarResponses.Day> days = CalendarSummaryAssembler.assemble(FROM, TO, TODAY, rows,
                CalendarHostNormalizer.withParser(null));
        assertThat(days.get(5).count()).isEqualTo(2);
        assertThat(days).allSatisfy(d -> {
            assertThat(d.sites()).isNull();
            assertThat(d.hasMoreSites()).isNull();
        });
    }
}
