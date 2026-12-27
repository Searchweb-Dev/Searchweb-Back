import React from 'react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithIntl as render } from '@/test/renderWithIntl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError, fetchClient } from '@/lib/api/fetchClient';
import { useAuthStore } from '@/lib/store/authStore';
import { useCalendarSession } from '@/lib/calendar/session';
import { DashboardCalendar } from './DashboardCalendar';
import type { CalendarDay, CalendarLinkItem } from '@/lib/types/calendar';

// 작업84 / F81-02: 목록 바닥 도달 시 다음 페이지 자동 조회(AC-07b, 설계 list-foot) 회귀 방지
const push = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }), usePathname: () => '/dashboard' }));
jest.mock('@/lib/api/fetchClient', () => ({ ...jest.requireActual('@/lib/api/fetchClient'), fetchClient: jest.fn() }));
jest.mock('@/lib/api/bookmarkApi', () => ({ useRecordBookmarkView: () => ({ mutate: jest.fn() }) }));

const api = fetchClient as jest.Mock;
const RANGE = { timezone: 'Asia/Seoul', minDate: '2026-06-01', maxDate: '2026-11-30', today: '2026-11-22' };

// IntersectionObserver 대역: 살아 있는 감시자에게 "바닥 보임"을 알린다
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
    for (const o of observers.filter((x) => x.alive)) {
      o.cb([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
    }
  });
}

const item = (i: number): CalendarLinkItem => ({
  bookmarkId: 1000 + i, title: `QA ${i}`, url: `https://q.test/${i}`, domain: 'q.test', host: 'q.test', faviconUrl: null,
  createdAt: '2026-11-22T09:00:00+09:00', folder: { folderId: 3, folderName: 'Work', folderType: 'CUSTOM' }, tags: [],
});
const page1 = { date: '2026-11-22', totalCount: 103, hostsAvailable: true, nextCursor: 'c1', hasMore: true,
  items: Array.from({ length: 100 }, (_, i) => item(i)) };
const page2 = { date: '2026-11-22', totalCount: 103, hostsAvailable: true, nextCursor: null, hasMore: false,
  items: [100, 101, 102].map(item) };

function days(from: string, n: number): CalendarDay[] {
  const [y, m, d] = from.split('-').map(Number);
  return Array.from({ length: n }, (_, i) => ({
    date: new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10), count: 0, sites: [], hasMoreSites: false,
  }));
}

function route(nextPage: () => unknown) {
  api.mockImplementation((url: string) => {
    if (url === '/api/dashboard/calendar/range') return Promise.resolve(RANGE);
    if (url.includes('/summary')) {
      const p = new URL(url, 'http://x').searchParams;
      const from = p.get('from')!;
      const n = Math.round((Date.parse(p.get('to')!) - Date.parse(from)) / 86400000) + 1;
      return Promise.resolve({ from, to: p.get('to'), hostsAvailable: true, days: days(from, n) });
    }
    if (url.includes('/folders')) return Promise.resolve({ date: '2026-11-22', totalCount: 103, folders: [] });
    if (url.includes('/links')) {
      if (!url.includes('cursor=')) return Promise.resolve(page1);
      try { return Promise.resolve(nextPage()); } catch (e) { return Promise.reject(e); }
    }
    return Promise.reject(new Error(`unexpected ${url}`));
  });
}
const cursorCalls = () => api.mock.calls.filter(([u]) => String(u).includes('/links') && String(u).includes('cursor=c1')).length;

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><DashboardCalendar /></QueryClientProvider>);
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

test('reaching the list bottom loads the next page automatically (100 → 103), then stops', async () => {
  route(() => page2);
  renderPage();
  expect(await screen.findAllByTestId('link-card')).toHaveLength(100);
  expect(screen.getByText('아래로 스크롤해도 자동으로 불러옵니다')).toBeInTheDocument();
  expect(cursorCalls()).toBe(0);
  reachBottom();
  await waitFor(() => expect(screen.getAllByTestId('link-card')).toHaveLength(103));
  expect(cursorCalls()).toBe(1);
  expect(screen.queryByTestId('more-button')).not.toBeInTheDocument();
  expect(screen.queryByTestId('list-sentinel')).not.toBeInTheDocument();
  reachBottom();
  expect(cursorCalls()).toBe(1);
  expect(new Set(screen.getAllByTestId('link-card').map((c) => c.textContent)).size).toBe(103);
});

test('repeated bottom signals while a page is loading send only one request', async () => {
  let release!: (v: unknown) => void;
  route(() => new Promise((r) => { release = r; }));
  renderPage();
  await screen.findAllByTestId('link-card');
  reachBottom();
  reachBottom();
  reachBottom();
  expect(cursorCalls()).toBe(1);
  await act(async () => { release(page2); });
  await waitFor(() => expect(screen.getAllByTestId('link-card')).toHaveLength(103));
  expect(cursorCalls()).toBe(1);
});

test('next-page failure keeps loaded items, no automatic retry loop, manual retry recovers', async () => {
  let fail = true;
  route(() => { if (fail) throw new ApiError({ message: 'x', status: 500 }); return page2; });
  renderPage();
  await screen.findAllByTestId('link-card');
  reachBottom();
  const err = await screen.findByTestId('more-error', {}, { timeout: 4000 });
  expect(err).toHaveTextContent('위 100건은 그대로 유지됩니다');
  expect(screen.getAllByTestId('link-card')).toHaveLength(100);
  const afterFailure = cursorCalls(); // 5xx 기본 재시도 1회 포함(설계 4.3절)
  reachBottom();
  reachBottom();
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
  expect(cursorCalls()).toBe(afterFailure);
  fail = false;
  fireEvent.click(screen.getByRole('button', { name: '추가 조회 다시 시도' }));
  await waitFor(() => expect(screen.getAllByTestId('link-card')).toHaveLength(103));
  expect(cursorCalls()).toBe(afterFailure + 1);
});

test('manual [더 보기] still works and is not doubled by the auto loader', async () => {
  route(() => page2);
  renderPage();
  await screen.findAllByTestId('link-card');
  fireEvent.click(screen.getByTestId('more-button'));
  reachBottom();
  await waitFor(() => expect(screen.getAllByTestId('link-card')).toHaveLength(103));
  expect(cursorCalls()).toBe(1);
});

test('without IntersectionObserver the manual button remains the access path', async () => {
  delete (global as unknown as { IntersectionObserver?: unknown }).IntersectionObserver;
  route(() => page2);
  renderPage();
  await screen.findAllByTestId('link-card');
  expect(cursorCalls()).toBe(0);
  fireEvent.click(screen.getByTestId('more-button'));
  await waitFor(() => expect(screen.getAllByTestId('link-card')).toHaveLength(103));
});
