/** 로그인 실패 안내(C18·C19), 로그인한 회원의 공개 화면(L25), 로그인 전 클립보드(L7), 404 화면(L4) */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { renderWithIntl } from '@/test/renderWithIntl';
import LoginPage from '@/app/(ko)/login/page';
import AuthCallbackPage from '@/app/(ko)/auth/callback/page';
import { LandingPageClient } from './LandingPageClient';
import { MobileBottomNavBar } from '@/components/layout/MobileBottomNavBar';
import { NotFoundView } from '@/components/layout/NotFoundView';
import { LOGIN_ERROR_CODES } from '@/lib/auth/loginError';
import { useAuthStore } from '@/lib/store/authStore';
import { koMessages } from '@/i18n/messages';
import { enMessages } from '@/i18n/messages/en';
import { resetLocaleStoreForTest } from '@/i18n/localeStore';

jest.mock('@/i18n/navigation', () => ({ navigateTo: jest.fn() }));
jest.mock('@/lib/analytics', () => ({ ANALYTICS_EVENTS: {}, trackEvent: jest.fn() }));

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockRouter = { push: mockPush, replace: mockReplace };
jest.mock('next/navigation', () => ({
  usePathname: () => window.location.pathname,
  useRouter: () => mockRouter,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const initialize = jest.fn(async () => {});

function setAuth(isAuthenticated: boolean, authError: 'server_error' | null = null) {
  useAuthStore.setState({ isAuthenticated, isInitializing: false, authError, initialize });
}

beforeEach(() => {
  jest.clearAllMocks();
  window.localStorage.clear();
  resetLocaleStoreForTest();
  window.history.pushState({}, '', '/login');
  setAuth(false);
});

describe('로그인 실패 안내', () => {
  test.each(['ko', 'en'] as const)('%s: 코드마다 다른 문구', (locale) => {
    const texts = (locale === 'ko' ? koMessages : enMessages).login.error;
    expect(new Set(Object.values(texts)).size).toBe(LOGIN_ERROR_CODES.length);
    for (const code of LOGIN_ERROR_CODES) {
      window.history.pushState({}, '', `/login?error=${code}`);
      const { unmount } = renderWithIntl(<LoginPage />, { locale });
      const alerts = screen.getAllByRole('alert');
      expect(alerts).toHaveLength(2); // PC와 모바일 화면
      for (const alert of alerts) expect(alert.textContent).toBe(texts[code]);
      unmount();
    }
  });

  test('주소에 넣은 임의의 문구는 나오지 않고 일반 실패로 안내한다', () => {
    window.history.pushState({}, '', '/login?error=%EC%82%AC%EA%B8%B0&message=call-this-number');
    const { container } = renderWithIntl(<LoginPage />, { locale: 'ko' });
    expect(screen.getAllByRole('alert')[0].textContent).toBe(koMessages.login.error.login_failed);
    expect(container.textContent).not.toMatch(/사기|call-this-number/);
  });

  test('오류가 없으면 안내도 없다', () => {
    renderWithIntl(<LoginPage />, { locale: 'ko' });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('서버 장애로 온 경우 다시 시도로 로그인 상태를 다시 확인한다', () => {
    setAuth(false, 'server_error');
    renderWithIntl(<LoginPage />, { locale: 'ko' });
    expect(screen.getAllByRole('alert')[0]).toHaveTextContent(koMessages.login.error.server_error);
    fireEvent.click(screen.getAllByText('다시 시도')[0]);
    expect(initialize).toHaveBeenCalledTimes(1);
  });

  test.each([
    ['/auth/callback?error=invalid_redirect_uri', '/login?error=login_failed'],
    ['/auth/callback?auth_event=login&method=google', '/login?error=login_failed'],
    ['/auth/callback', '/login'],
  ])('콜백 %s 실패 → %s', (from, to) => {
    window.history.pushState({}, '', from);
    renderWithIntl(<AuthCallbackPage />, { locale: 'ko' });
    expect(mockReplace).toHaveBeenCalledWith(to);
  });
});

describe('authStore 복구 실패 이유', () => {
  const realFetch = global.fetch;
  afterEach(() => { global.fetch = realFetch; });
  const { initialize: realInitialize } = useAuthStore.getInitialState();

  test.each([
    ['갱신 401', [401], null],
    ['갱신 403', [403], null],
    ['갱신 503', [503], 'server_error'],
    ['회원 조회 500', [200, 500], 'server_error'],
    ['회원 조회 401', [200, 401], null],
  ])('%s', async (_name, statuses, expected) => {
    const queue = [...(statuses as number[])];
    global.fetch = jest.fn(async () => {
      const status = queue.shift() as number;
      return { ok: status === 200, status, json: async () => ({ data: { accessToken: 'a' } }) };
    }) as never;
    await act(() => realInitialize());
    expect(useAuthStore.getState()).toMatchObject({ isAuthenticated: false, isInitializing: false, accessToken: null, authError: expected });
  });
});

describe('로그인한 회원의 공개 화면', () => {
  test('로그인 화면은 내 링크로 이동하고 아무것도 그리지 않는다', () => {
    setAuth(true);
    const { container } = renderWithIntl(<LoginPage />, { locale: 'ko' });
    expect(mockReplace).toHaveBeenCalledWith('/my-links');
    expect(container).toBeEmptyDOMElement();
  });

  test.each([['ko', '내 링크', '내 링크로 가기', '로그인'], ['en', 'My Links', 'Go to My Links', 'Log in']] as const)(
    '%s 첫 화면: 로그인 대신 내 링크 버튼', (locale, header, hero, login) => {
      window.history.pushState({}, '', locale === 'en' ? '/en' : '/');
      setAuth(true);
      renderWithIntl(<LandingPageClient />, { locale });
      expect(screen.queryByText(login)).toBeNull();
      expect(screen.getByText(header).closest('a')).toHaveAttribute('href', '/my-links');
      fireEvent.click(screen.getByText(hero));
      expect(mockPush).toHaveBeenCalledWith('/my-links');
    });
});

describe('클립보드', () => {
  const readText = jest.fn(async () => 'https://copied.test');
  beforeEach(() => {
    window.history.pushState({}, '', '/');
    Object.defineProperty(window.navigator, 'clipboard', { value: { readText }, configurable: true });
  });
  afterEach(() => { Reflect.deleteProperty(window.navigator, 'clipboard'); });

  test('로그인 전에는 화면에 들어와도, 창에 돌아와도 읽지 않는다', async () => {
    jest.useFakeTimers();
    renderWithIntl(<MobileBottomNavBar />, { locale: 'ko' });
    fireEvent.focus(window);
    await act(async () => { jest.advanceTimersByTime(1000); });
    jest.useRealTimers();
    expect(readText).not.toHaveBeenCalled();
  });

  test('로그인 후에는 붙여넣기 안내가 나온다', async () => {
    setAuth(true);
    renderWithIntl(<MobileBottomNavBar />, { locale: 'ko' });
    await waitFor(() => expect(screen.getByText('Paste copied link')).toBeInTheDocument());
  });
});

test('404 화면은 두 언어 문구와 각 언어의 첫 화면 링크를 가진다', () => {
  render(<NotFoundView />);
  expect(screen.getByText('페이지를 찾을 수 없습니다').closest('[lang]')).toHaveAttribute('lang', 'ko');
  expect(screen.getByText('Page not found').closest('[lang]')).toHaveAttribute('lang', 'en');
  expect(screen.getByText('첫 화면으로 가기')).toHaveAttribute('href', '/');
  expect(screen.getByText('Go to the home page')).toHaveAttribute('href', '/en');
});
