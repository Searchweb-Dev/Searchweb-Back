import React from 'react';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderWithIntl as render } from '@/test/renderWithIntl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError, fetchClient } from '@/lib/api/fetchClient';
import { useAuthStore } from '@/lib/store/authStore';
import { useCalendarSession } from '@/lib/calendar/session';
import { DashboardCalendar } from './DashboardCalendar';
import type { CalendarDay, CalendarLinkItem } from '@/lib/types/calendar';

// 작업103: PR #66 리뷰 1회차 R1-02·R1-04·R1-05·R1-06 회귀 방지
const push = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }), usePathname: () => '/dashboard' }));
jest.mock('@/lib/api/fetchClient', () => ({ ...jest.requireActual('@/lib/api/fetchClient'), fetchClient: jest.fn() }));
jest.mock('@/lib/api/bookmarkApi', () => ({ useRecordBookmarkView: () => ({ mutate: jest.fn() }) }));

const api = fetchClient as jest.Mock;
const RANGE = { timezone: 'Asia/Seoul', minDate: '2026-06-01', maxDate: '2026-11-30', today: '2026-11-22' };

let observers: { cb: IntersectionObserverCallback; alive: boolean }[] = [];
class FakeIO {
  private rec: { cb: IntersectionObserverCallback; alive: boolean };
  constructor(cb: IntersectionObserverCallback) { this.rec = { cb, alive: false }; observers.push(this.rec); }
  observe() { this.rec.alive = true; }
  disconnect() { this.rec.alive = false; }
  unobserve() { this.rec.alive = false; }
  takeRecords() { return []; }
}
function reachBottom() {
  act(() => {
    for (const o of observers.filter((x) => x.alive)) o.cb([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
  });
}

const item = (i: number, tag = 'QA'): CalendarLinkItem => ({
  bookmarkId: 1000 + i, title: `${tag} ${i}`, url: `https://q.test/${i}`, domain: 'q.test', host: 'q.test', faviconUrl: null,
  createdAt: '2026-11-22T09:00:00+09:00', folder: { folderId: 3, folderName: 'Work', folderType: 'CUSTOM' }, tags: [],
});
const firstPage = (tag = 'QA') => ({ date: '2026-11-22', totalCount: 103, hostsAvailable: true, nextCursor: 'c1', hasMore: true,
  items: Array.from({ length: 100 }, (_, i) => item(i, tag)) });
const page2 = { date: '2026-11-22', totalCount: 103, hostsAvailable: true, nextCursor: null, hasMore: false, items: [100, 101, 102].map((i) => item(i)) };

function days(from: string, n: number): CalendarDay[] {
  const [y, m, d] = from.split('-').map(Number);
  return Array.from({ length: n }, (_, i) => ({
    date: new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10), count: 1, sites: [], hasMoreSites: false,
  }));
}

/** first: 첫 페이지(커서 없음) 응답 함수, next: 다음 페이지 응답 함수 */
function route(first: () => unknown, next: () => unknown = () => page2) {
  api.mockImplementation((url: string) => {
    const run = () => {
      if (url === '/api/dashboard/calendar/range') return RANGE;
      if (url.includes('/summary')) {
        const p = new URL(url, 'http://x').searchParams;
        const from = p.get('from')!;
        const n = Math.round((Date.parse(p.get('to')!) - Date.parse(from)) / 86400000) + 1;
        return { from, to: p.get('to'), hostsAvailable: true, days: days(from, n) };
      }
      if (url.includes('/folders')) return { date: '2026-11-22', totalCount: 103, folders: [] };
      if (url.includes('/links')) return url.includes('cursor=') ? next() : first();
      throw new Error(`unexpected ${url}`);
    };
    try { return Promise.resolve(run()); } catch (e) { return Promise.reject(e); }
  });
}
const firstCalls = () => api.mock.calls.filter(([u]) => String(u).includes('/links') && !String(u).includes('cursor=')).length;
const cursorCalls = () => api.mock.calls.filter(([u]) => String(u).includes('/links') && String(u).includes('cursor=')).length;
const cell = (date: string) => document.querySelector(`[data-date="${date}"]`) as HTMLElement;

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(<QueryClientProvider client={client}><DashboardCalendar /></QueryClientProvider>);
  return { client, ...view };
}

beforeEach(() => {
  observers = [];
  (global as unknown as { IntersectionObserver: unknown }).IntersectionObserver = FakeIO;
  api.mockReset();
  push.mockReset();
  useCalendarSession.setState({ epoch: 0, blocked: false });
  useAuthStore.setState({ member: { memberId: 1, name: 'a', email: 'a', role: 'ROLE_USER' }, accessToken: 't' });
});
afterEach(() => { delete (global as unknown as { IntersectionObserver?: unknown }).IntersectionObserver; });

test('R1-06: reselecting the same date restarts the list from the first 100 (no cached extra pages)', async () => {
  route(() => firstPage());
  renderPage();
  await screen.findAllByTestId('link-card');
  fireEvent.click(screen.getByTestId('more-button'));
  await waitFor(() => expect(screen.getAllByTestId('link-card')).toHaveLength(103));
  const before = firstCalls();
  fireEvent.click(cell('2026-11-22'));
  await waitFor(() => expect(firstCalls()).toBe(before + 1));
  await waitFor(() => expect(screen.getAllByTestId('link-card')).toHaveLength(100));
  expect(cursorCalls()).toBe(1);
  expect(screen.getByTestId('more-button')).toBeInTheDocument();
});

test('R1-06: [오늘] while today is selected also restarts from the first page', async () => {
  route(() => firstPage());
  renderPage();
  await screen.findAllByTestId('link-card');
  fireEvent.click(screen.getByTestId('more-button'));
  await waitFor(() => expect(screen.getAllByTestId('link-card')).toHaveLength(103));
  fireEvent.click(screen.getByRole('button', { name: '오늘' }));
  await waitFor(() => expect(screen.getAllByTestId('link-card')).toHaveLength(100));
});

test('R1-04: a failed refetch with cached pages shows the list error + retry instead of stale cards', async () => {
  let fail = false;
  route(() => { if (fail) throw new ApiError({ message: 'x', status: 500 }); return firstPage(fail ? 'NEW' : 'QA'); });
  const { client } = renderPage();
  await screen.findAllByTestId('link-card');
  fail = true;
  await act(async () => { await client.invalidateQueries({ queryKey: ['dashboard', 'calendar'] }).catch(() => undefined); });
  const err = await screen.findByTestId('list-error', {}, { timeout: 4000 });
  expect(screen.queryAllByTestId('link-card')).toHaveLength(0);
  expect(screen.queryByTestId('more-error')).not.toBeInTheDocument();
  fail = false;
  fireEvent.click(within(err).getByRole('button', { name: '다시 시도' }));
  await waitFor(() => expect(screen.getAllByTestId('link-card')).toHaveLength(100));
}, 15000);

test('R1-05: while the list is refetching, [더 보기] and the auto loader do not start a next-page request', async () => {
  let hold: ((v: unknown) => void) | null = null;
  route(() => (hold === null ? firstPage() : new Promise((r) => { hold = r; })));
  const { client } = renderPage();
  await screen.findAllByTestId('link-card');
  hold = () => undefined; // 다음 첫 페이지 요청부터 보류
  act(() => { void client.invalidateQueries({ queryKey: ['dashboard', 'calendar'] }); });
  await waitFor(() => expect(screen.getByTestId('more-button')).toBeDisabled());
  fireEvent.click(screen.getByTestId('more-button'));
  reachBottom();
  expect(cursorCalls()).toBe(0);
  await act(async () => { hold!(firstPage('NEW')); });
  await waitFor(() => expect(screen.getAllByTestId('link-card')[0]).toHaveTextContent('NEW 0'));
  expect(screen.getByTestId('more-button')).not.toBeDisabled();
  reachBottom();
  await waitFor(() => expect(cursorCalls()).toBe(1));
});

test('R1-02: Enter on a non-selectable month cell selects nothing and keeps the picker open', async () => {
  route(() => firstPage());
  renderPage();
  await screen.findAllByTestId('link-card');
  fireEvent.click(screen.getByRole('button', { name: /2026년 11월/ }));
  const grid = await screen.findByRole('grid', { name: '2026년 달' });
  const dec = within(grid).getByText('12월').closest('button')!;
  expect(dec).toHaveAttribute('aria-disabled', 'true');
  fireEvent.click(dec);
  act(() => dec.focus());
  fireEvent.keyDown(dec, { key: 'Enter' });
  expect(screen.getByRole('grid', { name: '2026년 달' })).toBeInTheDocument();
  fireEvent.keyDown(dec, { key: ' ' });
  expect(screen.getByRole('grid', { name: '2026년 달' })).toBeInTheDocument();
});

test('R1-02: Enter on a clicked-focused selectable month picks that month, not the roving one', async () => {
  route(() => firstPage());
  renderPage();
  await screen.findAllByTestId('link-card');
  fireEvent.click(screen.getByRole('button', { name: /2026년 11월/ }));
  const grid = await screen.findByRole('grid', { name: '2026년 달' });
  const sep = within(grid).getByText('9월').closest('button')!;
  act(() => sep.focus()); // 클릭 없이 초점만 이동(예: 포인터 down 후 이동)한 상태에서 Enter
  fireEvent.keyDown(sep, { key: 'Enter' });
  await waitFor(() => expect(screen.queryByRole('grid', { name: '2026년 달' })).not.toBeInTheDocument());
  expect(screen.getByRole('button', { name: /2026년 9월/ })).toBeInTheDocument();
});
