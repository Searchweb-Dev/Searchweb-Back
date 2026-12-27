/**
 * 공통 레이아웃 영어 렌더·관리자 한국어 고정·로그인/홈 주소 시험 (설계 3.3·3.6절, 11.1절, Q-11)
 */
import { act, fireEvent, screen, within } from '@testing-library/react';
import { useTranslations } from 'next-intl';
import { renderWithIntl } from '@/test/renderWithIntl';
import { expectNoHangul } from '@/test/expectNoHangul';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { MobileBottomNavBar } from './MobileBottomNavBar';
import { LocaleSwitch } from './LocaleSwitch';
import AdminLayout from '@/app/(ko)/admin/layout';
import AuthCallbackPage from '@/app/(ko)/auth/callback/page';
import { useAuthStore } from '@/lib/store/authStore';
import { resetLocaleStoreForTest, setStoredLocale } from '@/i18n/localeStore';
import { documentTitleKeyFor, useDocumentTitle } from '@/lib/hooks/useDocumentTitle';

const mockPush = jest.fn();
const mockReplace = jest.fn();
let mockPathname = '/my-links';
jest.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
}));

beforeEach(() => {
  mockPush.mockReset();
  mockReplace.mockReset();
  mockPathname = '/my-links';
  window.history.pushState({}, '', '/my-links');
  window.localStorage.clear();
  resetLocaleStoreForTest();
  useAuthStore.setState({
    isAuthenticated: true,
    isInitializing: false,
    member: { memberId: 1, name: 'Alex', role: 'ROLE_USER' } as never,
    logout: jest.fn(async () => {}),
    initialize: jest.fn(async () => {}),
  });
});

afterEach(() => {
  window.history.pushState({}, '', '/');
});

describe('영어 렌더: 사이드바·머리글·하단 바에 한글 없음 (S3 일부)', () => {
  test('Sidebar(드로어)', () => {
    const { container } = renderWithIntl(<Sidebar onClose={() => {}} />, { locale: 'en' });
    expectNoHangul(container);
    expect(screen.getByTitle('Close menu')).toBeInTheDocument();
    expect(screen.getByTitle('Log out')).toBeInTheDocument();
  });

  test('Header(전환 버튼 포함, 허용 문구 한국어만)', () => {
    const { container } = renderWithIntl(<Header />, { locale: 'en' });
    expectNoHangul(container, { allow: ['한국어'] });
    expect(screen.getByTitle('Toggle menu')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Language' })).toBeInTheDocument();
  });

  test('MobileBottomNavBar', () => {
    const { container } = renderWithIntl(<MobileBottomNavBar />, { locale: 'en' });
    expectNoHangul(container);
  });

  test('인증 콜백 대기 문구는 결정 언어(en Logging you in...)', () => {
    useAuthStore.setState({ isInitializing: true });
    const { container } = renderWithIntl(<AuthCallbackPage />, { locale: 'en' });
    expect(container.textContent).toBe('Logging you in...');
  });

  test('인증 콜백 한국어 문구는 기존 그대로', () => {
    useAuthStore.setState({ isInitializing: true });
    const { container } = renderWithIntl(<AuthCallbackPage />, { locale: 'ko' });
    expect(container.textContent).toBe('로그인 처리 중...');
  });
});

describe('한국어 렌더는 기존 문구 그대로', () => {
  test('Sidebar·Header 툴팁', () => {
    renderWithIntl(
      <>
        <Sidebar onClose={() => {}} />
        <Header />
      </>,
      { locale: 'ko' },
    );
    expect(screen.getByTitle('메뉴 닫기')).toBeInTheDocument();
    expect(screen.getByTitle('로그아웃')).toBeInTheDocument();
    expect(screen.getByTitle('메뉴 토글')).toBeInTheDocument();
  });
});

describe('LocaleSwitch app-header (D-03·D-04)', () => {
  test('ko 화면: 지구본 아이콘만, title·aria-label = 언어, 목록 항목 English·한국어', () => {
    renderWithIntl(<LocaleSwitch variant="app-header" />, { locale: 'ko' });
    const button = screen.getByRole('button', { name: '언어' });
    expect(button).toHaveAttribute('title', '언어');
    expect(button.textContent).toBe('language');
    expect(within(button).getByText('language')).toHaveClass('material-symbols-outlined');
    fireEvent.click(button);
    expect(screen.getAllByRole('menuitemradio').map((item) => item.getAttribute('lang'))).toEqual(['en', 'ko']);
  });

  test('en 화면: Language', () => {
    renderWithIntl(<LocaleSwitch variant="app-header" />, { locale: 'en' });
    expect(screen.getByRole('button', { name: 'Language' })).toHaveAttribute('title', 'Language');
  });
});

describe('관리자 본문 한국어 고정 (Q-11, AC-04c)', () => {
  function Probe({ id }: { id: string }) {
    const t = useTranslations('common');
    return <span data-testid={id}>{t('switchTo')}</span>;
  }

  test('바깥 en provider + /admin 본문은 ko, 레이아웃(머리글)은 en', () => {
    renderWithIntl(
      <>
        <Header title="Admin" appearance="dashboard" />
        <Probe id="outside" />
        <AdminLayout>
          <Probe id="inside" />
        </AdminLayout>
      </>,
      { locale: 'en' },
    );
    expect(screen.getByTestId('outside').textContent).toBe('한국어');
    expect(screen.getByTestId('inside').textContent).toBe('English');
    expect(screen.getByTitle('Toggle menu')).toBeInTheDocument();
  });
});

describe('탭 제목 (AC-04b)', () => {
  function TitleProbe({ path }: { path: string }) {
    useDocumentTitle(documentTitleKeyFor(path));
    return null;
  }

  test.each([
    ['/my-links', 'en', 'My Links | ReLink'],
    ['/dashboard', 'en', 'Dashboard | ReLink'],
    ['/auth/callback', 'en', 'Logging in | ReLink'],
    ['/my-links', 'ko', '내 링크'],
    ['/dashboard', 'ko', 'Dashboard'],
    ['/auth/callback', 'ko', '로그인 처리'],
  ] as const)('%s (%s) → %s', (path, locale, title) => {
    document.title = 'static';
    renderWithIntl(<TitleProbe path={path} />, { locale });
    expect(document.title).toBe(title);
  });

  test('관리자 등 대상 밖 주소는 정적 제목 유지', () => {
    document.title = 'Admin';
    renderWithIntl(<TitleProbe path="/admin" />, { locale: 'en' });
    expect(document.title).toBe('Admin');
  });
});

describe('로그인·홈 주소 (AC-01e·AC-02b)', () => {
  test('영어 목표 언어: 로그아웃 → /en/login, Overview → /en', async () => {
    setStoredLocale('en');
    renderWithIntl(<Sidebar />, { locale: 'en' });
    expect(screen.getByText('Overview').closest('a')).toHaveAttribute('href', '/en');
    await act(async () => {
      fireEvent.click(screen.getByTitle('Log out'));
    });
    expect(mockPush).toHaveBeenCalledWith('/en/login');
  });

  test('한국어: 로그아웃 → /login, Overview → /', async () => {
    renderWithIntl(<Sidebar />, { locale: 'ko' });
    expect(screen.getByText('Overview').closest('a')).toHaveAttribute('href', '/');
    await act(async () => {
      fireEvent.click(screen.getByTitle('로그아웃'));
    });
    expect(mockPush).toHaveBeenCalledWith('/login');
  });

  test('하단 바(내 링크 화면) Overview → /en, 비로그인 New Folder → /en/login', () => {
    setStoredLocale('en');
    useAuthStore.setState({ isAuthenticated: false });
    renderWithIntl(<MobileBottomNavBar />, { locale: 'en' });
    expect(screen.getByText('Overview').closest('a')).toHaveAttribute('href', '/en');
    fireEvent.click(screen.getByText('New Folder'));
    expect(mockPush).toHaveBeenCalledWith('/en/login');
  });

  test('인증 콜백 실패 → 목표 언어 로그인 주소', () => {
    setStoredLocale('en');
    useAuthStore.setState({ isInitializing: false, isAuthenticated: false });
    renderWithIntl(<AuthCallbackPage />, { locale: 'en' });
    expect(mockReplace).toHaveBeenCalledWith('/en/login');
  });
});
