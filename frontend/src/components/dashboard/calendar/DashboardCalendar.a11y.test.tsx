import React from 'react';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderWithIntl as render } from '@/test/renderWithIntl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError, fetchClient } from '@/lib/api/fetchClient';
import { useAuthStore } from '@/lib/store/authStore';
import { useCalendarSession } from '@/lib/calendar/session';
import { DashboardCalendar, monthCellName } from './DashboardCalendar';
import type { CalendarDay } from '@/lib/types/calendar';

// 작업83: 실제 화면 QA(81) 결함 N02·N03·N04·N07~N11·C08 회귀 방지 — 키보드·접근성·모바일 시트·낭독
const push = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }), usePathname: () => '/dashboard' }));
jest.mock('@/lib/api/fetchClient', () => ({ ...jest.requireActual('@/lib/api/fetchClient'), fetchClient: jest.fn() }));
jest.mock('@/lib/api/bookmarkApi', () => ({ useRecordBookmarkView: () => ({ mutate: jest.fn() }) }));

const api = fetchClient as jest.Mock;
const RANGE = { timezone: 'Asia/Seoul', minDate: '2026-06-01', maxDate: '2026-11-30', today: '2026-11-22' };

// 폭 판정용 ResizeObserver 대역: 관찰 즉시 지정 폭을 알린다
let observedWidth = 1228;
class FakeResizeObserver {
  constructor(private cb: ResizeObserverCallback) {}
  observe() { this.cb([{ contentRect: { width: observedWidth } } as ResizeObserverEntry], this as unknown as ResizeObserver); }
  disconnect() {}
  unobserve() {}
}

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
        try { return Promise.resolve(h(url)); } catch (e) { return Promise.reject(e); }
      }
    }
    return Promise.reject(new Error(`unexpected ${url}`));
  });
}

const forbidden = () => { throw new ApiError({ message: 'x', status: 403 }); };
const okHandlers = (): Record<string, Handler> => ({
  '/api/dashboard/calendar/range': () => RANGE,
  '/summary': (url) => {
    const p = new URL(url, 'http://x').searchParams;
    const from = p.get('from')!;
    const n = Math.round((Date.parse(p.get('to')!) - Date.parse(from)) / 86400000) + 1;
    return { from, to: p.get('to'), hostsAvailable: true, days: days(from, n, (date) => date === '2026-11-21'
      ? { count: 1234, sites: [{ host: 'a.test', faviconUrl: 'data:image/png;base64,AAAA' }], hasMoreSites: false }
      : {}) };
  },
  '/folders': () => ({ date: '2026-11-22', totalCount: 1, folders: [{ folderId: 3, folderName: 'Work', folderType: 'CUSTOM', count: 1 }] }),
  '/links': () => ({ date: '2026-11-22', totalCount: 1, hostsAvailable: true, nextCursor: null, hasMore: false, items: [
    { bookmarkId: 10, title: 'Spring Guide', url: 'https://spring.test/a', domain: 'spring.test', host: 'spring.test', faviconUrl: null,
      createdAt: '2026-11-22T09:05:00+09:00', folder: { folderId: 3, folderName: 'Work', folderType: 'CUSTOM' }, tags: [] }] }),
});

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><DashboardCalendar /></QueryClientProvider>);
}

beforeEach(() => {
  observedWidth = 1228;
  (global as unknown as { ResizeObserver: unknown }).ResizeObserver = FakeResizeObserver;
  api.mockReset();
  push.mockReset();
  useCalendarSession.setState({ epoch: 0, blocked: false });
  useAuthStore.setState({ member: { memberId: 1, name: 'a', email: 'a', role: 'ROLE_USER' }, accessToken: 't' });
});

afterEach(() => { delete (global as unknown as { ResizeObserver?: unknown }).ResizeObserver; });

const cell = (date: string) => document.querySelector(`[data-date="${date}"]`) as HTMLElement;

test('N03 Home/End move to Monday/Sunday of the same week (AC-11g)', async () => {
  route(okHandlers());
  renderPage();
  await screen.findByRole('gridcell', { name: /11월 21일 토요일, 1,234건/ });
  fireEvent.keyDown(cell('2026-11-20'), { key: 'Home' });
  await waitFor(() => expect(document.activeElement).toBe(cell('2026-11-16')));
  fireEvent.keyDown(cell('2026-11-18'), { key: 'End' });
  await waitFor(() => expect(document.activeElement).toBe(cell('2026-11-22')));
  // 첫 주(월요일이 이전 달)는 그 주의 첫 유효 칸에서 멈춘다: 11/1(일)이 첫 주 유일 칸
  fireEvent.keyDown(cell('2026-11-01'), { key: 'Home' });
  await waitFor(() => expect(document.activeElement).toBe(cell('2026-11-01')));
});

test('N02 month picker: focus current month, arrows/PgUp within range, Esc closes and restores focus, Enter chooses', async () => {
  route(okHandlers());
  renderPage();
  const trigger = await screen.findByRole('button', { name: '2026년 11월' });
  fireEvent.click(trigger);
  const dialog = screen.getByRole('dialog', { name: '달 선택' });
  expect(dialog).not.toHaveAttribute('aria-modal');
  await waitFor(() => expect(document.activeElement).toHaveAttribute('aria-label', '2026년 11월, 이번 달'));
  const grid = within(dialog).getByRole('grid');
  fireEvent.keyDown(grid, { key: 'ArrowRight' }); // 12월은 미래 → 이동 안 함
  expect(document.activeElement).toHaveAttribute('aria-label', '2026년 11월, 이번 달');
  fireEvent.keyDown(grid, { key: 'PageUp' }); // 2025년 11월은 시작 전 → 이동 안 함
  expect(document.activeElement).toHaveAttribute('aria-label', '2026년 11월, 이번 달');
  fireEvent.keyDown(grid, { key: 'ArrowLeft' });
  await waitFor(() => expect(document.activeElement).toHaveAttribute('aria-label', '2026년 10월'));
  fireEvent.keyDown(grid, { key: 'Home' }); // 9~12월 행의 처음 유효 달
  await waitFor(() => expect(document.activeElement).toHaveAttribute('aria-label', '2026년 9월'));
  fireEvent.keyDown(document.body, { key: 'Escape' }); // 바깥에 초점이 있어도 Esc 로 닫힘
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(document.activeElement).toBe(trigger);

  fireEvent.click(trigger);
  await waitFor(() => expect(document.activeElement).toHaveAttribute('aria-label', '2026년 11월, 이번 달'));
  fireEvent.keyDown(screen.getByRole('grid', { name: '2026년 달' }), { key: 'ArrowLeft' });
  await waitFor(() => expect(document.activeElement).toHaveAttribute('aria-label', '2026년 10월'));
  fireEvent.keyDown(screen.getByRole('grid', { name: '2026년 달' }), { key: 'Enter' });
  expect(await screen.findByRole('button', { name: '2026년 10월' })).toHaveFocus();
});

test('N02 outside click closes the popover', async () => {
  route(okHandlers());
  renderPage();
  fireEvent.click(await screen.findByRole('button', { name: '2026년 11월' }));
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  fireEvent.pointerDown(screen.getByRole('button', { name: '오늘' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('N13 month cell names give the reason', () => {
  expect(monthCellName('2026-11-01', RANGE)).toBe('2026년 11월, 이번 달');
  expect(monthCellName('2026-12-01', RANGE)).toBe('2026년 12월, 미래라 선택 불가');
  expect(monthCellName('2026-05-01', RANGE)).toBe('2026년 5월, 서비스 시작 전이라 선택 불가');
  expect(monthCellName('2026-07-01', RANGE)).toBe('2026년 7월');
});

test('N02 narrow (<520): bottom sheet is modal, Tab cycles inside, backdrop closes', async () => {
  observedWidth = 358;
  route(okHandlers());
  renderPage();
  const trigger = await screen.findByRole('button', { name: '2026년 11월' });
  fireEvent.click(trigger);
  const sheet = screen.getByRole('dialog', { name: '달 선택' });
  expect(sheet).toHaveAttribute('aria-modal', 'true');
  expect(within(sheet).getByRole('heading', { name: '달 선택' })).toBeInTheDocument();
  const close = within(sheet).getByRole('button', { name: '닫기' });
  // F86-01 재현 순서: 열림 직후 초점(현재 달 = 실제 마지막 탭 정지점)에서 실제 Tab 1회 → 시트 안 첫 정지점(닫기)
  const current = await waitFor(() => {
    expect(document.activeElement).toHaveAttribute('aria-label', '2026년 11월, 이번 달');
    return document.activeElement as HTMLElement;
  });
  expect(fireEvent.keyDown(current, { key: 'Tab' })).toBe(false); // 기본 Tab(배경으로 이동) 차단
  expect(document.activeElement).toBe(close);
  expect(fireEvent.keyDown(close, { key: 'Tab', shiftKey: true })).toBe(false);
  expect(document.activeElement).toBe(current);
  // 순환 대상은 실제 탭 정지점만: 닫기 + 현재 달 칸(연도 버튼은 범위 끝이라 disabled, 다른 달 칸은 tabIndex -1)
  fireEvent.keyDown(current, { key: 'Tab' });
  fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Tab' });
  expect(document.activeElement).toBe(current);
  // 어떤 경로로든 배경으로 초점이 나가면 시트 안으로 되돌림
  act(() => { screen.getByRole('button', { name: '오늘' }).focus(); });
  expect(sheet.contains(document.activeElement)).toBe(true);
  // 화살표로 옮긴 달 칸에서도 Tab 은 시트 안에 남는다
  fireEvent.keyDown(within(sheet).getByRole('grid'), { key: 'ArrowLeft' });
  await waitFor(() => expect(document.activeElement).toHaveAttribute('aria-label', '2026년 10월'));
  expect(fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Tab' })).toBe(false);
  expect(document.activeElement).toBe(close);
  fireEvent.pointerDown(screen.getByTestId('month-sheet-backdrop'));
  fireEvent.click(screen.getByTestId('month-sheet-backdrop'));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(document.activeElement).toBe(trigger);
});

test('N07/N08 week title shows the week range; top weekday shows count and icons', async () => {
  route(okHandlers());
  renderPage();
  await screen.findByRole('gridcell', { name: /1,234건/ });
  fireEvent.click(screen.getByRole('button', { name: '주간' }));
  expect(await screen.findByRole('button', { name: '2026.11.16 – 11.22' })).toBeInTheDocument();
  const summary = await screen.findByTestId('week-summary');
  expect(summary).toHaveTextContent('토요일 · 1,234건');
  expect(summary.querySelectorAll('.material-symbols-outlined')).toHaveLength(4);
});

test('N09 links 403: live region does not announce a fake 0건', async () => {
  route({ ...okHandlers(), '/links': forbidden });
  renderPage();
  expect(await screen.findByTestId('list-forbidden')).toBeInTheDocument();
  await waitFor(() => expect(screen.getByTestId('live')).toHaveTextContent('표시 기간'));
  expect(screen.getByTestId('live').textContent).not.toMatch(/건/);
  expect(screen.getAllByRole('button', { name: '내 링크로 돌아가기' })).toHaveLength(1);
});

test.each([
  ['summary', { '/summary': forbidden }],
  ['folders', { '/folders': forbidden }],
  ['summary+links', { '/summary': forbidden, '/links': forbidden }],
])('N10/F81-01 %s 403: exactly one return button in the list area', async (_n, override) => {
  route({ ...okHandlers(), ...override });
  renderPage();
  await waitFor(() => expect(screen.getAllByRole('button', { name: '내 링크로 돌아가기' })).toHaveLength(1));
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
  expect(screen.getAllByRole('button', { name: '내 링크로 돌아가기' })).toHaveLength(1);
});

test('N10/N11 summary error is an alert with icon and is not repeated by the live region', async () => {
  route({ ...okHandlers(), '/summary': () => { throw new ApiError({ message: 'x', status: 500 }); } });
  renderPage();
  const alert = await screen.findByTestId('summary-error', {}, { timeout: 4000 });
  expect(alert).toHaveAttribute('role', 'alert');
  expect(alert).toHaveTextContent('error_outline');
  await waitFor(() => expect(screen.getByTestId('live')).toHaveTextContent('표시 기간'));
  expect(screen.getByTestId('live').textContent).not.toContain('불러오지 못했습니다');
});

test('N04 interactive controls carry the focus-visible ring', async () => {
  route(okHandlers());
  renderPage();
  await screen.findByRole('gridcell', { name: /1,234건/ });
  for (const el of [
    screen.getByRole('tab', { name: '달력' }),
    screen.getByRole('button', { name: '이전 기간' }),
    screen.getByRole('button', { name: '2026년 11월' }),
    screen.getByRole('button', { name: '오늘' }),
    screen.getByRole('button', { name: '월간' }),
    cell('2026-11-21'),
    within(await screen.findByRole('group', { name: '폴더 필터' })).getByRole('button', { name: /전체/ }),
  ]) {
    expect(el.className).toContain('focus-visible:outline-3');
  }
  // 작업99(인계서 v1.3-search §0.3·§6): 카드 링크의 초점선은 링크가 아니라 카드 둘레(has-[a:focus-visible])에 그린다
  const card = screen.getByRole('link', { name: 'Spring Guide (새 탭에서 열기)' }).closest('li')!;
  expect(card.className).toContain('has-[a:focus-visible]:outline-3');
});

test('C08 cell icon prefers the response faviconUrl', async () => {
  route(okHandlers());
  renderPage();
  const c = await screen.findByRole('gridcell', { name: /1,234건/ });
  expect(within(c).getByTestId('site-icon').querySelector('img')).toHaveAttribute('src', 'data:image/png;base64,AAAA');
});

// 작업87: 디자인 86 잔여 R02·R03 회귀 방지 (jsdom 은 배치 계산이 없어 R02·R03 은 구조·클래스 계약만 확인)
test('R03 day count sits in a non-shrinking slot; the icon group is the part that clips', async () => {
  route(okHandlers());
  renderPage();
  const c = await screen.findByRole('gridcell', { name: /1,234건/ });
  const slot = within(c).getByTestId('count-slot');
  expect(slot).toHaveTextContent('1,234');
  expect(slot.className).toContain('shrink-0');
  expect(slot.parentElement!.className).toContain('min-w-0');
  const icons = within(c).getByTestId('site-icons');
  expect(icons.className).toContain('min-w-0');
  expect(icons.className).toContain('overflow-hidden');
});

test('R02 long folder names are clipped inside the chip; the 1-column layout cannot be widened by content', async () => {
  const LONG = '아주긴폴더이름'.repeat(8);
  route({ ...okHandlers(), '/folders': () => ({ date: '2026-11-22', totalCount: 1,
    folders: [{ folderId: 3, folderName: LONG, folderType: 'CUSTOM', count: 1 }] }) });
  observedWidth = 358;
  renderPage();
  const chip = await screen.findByRole('button', { name: new RegExp(LONG) });
  expect(chip).toHaveAttribute('title', LONG);
  expect(chip.className).toContain('max-w-full');
  expect(chip.className).toContain('min-w-0');
  const label = within(chip).getByTestId('chip-label');
  expect(label).toHaveTextContent(LONG);
  expect(label.className.split(' ')).toContain('truncate');
  expect(screen.getByTestId('chips').className).toContain('min-w-0');
  const layout = screen.getByRole('grid', { name: '저장 링크 달력' }).closest('.items-stretch') as HTMLElement;
  expect(layout.className).toContain('grid-cols-[minmax(0,1fr)]');
});

// 작업89: QA 계약 보완(reviews/88-qa-contract-clarifications.md) Q01~Q03 회귀 방지
test('Q01 [오늘] re-syncs the grid entry point to the selected date; button keeps DOM focus; arrows still do not select', async () => {
  route(okHandlers());
  renderPage();
  await screen.findByRole('gridcell', { name: /1,234건/ });
  const grid = screen.getByRole('grid', { name: '저장 링크 달력' });
  act(() => { cell('2026-11-22').focus(); });
  fireEvent.keyDown(cell('2026-11-22'), { key: 'ArrowLeft' });
  await waitFor(() => expect(document.activeElement).toBe(cell('2026-11-21')));
  // 화살표 탐색은 선택을 바꾸지 않는다(회귀)
  expect(cell('2026-11-22')).toHaveAttribute('aria-selected', 'true');
  expect(cell('2026-11-21')).toHaveAttribute('aria-selected', 'false');
  expect(cell('2026-11-21')).toHaveAttribute('tabindex', '0');
  const today = screen.getByRole('button', { name: '오늘' });
  act(() => { today.focus(); });
  fireEvent.click(today);
  expect(document.activeElement).toBe(today); // 격자로 강제 초점 이동 없음
  await waitFor(() => expect(cell('2026-11-22')).toHaveAttribute('tabindex', '0'));
  expect(cell('2026-11-21')).toHaveAttribute('tabindex', '-1');
  expect(grid.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
  expect(cell('2026-11-22')).toHaveAttribute('aria-selected', 'true');
});

test.each([
  ['summary', { '/summary': forbidden }],
  ['folders', { '/folders': forbidden }],
  ['links', { '/links': forbidden }],
  ['summary+folders+links', { '/summary': forbidden, '/folders': forbidden, '/links': forbidden }],
])('Q02 %s 403: root status announces the permission text exactly once; no per-box role; no hidden values', async (_n, override) => {
  route({ ...okHandlers(), ...override });
  renderPage();
  await waitFor(() => expect(screen.getByTestId('live')).toHaveTextContent('이 정보를 볼 권한이 없습니다'));
  const live = screen.getByTestId('live');
  expect(live.textContent!.split('이 정보를 볼 권한이 없습니다')).toHaveLength(2);
  expect(live.textContent).toContain('표시 기간');
  expect(live.textContent).not.toContain('Work');
  expect(screen.getAllByRole('status')).toHaveLength(1);
  for (const id of ['summary-forbidden', 'chips-forbidden', 'list-forbidden', 'list-other-forbidden']) {
    const box = screen.queryByTestId(id);
    if (box) expect(box).not.toHaveAttribute('role');
  }
  if (!('/links' in override)) expect(live.textContent).toContain('1건'); // 정상 query 값은 유지
  else expect(live.textContent).not.toMatch(/\d건/);
});

test('Q02/Q03 range 403: one permission announcement, reused disabled toolbar, no fake month, no dependent requests', async () => {
  route({ '/api/dashboard/calendar/range': forbidden });
  renderPage();
  const notice = await screen.findByTestId('range-forbidden');
  expect(notice).not.toHaveAttribute('role');
  expect(screen.getByTestId('live')).toHaveTextContent(/^이 정보를 볼 권한이 없습니다$/);
  expect(screen.getAllByRole('status')).toHaveLength(1);
  const bar = screen.getByTestId('range-toolbar');
  expect(bar).toHaveAttribute('role', 'toolbar');
  for (const [name, icon] of [['이전 기간', 'chevron_left'], ['달 선택', 'expand_more'], ['다음 기간', 'chevron_right'], ['오늘', 'today']]) {
    const b = within(bar).getByRole('button', { name });
    expect(b).toBeDisabled();
    expect(b).toHaveTextContent(icon);
  }
  expect(within(bar).getByRole('group', { name: '보기' })).toBeInTheDocument();
  within(bar).getAllByRole('button').forEach((b) => expect(b).toBeDisabled());
  expect(bar.textContent).not.toMatch(/\d{4}년|\d+월/);
  expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  expect(screen.queryByRole('grid')).not.toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: '내 링크로 돌아가기' })).toHaveLength(1);
  expect(api.mock.calls.filter(([u]) => /summary|folders|links/.test(String(u)))).toHaveLength(0);
});
