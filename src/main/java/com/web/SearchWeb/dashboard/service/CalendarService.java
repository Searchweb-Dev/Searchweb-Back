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

    /**
     * 요청 시점의 KST 달력 범위 생성
     * - 매 요청마다 Clock 으로 다시 계산해 자정·월이 바뀌어도 오늘·최대 날짜가 갱신된다.
     */
    private KstCalendar calendar() {
        return KstCalendar.of(clock, properties.getServiceStartMonth());
    }

    /**
     * 달력 조회 범위 조회
     * - 오늘·이동 가능 기간을 서버 KST 기준으로 내려 프런트가 기기 시계에 의존하지 않게 한다.
     */
    public CalendarResponses.RangeResponse range() {
        KstCalendar cal = calendar();
        return new CalendarResponses.RangeResponse(KstCalendar.ZONE.getId(), cal.minDate().toString(),
                cal.maxDate().toString(), cal.today().toString());
    }

    /**
     * 기간별 날짜 요약 조회
     * - 기간은 KST 날짜 양끝 포함 최대 31일, 이동 가능 범위를 벗어나면 400 D001.
     * - 매칭 행 전체를 최신순으로 받아 날짜별 저장 수와 대표 사이트를 조립한다.
     */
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

    /**
     * 선택 날짜의 저장 링크 목록 조회 (최신순, 100건 단위)
     * - 커서는 요청 날짜의 KST 하루 구간 안의 값만 허용, 벗어나면 400 D002.
     * - 폴더 필터는 본인 폴더만 허용: 없거나 삭제된 폴더는 빈 결과, 타인 폴더는 403 F003.
     * - 총수와 목록을 같은 스냅샷(REPEATABLE READ)에서 읽어 서로 어긋나지 않게 한다.
     */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public CalendarResponses.DayLinksResponse dayLinks(Long memberId, String rawDate, String query, Long folderId,
                                                       String rawCursor) {
        KstCalendar cal = calendar();
        LocalDate date = cal.requireDate(rawDate);
        KstCalendar.Period day = new KstCalendar.Period(date, date);
        CalendarCursor cursor = null;
        if (rawCursor != null && !rawCursor.isEmpty()) {
            cursor = CalendarCursor.decode(rawCursor);
            // [핵심] 다른 날짜에서 만든 커서로 이 날짜 목록이 섞이지 않도록 하루 구간 밖 커서는 거부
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
        // [핵심] 100건+1 조회: 101번째 행이 있으면 다음 페이지가 있고, 커서는 이 페이지 마지막 행 기준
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

    /**
     * 선택 날짜의 폴더별 저장 수 조회 (폴더 칩)
     * - 폴더는 그 날짜에 가장 최근 저장한 순서, totalCount 는 폴더별 저장 수의 합.
     */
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
     * 폴더 필터 접근 확인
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

    /**
     * 목록 행을 응답 항목으로 변환
     * - 제목이 비어 있으면 원본 URL 로 대체하고, 저장 시각은 KST offset 으로 직렬화한다.
     * - 호스트를 확인할 수 없으면 파비콘도 내보내지 않는다(화면은 기본 아이콘).
     */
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
