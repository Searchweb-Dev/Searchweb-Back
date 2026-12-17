import React from 'react';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderWithIntl as render } from '@/test/renderWithIntl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError, fetchClient } from '@/lib/api/fetchClient';
import { useAuthStore } from '@/lib/store/authStore';
import { useCalendarSession } from '@/lib/calendar/session';
import { DashboardCalendar } from './DashboardCalendar';
import type { CalendarDay } from '@/lib/types/calendar';

const push = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }), usePathname: () => '/dashboard' }));
jest.mock('@/lib/api/fetchClient', () => ({ ...jest.requireActual('@/lib/api/fetchClient'), fetchClient: jest.fn() }));
jest.mock('@/lib/api/bookmarkApi', () => ({ useRecordBookmarkView: () => ({ mutate: jest.fn() }) }));

const api = fetchClient as jest.Mock;
const RANGE = { timezone: 'Asia/Seoul', minDate: '2026-06-01', maxDate: '2026-11-30', today: '2026-11-22' };

function days(from: string, n: number, f: (date: string) => Partial<CalendarDay> = () => ({})): CalendarDay[] {
  const [y, m, d] = from.split('-').map(Number);
  return Array.from({ length: n }, (_, i) => {
    const dt = new Date(Date.UTC(y, m - 1, d + i));
    const date = dt.toISOString().slice(0, 10);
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

const okHandlers = (): Record<string, Handler> => ({
  '/api/dashboard/calendar/range': () => RANGE,
  '/summary': (url) => {
    const p = new URL(url, 'http://x').searchParams;
    const from = p.get('from')!;
    const to = p.get('to')!;
    const n = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
    return { from, to, hostsAvailable: true, days: days(from, n, (date) => date === '2026-11-21'
      ? { count: 1234, sites: [{ host: 'a.test', faviconUrl: null }, { host: null, faviconUrl: null }], hasMoreSites: true }
      : {}) };
  },
  '/folders': () => ({ date: '2026-11-22', totalCount: 2, folders: [
    { folderId: 3, folderName: 'Work', folderType: 'CUSTOM', count: 1 },
    { folderId: 4, folderName: '미분류', folderType: 'UNORGANIZED', count: 1 }] }),
  '/links': () => ({ date: '2026-11-22', totalCount: 2, hostsAvailable: true, nextCursor: null, hasMore: false, items: [
    { bookmarkId: 10, title: 'Spring Guide', url: 'https://spring.test/a', domain: 'spring.test', host: 'spring.test', faviconUrl: null,
      createdAt: '2026-11-22T09:05:00+09:00', folder: { folderId: 3, folderName: 'Work', folderType: 'CUSTOM' }, tags: ['a', 'b', 'c', 'd'] },
    { bookmarkId: 11, title: 'Other', url: 'https://o.test/', domain: null, host: null, faviconUrl: null,
      createdAt: '2026-11-22T00:00:00+09:00', folder: { folderId: 4, folderName: '미분류', folderType: 'UNORGANIZED' }, tags: [] }] }),
});

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const utils = render(<QueryClientProvider client={client}><DashboardCalendar /></QueryClientProvider>);
  return { client, ...utils };
}

beforeEach(() => {
  api.mockReset();
  push.mockReset();
  useCalendarSession.setState({ epoch: 0, blocked: false });
  useAuthStore.setState({ member: { memberId: 1, name: 'a', email: 'a', role: 'ROLE_USER' }, accessToken: 't' });
});

test('range loading disables controls and sends no dependent requests', async () => {
  api.mockImplementation(() => new Promise(() => undefined));
  renderPage();
  expect(await screen.findByTestId('range-loading')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '오늘' })).toBeDisabled();
  expect(api).toHaveBeenCalledTimes(1);
  expect(api.mock.calls[0][0]).toBe('/api/dashboard/calendar/range');
});

test('range failure shows retry and no dependent requests', async () => {
  route({ '/api/dashboard/calendar/range': () => { throw new ApiError({ message: 'x', status: 500 }); } });
  renderPage();
  expect(await screen.findByTestId('range-error', {}, { timeout: 4000 })).toHaveTextContent('달력 정보를 불러오지 못했습니다.');
  // 5xx 는 최대 1회 재시도(설계 4.3절) → range 호출 2회, 종속 요청 0
  expect(api.mock.calls.map(([u]) => u)).toEqual(['/api/dashboard/calendar/range', '/api/dashboard/calendar/range']);
});

test('success: month grid, exact accessible count, icons, chips, cards', async () => {
  route(okHandlers());
  renderPage();
  const cell = await screen.findByRole('gridcell', { name: /2026년 11월 21일 토요일, 1,234건/ });
  expect(within(cell).getByTestId('count')).toHaveTextContent('1,234');
  expect(within(cell).getAllByTestId('site-icon')).toHaveLength(2);
  expect(within(cell).getByTestId('sites-more')).toBeInTheDocument();
  expect(screen.getByRole('gridcell', { name: /11월 22일 일요일, 0건, 오늘, 선택됨/ })).toBeInTheDocument();
  expect(screen.getByRole('gridcell', { name: /11월 23일 월요일, 0건/ })).toBeInTheDocument();
  expect(await screen.findByTestId('chips')).toHaveTextContent('전체');
  const cards = await screen.findAllByTestId('link-card');
  expect(cards).toHaveLength(2);
  const link = within(cards[0]).getByRole('link', { name: 'Spring Guide (새 탭에서 열기)' });
  expect(link).toHaveAttribute('target', '_blank');
  expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  expect(within(cards[0]).getByLabelText('저장 시각 09:05 한국 시간')).toBeInTheDocument();
  fireEvent.click(within(cards[0]).getByRole('button', { name: '+1' }));
  expect(within(cards[0]).getByRole('button', { name: '접기' })).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByTestId('list-total')).toHaveTextContent('2건');
});

test('design handoff structure: tab, list header, zero cell, chips, card parts (handoff 3.1/3.2/3.5/3.6)', async () => {
  route(okHandlers());
  renderPage();
  expect(screen.getByRole('tab', { name: '달력' })).toHaveAttribute('aria-selected', 'true');
  const busy = await screen.findByRole('gridcell', { name: /2026년 11월 21일 토요일, 1,234건/ });
  expect(busy.className).toContain('bg-white');
  expect(busy.className).not.toContain('border-dashed');
  const zero = screen.getByRole('gridcell', { name: /11월 20일 금요일, 0건/ });
  expect(zero.className).toContain('border-dashed');
  expect(within(zero).getByTestId('count')).toHaveTextContent('0');
  expect(within(zero).getByTestId('count').className).toContain('font-medium');
  const today = screen.getByRole('gridcell', { name: /11월 22일 일요일, 0건, 오늘, 선택됨/ });
  expect(today).toHaveTextContent('오늘');
  expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('11월 22일 (일)');
  expect(screen.getByRole('button', { name: '월간' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('search')).toContainElement(screen.getByLabelText('링크 제목 검색'));
  const chips = await screen.findByRole('group', { name: '폴더 필터' });
  expect(within(chips).getByRole('button', { name: /전체/ })).toHaveAttribute('aria-pressed', 'true');
  const cards = await screen.findAllByTestId('link-card');
  expect(within(cards[0]).getByTestId('card-site-icon')).toBeInTheDocument();
  expect(within(cards[0]).getByTestId('card-folder')).toHaveTextContent('Work');
  expect(within(cards[1]).getByTestId('card-folder')).toHaveTextContent('미분류');
  fireEvent.click(within(chips).getByRole('button', { name: /Work/ }));
  const filtered = await screen.findAllByTestId('link-card');
  expect(within(filtered[0]).queryByTestId('card-folder')).not.toBeInTheDocument();
});

test('summary failure shows ? (not zero) while list stays', async () => {
  route({ ...okHandlers(), '/summary': () => { throw new ApiError({ message: 'x', status: 500 }); } });
  renderPage();
  expect(await screen.findByTestId('summary-error', {}, { timeout: 4000 })).toBeInTheDocument();
  expect(screen.getAllByTestId('count-error').length).toBeGreaterThan(0);
  expect(screen.queryAllByTestId('count')).toHaveLength(0);
  expect(await screen.findAllByTestId('link-card')).toHaveLength(2);
  expect(screen.getByRole('gridcell', { name: /11월 21일 토요일, 개수 확인 실패/ })).toBeInTheDocument();
});

test('incomplete summary (missing day) is treated as unconfirmed, not zero-filled', async () => {
  route({ ...okHandlers(), '/summary': (url) => {
    const p = new URL(url, 'http://x').searchParams;
    return { from: p.get('from'), to: p.get('to'), hostsAvailable: true, days: days(p.get('from')!, 5) };
  } });
  renderPage();
  expect(await screen.findByTestId('summary-error')).toBeInTheDocument();
});

test('folder chip failure keeps list success and selection', async () => {
  route({ ...okHandlers(), '/folders': () => { throw new ApiError({ message: 'x', status: 500 }); } });
  renderPage();
  expect(await screen.findByTestId('chips-error', {}, { timeout: 4000 })).toHaveTextContent('폴더별 개수를 불러오지 못했습니다');
  expect(await screen.findAllByTestId('link-card')).toHaveLength(2);
});

test('links 403 hides only list body; summary and chips remain', async () => {
  route({ ...okHandlers(), '/links': () => { throw new ApiError({ message: 'x', status: 403, code: 'F003' }); } });
  renderPage();
  expect(await screen.findByTestId('list-forbidden')).toBeInTheDocument();
  expect(screen.queryByTestId('list-total')).not.toBeInTheDocument();
  expect(await screen.findByTestId('chips')).toBeInTheDocument();
  expect(await screen.findByRole('gridcell', { name: /1,234건/ })).toBeInTheDocument();
});

test('summary 403 hides counts and icons only', async () => {
  route({ ...okHandlers(), '/summary': () => { throw new ApiError({ message: 'x', status: 403 }); } });
  renderPage();
  expect(await screen.findByTestId('summary-forbidden')).toBeInTheDocument();
  expect(screen.queryAllByTestId('site-icon')).toHaveLength(0);
  expect(screen.getByRole('gridcell', { name: /11월 21일 토요일, 개수 표시 안 함/ })).toBeInTheDocument();
  expect(await screen.findAllByTestId('link-card')).toHaveLength(2);
});

test('final 401 from any area blocks protected data and logs out once', async () => {
  const logout = jest.fn().mockResolvedValue(undefined);
  useAuthStore.setState({ logout });
  const unauthorized = () => { throw new ApiError({ message: 'x', status: 401 }); };
  route({ ...okHandlers(), '/summary': unauthorized, '/links': unauthorized, '/folders': unauthorized });
  renderPage();
  expect(await screen.findByTestId('auth-blocked')).toBeInTheDocument();
  expect(screen.queryAllByTestId('link-card')).toHaveLength(0);
  await waitFor(() => expect(push).toHaveBeenCalledWith('/login'));
  expect(logout).toHaveBeenCalledTimes(1);
});

test('week view: D=0 notice only on summary success, and summary numbers otherwise', async () => {
  route(okHandlers());
  renderPage();
  await screen.findByRole('gridcell', { name: /1,234건/ });
  fireEvent.click(screen.getByRole('button', { name: '주간' }));
  expect(await screen.findByTestId('week-summary')).toHaveTextContent('주간 총 저장');
  expect(screen.getByTestId('week-summary')).toHaveTextContent('1,234건');
  expect(screen.getAllByRole('gridcell')).toHaveLength(7);
});

test('search applies 100ms after typing even while Korean IME is still composing (no Enter/blur needed); clear applies immediately', async () => {
  jest.useFakeTimers();
  try {
    route(okHandlers());
    renderPage();
    await act(async () => { await jest.runOnlyPendingTimersAsync(); });
    const input = screen.getByLabelText('링크 제목 검색');
    // 사용자 QA 2차: '아키' 입력 후 마지막 글자 조합이 끝나지 않아도(compositionEnd 없음) 검색돼야 한다
    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: '스프' } });
    await act(async () => { jest.advanceTimersByTime(99); });
    expect(api.mock.calls.some(([u]) => String(u).includes('query='))).toBe(false);
    await act(async () => { jest.advanceTimersByTime(1); });
    await act(async () => { await Promise.resolve(); });
    expect(api.mock.calls.some(([u]) => String(u).includes(`query=${encodeURIComponent('스프')}`))).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '검색어 지우기' }));
    expect(input).toHaveValue('');
    api.mockClear();
    fireEvent.change(input, { target: { value: 'a' } });
    await act(async () => { jest.advanceTimersByTime(60); });
    fireEvent.change(input, { target: { value: 'ab' } });
    await act(async () => { jest.advanceTimersByTime(99); });
    expect(api.mock.calls.some(([u]) => String(u).includes('query='))).toBe(false);
    await act(async () => { jest.advanceTimersByTime(1); });
    expect(api.mock.calls.filter(([u]) => String(u).includes('/summary') && String(u).includes('query=ab'))).toHaveLength(1);
    expect(api.mock.calls.some(([u]) => /query=a(&|$)/.test(String(u)))).toBe(false);
    api.mockClear();
    fireEvent.change(input, { target: { value: 'cancel-me' } });
    fireEvent.click(screen.getByRole('button', { name: '검색어 지우기' }));
    await act(async () => { jest.advanceTimersByTime(200); });
    expect(api.mock.calls.some(([u]) => String(u).includes('cancel-me'))).toBe(false);
    expect(input).toHaveValue('');
    expect(push).not.toHaveBeenCalled(); // 입력으로 화면 이동 없음
    // Enter: 예약을 기다리지 않고 즉시 적용, 예약분은 취소돼 같은 검색어 요청이 다시 늘지 않는다
    api.mockClear();
    fireEvent.change(input, { target: { value: 'ent' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await act(async () => { await Promise.resolve(); });
    const entered = api.mock.calls.filter(([u]) => String(u).includes('/summary') && String(u).includes('query=ent')).length;
    expect(entered).toBe(1);
    await act(async () => { jest.advanceTimersByTime(200); });
    expect(api.mock.calls.filter(([u]) => String(u).includes('/summary') && String(u).includes('query=ent'))).toHaveLength(entered);
  } finally {
    jest.useRealTimers();
  }
});

test('switching member bumps session epoch and clears calendar cache', async () => {
  route(okHandlers());
  const { client } = renderPage();
  await screen.findAllByTestId('link-card');
  const before = useCalendarSession.getState().epoch;
  act(() => { useAuthStore.setState({ member: { memberId: 2, name: 'b', email: 'b', role: 'ROLE_USER' } }); });
  await waitFor(() => expect(useCalendarSession.getState().epoch).toBeGreaterThan(before));
  expect(client.getQueryCache().findAll({ queryKey: ['dashboard', 'calendar', 1] })).toHaveLength(0);
});
