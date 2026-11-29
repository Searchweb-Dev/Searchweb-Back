package com.web.SearchWeb.dashboard.service;

import com.web.SearchWeb.bookmark.support.TitleQueryNormalizer;
import com.web.SearchWeb.dashboard.config.CalendarProperties;
import com.web.SearchWeb.dashboard.controller.dto.CalendarResponses;
import com.web.SearchWeb.dashboard.dao.CalendarDao;
import com.web.SearchWeb.dashboard.dao.CalendarRows;
import com.web.SearchWeb.dashboard.error.DashboardErrorCode;
import com.web.SearchWeb.dashboard.error.DashboardException;
import com.web.SearchWeb.dashboard.host.CalendarHostNormalizer;
import com.web.SearchWeb.dashboard.support.CalendarCursor;
import com.web.SearchWeb.dashboard.support.KstCalendar;
import com.web.SearchWeb.folder.error.FolderErrorCode;
import com.web.SearchWeb.folder.error.FolderException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * 대시보드 달력 조회 서비스 (설계 2부 2·3절). 요청 회원 ID 는 인증 주체에서만 받는다.
 */
@Service
public class CalendarService {

    public static final int PAGE_SIZE = 100;
    private static final DateTimeFormatter ISO_OFFSET = DateTimeFormatter.ISO_OFFSET_DATE_TIME;

    private final CalendarDao calendarDao;
    private final CalendarHostNormalizer hostNormalizer;
    private final CalendarProperties properties;
    private final Clock clock;

    public CalendarService(CalendarDao calendarDao, CalendarHostNormalizer hostNormalizer,
                           CalendarProperties properties, Clock clock) {
        this.calendarDao = calendarDao;
        this.hostNormalizer = hostNormalizer;
        this.properties = properties;
        this.clock = clock;
    }

    private KstCalendar calendar() {
        return KstCalendar.of(clock, properties.getServiceStartMonth());
    }

    public CalendarResponses.RangeResponse range() {
        KstCalendar cal = calendar();
        return new CalendarResponses.RangeResponse(KstCalendar.ZONE.getId(), cal.minDate().toString(),
                cal.maxDate().toString(), cal.today().toString());
    }

    @Transactional(readOnly = true)
    public CalendarResponses.SummaryResponse summary(Long memberId, String from, String to, String query) {
        KstCalendar cal = calendar();
        KstCalendar.Period period = cal.requirePeriod(from, to);
        List<CalendarRows.SummaryRow> rows = calendarDao.selectSummaryCandidates(memberId, period.fromTs(),
                period.toTs(), TitleQueryNormalizer.normalize(query));
        List<CalendarResponses.Day> days = CalendarSummaryAssembler.assemble(period.from(), period.to(),
                cal.today(), rows, hostNormalizer);
        return new CalendarResponses.SummaryResponse(period.from().toString(), period.to().toString(),
                hostNormalizer.isAvailable(), days);
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public CalendarResponses.DayLinksResponse dayLinks(Long memberId, String rawDate, String query, Long folderId,
                                                       String rawCursor) {
        KstCalendar cal = calendar();
        LocalDate date = cal.requireDate(rawDate);
        KstCalendar.Period day = new KstCalendar.Period(date, date);
        CalendarCursor cursor = null;
        if (rawCursor != null && !rawCursor.isEmpty()) {
            cursor = CalendarCursor.decode(rawCursor);
            if (cursor.createdAt().isBefore(day.fromTs()) || !cursor.createdAt().isBefore(day.toTs())) {
                throw DashboardException.of(DashboardErrorCode.INVALID_CALENDAR_CURSOR);
            }
        }
        String q = TitleQueryNormalizer.normalize(query);
        String dateText = date.toString();
        if (folderId != null && !folderAccessible(memberId, folderId)) {
            return new CalendarResponses.DayLinksResponse(dateText, 0, hostNormalizer.isAvailable(), List.of(),
                    null, false);
        }
        long total = calendarDao.countDayLinks(memberId, day.fromTs(), day.toTs(), q, folderId);
        List<CalendarRows.DayLinkRow> rows = calendarDao.selectDayLinks(memberId, day.fromTs(), day.toTs(), q,
                folderId, cursor == null ? null : cursor.createdAt(), cursor == null ? null : cursor.id(),
                PAGE_SIZE + 1);
        boolean hasMore = rows.size() > PAGE_SIZE;
        List<CalendarRows.DayLinkRow> page = hasMore ? rows.subList(0, PAGE_SIZE) : rows;
        String nextCursor = null;
        if (hasMore) {
            CalendarRows.DayLinkRow last = page.get(page.size() - 1);
            nextCursor = CalendarCursor.of(last.getCreatedAt(), last.getBookmarkId()).encode();
        }
        List<Long> ids = page.stream().map(CalendarRows.DayLinkRow::getBookmarkId).toList();
        Map<Long, List<String>> tags = new HashMap<>();
        for (CalendarRows.TagRow tag : calendarDao.selectTagsForBookmarks(memberId, ids)) {
            tags.computeIfAbsent(tag.getBookmarkId(), k -> new ArrayList<>()).add(tag.getTagName());
        }
        List<CalendarResponses.Item> items = new ArrayList<>(page.size());
        for (CalendarRows.DayLinkRow row : page) {
            items.add(toItem(row, tags.getOrDefault(row.getBookmarkId(), List.of())));
        }
        return new CalendarResponses.DayLinksResponse(dateText, total, hostNormalizer.isAvailable(), items,
                nextCursor, hasMore);
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public CalendarResponses.DayFoldersResponse dayFolders(Long memberId, String rawDate, String query) {
        KstCalendar cal = calendar();
        LocalDate date = cal.requireDate(rawDate);
        KstCalendar.Period day = new KstCalendar.Period(date, date);
        List<CalendarRows.FolderCountRow> rows = calendarDao.selectDayFolderCounts(memberId, day.fromTs(),
                day.toTs(), TitleQueryNormalizer.normalize(query));
        long total = 0;
        List<CalendarResponses.FolderCount> folders = new ArrayList<>(rows.size());
        for (CalendarRows.FolderCountRow row : rows) {
            long count = row.getCount() == null ? 0 : row.getCount();
            total += count;
            folders.add(new CalendarResponses.FolderCount(row.getFolderId(), row.getFolderName(),
                    row.getFolderType(), count));
        }
        return new CalendarResponses.DayFoldersResponse(date.toString(), total, folders);
    }

    /**
     * @return true 본인 활성 폴더, false 없거나 삭제된 폴더(빈 결과 200)
     * @throws FolderException 타인 활성 폴더(403 F003)
     */
    private boolean folderAccessible(Long memberId, Long folderId) {
        Long owner = calendarDao.selectActiveFolderOwner(folderId);
        if (owner == null) {
            return false;
        }
        if (!Objects.equals(owner, memberId)) {
            throw new FolderException(FolderErrorCode.FOLDER_FORBIDDEN);
        }
        return true;
    }

    private CalendarResponses.Item toItem(CalendarRows.DayLinkRow row, List<String> tags) {
        String host = null;
        if (hostNormalizer.isAvailable()) {
            host = hostNormalizer.normalize(row.getBookmarkId(), row.getOriginalUrl()).host();
        }
        String title = row.getTitle();
        if (title == null || title.isBlank()) {
            title = row.getOriginalUrl();
        }
        OffsetDateTime kst = row.getCreatedAt().atZoneSameInstant(KstCalendar.ZONE).toOffsetDateTime();
        return new CalendarResponses.Item(row.getBookmarkId(), title, row.getOriginalUrl(), host, host,
                host == null ? null : row.getFaviconUrl(), ISO_OFFSET.format(kst),
                new CalendarResponses.Folder(row.getFolderId(), row.getFolderName(), row.getFolderType()),
                List.copyOf(tags));
    }
}
