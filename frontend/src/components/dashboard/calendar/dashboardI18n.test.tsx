/**
 * 대시보드 달력 영어 지원 시험 (명세 2.3·2.5절, 설계 3.9·4.3·4.4절, 11.1절 — 단위 ④)
 * - S3: 영어 렌더(정상·로딩·오류·권한 없음·빈 상태·검색·더 보기·달 선택·주간 요약)에 한글 없음
 * - 서식: 월 제목·요일·목록 머리·개수 복수형·주간 요약(값과 단위 분리)·달 선택 2026/Dec
 * - Today 배지 대체(en만 컨테이너 쿼리), KST 안내(en만), HelpTip 라벨
 * - 전환 상태 유지: 달 선택 패널·검색어 유지, 재조회 없음
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError, fetchClient } from '@/lib/api/fetchClient';
import { useAuthStore } from '@/lib/store/authStore';
import { useCalendarSession } from '@/lib/calendar/session';
import type { CalendarDay } from '@/lib/types/calendar';
import { IntlWrapper } from '@/test/renderWithIntl';
import { expectNoHangul } from '@/test/expectNoHangul';
import { I18nProvider } from '@/i18n/I18nProvider';
import { LocaleSwitch } from '@/components/layout/LocaleSwitch';
import { pickLocale } from '@/test/localeSwitch';
import { HelpTip } from '@/components/ui/HelpTip';
import { koMessages, type Messages } from '@/i18n/messages';
import { enMessages } from '@/i18n/messages/en';
import type { AppLocale } from '@/i18n/config';
import { resetLocaleStoreForTest } from '@/i18n/localeStore';
import { DashboardCalendar, monthCellName } from './DashboardCalendar';
import { dayAccessibleName, TODAY_BADGE_MIN_PX } from './CalendarGrid';

const push = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }), usePathname: () => '/dashboard' }));
jest.mock('@/lib/api/fetchClient', () => ({ ...jest.requireActual('@/lib/api/fetchClient'), fetchClient: jest.fn() }));
jest.mock('@/lib/api/bookmarkApi', () => ({ useRecordBookmarkView: () => ({ mutate: jest.fn() }) }));

const api = fetchClient as jest.Mock;
const RANGE = { timezone: 'Asia/Seoul', minDate: '2026-06-01', maxDate: '2026-11-30', today: '2026-11-22' };

function days(from: string, n: number, f: (date: string) => Partial<CalendarDay> = () => ({})): CalendarDay[] {
  const [y, m, d] = from.split('-').map(Number);
  return Array.from({ length: n }, (_, i) => {
    const date = new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10);
    return { date, count: 0, sites: [], hasMoreSites: false, ...f(date) };
  });
}

type Handler = (url: string) => unknown;
function route(handlers: Record<string, Handler>) {
  api.mockImplementation((url: string) => {
    for (const [prefix, h] of Object.entries(handlers)) {
      if (url.startsWith(prefix) || url.includes(prefix)) {
        try {
          const v = h(url);
          return v instanceof Promise ? v : Promise.resolve(v);
        } catch (e) {
          return Promise.reject(e);
        }
      }
    }
    return Promise.reject(new Error(`unexpected ${url}`));
  });
}

const fail = (status: number) => () => { throw new ApiError({ message: '서버 한국어 문구', status }); };

const COUNTS: Record<string, number> = {
  '2026-11-16': 2, '2026-11-18': 5, '2026-11-21': 3, // 이번 주 합계 10 → 일평균 1.4, 최다 Wed 5, 저장한 요일 3 / 7
  '2026-11-03': 1234,
};

function summaryFrom(counts: Record<string, number>): Handler {
  return (url) => {
    const p = new URL(url, 'http://x').searchParams;
    const from = p.get('from')!;
    const to = p.get('to')!;
    const n = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
    return { from, to, hostsAvailable: true, days: days(from, n, (date) => (counts[date] ? { count: counts[date] } : {})) };
  };
}

const okHandlers = (over: Record<string, Handler> = {}): Record<string, Handler> => ({
  '/api/dashboard/calendar/range': () => RANGE,
  '/summary': summaryFrom(COUNTS),
  '/folders': () => ({ date: '2026-11-22', totalCount: 2, folders: [
    { folderId: 3, folderName: 'Work', folderType: 'CUSTOM', count: 1 },
    { folderId: 4, folderName: '미분류', folderType: 'UNORGANIZED', count: 1 }] }),
  '/links': () => ({ date: '2026-11-22', totalCount: 2, hostsAvailable: true, nextCursor: null, hasMore: false, items: [
    { bookmarkId: 10, title: 'Spring Guide', url: 'https://spring.test/a', domain: 'spring.test', host: 'spring.test', faviconUrl: null,
      createdAt: '2026-11-22T09:05:00+09:00', folder: { folderId: 3, folderName: 'Work', folderType: 'CUSTOM' }, tags: ['a', 'b', 'c', 'd'] },
    { bookmarkId: 11, title: 'Other', url: 'https://o.test/', domain: null, host: null, faviconUrl: null,
      createdAt: '2026-11-22T00:00:00+09:00', folder: { folderId: 4, folderName: '미분류', folderType: 'UNORGANIZED' }, tags: [] }] }),
  ...over,
});

function renderDashboard(locale: AppLocale = 'en') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <IntlWrapper locale={locale}><DashboardCalendar /></IntlWrapper>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  api.mockReset();
  push.mockReset();
  useCalendarSession.setState({ epoch: 0, blocked: false });
  useAuthStore.setState({ member: { memberId: 1, name: 'a', email: 'a', role: 'ROLE_USER' }, accessToken: 't' });
});

describe('영어 정상 화면 (AC-04a·06a·06b, S3)', () => {
  test('월간: 탭·툴바·월 제목·요일·Today·목록 머리·개수·칩·카드, 한글 0건', async () => {
    route(okHandlers());
    const { container } = renderDashboard();
    expect(screen.getByRole('tab', { name: 'Calendar' })).toBeInTheDocument();
    const busy = await screen.findByRole('gridcell', { name: /Tuesday, November 3, 2026, 1,234 links/ });
    expect(within(busy).getByTestId('count')).toHaveTextContent('1,234');
    expect(screen.getByRole('gridcell', { name: /Sunday, November 22, 2026, 0 links, today, selected/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /November 2026/ })).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    expect(screen.getByRole('button', { name: 'Today' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Month/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Week/ })).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Search link titles')).toBeInTheDocument();

    const chips = await screen.findByTestId('chips');
    expect(within(chips).getAllByTestId('chip-label').map((c) => c.textContent)).toEqual(['All', 'Work', 'Unsorted']);
    const cards = await screen.findAllByTestId('link-card');
    expect(within(cards[1]).getByTestId('card-folder')).toHaveTextContent('Unsorted');
    expect(within(cards[0]).getByRole('link', { name: 'Spring Guide (opens in a new tab)' })).toBeInTheDocument();
    expect(within(cards[0]).getByLabelText('Saved at 09:05 KST')).toBeInTheDocument();
    fireEvent.click(within(cards[0]).getByRole('button', { name: '+1' }));
    expect(within(cards[0]).getByRole('button', { name: 'Show less' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /Sun, Nov 22/ })).toBeInTheDocument();
    expect(screen.getByTestId('list-total')).toHaveTextContent('2 links');

    expectNoHangul(container);
  });

  test('목록 개수 단수형 1 link, 0 links', async () => {
    route(okHandlers({
      '/links': () => ({ date: '2026-11-22', totalCount: 1, hostsAvailable: true, nextCursor: null, hasMore: false, items: [
        { bookmarkId: 10, title: 'Spring Guide', url: 'https://spring.test/a', domain: 'spring.test', host: 'spring.test', faviconUrl: null,
          createdAt: '2026-11-22T09:05:00+09:00', folder: { folderId: 3, folderName: 'Work', folderType: 'CUSTOM' }, tags: [] }] }),
    }));
    renderDashboard();
    expect(await screen.findByTestId('list-total')).toHaveTextContent(/^1 link$/);
  });

  test('주간: 제목·주간 요약 라벨과 값·단위 분리(값 칸 숫자만)', async () => {
    route(okHandlers());
    const { container } = renderDashboard();
    await screen.findAllByTestId('link-card');
    fireEvent.click(screen.getByRole('button', { name: /Week/ }));
    expect(await screen.findByRole('button', { name: /Nov 16 – 22, 2026/ })).toBeInTheDocument();
    const summary = await screen.findByTestId('week-summary');
    const cards = within(summary).getAllByRole('definition');
    const labels = within(summary).getAllByRole('term').map((t) => t.textContent?.replace(/^[a-z_]+/, ''));
    expect(labels).toEqual(['Saved this week', 'Daily average', 'Busiest day', 'Active days']);
    const parts = cards.map((dd) => Array.from(dd.children).map((c) => c.textContent));
    expect(parts).toEqual([['10', 'links'], ['1.4', 'links'], ['Wed · 5 links'], ['3 / 7', 'days']]);
    expectNoHangul(container);
  });

  test('주간 요약 단수형: 1 link · Wed · 1 link · 1 / 7 days', async () => {
    route(okHandlers({ '/summary': summaryFrom({ '2026-11-18': 1 }) }));
    renderDashboard();
    await screen.findAllByTestId('link-card');
    fireEvent.click(screen.getByRole('button', { name: /Week/ }));
    const summary = await screen.findByTestId('week-summary');
    const parts = within(summary).getAllByRole('definition').map((dd) => Array.from(dd.children).map((c) => c.textContent));
    expect(parts).toEqual([['1', 'link'], ['0.1', 'links'], ['Wed · 1 link'], ['1 / 7', 'days']]);
  });

  test('아직 지나지 않은 주 안내', async () => {
    route(okHandlers({ '/api/dashboard/calendar/range': () => ({ ...RANGE, maxDate: '2026-12-31' }) }));
    renderDashboard();
    await screen.findAllByTestId('link-card');
    fireEvent.click(screen.getByRole('button', { name: /Week/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Next period' }));
    expect(await screen.findByTestId('week-summary-not-yet')).toHaveTextContent("This week hasn't started yet");
  });

  test('달 선택 패널: 연도 2026 · 달 Dec, 안내 영어', async () => {
    route(okHandlers());
    renderDashboard();
    await screen.findAllByTestId('link-card');
    fireEvent.click(screen.getByRole('button', { name: /November 2026/ }));
    const dialog = screen.getByRole('dialog', { name: 'Choose month' });
    expect(within(dialog).getByText('2026')).toBeInTheDocument();
    const cells = within(dialog).getAllByRole('gridcell');
    expect(cells.map((c) => c.textContent)).toEqual(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
    expect(within(dialog).getByText('Arrow keys move · PgUp/PgDn year · Enter · Esc')).toBeInTheDocument();
    expectNoHangul(dialog);
  });
});

describe('영어 상태 화면 (로딩·오류·권한 없음·빈 상태, S3)', () => {
  test('range 로딩', async () => {
    api.mockImplementation(() => new Promise(() => undefined));
    const { container } = renderDashboard();
    expect(await screen.findByTestId('range-loading')).toHaveTextContent('Loading daily counts…');
    expectNoHangul(container);
  });

  test('range 오류: Try again', async () => {
    route({ '/api/dashboard/calendar/range': fail(400) });
    const { container } = renderDashboard();
    const notice = await screen.findByTestId('range-error');
    expect(notice).toHaveTextContent("Couldn't load the calendar.");
    expect(within(notice).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expectNoHangul(container);
  });

  test('range 권한 없음: Back to My Links', async () => {
    route({ '/api/dashboard/calendar/range': fail(403) });
    const { container } = renderDashboard();
    const notice = await screen.findByTestId('range-forbidden');
    expect(within(notice).getByRole('button', { name: 'Back to My Links' })).toBeInTheDocument();
    expectNoHangul(container);
  });

  test('401: 로그인 이동 안내', async () => {
    route({ '/api/dashboard/calendar/range': fail(401) });
    const { container } = renderDashboard();
    expect(await screen.findByTestId('auth-blocked')).toBeInTheDocument();
    expectNoHangul(container);
  });

  test('집계·칩·목록 오류', async () => {
    route(okHandlers({ '/summary': fail(400), '/folders': fail(400), '/links': fail(400) }));
    const { container } = renderDashboard();
    expect(await screen.findByTestId('summary-error')).toBeInTheDocument();
    expect(await screen.findByTestId('chips-error')).toBeInTheDocument();
    expect(await screen.findByTestId('list-error')).toBeInTheDocument();
    expectNoHangul(container);
  });

  test('집계·칩 권한 없음 → 목록 위 복귀 안내', async () => {
    route(okHandlers({ '/summary': fail(403), '/folders': fail(403) }));
    const { container } = renderDashboard();
    expect(await screen.findByTestId('summary-forbidden')).toBeInTheDocument();
    expect(await screen.findByTestId('chips-forbidden')).toBeInTheDocument();
    expect(await screen.findByTestId('list-other-forbidden')).toBeInTheDocument();
    expectNoHangul(container);
  });

  test('목록 권한 없음', async () => {
    route(okHandlers({ '/links': fail(403) }));
    const { container } = renderDashboard();
    expect(await screen.findByTestId('list-forbidden')).toBeInTheDocument();
    expectNoHangul(container);
  });

  test('빈 기간·빈 날짜', async () => {
    route(okHandlers({
      '/summary': summaryFrom({}),
      '/folders': () => ({ date: '2026-11-22', totalCount: 0, folders: [] }),
      '/links': () => ({ date: '2026-11-22', totalCount: 0, hostsAvailable: true, nextCursor: null, hasMore: false, items: [] }),
    }));
    const { container } = renderDashboard();
    expect(await screen.findByTestId('period-empty')).toHaveTextContent('No links saved in this period');
    expect(await screen.findByTestId('list-day-empty')).toHaveTextContent('No links saved on this date');
    expectNoHangul(container);
  });

  test('폴더 칩 선택 후 빈 목록: Show all', async () => {
    let folderFilter = false;
    route(okHandlers({
      '/links': (url) => {
        folderFilter = url.includes('folderId=');
        return { date: '2026-11-22', totalCount: 0, hostsAvailable: true, nextCursor: null, hasMore: false, items: [] };
      },
    }));
    const { container } = renderDashboard();
    const chips = await screen.findByTestId('chips');
    fireEvent.click(within(chips).getByRole('button', { name: /Work/ }));
    const empty = await screen.findByTestId('list-folder-empty');
    expect(folderFilter).toBe(true);
    expect(empty).toHaveTextContent("No links in the 'Work' folder");
    expect(within(empty).getByRole('button', { name: 'Show all' })).toBeInTheDocument();
    expectNoHangul(container);
  });

  test('더 보기 버튼·자동 불러오기 안내', async () => {
    route(okHandlers({
      '/links': () => ({ date: '2026-11-22', totalCount: 5, hostsAvailable: true, nextCursor: 'c1', hasMore: true, items: [
        { bookmarkId: 10, title: 'Spring Guide', url: 'https://spring.test/a', domain: 'spring.test', host: 'spring.test', faviconUrl: null,
          createdAt: '2026-11-22T09:05:00+09:00', folder: { folderId: 3, folderName: 'Work', folderType: 'CUSTOM' }, tags: [] }] }),
    }));
    const { container } = renderDashboard();
    expect(await screen.findByTestId('more-button')).toHaveTextContent('Show more (1 / 5)');
    expect(screen.getByText('Scrolling down also loads more')).toBeInTheDocument();
    expectNoHangul(container);
  });

  test('추가 조회 실패: 유지 안내·Try loading more', async () => {
    route(okHandlers({
      '/links': (url) => {
        if (url.includes('cursor=')) throw new ApiError({ message: '서버 한국어 문구', status: 400 });
        return { date: '2026-11-22', totalCount: 5, hostsAvailable: true, nextCursor: 'c1', hasMore: true, items: [
          { bookmarkId: 10, title: 'Spring Guide', url: 'https://spring.test/a', domain: 'spring.test', host: 'spring.test', faviconUrl: null,
            createdAt: '2026-11-22T09:05:00+09:00', folder: { folderId: 3, folderName: 'Work', folderType: 'CUSTOM' }, tags: [] }] };
      },
    }));
    const { container } = renderDashboard();
    fireEvent.click(await screen.findByTestId('more-button'));
    const err = await screen.findByTestId('more-error');
    expect(err).toHaveTextContent("Couldn't load more links. The 1 link above stays as it is.");
    expect(within(err).getByRole('button', { name: 'Try loading more' })).toBeInTheDocument();
    expectNoHangul(container);
  });
});

describe('영어 검색 (S3, +N more days)', () => {
  const SEARCH_COUNTS: Record<string, number> = {
    '2026-11-02': 1, '2026-11-04': 1, '2026-11-06': 1, '2026-11-09': 1,
    '2026-11-11': 1, '2026-11-13': 1, '2026-11-17': 1, '2026-11-20': 2,
  };

  test('월간 검색 요약 줄·날짜 바로가기·Clear search', async () => {
    route(okHandlers({
      '/summary': (url) => (url.includes('query=') ? summaryFrom(SEARCH_COUNTS)(url) : summaryFrom(COUNTS)(url)),
      '/links': () => ({ date: '2026-11-22', totalCount: 0, hostsAvailable: true, nextCursor: null, hasMore: false, items: [] }),
      '/folders': () => ({ date: '2026-11-22', totalCount: 0, folders: [] }),
    }));
    const { container } = renderDashboard();
    await screen.findByTestId('list-day-empty');
    fireEvent.change(screen.getByPlaceholderText('Search link titles'), { target: { value: 'guide' } });
    const line = await screen.findByTestId('search-summary', {}, { timeout: 2000 });
    expect(line).toHaveTextContent('‘guide’: 9 links on 8 days this month');
    expect(within(line).getByTestId('search-summary-hint')).toHaveTextContent('Tap a date with a number to see its results');
    const jump = await screen.findByTestId('list-search-jump');
    expect(jump).toHaveTextContent('No results for ‘guide’ on Nov 22');
    expect(jump).toHaveTextContent('Dates with results this month (newest first)');
    expect(within(jump).getAllByTestId('search-jump')[0]).toHaveTextContent('Fri, Nov 202 links');
    expect(within(jump).getByTestId('search-jump-more')).toHaveTextContent('+2 more days');
    expect(within(jump).getByRole('button', { name: 'Clear search' })).toBeInTheDocument();
    // 내부 QA R-03: 목록 머리도 요약 줄과 같은 둥근 따옴표(‘ ’)
    expect(screen.getByText('Titles containing ‘guide’')).toBeInTheDocument();
    expect(screen.queryByText("Titles containing 'guide'")).toBeNull();
    expectNoHangul(container);
  });

  test('내부 QA R-03 ko: 목록 머리 기존 곧은 따옴표 그대로', async () => {
    route(okHandlers({
      '/summary': (url) => (url.includes('query=') ? summaryFrom(SEARCH_COUNTS)(url) : summaryFrom(COUNTS)(url)),
      '/links': () => ({ date: '2026-11-22', totalCount: 0, hostsAvailable: true, nextCursor: null, hasMore: false, items: [] }),
      '/folders': () => ({ date: '2026-11-22', totalCount: 0, folders: [] }),
    }));
    renderDashboard('ko');
    await screen.findByTestId('list-day-empty');
    fireEvent.change(screen.getByPlaceholderText('링크 제목 검색'), { target: { value: 'guide' } });
    await screen.findByTestId('search-summary', {}, { timeout: 2000 });
    expect(screen.getByText("제목에 'guide' 포함")).toBeInTheDocument();
  });

  test('주간 검색 문구·검색 결과 없음', async () => {
    route(okHandlers({
      '/summary': (url) => (url.includes('query=') ? summaryFrom({ '2026-11-20': 1 })(url) : summaryFrom(COUNTS)(url)),
      '/links': () => ({ date: '2026-11-22', totalCount: 0, hostsAvailable: true, nextCursor: null, hasMore: false, items: [] }),
      '/folders': () => ({ date: '2026-11-22', totalCount: 0, folders: [] }),
    }));
    const { container } = renderDashboard();
    await screen.findByTestId('list-day-empty');
    fireEvent.click(screen.getByRole('button', { name: /Week/ }));
    fireEvent.change(screen.getByPlaceholderText('Search link titles'), { target: { value: 'guide' } });
    const line = await screen.findByTestId('search-summary', {}, { timeout: 2000 });
    expect(line).toHaveTextContent('Searching ‘guide’ · The weekly summary below counts search results only');
    expect(await screen.findByTestId('list-search-jump')).toHaveTextContent('Dates with results this week (newest first)');
    expectNoHangul(container);
  });

  test('기간 검색 결과 없음', async () => {
    route(okHandlers({
      '/summary': summaryFrom({}),
      '/links': () => ({ date: '2026-11-22', totalCount: 0, hostsAvailable: true, nextCursor: null, hasMore: false, items: [] }),
      '/folders': () => ({ date: '2026-11-22', totalCount: 0, folders: [] }),
    }));
    const { container } = renderDashboard();
    await screen.findByTestId('list-day-empty');
    fireEvent.change(screen.getByPlaceholderText('Search link titles'), { target: { value: 'zzz' } });
    expect(await screen.findByTestId('list-search-empty', {}, { timeout: 2000 })).toHaveTextContent('No search results');
    expect(await screen.findByTestId('period-empty')).toHaveTextContent('No search results in this period');
    expectNoHangul(container);
  });
});

describe('Today 배지 대체(D-16)·KST 안내(Q-06)', () => {
  test('en: 배지 Today + 컨테이너 쿼리, 좁은 칸 밑줄 대체 클래스, KST 안내 버튼', async () => {
    route(okHandlers());
    renderDashboard('en');
    const cell = await screen.findByRole('gridcell', { name: /today/ });
    const badge = within(cell).getByText('Today');
    expect(badge.className).toMatch(/hidden/);
    expect(badge.className).toContain(`@min-[${TODAY_BADGE_MIN_PX}px]:inline`);
    const row = badge.parentElement!;
    expect(row.className).toMatch(/@container/);
    const date = within(row).getByText('22');
    expect(date.className).toContain(`@max-[${TODAY_BADGE_MIN_PX}px]:underline`);
    const help = screen.getByTestId('kst-help');
    expect(help).toHaveAttribute('aria-label', 'Show details');
  });

  test('ko: 배지 오늘 그대로(컨테이너 쿼리 없음), KST 안내 없음', async () => {
    route(okHandlers());
    renderDashboard('ko');
    const cell = await screen.findByRole('gridcell', { name: /오늘, 선택됨/ });
    const badge = within(cell).getByText('오늘');
    expect(badge.className).not.toMatch(/@min-|hidden/);
    expect(badge.parentElement!.className).not.toMatch(/@container/);
    expect(screen.queryByTestId('kst-help')).toBeNull();
  });

  test('KST 안내 문구(열었을 때)', async () => {
    route(okHandlers());
    renderDashboard('en');
    await screen.findAllByTestId('link-card');
    fireEvent.click(screen.getByTestId('kst-help'));
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Dates and times are shown in Korea Standard Time (KST, UTC+9).');
  });

  test('HelpTip 기본 라벨: en Show details · ko 설명 보기', () => {
    const { rerender } = render(<IntlWrapper locale="en"><HelpTip content="x" testId="h" /></IntlWrapper>);
    expect(screen.getByTestId('h')).toHaveAttribute('aria-label', 'Show details');
    rerender(<IntlWrapper locale="ko"><HelpTip content="x" testId="h" /></IntlWrapper>);
    expect(screen.getByTestId('h')).toHaveAttribute('aria-label', '설명 보기');
  });
});

describe('낭독 이름 함수: ko 기본값 무변경', () => {
  test('monthCellName·dayAccessibleName 기본은 한국어 그대로', () => {
    expect(monthCellName('2026-11-01', RANGE)).toBe('2026년 11월, 이번 달');
    expect(dayAccessibleName('2026-11-21', RANGE, { date: '2026-11-21', count: 3, sites: [], hasMoreSites: false }, 'ok', false, true))
      .toBe('2026년 11월 21일 토요일, 검색 결과 3건');
  });
});

describe('대시보드 전환 상태 유지 (D-05, AC-03c)', () => {
  beforeEach(() => resetLocaleStoreForTest());

  test('달 선택 패널 열림·검색어 유지, 같은 DOM 노드, 재조회 없음', async () => {
    const control: { releaseEn: () => void } = { releaseEn: () => undefined };
    const loader = jest.fn((locale: AppLocale) => (locale === 'en'
      ? new Promise<Messages>((resolve) => { control.releaseEn = () => resolve(enMessages as Messages); })
      : Promise.resolve(koMessages)));
    route(okHandlers());
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    render(
      <QueryClientProvider client={client}>
        <I18nProvider loadMessages={loader}>
          <LocaleSwitch variant="app-header" />
          <DashboardCalendar />
        </I18nProvider>
      </QueryClientProvider>,
    );
    await screen.findAllByTestId('link-card');
    const search = screen.getByPlaceholderText('링크 제목 검색') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'Spr' } });
    await waitFor(() => expect(api.mock.calls.some(([u]: [string]) => u.includes('query=Spr'))).toBe(true));
    await screen.findAllByTestId('link-card');
    fireEvent.click(screen.getByRole('button', { name: /2026년 11월/ }));
    const dialog = screen.getByRole('dialog', { name: '달 선택' });
    const callsBefore = api.mock.calls.length;

    pickLocale('English');
    expect(screen.getByRole('dialog', { name: '달 선택' })).toBe(dialog);
    await act(async () => { control.releaseEn(); });
    await screen.findByRole('button', { name: 'Language' });

    expect(screen.getByRole('dialog', { name: 'Choose month' })).toBe(dialog);
    expect(screen.getByPlaceholderText('Search link titles')).toBe(search);
    expect(search.value).toBe('Spr');
    expect(api.mock.calls.length).toBe(callsBefore);
  });
});
