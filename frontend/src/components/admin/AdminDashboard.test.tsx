import React from 'react';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderWithIntl as render } from '@/test/renderWithIntl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError, fetchClient } from '@/lib/api/fetchClient';
import { useAuthStore } from '@/lib/store/authStore';
import { adminSession } from '@/lib/query/protectedSession';
import { Sidebar } from '@/components/layout/Sidebar';
import { AuthProvider } from '@/components/providers/AuthProvider';
import { AdminDashboard } from './AdminDashboard';
import type { AdminActivation, AdminMemberPage, AdminOverview, AdminPeriod, MemberItem } from '@/lib/types/admin';
import * as analytics from '@/lib/analytics';

const push = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push, replace: jest.fn() }), usePathname: () => '/admin' }));
jest.mock('@/lib/api/fetchClient', () => ({ ...jest.requireActual('@/lib/api/fetchClient'), fetchClient: jest.fn() }));

const api = fetchClient as jest.Mock;
const AS_OF = '2027-01-08T14:32:05+09:00';
const R = '2026-12-22T15:40:00+09:00';

function addDays(date: string, n: number) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

const OVERVIEW: AdminOverview = {
  asOf: AS_OF, today: '2027-01-08', collectionStartedAt: R, totalMembers: 48, keptLinks: 1535,
  activeMembers: {
    today: { from: '2027-01-08', to: '2027-01-08', count: 11 },
    last7Days: { from: '2027-01-02', to: '2027-01-08', count: 20 },
    last30Days: { from: '2026-12-10', to: '2027-01-08', count: 31 },
  },
};

function period(days: number, opts: { noData?: boolean } = {}): AdminPeriod {
  const from = addDays('2027-01-08', -(days - 1));
  return {
    asOf: AS_OF, days: days as 7 | 30 | 90, from, to: '2027-01-08', collectionStartedAt: R, fullCollectionFrom: '2026-12-23',
    newMembers: opts.noData ? 0 : 14, saves: opts.noData ? 0 : 361, noData: !!opts.noData,
    daily: Array.from({ length: days }, (_, i) => {
      const date = addDays(from, i);
      const state = date < '2026-12-22' ? 'NOT_COLLECTED' : date === '2026-12-22' ? 'PARTIAL' : date === '2027-01-01' ? 'ZERO' : 'NORMAL';
      return { date, newMembers: 0, saves: 0, access: { state, count: state === 'NOT_COLLECTED' ? null : state === 'ZERO' ? 0 : 3 } };
    }),
  };
}

function activation(days: number): AdminActivation {
  return {
    asOf: AS_OF, days: days as 7 | 30 | 90, from: addDays('2027-01-08', -(days - 1)), to: '2027-01-08', cohortSize: 14,
    firstSave: { numerator: 10, denominator: 14, ratePercent: 71.4, emptyReason: null },
    sevenDaySave: { numerator: 6, denominator: 11, ratePercent: 54.5, waiting: 3, emptyReason: null },
  };
}

const LONG = 'very.long.address.for.layout.check+relink-admin@mail.example.org';
function member(i: number, over: Partial<MemberItem> = {}): MemberItem {
  return {
    no: i, memberId: 100 - i, email: i === 1 ? LONG : `user${i}@example.test`, maskedName: i % 5 === 0 ? null : '홍*동',
    nickname: i % 7 === 0 ? null : `nick${i}`, joinedDate: '2026-12-01',
    lastActivity: i % 3 === 0 ? null : { date: '2027-01-0' + ((i % 8) + 1), source: i % 2 ? 'ACCESS' : 'SAVE' },
    keptLinks: 1200 + i, folders: 3, status: i % 10 === 0 ? 'BLOCKED' : 'ACTIVE', ...over,
  };
}
function page(p = 1, total = 48): AdminMemberPage {
  const totalPages = Math.ceil(total / 20);
  const count = total === 0 ? 0 : p < totalPages ? 20 : total - 20 * (totalPages - 1);
  return {
    asOf: AS_OF, today: '2027-01-08', page: total === 0 ? 1 : p, pageSize: 20, totalCount: total, totalPages, pageAdjusted: false,
    items: Array.from({ length: count }, (_, i) => member((p - 1) * 20 + i + 1)),
  };
}

type Handler = (url: string, init?: RequestInit) => unknown;
function route(over: Partial<Record<'overview' | 'period' | 'activation' | 'members', Handler>> = {}) {
  const base: Record<string, Handler> = {
    overview: () => OVERVIEW,
    period: (url) => period(Number(new URL(url, 'http://x').searchParams.get('days'))),
    activation: (url) => activation(Number(new URL(url, 'http://x').searchParams.get('days'))),
    members: (_u, init) => page(JSON.parse(String(init?.body)).page ?? 1),
    ...over,
  };
  api.mockImplementation((url: string, init?: RequestInit) => {
    const key = url.includes('/overview') ? 'overview' : url.includes('/period') ? 'period'
      : url.includes('/activation') ? 'activation' : url.includes('/members/search') ? 'members' : null;
    if (!key) return Promise.reject(new Error(`unexpected ${url}`));
    try {
      const v = base[key](url, init);
      return v instanceof Promise ? v : Promise.resolve(v);
    } catch (e) {
      return Promise.reject(e);
    }
  });
}
const calls = (part: string) => api.mock.calls.filter(([u]) => String(u).includes(part));

const observers: RO[] = [];
class RO {
  cb: ResizeObserverCallback;
  constructor(cb: ResizeObserverCallback) { this.cb = cb; observers.push(this); }
  observe(el: Element) {
    this.el = el;
    this.cb([{ contentRect: { width: widthOf(el) } } as ResizeObserverEntry], this as unknown as ResizeObserver);
  }
  el: Element | null = null;
  unobserve() {}
  off = false;
  disconnect() { this.off = true; }
}
function widthOf(el: Element | null) {
  return (el as HTMLElement | null)?.dataset.testid === 'admin-body' ? (globalThis as { __adminWidth?: number }).__adminWidth ?? 1384 : 400;
}
/** 끊기지 않은 모든 관찰자에게 크기 변경 알림을 다시 보낸다(창 크기 변경·떨어져 나간 요소의 크기 0 알림 흉내). */
function fireObservers() {
  for (const o of observers.slice()) if (!o.off) o.cb([{ contentRect: { width: widthOf(o.el) } } as ResizeObserverEntry], o as unknown as ResizeObserver);
}

function renderPage(withSidebar = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 1 } } });
  const utils = render(
    <QueryClientProvider client={client}>
      {withSidebar && <Sidebar />}
      <AdminDashboard />
    </QueryClientProvider>,
  );
  return { client, ...utils };
}

beforeAll(() => {
  (globalThis as unknown as { ResizeObserver: typeof RO }).ResizeObserver = RO;
});

beforeEach(() => {
  observers.length = 0;
  api.mockReset();
  push.mockReset();
  (globalThis as { __adminWidth?: number }).__adminWidth = 1384;
  adminSession.useSession.setState({ epoch: 0, blocked: false, denied: false });
  useAuthStore.setState({ member: { memberId: 1, name: 'a', email: 'a', role: 'ROLE_ADMIN' }, accessToken: 't', isAuthenticated: true, isInitializing: false });
});

// ---------------- 진입 순서 (AC-01b·01d) ----------------

test('일반 회원: 관리자 API 호출 없이 즉시 권한 없음 + 사이드바 Admin 메뉴 없음', () => {
  useAuthStore.setState({ member: { memberId: 2, name: 'u', email: 'u', role: 'ROLE_USER' } });
  route();
  renderPage(true);
  expect(screen.getByTestId('admin-forbidden')).toHaveTextContent('관리자만 접근할 수 있습니다.');
  expect(screen.getByText('권한을 최근에 받았다면 다시 로그인해 주세요.')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: '내 링크로 돌아가기' })).toHaveAttribute('href', '/my-links');
  expect(api).not.toHaveBeenCalled();
  expect(screen.queryByTestId('nav-admin')).toBeNull();
  // 기존 메뉴 4개 유지
  for (const name of ['Overview', 'My Links', 'Dashboard', 'Feedback']) expect(screen.getByText(name)).toBeInTheDocument();
});

test('관리자: 머리 + 네 영역 골격 → 네 API 동시 요청 → 값 표시, 사이드바 Admin 메뉴(활성)', async () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  route({ overview: () => gate.then(() => OVERVIEW) });
  renderPage(true);
  expect(screen.getByRole('heading', { level: 1, name: '이용자 현황' })).toBeInTheDocument();
  expect(screen.getAllByTestId('stat-skeleton').length).toBeGreaterThanOrEqual(5);
  expect(screen.getByTestId('clock')).toHaveAttribute('data-state', 'loading');
  expect(screen.getByTestId('refresh')).toBeEnabled();
  await waitFor(() => expect(calls('/members/search')).toHaveLength(1));
  expect(calls('/overview')).toHaveLength(1);
  expect(calls('/period?days=30')).toHaveLength(1);
  expect(calls('/activation?days=30')).toHaveLength(1);
  await act(async () => { release(); });
  await screen.findByTestId('card-total');
  expect(screen.getByTestId('card-total-value')).toHaveTextContent('48명');
  expect(screen.getByTestId('card-kept-value')).toHaveTextContent('1,535개');
  expect(screen.getByTestId('card-today-value')).toHaveTextContent('11명');
  expect(screen.getByTestId('card-new-value')).toHaveTextContent('14명');
  expect(screen.getByTestId('card-saves-value')).toHaveTextContent('361회');
  expect(screen.getByTestId('card-first-value')).toHaveTextContent('71.4%');
  expect(screen.getByTestId('card-first-fraction')).toHaveTextContent('10 / 14명');
  expect(screen.getByTestId('card-seven-waiting')).toHaveTextContent('대기 3명');
  expect(screen.getByTestId('period-range')).toHaveTextContent('2026-12-10 ~ 2027-01-08');
  expect(screen.getByTestId('clock')).toHaveAttribute('data-state', 'asOf');
  const nav = screen.getByTestId('nav-admin');
  expect(nav).toHaveAttribute('href', '/admin');
  expect(nav.className).toContain('bg-primary/20');
  // 표: 20행, No. 1..20, 실명 원문 없음(마스킹 값만), 차단 상태 배지
  const table = await screen.findByTestId('member-table');
  expect(within(table).getAllByRole('row')).toHaveLength(21);
  expect(screen.getByText('총 48명')).toBeInTheDocument();
  expect(screen.getByTestId('pager-page')).toHaveTextContent('1 / 3');
  expect(within(table).getAllByText('차단').length).toBe(2);
  // 회원·권한 변경 조작 없음(AC-06b): 표 안에 버튼은 정렬 머리 4개 + ⓘ 2개뿐
  const buttons = within(table).getAllByRole('button');
  expect(buttons.map((b) => b.getAttribute('title') ?? b.getAttribute('aria-label'))).toEqual([
    '가입일 기준 정렬 (내림차순 — 누르면 오름차순)', '마지막 활동일 기준 정렬', '설명 보기', '보관 링크 수 기준 정렬', '폴더 수 기준 정렬', '설명 보기',
  ]);
  // 이메일 칸에 title 속성 없음
  expect(within(table).getByText(LONG)).not.toHaveAttribute('title');
});

test('일별 접속자 4상태·미수집 빗금·"기록 시작" 점선(마지막 미수집 칸 오른쪽 끝)', async () => {
  route();
  renderPage();
  const svg = await screen.findByTestId('chart-access-svg');
  expect(screen.getByTestId('chart-access-not-collected')).toBeInTheDocument();
  const start = screen.getByTestId('chart-access-record-start');
  const width = 400; // 측정 폭(시험 ResizeObserver)
  const slot = (width - 26 - 6) / 30;
  expect(Number(start.getAttribute('data-x'))).toBeCloseTo(26 + slot * 12);
  expect(svg.querySelectorAll('[data-state="PARTIAL"]')).toHaveLength(1);
  expect(svg.querySelectorAll('[data-state="ZERO"]')).toHaveLength(1);
  // 키보드: 초점 → 마지막 날 툴팁, Home → 첫날(미수집)
  fireEvent.focus(svg);
  expect(screen.getByTestId('chart-access-tip')).toHaveTextContent('2027-01-08 (금)');
  expect(screen.getByTestId('chart-access-tip')).toHaveTextContent('접속자(관리자 제외) · 3명 · 오늘(14:32까지)');
  fireEvent.keyDown(svg, { key: 'Home' });
  expect(screen.getByTestId('chart-access-tip')).toHaveTextContent('미수집 — 접속 기록 시작 전');
  fireEvent.keyDown(svg, { key: 'ArrowRight' });
  expect(screen.getByTestId('chart-access-tip')).toHaveTextContent('2026-12-11');
  for (let i = 0; i < 11; i++) fireEvent.keyDown(svg, { key: 'ArrowRight' });
  expect(screen.getByTestId('chart-access-tip')).toHaveTextContent('3명 · 부분 수집(15:40 이후만)');
  // 경고 "!" 상태는 없다
  expect(svg.querySelector('[data-state="WARN"]')).toBeNull();
});

// ---------------- 403·401 (AC-07a·b, D-01·D-15) ----------------

test('사용 중 403: 관리자 캐시 제거 + 권한 없음 화면 + 사이드바 Admin 메뉴 숨김', async () => {
  route({ period: () => { throw new ApiError({ message: 'forbidden', status: 403, code: 'A005' }); } });
  const { client } = renderPage(true);
  await screen.findByTestId('admin-forbidden');
  expect(screen.queryByTestId('nav-admin')).toBeNull();
  expect(client.getQueryCache().findAll({ queryKey: ['admin'] })).toHaveLength(0);
  expect(push).not.toHaveBeenCalled();
});

test('최종 401: logout·/login 1회(여러 영역 동시 401), 처리 중 골격 유지', async () => {
  let finish!: () => void;
  const logout = jest.fn(() => new Promise<void>((r) => { finish = r; }));
  useAuthStore.setState({ logout });
  const e401 = () => { throw new ApiError({ message: 'expired', status: 401, code: 'AUTH_EXPIRED' }); };
  route({ overview: e401, period: e401, activation: e401, members: e401 });
  renderPage();
  await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
  expect(screen.queryByTestId('admin-forbidden')).toBeNull();
  expect(screen.queryByTestId('all-fail')).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getAllByTestId('stat-skeleton').length).toBeGreaterThanOrEqual(5);
  expect(push).not.toHaveBeenCalled();
  await act(async () => { finish(); });
  await waitFor(() => expect(push).toHaveBeenCalledWith('/login'));
  expect(push).toHaveBeenCalledTimes(1);
});

test('최종 401 처리 완료 → /login 이동 1회', async () => {
  const logout = jest.fn(() => Promise.resolve());
  useAuthStore.setState({ logout });
  const e401 = () => { throw new ApiError({ message: 'expired', status: 401 }); };
  route({ overview: e401, members: e401 });
  renderPage();
  await waitFor(() => expect(push).toHaveBeenCalledWith('/login'));
  expect(push).toHaveBeenCalledTimes(1);
  expect(logout).toHaveBeenCalledTimes(1);
});

// ---------------- 영역 실패·전체 실패·다시 시도 (D-02) ----------------

test('일부 실패: 그 영역만 고정 문구 + 다시 시도, 다시 시도 중 그 영역만 골격', async () => {
  let fail = true;
  let release!: () => void;
  route({
    activation: (url) => {
      if (fail) throw new ApiError({ message: 'x', status: 500 });
      return new Promise((r) => { release = () => r(activation(Number(new URL(url, 'http://x').searchParams.get('days')))); });
    },
  });
  renderPage();
  const err = await screen.findByTestId('error-activation');
  expect(err).toHaveTextContent('활성화 지표를 불러오지 못했습니다.');
  expect(screen.getByTestId('card-new')).toBeInTheDocument();
  fail = false;
  fireEvent.click(within(err).getByRole('button', { name: '다시 시도' }));
  await waitFor(() => expect(screen.queryByTestId('error-activation')).toBeNull());
  // 활성화 영역만 골격, 다른 영역 그대로
  expect(screen.getAllByTestId('stat-skeleton')).toHaveLength(2);
  expect(screen.getByTestId('card-total')).toBeInTheDocument();
  expect(screen.getByTestId('refresh')).toBeEnabled();
  await act(async () => { release(); });
  expect(await screen.findByTestId('card-first')).toBeInTheDocument();
});

test('네 영역 모두 실패: 하나로 합친 안내 + 시계 "조회하지 못했습니다"', async () => {
  const e500 = () => { throw new ApiError({ message: 'x', status: 500 }); };
  route({ overview: e500, period: e500, activation: e500, members: e500 });
  renderPage();
  const box = await screen.findByTestId('all-fail');
  expect(box).toHaveTextContent('관리자 정보를 불러오지 못했습니다.');
  expect(screen.queryByTestId('area-overview')).toBeNull();
  expect(screen.getByTestId('clock')).toHaveAttribute('data-state', 'failed');
});

test('기간 전환: 기간 지표·활성화·차트만 골격, 현재 현황·목록 유지, 그동안 새로고침 비활성', async () => {
  let release!: () => void;
  route({ period: (url) => {
    const days = Number(new URL(url, 'http://x').searchParams.get('days'));
    return days === 7 ? new Promise((r) => { release = () => r(period(7)); }) : period(days);
  } });
  renderPage();
  await screen.findByTestId('card-new');
  await screen.findByTestId('member-table');
  fireEvent.click(screen.getByRole('button', { name: '최근 7일' }));
  expect(screen.getByRole('button', { name: '최근 7일' })).toHaveAttribute('aria-pressed', 'true');
  await waitFor(() => expect(screen.queryByTestId('card-new')).toBeNull());
  expect(screen.getAllByTestId('chart-skeleton')).toHaveLength(3);
  expect(screen.getByTestId('card-total')).toBeInTheDocument();
  expect(screen.getByTestId('member-table')).toBeInTheDocument();
  expect(screen.getByTestId('refresh')).toBeDisabled();
  await act(async () => { release(); });
  await screen.findByTestId('card-new');
  expect(screen.getByTestId('period-range')).toHaveTextContent('2027-01-02 ~ 2027-01-08');
  await waitFor(() => expect(screen.getByTestId('refresh')).toBeEnabled());
  expect(calls('/overview')).toHaveLength(1);
  expect(calls('/members/search')).toHaveLength(1);
});

test('새로고침: 네 영역 골격 + 버튼 비활성 + 시계 회전(이전 조회 시각)', async () => {
  route();
  renderPage();
  await screen.findByTestId('card-total');
  await screen.findByTestId('member-table');
  let releaseAll!: () => void;
  const gate = new Promise<void>((r) => { releaseAll = r; });
  route({
    overview: () => gate.then(() => ({ ...OVERVIEW, asOf: '2027-01-08T14:40:00+09:00' })),
    period: () => gate.then(() => period(30)),
    activation: () => gate.then(() => activation(30)),
    members: () => gate.then(() => page(1)),
  });
  fireEvent.click(screen.getByTestId('refresh'));
  await waitFor(() => expect(screen.getByTestId('refresh')).toBeDisabled());
  expect(screen.queryByTestId('card-total')).toBeNull();
  expect(screen.queryByTestId('card-first')).toBeNull();
  expect(screen.getByTestId('members-skeleton')).toBeInTheDocument();
  expect(screen.getByTestId('clock')).toHaveAttribute('data-state', 'loading');
  await act(async () => { releaseAll(); });
  await screen.findByTestId('card-total');
  await waitFor(() => expect(screen.getByTestId('refresh')).toBeEnabled());
  expect(screen.getByTestId('clock')).toHaveAttribute('data-state', 'asOf');
});

test('데이터 없음 안내 + 활성화 분모 0 두 이유', async () => {
  route({
    period: () => period(30, { noData: true }),
    activation: () => ({
      ...activation(30), cohortSize: 0,
      firstSave: { numerator: 0, denominator: 0, ratePercent: null, emptyReason: 'NO_SIGNUPS' },
      sevenDaySave: { numerator: 0, denominator: 0, ratePercent: null, waiting: 0, emptyReason: 'NO_SIGNUPS' },
    }),
  });
  renderPage();
  expect(await screen.findByTestId('period-nodata')).toHaveTextContent('해당 기간 데이터가 없습니다.');
  expect(screen.getByTestId('card-first-reason')).toHaveTextContent('기간 내 가입자 없음');
  expect(screen.getByTestId('card-seven-reason')).toHaveTextContent('기간 내 가입자 없음');
  expect(screen.getByTestId('card-first-value')).toHaveTextContent('—');
});

test('7일 비율 관찰 대기만 있을 때: "관찰 대기 N명"', async () => {
  route({ activation: () => ({ ...activation(7), sevenDaySave: { numerator: 0, denominator: 0, ratePercent: null, waiting: 4, emptyReason: 'WAITING' } }) });
  renderPage();
  expect(await screen.findByTestId('card-seven-reason')).toHaveTextContent('관찰 대기 4명');
});

test('R 없음: 접속자 카드 "—" + ⓘ "접속 기록이 아직 시작되지 않았습니다", 점선 없음', async () => {
  route({
    overview: () => ({ ...OVERVIEW, collectionStartedAt: null, activeMembers: {
      today: { ...OVERVIEW.activeMembers.today, count: null },
      last7Days: { ...OVERVIEW.activeMembers.last7Days, count: null },
      last30Days: { ...OVERVIEW.activeMembers.last30Days, count: null } } }),
    period: () => {
      const p = period(30);
      return { ...p, collectionStartedAt: null, fullCollectionFrom: null, daily: p.daily.map((d) => ({ ...d, access: { state: 'NOT_COLLECTED', count: null } })) };
    },
  });
  renderPage();
  expect(await screen.findByTestId('card-today-value')).toHaveTextContent('—');
  await screen.findByTestId('chart-access-svg');
  expect(screen.queryByTestId('chart-access-record-start')).toBeNull();
  const help = within(screen.getByTestId('card-today')).getByRole('button', { name: '설명 보기' });
  fireEvent.focus(help);
  expect(await screen.findByRole('tooltip')).toHaveTextContent('접속 기록이 아직 시작되지 않았습니다');
});

// ---------------- 회원 목록 (AC-05c~h, D-11) ----------------

test('검색: 250ms 뒤 POST 본문으로 적용(주소에 검색어 없음), 적용 줄·결과 수, 분석 전송 없음', async () => {
  const spy = jest.spyOn(analytics, 'trackEvent');
  route();
  renderPage();
  await screen.findByTestId('member-table');
  jest.useFakeTimers();
  try {
    fireEvent.change(screen.getByRole('textbox'), { target: { value: ' kim ' } });
    act(() => { jest.advanceTimersByTime(249); });
    expect(calls('/members/search')).toHaveLength(1);
    act(() => { jest.advanceTimersByTime(1); });
  } finally {
    jest.useRealTimers();
  }
  await waitFor(() => expect(calls('/members/search')).toHaveLength(2));
  const [url, init] = calls('/members/search')[1];
  expect(url).toBe('/api/admin/members/search');
  expect(init.method).toBe('POST');
  expect(JSON.parse(init.body)).toEqual({ query: 'kim', scope: 'ALL', filters: { blocked: false, recentAccess: false, recentSignup: false }, sort: 'JOINED_DESC', page: 1 });
  const line = await screen.findByTestId('applied-line');
  expect(line).toHaveTextContent("'kim'");
  await waitFor(() => expect(screen.getByTestId('applied-count')).toHaveTextContent('결과 48명'));
  expect(spy).not.toHaveBeenCalled();
  expect(JSON.stringify((window as unknown as { dataLayer?: unknown[] }).dataLayer ?? [])).not.toContain('kim');
  expect(window.location.search).toBe('');
  expect(window.localStorage.length + window.sessionStorage.length).toBe(0);
  spy.mockRestore();
});

test('Enter 즉시 적용, 같은 검색어 재조회 없음, 지우기 → 필터 유지·입력창 초점', async () => {
  route();
  renderPage();
  await screen.findByTestId('member-table');
  fireEvent.click(screen.getByTestId('chip-blocked'));
  await waitFor(() => expect(calls('/members/search')).toHaveLength(2));
  const input = screen.getByRole('textbox');
  fireEvent.change(input, { target: { value: 'lee' } });
  fireEvent.keyDown(input, { key: 'Enter', keyCode: 13 });
  await waitFor(() => expect(calls('/members/search')).toHaveLength(3));
  fireEvent.keyDown(input, { key: 'Enter', keyCode: 13 });
  await new Promise((r) => setTimeout(r, 300));
  expect(calls('/members/search')).toHaveLength(3);
  fireEvent.click(screen.getByRole('button', { name: '검색어 지우기' }));
  await waitFor(() => expect(calls('/members/search')).toHaveLength(4));
  expect(JSON.parse(calls('/members/search')[3][1].body)).toMatchObject({ query: null, filters: { blocked: true } });
  expect(document.activeElement).toBe(input);
  expect(input).toHaveAttribute('maxLength', '255');
});

test('범위 메뉴: 적용 검색어가 없으면 자리표시·title 만 바뀌고 조회하지 않음 (명세 4.2, F-1)', async () => {
  route();
  renderPage();
  await screen.findByTestId('member-table');
  expect(calls('/members/search')).toHaveLength(1);
  const scope = screen.getByRole('button', { name: '검색 범위: 전체' });
  expect(screen.getByPlaceholderText('이메일 또는 닉네임 검색')).toBeInTheDocument();
  fireEvent.click(scope);
  fireEvent.click(screen.getByRole('menuitemradio', { name: /닉네임/ }));
  expect(screen.getByPlaceholderText('닉네임 검색')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '검색 범위: 닉네임' })).toHaveAttribute('title', '검색 범위: 닉네임');
  fireEvent.click(screen.getByRole('button', { name: '검색 범위: 닉네임' }));
  fireEvent.click(screen.getByRole('menuitemradio', { name: /이메일/ }));
  expect(screen.getByPlaceholderText('이메일 검색')).toBeInTheDocument();
  await new Promise((r) => setTimeout(r, 300));
  expect(calls('/members/search')).toHaveLength(1);
  // 흐림·골격 없이 그대로
  expect(screen.getByTestId('member-rows')).not.toHaveAttribute('aria-busy');
  expect(screen.queryByTestId('members-skeleton')).toBeNull();
  // 이후 검색어가 적용되면 그때 선택한 범위로 한 번 조회
  const input = screen.getByRole('textbox');
  fireEvent.change(input, { target: { value: 'kim' } });
  fireEvent.keyDown(input, { key: 'Enter', keyCode: 13 });
  await waitFor(() => expect(calls('/members/search')).toHaveLength(2));
  expect(JSON.parse(calls('/members/search')[1][1].body)).toMatchObject({ query: 'kim', scope: 'EMAIL', page: 1 });
});

test('범위 메뉴: 적용 검색어가 있으면(2쪽 상태) 범위 변경 즉시 1회 재조회·첫 페이지 (명세 4.2, F-1)', async () => {
  route();
  renderPage();
  await screen.findByTestId('member-table');
  const input = screen.getByRole('textbox');
  fireEvent.change(input, { target: { value: 'kim' } });
  fireEvent.keyDown(input, { key: 'Enter', keyCode: 13 });
  await waitFor(() => expect(calls('/members/search')).toHaveLength(2));
  await waitFor(() => expect(screen.getByTestId('pager-next')).not.toHaveAttribute('aria-disabled', 'true'));
  fireEvent.click(screen.getByTestId('pager-next'));
  await waitFor(() => expect(JSON.parse(calls('/members/search').at(-1)![1].body).page).toBe(2));
  await waitFor(() => expect(screen.getByTestId('pager-page')).toHaveTextContent('2 / 3'));
  const n = calls('/members/search').length;
  fireEvent.click(screen.getByRole('button', { name: '검색 범위: 전체' }));
  fireEvent.click(screen.getByRole('menuitemradio', { name: /닉네임/ }));
  await waitFor(() => expect(calls('/members/search')).toHaveLength(n + 1));
  expect(JSON.parse(calls('/members/search')[n][1].body)).toEqual({
    query: 'kim', scope: 'NICKNAME', filters: { blocked: false, recentAccess: false, recentSignup: false }, sort: 'JOINED_DESC', page: 1,
  });
  await new Promise((r) => setTimeout(r, 300));
  expect(calls('/members/search')).toHaveLength(n + 1);
});

test('필터 3종 AND·[필터] 모두 끄기·적용 줄 모두 지우기', async () => {
  route();
  renderPage();
  await screen.findByTestId('member-table');
  expect(screen.getByTitle('필터')).toBeInTheDocument();
  fireEvent.click(screen.getByTestId('chip-blocked'));
  fireEvent.click(screen.getByTestId('chip-access'));
  fireEvent.click(screen.getByTestId('chip-signup'));
  await waitFor(() => expect(JSON.parse(calls('/members/search').at(-1)![1].body).filters).toEqual({ blocked: true, recentAccess: true, recentSignup: true }));
  expect(screen.getByTestId('chip-access')).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByTestId('applied-line')).toHaveTextContent('차단 회원 · 최근 7일 접속 · 최근 7일 가입');
  fireEvent.click(screen.getByTitle('필터 모두 끄기'));
  await waitFor(() => expect(JSON.parse(calls('/members/search').at(-1)![1].body).filters).toEqual({ blocked: false, recentAccess: false, recentSignup: false }));
  expect(screen.queryByTestId('applied-line')).toBeNull();
  const n = calls('/members/search').length;
  fireEvent.click(screen.getByTitle('필터'));
  await new Promise((r) => setTimeout(r, 50));
  expect(calls('/members/search')).toHaveLength(n);
});

test.each([
  ['ALL', 'kim', true],
  ['NICKNAME', 'kim', true],
  ['EMAIL', 'kim', false],
  ['ALL', '', false],
])('0건 화면: 범위 %s · 검색어 "%s" → 실명 안내 %s, 바닥 없음', async (scope, q, hint) => {
  route({ members: (_u, init) => {
    const body = JSON.parse(String(init?.body));
    return body.query || body.filters.blocked ? page(1, 0) : page(1);
  } });
  renderPage();
  await screen.findByTestId('member-table');
  if (scope !== 'ALL') {
    fireEvent.click(screen.getByRole('button', { name: '검색 범위: 전체' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: new RegExp(scope === 'EMAIL' ? '이메일' : '닉네임') }));
  }
  if (q) {
    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: q } });
    fireEvent.keyDown(input, { key: 'Enter', keyCode: 13 });
  } else {
    fireEvent.click(screen.getByTestId('chip-blocked'));
  }
  const empty = await screen.findByTestId('members-empty');
  expect(empty).toHaveTextContent('조건에 맞는 회원이 없습니다.');
  expect(!!within(empty).queryByTestId('empty-realname')).toBe(hint);
  expect(screen.queryByTestId('pager-next')).toBeNull();
  await waitFor(() => expect(screen.getByTestId('applied-count')).toHaveTextContent('결과 0명'));
  fireEvent.click(within(empty).getByRole('button', { name: '검색·필터 모두 지우기' }));
  await screen.findByTestId('member-table');
  expect(screen.getByRole('textbox')).toHaveValue('');
});

test('목록 조건 변경: 300ms 전 이전 행 흐림·수 숨김·이전/다음 aria-disabled, 이후 골격, 늦은 이전 응답 무시', async () => {
  const pending: Array<{ body: { page: number; sort: string }; resolve: (v: unknown) => void }> = [];
  route({ members: (_u, init) => {
    const body = JSON.parse(String(init?.body));
    if (body.page === 1 && body.sort === 'JOINED_DESC') return page(1);
    return new Promise((resolve) => pending.push({ body, resolve }));
  } });
  renderPage();
  await screen.findByTestId('member-table');
  const next = screen.getByTestId('pager-next');
  next.focus();
  fireEvent.click(next);
  const rows = screen.getByTestId('member-rows');
  expect(rows).toHaveAttribute('aria-busy', 'true');
  expect(rows.className).toContain('opacity-50');
  expect(screen.queryByText('총 48명')).toBeNull();
  expect(screen.getByTestId('pager-next')).toHaveAttribute('aria-disabled', 'true');
  expect(document.activeElement).toBe(screen.getByTestId('pager-next'));
  await waitFor(() => expect(screen.getByTestId('members-skeleton')).toBeInTheDocument(), { timeout: 1000 });
  // 정렬을 바꿔 새 요청 → 이전(2쪽) 응답이 늦게 와도 화면에 쓰지 않는다
  const sortHeader = screen.getByTitle('폴더 수 기준 정렬');
  sortHeader.focus();
  fireEvent.click(sortHeader);
  await waitFor(() => expect(pending).toHaveLength(2));
  await act(async () => { pending[0].resolve(page(2)); });
  expect(screen.queryByText('No.21')).toBeNull();
  expect(screen.queryByText(/^21$/)).toBeNull();
  await act(async () => { pending[1].resolve({ ...page(1), items: page(1).items.map((m) => ({ ...m, email: `sorted-${m.no}@x.test` })) }); });
  expect(await screen.findByText('sorted-1@x.test')).toBeInTheDocument();
  expect(screen.getByText('총 48명')).toBeInTheDocument();
  // 열 머리 정렬 표시·aria-sort 와 드롭다운 표시가 같다
  const th = screen.getByTitle('폴더 수 기준 정렬 (내림차순 — 누르면 오름차순)').closest('th')!;
  expect(th).toHaveAttribute('aria-sort', 'descending');
  expect(screen.getByRole('button', { name: '정렬: 폴더 많은순' })).toBeInTheDocument();
  expect(document.activeElement).toBe(screen.getByTitle('폴더 수 기준 정렬 (내림차순 — 누르면 오름차순)'));
});

test('좁은 본문(<730): 카드 목록 + "표시 안내"(표 머리 ⓘ 와 같은 문구), 표 없음', async () => {
  (globalThis as { __adminWidth?: number }).__adminWidth = 351;
  route();
  renderPage();
  const cards = await screen.findByTestId('member-cards');
  expect(screen.queryByTestId('member-table')).toBeNull();
  expect(within(cards).getAllByRole('listitem')).toHaveLength(20);
  expect(within(cards).getAllByText(/^No\./)).toHaveLength(20);
  const legend = screen.getByRole('button', { name: '표시 안내: 마지막 활동일 출처와 상태' });
  fireEvent.focus(legend);
  const tip = await screen.findByRole('tooltip');
  for (const t of ['접속 — 접속 기록의 최근 날짜', '저장 — 접속 기록이 없어 최근 저장 날짜', '— 활동 기록 없음', '정렬은 출처와 무관하게 표시 날짜 기준', '상태 표시는 계정 상태 값이며 로그인 차단 작동을 보장하지 않습니다.']) {
    expect(tip).toHaveTextContent(t);
  }
});

test('729/730 경계: 730 이면 표', async () => {
  (globalThis as { __adminWidth?: number }).__adminWidth = 730;
  route();
  renderPage();
  expect(await screen.findByTestId('member-table')).toBeInTheDocument();
});

// ---------------- 구현 리뷰 반영 보강 시험 (기획·디자인 검토 지적) ----------------

test('인증 초기화 중(role 미확인): 로딩만 보이고 관리자 API 0회 → 관리자 확인 후 네 API 요청 (AC-01d, R-1)', async () => {
  const initialize = jest.fn();
  useAuthStore.setState({ member: null, accessToken: null, isAuthenticated: false, isInitializing: true, initialize });
  route();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AuthProvider><AdminDashboard /></AuthProvider>
    </QueryClientProvider>,
  );
  expect(initialize).toHaveBeenCalledTimes(1);
  // 언어 결정 전 로딩은 문구 없는 스피너만 (i18n Q-15 허용 차이: 기존 '로딩 중...' 문구 제거)
  expect(document.querySelector('.animate-spin')).toBeInTheDocument();
  expect(document.body.textContent).toBe('');
  await new Promise((r) => setTimeout(r, 100));
  expect(api).not.toHaveBeenCalled();
  expect(screen.queryByTestId('admin-forbidden')).toBeNull();
  // 초기화 끝 + 관리자 확인 → 그때 네 API
  act(() => {
    useAuthStore.setState({ member: { memberId: 1, name: 'a', email: 'a', role: 'ROLE_ADMIN' }, accessToken: 't', isAuthenticated: true, isInitializing: false });
  });
  await screen.findByTestId('member-table');
  expect(calls('/overview')).toHaveLength(1);
  expect(calls('/members/search')).toHaveLength(1);
});

test('AdminDashboard 단독: member 없음(role 미확인)이면 관리자 API 0회 (AC-01d, R-1)', async () => {
  useAuthStore.setState({ member: null, accessToken: null, isAuthenticated: false, isInitializing: true });
  route();
  renderPage();
  await new Promise((r) => setTimeout(r, 100));
  expect(api).not.toHaveBeenCalled();
});

/** 기간 7일·검색어 kim·범위 닉네임·차단 필터·폴더 많은순·2쪽 상태를 만든다. */
async function setUpMemberState() {
  fireEvent.click(screen.getByRole('button', { name: '최근 7일' }));
  await screen.findByTestId('card-new');
  const input = screen.getByRole('textbox');
  fireEvent.change(input, { target: { value: 'kim' } });
  fireEvent.keyDown(input, { key: 'Enter', keyCode: 13 });
  await waitFor(() => expect(JSON.parse(calls('/members/search').at(-1)![1].body).query).toBe('kim'));
  fireEvent.click(screen.getByRole('button', { name: '검색 범위: 전체' }));
  fireEvent.click(screen.getByRole('menuitemradio', { name: /닉네임/ }));
  fireEvent.click(screen.getByTestId('chip-blocked'));
  fireEvent.click(screen.getByTitle('폴더 수 기준 정렬'));
  await waitFor(() => expect(JSON.parse(calls('/members/search').at(-1)![1].body).sort).toBe('FOLDERS_DESC'));
  await screen.findByTestId('member-table');
  await waitFor(() => expect(screen.getByTestId('pager-next')).not.toHaveAttribute('aria-disabled', 'true'));
  fireEvent.click(screen.getByTestId('pager-next'));
  await waitFor(() => expect(JSON.parse(calls('/members/search').at(-1)![1].body).page).toBe(2));
  await waitFor(() => expect(screen.getByTestId('refresh')).toBeEnabled());
  return input;
}
const KEPT_STATE = { query: 'kim', scope: 'NICKNAME', filters: { blocked: true, recentAccess: false, recentSignup: false }, sort: 'FOLDERS_DESC', page: 2 };

test('새로고침: 기간·검색어·범위·필터·정렬·쪽을 그대로 다시 조회, 입력창 유지 (AC-07d, R-2)', async () => {
  route();
  renderPage();
  await screen.findByTestId('member-table');
  const input = await setUpMemberState();
  const before = { m: calls('/members/search').length, p: calls('/period').length, a: calls('/activation').length };
  fireEvent.click(screen.getByTestId('refresh'));
  await waitFor(() => expect(calls('/members/search').length).toBe(before.m + 1));
  expect(JSON.parse(calls('/members/search').at(-1)![1].body)).toEqual(KEPT_STATE);
  await waitFor(() => expect(calls('/period').length).toBe(before.p + 1));
  expect(calls('/period').at(-1)![0]).toContain('days=7');
  expect(calls('/activation').at(-1)![0]).toContain('days=7');
  expect(input).toHaveValue('kim');
  await waitFor(() => expect(screen.getByTestId('refresh')).toBeEnabled());
  expect(screen.getByRole('button', { name: '최근 7일' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByTestId('chip-blocked')).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: '검색 범위: 닉네임' })).toBeInTheDocument();
}, 20000);

test('회원 목록 영역 "다시 시도": 같은 조건(검색어·범위·필터·정렬·쪽)으로 그 영역만 다시 조회 (AC-07b·07d, R-2)', async () => {
  route();
  renderPage();
  await screen.findByTestId('member-table');
  await setUpMemberState();
  let fail = true;
  route({ members: (_u, init) => {
    if (fail) throw new ApiError({ message: 'x', status: 500 });
    return page(JSON.parse(String(init?.body)).page ?? 1);
  } });
  fireEvent.click(screen.getByTestId('refresh'));
  const err = await screen.findByTestId('error-members');
  const counts = { o: calls('/overview').length, p: calls('/period').length };
  fail = false;
  fireEvent.click(within(err).getByRole('button', { name: '다시 시도' }));
  await screen.findByTestId('member-table');
  expect(JSON.parse(calls('/members/search').at(-1)![1].body)).toEqual(KEPT_STATE);
  expect(calls('/overview')).toHaveLength(counts.o);
  expect(calls('/period')).toHaveLength(counts.p);
}, 20000);

/** ⓘ 상자 글자(줄바꿈 안 되는 하이픈·붙는 공백을 보통 글자로). */
async function tipText(container: HTMLElement, name = '설명 보기') {
  const btn = within(container).getByRole('button', { name });
  fireEvent.focus(btn);
  const text = ((await screen.findByRole('tooltip')).textContent ?? '').replace(/\u2011/g, '-').replace(/\u00a0/g, ' ');
  fireEvent.blur(btn);
  fireEvent.keyDown(btn, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
  return text;
}

test('R 있음: 오늘·7일·30일 접속자 카드 ⓘ 문구, 30일 카드에만 "그 이전 날짜는 세지 않음" (AC-08c, R-3)', async () => {
  route();
  renderPage();
  await screen.findByTestId('card-today');
  const today = await tipText(screen.getByTestId('card-today'));
  expect(today).toBe('2027-01-08 00:00 ~ 14:32 KST · 관리자 제외 · 접속 기록은 2026-12-22 15:40 KST부터 집계');
  const d7 = await tipText(screen.getByTestId('card-7'));
  expect(d7).toBe('2027-01-02 ~ 2027-01-08 · 관리자 제외 · 접속 기록은 2026-12-22 15:40 KST부터 집계');
  const d30 = await tipText(screen.getByTestId('card-30'));
  expect(d30).toBe('2026-12-10 ~ 2027-01-08 · 관리자 제외 · 접속 기록은 2026-12-22 15:40 KST부터 집계 — 그 이전 날짜는 세지 않음');
  // 집계 시작 배지는 없다
  expect(screen.queryByText(/KST부터 집계/)).toBeNull();
});

test('카드 이름에 집계 기준이 드러남: 보관/삭제 포함·오늘·최근 7일·최근 30일 (AC-02a·02c, R-6)', async () => {
  route();
  renderPage();
  await screen.findByTestId('card-total');
  const label = (id: string) => screen.getByTestId(id).querySelector(':scope > div > span')!.textContent;
  expect(label('card-total')).toBe('전체 가입자');
  expect(label('card-kept')).toBe('보관 중인 링크');
  expect(label('card-today')).toBe('오늘 접속자');
  expect(label('card-7')).toBe('최근 7일 접속자');
  expect(label('card-30')).toBe('최근 30일 접속자');
  expect(label('card-saves')).toBe('기간 내 저장 횟수(삭제 포함)');
  expect(await tipText(screen.getByTestId('card-kept'))).toBe('현재 보관량(삭제한 링크 제외)');
  expect(await tipText(screen.getByTestId('card-saves'))).toBe('이후 삭제된 저장도 셉니다. 현재 보관량과 합계 관계가 아닙니다.');
});

test('표(넓은 폭): 마지막 활동일 열 머리 ⓘ 범례 4줄·상태 ⓘ 문구, 활동 없음 행 "—" (AC-05d, R-7)', async () => {
  route();
  renderPage();
  const table = await screen.findByTestId('member-table');
  const [lastTh, statusTh] = ['마지막 활동일', '상태'].map((n) => within(table).getAllByRole('columnheader').find((th) => th.textContent?.startsWith(n))!);
  const legend = await tipText(lastTh);
  for (const t of ['접속 — 접속 기록의 최근 날짜', '저장 — 접속 기록이 없어 최근 저장 날짜', '— 활동 기록 없음', '정렬은 출처와 무관하게 표시 날짜 기준']) expect(legend).toContain(t);
  expect(await tipText(statusTh)).toBe('상태 표시는 계정 상태 값이며 로그인 차단 작동을 보장하지 않습니다.');
  // No.3 은 lastActivity null → 마지막 활동일 칸 "—"(활동 기록 없음), 출처 원 없음
  const row3 = within(table).getAllByRole('row')[3];
  const cell = within(row3).getAllByRole('cell')[5];
  expect(cell).toHaveTextContent(/^—$/);
  expect(within(cell).getByTitle('활동 기록 없음')).toBeInTheDocument();
  expect(within(cell).queryByRole('img')).toBeNull();
  // 활동 있는 행은 날짜 + 출처 원
  const row1 = within(table).getAllByRole('row')[1];
  expect(within(within(row1).getAllByRole('cell')[5]).getByRole('img', { name: '접속' })).toBeInTheDocument();
});

test('말줄임된 이메일: 툴팁·Tab 정지가 붙고, 창 크기 변경 알림 뒤에도 유지 (AC-05a, D-5 회귀)', async () => {
  const isLong = (el: Element) => el.isConnected && el.tagName === 'SPAN' && el.childElementCount === 0 && el.textContent === LONG;
  Object.defineProperty(HTMLElement.prototype, 'scrollWidth', { configurable: true, get() { return isLong(this) ? 404 : 0; } });
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return isLong(this) ? 267 : 0; } });
  try {
    route();
    renderPage();
    const table = await screen.findByTestId('member-table');
    const cellText = () => within(table).getByText(LONG);
    await waitFor(() => expect(cellText()).toHaveAttribute('data-truncated', 'true'));
    expect(cellText()).toHaveAttribute('tabindex', '0');
    // 짧은 주소는 툴팁·Tab 정지 없음
    expect(within(table).getByText('user2@example.test')).not.toHaveAttribute('tabindex');
    // 크기 변경 알림(떨어져 나간 옛 요소 포함)을 다시 보내도 말줄임 판정이 유지돼야 한다
    act(() => { fireObservers(); });
    act(() => { fireObservers(); });
    expect(cellText()).toHaveAttribute('data-truncated', 'true');
    expect(cellText()).toHaveAttribute('tabindex', '0');
    fireEvent.focus(cellText());
    expect((await screen.findByRole('tooltip')).textContent).toBe(LONG);
    expect(cellText()).not.toHaveAttribute('title');
  } finally {
    delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollWidth;
    delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth;
  }
});

// ---------------- 재마운트 검색어 복원·표↔카드 전환 초점 ----------------

test('검색 적용 뒤 네 영역 모두 실패 → 다시 시도: 입력창이 적용 검색어를 보이고, 지우면 검색이 풀린다', async () => {
  route();
  renderPage();
  await screen.findByTestId('member-table');
  const input = screen.getByRole('textbox');
  fireEvent.change(input, { target: { value: 'kim' } });
  fireEvent.keyDown(input, { key: 'Enter', keyCode: 13 });
  await waitFor(() => expect(JSON.parse(calls('/members/search').at(-1)![1].body).query).toBe('kim'));
  await screen.findByTestId('member-table');
  const e500 = () => { throw new ApiError({ message: 'x', status: 500 }); };
  route({ overview: e500, period: e500, activation: e500, members: e500 });
  fireEvent.click(screen.getByTestId('refresh'));
  const box = await screen.findByTestId('all-fail');
  route();
  fireEvent.click(within(box).getByRole('button', { name: '다시 시도' }));
  await screen.findByTestId('member-table');
  expect(JSON.parse(calls('/members/search').at(-1)![1].body).query).toBe('kim');
  const again = screen.getByRole('textbox');
  expect(again).toHaveValue('kim');
  const n = calls('/members/search').length;
  fireEvent.change(again, { target: { value: '' } });
  await waitFor(() => expect(calls('/members/search').length).toBe(n + 1));
  expect(JSON.parse(calls('/members/search').at(-1)![1].body).query).toBeNull();
}, 20000);

test('표↔카드 전환: 목록 안 초점은 목록 상자로 옮기고, 목록 밖 초점(검색창)은 그대로 둔다 (설계 8.9)', async () => {
  route();
  renderPage();
  await screen.findByTestId('member-table');
  const sortBtn = screen.getByTitle('보관 링크 수 기준 정렬');
  act(() => { sortBtn.focus(); });
  expect(document.activeElement).toBe(sortBtn);
  (globalThis as { __adminWidth?: number }).__adminWidth = 729;
  act(() => { fireObservers(); });
  await screen.findByTestId('member-cards');
  expect(screen.queryByTestId('member-table')).toBeNull();
  const box = screen.getByTestId('member-box');
  expect(box).toHaveAttribute('tabindex', '-1');
  expect(document.activeElement).toBe(box);
  // 검색창에 초점이 있으면 전환해도 옮기지 않는다
  const input = screen.getByRole('textbox');
  act(() => { input.focus(); });
  (globalThis as { __adminWidth?: number }).__adminWidth = 730;
  act(() => { fireObservers(); });
  await screen.findByTestId('member-table');
  expect(document.activeElement).toBe(input);
});
