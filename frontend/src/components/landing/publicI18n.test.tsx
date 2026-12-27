/**
 * 공개 화면 영어 지원 시험 (설계 3.5·3.6절, 11.1절 — 단위 ②)
 * - 영어 랜딩·로그인 렌더 한글 없음(S3), 한국어 렌더 문구 유지
 * - 로고·로그인·기능 링크 주소, 공개 언어 전환(public-bar·public-panel)
 * - 진입 저장 지점 8곳: 영어 공개 화면에서만 en 저장, 한국어 공개 화면·로그인 후 화면은 저장 없음
 */
import { act, fireEvent, screen, within } from '@testing-library/react';
import { renderWithIntl } from '@/test/renderWithIntl';
import { expectNoHangul } from '@/test/expectNoHangul';
import { LandingPageClient } from './LandingPageClient';
import { LandingHeader } from '@/components/layout/LandingHeader';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { MobileBottomNavBar } from '@/components/layout/MobileBottomNavBar';
import { AppLayout } from '@/components/layout/AppLayout';
import { LocaleSwitch } from '@/components/layout/LocaleSwitch';
import LoginPage from '@/app/(ko)/login/page';
import EnLoginPage from '@/app/(en)/en/login/page';
import { useAuthStore } from '@/lib/store/authStore';
import { isPublicPath } from '@/lib/config/publicRoutes';
import { LOCALE_STORAGE_KEY, resolveClientLocale } from '@/i18n/config';
import { resetLocaleStoreForTest } from '@/i18n/localeStore';
import { navigateTo } from '@/i18n/navigation';
import { pickLocale } from '@/test/localeSwitch';

jest.mock('@/i18n/navigation', () => ({ navigateTo: jest.fn() }));

const mockPush = jest.fn();
let mockPathname = '/';
jest.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ push: mockPush, replace: jest.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const GOOGLE_URL = expect.stringContaining('/oauth2/authorization/google');

function stored() {
  return window.localStorage.getItem(LOCALE_STORAGE_KEY);
}

function setPath(path: string) {
  mockPathname = path.split(/[?#]/)[0];
  window.history.pushState({}, '', path);
}

beforeEach(() => {
  mockPush.mockReset();
  (navigateTo as jest.Mock).mockReset();
  window.localStorage.clear();
  resetLocaleStoreForTest();
  setPath('/');
  window.innerWidth = 1440;
  useAuthStore.setState({ isAuthenticated: false, isInitializing: false, member: null as never });
});

afterEach(() => {
  window.history.pushState({}, '', '/');
});

describe('공개 주소 판정 (설계 3.6절)', () => {
  test.each(['/en', '/en/', '/en/login', '/', '/login', '/auth/callback'])('%s 는 공개 주소', (path) => {
    expect(isPublicPath(path)).toBe(true);
  });

  test.each(['/my-links', '/en/unknown', '/dashboard'])('%s 는 공개 주소 아님', (path) => {
    expect(isPublicPath(path)).toBe(false);
  });
});

describe('영어 공개 화면 렌더에 한글 없음 (S3, AC-04a)', () => {
  test('랜딩 /en (전환 버튼 표기 한국어만 허용)', () => {
    setPath('/en');
    const { container } = renderWithIntl(<LandingPageClient />, { locale: 'en' });
    expectNoHangul(container, { allow: ['한국어'] });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'All your scattered links in one place,organized and found again with AI',
    );
    expect(screen.getByText('Get started with Google')).toBeInTheDocument();
    expect(screen.getByText('Why ReLink?')).toBeInTheDocument();
  });

  test('랜딩 모바일 메뉴 패널 열림 상태', () => {
    setPath('/en');
    const { container } = renderWithIntl(<LandingHeader />, { locale: 'en' });
    fireEvent.click(screen.getByLabelText('Open menu'));
    expectNoHangul(container.ownerDocument.body, { allow: ['한국어'] });
    expect(screen.getByText('Language')).toBeInTheDocument();
    expect(screen.getByText('Theme')).toBeInTheDocument();
  });

  test('로그인 /en/login (혜택 라벨·제목 둘째 줄·약관 문구)', () => {
    setPath('/en/login');
    const { container } = renderWithIntl(<EnLoginPage />, { locale: 'en' });
    expectNoHangul(container, { allow: ['한국어'] });
    expect(screen.getAllByText('Continue with Google')).toHaveLength(2);
    expect(screen.getAllByText('AI sorting')).toHaveLength(2);
    expect(screen.getAllByText('Auto sync')).toHaveLength(2);
    expect(screen.getAllByText('Fast search')).toHaveLength(2);
    const titleLine2 = screen.getByText('Let AI find your time');
    expect(titleLine2).toHaveClass('whitespace-normal');
    expect(titleLine2).not.toHaveClass('whitespace-nowrap');
    const terms = screen.getAllByText((_, el) => el?.tagName === 'P' && /^By logging in/.test(el.textContent ?? ''));
    expect(terms[0].textContent).toBe("By logging in, you agree to ReLink’s Terms of Service and Privacy Policy.");
    expect(within(terms[0]).getByText('Terms of Service').tagName).toBe('A');
    expect(terms[0].querySelector('br')).not.toBeNull();
  });

  test('푸터', () => {
    const { container } = renderWithIntl(<PublicFooter />, { locale: 'en' });
    expectNoHangul(container);
    expect(screen.getByText('Contact & Feedback')).toBeInTheDocument();
  });
});

describe('한국어 공개 화면 문구는 기존 그대로 (AC-02c·AC-13b)', () => {
  test('랜딩 주요 문구', () => {
    renderWithIntl(<LandingPageClient />, { locale: 'ko' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('흩어진 링크를 한곳에서,AI로 정리하고 다시 찾으세요');
    expect(screen.getByText('계정으로 바로 시작하기')).toBeInTheDocument();
    expect(screen.getByText('지금 가장 스마트한 북마크, ReLink 베타서비스')).toBeInTheDocument();
    expect(screen.getByText('왜 ReLink인가요?')).toBeInTheDocument();
    expect(screen.getByText('기능')).toBeInTheDocument();
    expect(screen.getByText('문의 및 피드백')).toBeInTheDocument();
  });

  test('로그인 화면 제목·약관·혜택', () => {
    setPath('/login');
    renderWithIntl(<LoginPage />, { locale: 'ko' });
    const titleLine2 = screen.getByText('AI가 당신의 시간을 찾아드립니다');
    expect(titleLine2).toHaveClass('whitespace-nowrap');
    expect(screen.getAllByText('Google 계정으로 계속하기')).toHaveLength(2);
    expect(screen.getAllByText('AI 자동 분류')).toHaveLength(2);
    const terms = screen.getAllByText((_, el) => el?.tagName === 'P' && /^로그인함으로써/.test(el.textContent ?? ''));
    expect(terms[0].textContent).toBe('로그인함으로써 ReLink의 이용약관 및 개인정보처리방침에 동의하게 됩니다.');
    expect(terms[0].querySelector('br')).not.toBeNull();
    expect(within(terms[0]).getByText('이용약관').tagName).toBe('A');
  });
});

describe('공개 화면 안 링크 주소 (D-08, AC-02b)', () => {
  test('/en: 로고 → /en, 로그인 → /en/login, 기능 → #features, 푸터 로고 → /en', () => {
    setPath('/en');
    renderWithIntl(<LandingPageClient />, { locale: 'en' });
    expect(screen.getAllByAltText('ReLink')[0].closest('a')).toHaveAttribute('href', '/en');
    expect(screen.getByText('Log in').closest('a')).toHaveAttribute('href', '/en/login');
    expect(screen.getByText('Features').closest('a')).toHaveAttribute('href', '#features');
    expect(screen.getByText('Get started with Google').closest('a')).toHaveAttribute('href', '/en/login');
    const footer = document.querySelector('footer') as HTMLElement;
    expect(within(footer).getByText('ReLink').closest('a')).toHaveAttribute('href', '/en');
  });

  test('/en/login: 기능 → /en#features, 로고 → /en', () => {
    setPath('/en/login');
    renderWithIntl(<LandingHeader surface="light" hideLoginAction />, { locale: 'en' });
    expect(screen.getByText('Features').closest('a')).toHaveAttribute('href', '/en#features');
    expect(screen.getByAltText('ReLink').closest('a')).toHaveAttribute('href', '/en');
  });

  test('/login(한국어): 기능 → /#features, 로고 → / (기존 그대로)', () => {
    setPath('/login');
    renderWithIntl(<LandingHeader surface="light" hideLoginAction />, { locale: 'ko' });
    expect(screen.getByText('기능').closest('a')).toHaveAttribute('href', '/#features');
    expect(screen.getByAltText('ReLink').closest('a')).toHaveAttribute('href', '/');
  });

  test('/ (한국어): 로그인 → /login, 시작 버튼 → /login', () => {
    renderWithIntl(<LandingPageClient />, { locale: 'ko' });
    expect(screen.getByText('로그인').closest('a')).toHaveAttribute('href', '/login');
    expect(screen.getByText('계정으로 바로 시작하기').closest('a')).toHaveAttribute('href', '/login');
  });
});

describe('공개 언어 전환 (D-01·D-02, AC-03a)', () => {
  test('public-bar: 모든 폭에서 지구본 아이콘 버튼 하나(title=언어), 목록은 English·한국어', () => {
    renderWithIntl(<LocaleSwitch variant="public-bar" />, { locale: 'ko' });
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(1);
    const [button] = buttons;
    expect(button).toHaveAccessibleName('언어');
    expect(button).toHaveClass('p-1.5', 'md:p-2', 'rounded-full');
    expect(button).not.toHaveClass('hidden');
    expect(button).not.toHaveClass('md:hidden');
    expect(button).toHaveAttribute('title', '언어');
    expect(button.textContent).toBe('language');
    fireEvent.click(button);
    expect(screen.getAllByRole('menuitemradio').map((item) => item.textContent?.replace(/check$/, ''))).toEqual(['English', '한국어']);
  });

  test('/ 에서 English → 저장 en + /en 이동(쿼리 유지, # 제외)', () => {
    setPath('/?utm=x#features');
    renderWithIntl(<LocaleSwitch variant="public-bar" />, { locale: 'ko' });
    pickLocale('English');
    expect(stored()).toBe('en');
    expect(navigateTo).toHaveBeenCalledWith('/en?utm=x');
  });

  test('/en/login 에서 한국어 → 저장 ko + /login 이동', () => {
    setPath('/en/login?error=true');
    renderWithIntl(<LocaleSwitch variant="public-bar" isLight />, { locale: 'en' });
    pickLocale('한국어');
    expect(stored()).toBe('ko');
    expect(navigateTo).toHaveBeenCalledWith('/login?error=true');
  });

  test('public-panel: Language 줄 현재 언어 알약 → 목록에서 고르면 저장·이동, 패널은 열린 채', () => {
    setPath('/en');
    renderWithIntl(<LandingHeader />, { locale: 'en' });
    fireEvent.click(screen.getByLabelText('Open menu'));
    const row = screen.getByText('Language').parentElement as HTMLElement;
    expect(row).toHaveClass('px-3', 'py-2.5', 'bg-white/5', 'rounded-2xl');
    const pill = within(row).getByRole('button');
    expect(pill).toHaveClass('h-8', 'rounded-full', 'bg-slate-800');
    expect(within(pill).getByText('English')).toBeInTheDocument();
    fireEvent.click(pill);
    fireEvent.click(screen.getByRole('menuitemradio', { name: '한국어' }));
    expect(stored()).toBe('ko');
    expect(navigateTo).toHaveBeenCalledWith('/');
    expect(screen.getByText('Language')).toBeInTheDocument();
  });

  test('머리글 막대: [구분선] [지구본] [테마] 순서', () => {
    renderWithIntl(<LandingHeader />, { locale: 'ko' });
    const theme = screen.getByLabelText('테마 전환');
    const group = theme.parentElement as HTMLElement;
    const children = Array.from(group.children);
    expect(children.indexOf(theme)).toBe(2);
    expect(children[0]).toHaveAttribute('aria-hidden', 'true');
    expect(children[1]).toHaveAttribute('title', '언어');
  });
});

type SavePoint = {
  name: string;
  path: string;
  run: (locale: 'ko' | 'en') => void;
};

const savePoints: SavePoint[] = [
  {
    name: '로그인 화면 Google 버튼(데스크톱)',
    path: '/login',
    run: (locale) => {
      renderWithIntl(<LoginPage />, { locale });
      fireEvent.click(screen.getAllByRole('button', { name: /Google/ })[0]);
      expect(navigateTo).toHaveBeenCalledWith(GOOGLE_URL);
    },
  },
  {
    name: '로그인 화면 Google 버튼(모바일)',
    path: '/login',
    run: (locale) => {
      renderWithIntl(<LoginPage />, { locale });
      fireEvent.click(screen.getAllByRole('button', { name: /Google/ })[1]);
      expect(navigateTo).toHaveBeenCalledWith(GOOGLE_URL);
    },
  },
  {
    name: '랜딩 시작 버튼(1400px 이상 비로그인 → 로그인 화면)',
    path: '/',
    run: (locale) => {
      renderWithIntl(<LandingPageClient />, { locale });
      fireEvent.click(screen.getByText(locale === 'en' ? 'Get started with Google' : '계정으로 바로 시작하기'));
      expect(mockPush).toHaveBeenCalledWith(locale === 'en' ? '/en/login' : '/login');
    },
  },
  {
    name: '공개 머리글 로그인 링크(데스크톱)',
    path: '/',
    run: (locale) => {
      renderWithIntl(<LandingHeader />, { locale });
      fireEvent.click(screen.getByText(locale === 'en' ? 'Log in' : '로그인'));
    },
  },
  {
    name: '공개 머리글 로그인 링크(모바일 패널)',
    path: '/',
    run: (locale) => {
      renderWithIntl(<LandingHeader />, { locale });
      fireEvent.click(screen.getByLabelText(locale === 'en' ? 'Open menu' : '메뉴 열기'));
      fireEvent.click(screen.getAllByText(locale === 'en' ? 'Log in' : '로그인')[1]);
    },
  },
  {
    name: '랜딩 하단 바 My Links',
    path: '/',
    run: (locale) => {
      renderWithIntl(<MobileBottomNavBar />, { locale });
      fireEvent.click(screen.getByText('My Links'));
    },
  },
  {
    name: '랜딩 하단 바 Save Link(비로그인 → 로그인 화면)',
    path: '/',
    run: (locale) => {
      renderWithIntl(<MobileBottomNavBar />, { locale });
      fireEvent.click(screen.getByText('Save Link'));
      expect(mockPush).toHaveBeenCalledWith(locale === 'en' ? '/en/login' : '/login');
    },
  },
  {
    name: '랜딩 하단 바 New Folder(비로그인 → 로그인 화면)',
    path: '/',
    run: (locale) => {
      renderWithIntl(<MobileBottomNavBar />, { locale });
      fireEvent.click(screen.getByText('New Folder'));
      expect(mockPush).toHaveBeenCalledWith(locale === 'en' ? '/en/login' : '/login');
    },
  },
];

function enPath(path: string) {
  return path === '/' ? '/en' : `/en${path}`;
}

describe('진입 저장 지점 8곳 (D-07, AC-01d)', () => {
  test('저장 지점은 8곳', () => {
    expect(savePoints).toHaveLength(8);
  });

  test.each(savePoints.map((p) => [p.name, p] as const))('영어 공개 화면 %s → relink-locale=en 저장', (_, point) => {
    setPath(enPath(point.path));
    point.run('en');
    expect(stored()).toBe('en');
  });

  test.each(savePoints.map((p) => [p.name, p] as const))('한국어 공개 화면 %s → 저장 없음', (_, point) => {
    setPath(point.path);
    point.run('ko');
    expect(stored()).toBeNull();
  });

  test('한국어 공개 화면에서 눌러도 저장값이 없어 영어 브라우저는 /my-links를 영어로 연다', () => {
    setPath('/login');
    savePoints[0].run('ko');
    Object.defineProperty(window.navigator, 'languages', { value: ['en-US', 'en'], configurable: true });
    try {
      expect(resolveClientLocale()).toBe('en');
    } finally {
      Object.defineProperty(window.navigator, 'languages', { value: ['ko-KR', 'ko'], configurable: true });
    }
  });

  test('시작 버튼 다른 경로: 로그인 상태 → /my-links, 1400px 미만 비로그인 → Google 직행, 둘 다 en 저장', () => {
    setPath('/en');
    useAuthStore.setState({ isAuthenticated: true });
    const first = renderWithIntl(<LandingPageClient />, { locale: 'en' });
    expect(screen.getByText('Go to My Links').closest('a')).toHaveAttribute('href', '/my-links');
    fireEvent.click(screen.getByText('Go to My Links'));
    expect(mockPush).toHaveBeenCalledWith('/my-links');
    expect(stored()).toBe('en');
    first.unmount();

    window.localStorage.clear();
    useAuthStore.setState({ isAuthenticated: false });
    window.innerWidth = 375;
    renderWithIntl(<LandingPageClient />, { locale: 'en' });
    fireEvent.click(screen.getByText('Get started with Google'));
    expect(navigateTo).toHaveBeenCalledWith(GOOGLE_URL);
    expect(stored()).toBe('en');
  });

  test('단순 방문은 저장 없음', () => {
    setPath('/en');
    renderWithIntl(<LandingPageClient />, { locale: 'en' });
    expect(stored()).toBeNull();
  });

  test('로그인 후 화면의 하단 바는 영어여도 저장 안 함', () => {
    setPath('/dashboard');
    useAuthStore.setState({ isAuthenticated: true });
    renderWithIntl(<MobileBottomNavBar />, { locale: 'en' });
    fireEvent.click(screen.getByText('New Folder'));
    fireEvent.click(screen.getByText('My Links'));
    expect(stored()).toBeNull();
  });
});

describe('랜딩 하단 바 표시 조건 (AC-02a)', () => {
  test.each(['/', '/en'])('%s 에 하단 바 표시', async (path) => {
    setPath(path);
    await act(async () => {
      renderWithIntl(
        <AppLayout>
          <div>page</div>
        </AppLayout>,
        { locale: path === '/en' ? 'en' : 'ko' },
      );
    });
    expect(screen.getByText('Save Link')).toBeInTheDocument();
  });

  test('/en/login 에는 하단 바 없음(/login과 같음)', async () => {
    setPath('/en/login');
    await act(async () => {
      renderWithIntl(
        <AppLayout>
          <div>page</div>
        </AppLayout>,
        { locale: 'en' },
      );
    });
    expect(screen.queryByText('Save Link')).not.toBeInTheDocument();
  });
});
