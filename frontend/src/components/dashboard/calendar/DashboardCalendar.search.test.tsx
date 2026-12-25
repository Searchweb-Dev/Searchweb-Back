import React from 'react';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderWithIntl as render } from '@/test/renderWithIntl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError, fetchClient } from '@/lib/api/fetchClient';
import { useAuthStore } from '@/lib/store/authStore';
import { useCalendarSession } from '@/lib/calendar/session';
import { DashboardCalendar } from './DashboardCalendar';
import type { CalendarDay } from '@/lib/types/calendar';

// 작업99: 사용자 QA 피드백 2번 — 검색 결과 안내 A안(시안 v7 A) 회귀 방지
const push = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }), usePathname: () => '/dashboard' }));
jest.mock('@/lib/api/fetchClient', () => ({ ...jest.requireActual('@/lib/api/fetchClient'), fetchClient: jest.fn() }));
jest.mock('@/lib/api/bookmarkApi', () => ({ useRecordBookmarkView: () => ({ mutate: jest.fn() }) }));

const api = fetchClient as jest.Mock;
const RANGE = { timezone: 'Asia/Seoul', minDate: '2026-06-01', maxDate: '2026-11-30', today: '2026-11-22' };
// 검색 '아키' 결과: 7일·8건(오늘 22일은 0건). 25일은 미래라 서버가 숫자를 줘도 세지 않는다.
const HITS: Record<string, number> = {
  '2026-11-21': 2, '2026-11-20': 1, '2026-11-18': 1, '2026-11-15': 1, '2026-11-10': 1, '2026-11-05': 1, '2026-11-01': 1, '2026-11-25': 5,
};

function days(from: string, n: number, f: (date: string) => number): CalendarDay[] {
  const [y, m, d] = from.split('-').map(Number);
  return Array.from({ length: n }, (_, i) => {
    const date = new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10);
    return { date, count: f(date), sites: [], hasMoreSites: false };
  });
}
const queryOf = (url: string) => new URL(url, 'http://x').searchParams.get('query') ?? '';
const dateOf = (url: string) => /\/days\/(\d{4}-\d{2}-\d{2})\//.exec(url)?.[1] ?? '';
const item = (date: string, i: number) => ({
  bookmarkId: Number(date.replace(/-/g, '')) * 10 + i, title: `아키텍처 ${date} ${i}`, url: `https://a.test/${date}/${i}`, domain: 'a.test', host: 'a.test',
  faviconUrl: null, createdAt: `${date}T09:00:00+09:00`, folder: { folderId: 3, folderName: 'Work', folderType: 'CUSTOM' }, tags: [],
});

type Opts = { summary?: (url: string) => unknown; hits?: Record<string, number> };
function route(opts: Opts = {}) {
  const hits = opts.hits ?? HITS;
  const count = (url: string, date: string) => (queryOf(url) ? hits[date] ?? 0 : 3);
  api.mockImplementation((url: string) => {
    const run = () => {
      if (url === '/api/dashboard/calendar/range') return RANGE;
      if (url.includes('/summary')) {
        if (opts.summary && queryOf(url)) return opts.summary(url);
        const p = new URL(url, 'http://x').searchParams;
        const from = p.get('from')!;
        const n = Math.round((Date.parse(p.get('to')!) - Date.parse(from)) / 86400000) + 1;
        return { from, to: p.get('to'), hostsAvailable: true, days: days(from, n, (d) => count(url, d)) };
      }
      const date = dateOf(url);
      const n = count(url, date);
      if (url.includes('/folders')) return { date, totalCount: n, folders: n ? [{ folderId: 3, folderName: 'Work', folderType: 'CUSTOM', count: n }] : [] };
      if (url.includes('/links')) {
        return { date, totalCount: n, hostsAvailable: true, nextCursor: null, hasMore: false, items: Array.from({ length: n }, (_, i) => item(date, i)) };
      }
      throw new Error(`unexpected ${url}`);
    };
    try { return Promise.resolve(run()); } catch (e) { return Promise.reject(e); }
  });
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><DashboardCalendar /></QueryClientProvider>);
}
async function search(text: string) {
  fireEvent.change(screen.getByLabelText('링크 제목 검색'), { target: { value: text } });
  await waitFor(() => expect(api.mock.calls.some(([u]) => String(u).includes('/summary') && queryOf(String(u)) === text)).toBe(true));
}
const cell = (date: string) => document.querySelector(`[data-date="${date}"]`) as HTMLElement;
const linksCalls = () => api.mock.calls.map(([u]) => String(u)).filter((u) => u.includes('/links'));

beforeEach(() => {
  api.mockReset();
  push.mockReset();
  useCalendarSession.setState({ epoch: 0, blocked: false });
  useAuthStore.setState({ member: { memberId: 1, name: 'a', email: 'a', role: 'ROLE_USER' }, accessToken: 't' });
});

test('A: summary line, dashed empty selection, jump list (newest first, ≤6), muted 0건 header', async () => {
  route();
  renderPage();
  await screen.findAllByTestId('link-card');
  expect(screen.queryByTestId('search-summary')).not.toBeInTheDocument();
  expect(cell('2026-11-22')).not.toHaveAttribute('data-sel-empty');
  await search('아키');
  const sum = await screen.findByTestId('search-summary');
  expect(sum).toHaveTextContent('\u2018아키\u2019 이 달 8건 · 7일'); // 미래 25일(5건) 제외, 따옴표 ‘ ’
  expect(screen.getByTestId('search-summary-hint')).toHaveTextContent('숫자가 있는 날짜를 누르면 그 날짜의 결과를 봅니다');
  expect(screen.getByTestId('search-summary-hint').className).toContain('ml-auto'); // 넓은 폭: 오른쪽 끝
  // 요약 줄은 요일 머리(격자) 위
  expect(sum.compareDocumentPosition(screen.getByRole('grid')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(cell('2026-11-22')).toHaveAttribute('aria-selected', 'true');
  expect(cell('2026-11-22')).toHaveAttribute('data-sel-empty', 'true');
  expect(cell('2026-11-22').className).toContain('border-dashed');
  expect(cell('2026-11-22').className).not.toContain('bg-violet-50');
  expect(within(cell('2026-11-22')).getByTestId('count').className).toContain('invisible');
  const empty = await screen.findByTestId('list-search-jump');
  expect(empty).toHaveTextContent('11월 22일에는 \u2018아키\u2019 검색 결과가 없습니다');
  expect(empty).toHaveTextContent('이 달 결과가 있는 날짜 (최신순)');
  const subtitle = within(empty).getByText('이 달 결과가 있는 날짜 (최신순)');
  expect(subtitle.className.split(' ')).toContain('mt-5'); // 가격 5(20px) → 검색 안내 첫 줄과의 간격
  expect(empty.querySelectorAll('strong')).toHaveLength(1);
  expect(empty.querySelectorAll('strong + span')).toHaveLength(1); // 안내 두 줄 구조 유지
  const jumps = within(empty).getAllByTestId('search-jump');
  expect(jumps.map((b) => b.textContent)).toEqual([
    '11월 21일 (토)2건', '11월 20일 (금)1건', '11월 18일 (수)1건', '11월 15일 (일)1건', '11월 10일 (화)1건', '11월 5일 (목)1건',
  ]);
  // 7개 → 6개 + `+1일 더 보기`, 펼치면 전부·`접기`
  const more = within(empty).getByTestId('search-jump-more');
  expect(more).toHaveTextContent('+1일 더 보기');
  expect(more).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(more);
  expect(within(empty).getAllByTestId('search-jump')).toHaveLength(7);
  expect(more).toHaveTextContent('접기');
  expect(within(empty).getByTestId('search-jump-list').className).toContain('max-h-[108px]');
  fireEvent.click(more);
  expect(within(empty).getAllByTestId('search-jump')).toHaveLength(6);
  expect(within(empty).getByRole('button', { name: '검색어 지우기' })).toBeInTheDocument();
  expect(screen.getByTestId('list-total')).toHaveTextContent('0건');
  expect(screen.getByTestId('list-total').className).not.toContain('text-violet-700');
  // 결과가 있는 칸은 기존 표시 그대로
  expect(cell('2026-11-21')).not.toHaveAttribute('data-sel-empty');
});

test('A: long query is shown as 20 chars + … in the new texts', async () => {
  const long = '가나다라마바사아자차카타파하가나다라마바사아'; // 22자
  route({ hits: { '2026-11-21': 1 } });
  renderPage();
  await screen.findAllByTestId('link-card');
  await search(long);
  const shown = `\u2018${Array.from(long).slice(0, 20).join('')}…\u2019`;
  expect(await screen.findByTestId('search-summary')).toHaveTextContent(`${shown} 이 달 1건 · 1일`);
  expect(await screen.findByTestId('list-search-jump')).toHaveTextContent(`11월 22일에는 ${shown} 검색 결과가 없습니다`);
  expect(screen.queryByTestId('search-jump-more')).not.toBeInTheDocument();
});

test('A: jump selects that date like a cell click — folder filter reset, list refetched, focus on the new cell', async () => {
  route();
  renderPage();
  await screen.findAllByTestId('link-card');
  await search('아키');
  fireEvent.click(cell('2026-11-21'));
  await screen.findAllByTestId('link-card');
  fireEvent.click(await screen.findByRole('button', { name: /Work/ }));
  await waitFor(() => expect(linksCalls().some((u) => u.includes('2026-11-21') && u.includes('folderId=3'))).toBe(true));
  fireEvent.click(cell('2026-11-22'));
  const jumps = await screen.findAllByTestId('search-jump');
  const before = linksCalls().length;
  fireEvent.click(jumps[0]);
  await waitFor(() => expect(cell('2026-11-21')).toHaveAttribute('aria-selected', 'true'));
  await waitFor(() => expect(document.activeElement).toBe(cell('2026-11-21')));
  expect(cell('2026-11-21')).toHaveAttribute('tabindex', '0');
  expect(await screen.findAllByTestId('link-card')).toHaveLength(2);
  const after = linksCalls().slice(before);
  expect(after.some((u) => u.includes('/days/2026-11-21/links'))).toBe(true);
  expect(after.every((u) => !u.includes('folderId='))).toBe(true);
  expect(screen.getByRole('button', { name: /전체/ })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByTestId('list-search-jump')).not.toBeInTheDocument();
  expect(screen.getByTestId('search-summary')).toBeInTheDocument(); // 선택 날짜가 바뀌어도 기간 요약 유지
  expect((screen.getByLabelText('링크 제목 검색') as HTMLInputElement).value).toBe('아키'); // 검색어 유지
});

test.each([
  ['error', () => { throw new ApiError({ message: 'x', status: 500 }); }],
  ['forbidden', () => { throw new ApiError({ message: 'x', status: 403 }); }],
  ['loading', () => new Promise(() => undefined)],
])('A: summary %s → no summary numbers, no dashed selection, plain search-empty list', async (_n, summary) => {
  route({ summary });
  renderPage();
  await screen.findAllByTestId('link-card');
  await search('아키');
  await screen.findByTestId('list-search-empty');
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
  expect(screen.queryByTestId('search-summary')).not.toBeInTheDocument();
  expect(screen.queryByTestId('list-search-jump')).not.toBeInTheDocument();
  expect(cell('2026-11-22')).not.toHaveAttribute('data-sel-empty');
});

test('A: whole period 0 results keeps the existing period-empty notice', async () => {
  route({ hits: {} });
  renderPage();
  await screen.findAllByTestId('link-card');
  await search('없는단어');
  expect(await screen.findByTestId('period-empty')).toHaveTextContent('이 기간에 검색 결과가 없습니다');
  expect(await screen.findByTestId('list-search-empty')).toHaveTextContent('검색 결과가 없습니다');
  expect(screen.queryByTestId('search-summary')).not.toBeInTheDocument();
  expect(screen.queryByTestId('list-search-jump')).not.toBeInTheDocument();
});

test('A: week view uses the number-free week sentence and week scope for jumps', async () => {
  route();
  renderPage();
  await screen.findAllByTestId('link-card');
  fireEvent.click(screen.getByRole('button', { name: /주간/ }));
  await waitFor(() => expect(screen.getAllByRole('gridcell')).toHaveLength(7));
  await search('아키');
  const sum = await screen.findByTestId('search-summary');
  expect(sum).toHaveTextContent('\u2018아키\u2019 검색 중 · 아래 주간 요약도 검색 결과만 셉니다');
  expect(sum.textContent).not.toMatch(/\d+건/);
  const empty = await screen.findByTestId('list-search-jump');
  expect(empty).toHaveTextContent('이 주 결과가 있는 날짜 (최신순)');
  expect(within(empty).getAllByTestId('search-jump').map((b) => b.textContent)).toEqual(['11월 21일 (토)2건', '11월 20일 (금)1건', '11월 18일 (수)1건']);
});

// 좁음(안쪽 폭 < 520): 요약 안내는 항상 다음 줄·들여쓰기 26 (인계서 v1.3 §1)
let observedWidth = 1200;
class FakeResizeObserver {
  constructor(private cb: ResizeObserverCallback) {}
  observe() { this.cb([{ contentRect: { width: observedWidth } } as ResizeObserverEntry], this as unknown as ResizeObserver); }
  disconnect() {}
  unobserve() {}
}
test('A: narrow width puts the hint on its own indented line', async () => {
  observedWidth = 358;
  (global as unknown as { ResizeObserver: unknown }).ResizeObserver = FakeResizeObserver;
  try {
    route();
    renderPage();
    await screen.findAllByTestId('link-card');
    await search('아키');
    expect(await screen.findByTestId('search-summary')).toHaveAttribute('data-narrow', 'true');
    const hint = screen.getByTestId('search-summary-hint');
    expect(hint.className.split(' ')).toEqual(expect.arrayContaining(['basis-full', 'pl-[26px]']));
    expect(hint.className).not.toContain('ml-auto');
  } finally {
    delete (global as unknown as { ResizeObserver?: unknown }).ResizeObserver;
  }
});
