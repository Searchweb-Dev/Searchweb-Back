/**
 * I18nProvider·AuthProvider 언어 준비·전환 시험 (설계 3.3~3.5절, 11.1절)
 * - 언어 결정 전 로딩(글자 없음), 로그인 이동 언어(목표 언어), 전환 중 동작(재마운트 없음·마지막 선택만·실패 시 유지),
 *   토스트 언어, html lang·저장값
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { I18nProvider, useLocaleControl } from './I18nProvider';
import { koMessages, type Messages } from './messages';
import { enMessages } from './messages/en';
import { getActiveLocale, getTargetLocale, resetLocaleStoreForTest } from './localeStore';
import { LOCALE_STORAGE_KEY, type AppLocale } from './config';
import { AuthProvider } from '@/components/providers/AuthProvider';
import { LocaleSwitch } from '@/components/layout/LocaleSwitch';
import { pickLocale } from '@/test/localeSwitch';
import { Toaster } from '@/components/ui/Toaster';
import { showToast, useToastStore } from '@/lib/store/toastStore';
import { useAuthStore } from '@/lib/store/authStore';

const mockReplace = jest.fn();
let mockPathname = '/my-links';
jest.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ replace: mockReplace, push: jest.fn() }),
}));

type Deferred = { promise: Promise<Messages>; resolve: (m: Messages) => void; reject: (e: unknown) => void };
function deferred(): Deferred {
  let resolve!: (m: Messages) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<Messages>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function setBrowserLanguages(languages: string[]) {
  Object.defineProperty(window.navigator, 'languages', { value: languages, configurable: true });
  Object.defineProperty(window.navigator, 'language', { value: languages[0], configurable: true });
}

function setAuth(state: { isInitializing: boolean; isAuthenticated: boolean }) {
  useAuthStore.setState({ ...state, initialize: jest.fn(async () => {}), authError: null });
}

const hangul = /[\uAC00-\uD7A3]/;

beforeEach(() => {
  window.localStorage.clear();
  resetLocaleStoreForTest();
  mockReplace.mockReset();
  mockPathname = '/my-links';
  window.history.pushState({}, '', '/my-links');
  setBrowserLanguages(['ko-KR']);
  document.documentElement.lang = 'ko';
  useToastStore.setState({ toasts: [] });
});

afterEach(() => {
  window.history.pushState({}, '', '/');
});

function Content() {
  const t = useTranslations('layout');
  return <p data-testid="content">{t('logout')}</p>;
}

describe('언어 결정 전 로딩 (AC-01f)', () => {
  test('영어 브라우저 + 영어 조각 대기 중: 스피너만(글자 0), 준비 후 처음부터 영어 본문', async () => {
    setBrowserLanguages(['en-US']);
    setAuth({ isInitializing: false, isAuthenticated: true });
    const en = deferred();
    const { container } = render(
      <I18nProvider loadMessages={(l) => (l === 'en' ? en.promise : Promise.resolve(koMessages))}>
        <AuthProvider>
          <Content />
        </AuthProvider>
      </I18nProvider>,
    );

    expect(screen.queryByTestId('content')).toBeNull();
    expect(container.textContent).toBe('');
    expect(container.querySelector('.animate-spin')).not.toBeNull();

    await act(async () => {
      en.resolve(enMessages);
    });

    expect(screen.getByTestId('content').textContent).toBe('Log out');
    expect(document.documentElement.lang).toBe('en');
  });

  test('인증 초기화 중 로딩도 글자 없음(한국어 포함)', () => {
    setAuth({ isInitializing: true, isAuthenticated: false });
    const { container } = render(
      <I18nProvider>
        <AuthProvider>
          <Content />
        </AuthProvider>
      </I18nProvider>,
    );
    expect(container.textContent).toBe('');
    expect(container.querySelector('.animate-spin')).not.toBeNull();
  });

  test('한국어 브라우저는 추가 대기 없이 한국어 본문', () => {
    setAuth({ isInitializing: false, isAuthenticated: true });
    const loader = jest.fn();
    render(
      <I18nProvider loadMessages={loader}>
        <AuthProvider>
          <Content />
        </AuthProvider>
      </I18nProvider>,
    );
    expect(screen.getByTestId('content').textContent).toBe('로그아웃');
    expect(loader).not.toHaveBeenCalled();
  });
});

describe('로그인 이동 언어 (AC-01e)', () => {
  test('영어 조각이 늦어도 인증 실패 즉시 /en/login (목표 언어 기준)', () => {
    setBrowserLanguages(['en-US']);
    setAuth({ isInitializing: false, isAuthenticated: false });
    const never = deferred();
    render(
      <I18nProvider loadMessages={() => never.promise}>
        <AuthProvider>
          <Content />
        </AuthProvider>
      </I18nProvider>,
    );
    expect(mockReplace).toHaveBeenCalledWith('/en/login');
    expect(getTargetLocale()).toBe('en');
    // 오류 문구용 적용 언어는 아직 한국어
    expect(getActiveLocale()).toBe('ko');
  });

  test('저장값 ko면 영어 브라우저여도 /login', () => {
    setBrowserLanguages(['en-US']);
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'ko');
    setAuth({ isInitializing: false, isAuthenticated: false });
    render(
      <I18nProvider>
        <AuthProvider>
          <Content />
        </AuthProvider>
      </I18nProvider>,
    );
    expect(mockReplace).toHaveBeenCalledWith('/login');
  });
});

// ---------- 로그인 후 전환 ----------

let mounts = 0;
let controlRef: ReturnType<typeof useLocaleControl> | null = null;

function StatefulScreen() {
  const t = useTranslations('layout');
  const [query, setQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const control = useLocaleControl();
  useEffect(() => {
    controlRef = control;
  });
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      mounts += 1;
    }
  }, []);
  return (
    <div>
      <LocaleSwitch variant="app-header" />
      <input data-testid="search" value={query} onChange={(e) => setQuery(e.target.value)} />
      <button type="button" onClick={() => setMenuOpen(true)}>open</button>
      {menuOpen && <div data-testid="menu">menu</div>}
      <p data-testid="label">{t('closeMenu')}</p>
      <button type="button" data-testid="make-toast" onClick={() => showToast(t('logout'), 'info')}>toast</button>
      <Toaster />
    </div>
  );
}

function renderSwitching(loader: (l: AppLocale) => Promise<Messages>) {
  mounts = 0;
  setAuth({ isInitializing: false, isAuthenticated: true });
  return render(
    <I18nProvider loadMessages={loader}>
      <AuthProvider>
        <StatefulScreen />
      </AuthProvider>
    </I18nProvider>,
  );
}

describe('로그인 후 전환 (AC-03c, D-05)', () => {
  test('준비 중에는 이전 언어 유지, 준비 후 한 번에 교체 — 입력·열린 메뉴·DOM 노드 유지, 재마운트 없음', async () => {
    const en = deferred();
    renderSwitching((l) => (l === 'en' ? en.promise : Promise.resolve(koMessages)));
    const input = screen.getByTestId('search') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'react' } });
    fireEvent.click(screen.getByText('open'));

    const switchButton = screen.getByRole('button', { name: '언어' });
    expect(switchButton).toHaveAttribute('title', '언어');
    pickLocale('English');

    // 준비 중: 화면·버튼 그대로, 로딩 표시 없음
    expect(screen.getByTestId('label').textContent).toBe('메뉴 닫기');
    expect(document.querySelector('.animate-spin')).toBeNull();
    expect(screen.getByRole('button', { name: '언어' })).toBe(switchButton);
    expect(switchButton).not.toBeDisabled();
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBeNull();

    await act(async () => {
      en.resolve(enMessages);
    });

    expect(screen.getByTestId('label').textContent).toBe('Close menu');
    expect(screen.getByRole('button', { name: 'Language' })).toBe(switchButton);
    expect(screen.getByTestId('search')).toBe(input);
    expect(input.value).toBe('react');
    expect(screen.getByTestId('menu')).toBeInTheDocument();
    expect(mounts).toBe(1);
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    expect(getActiveLocale()).toBe('en');
    expect(getTargetLocale()).toBe('en');
  });

  test('en→ko→en 연타: 마지막 선택만 적용, 중간 적용 0회', async () => {
    const requests: Deferred[] = [];
    renderSwitching((l) => {
      if (l === 'ko') return Promise.resolve(koMessages);
      const d = deferred();
      requests.push(d);
      return d.promise;
    });
    const langs: string[] = [];
    const observer = new MutationObserver(() => langs.push(document.documentElement.lang));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });

    act(() => {
      void controlRef!.switchLocale('en');
      void controlRef!.switchLocale('ko');
      void controlRef!.switchLocale('en');
    });
    expect(requests).toHaveLength(2);

    await act(async () => {
      requests[0].resolve(enMessages); // 낡은 요청 → 버림
    });
    expect(screen.getByTestId('label').textContent).toBe('메뉴 닫기');
    expect(langs).toEqual([]);

    await act(async () => {
      requests[1].resolve(enMessages);
    });
    expect(screen.getByTestId('label').textContent).toBe('Close menu');
    await act(async () => {});
    observer.disconnect();
    expect(langs).toEqual(['en']);
  });

  test('en 준비 중 현재 언어(ko)를 다시 고르면 아무 변화 없음', async () => {
    const en = deferred();
    renderSwitching((l) => (l === 'en' ? en.promise : Promise.resolve(koMessages)));
    act(() => {
      void controlRef!.switchLocale('en');
      void controlRef!.switchLocale('ko');
    });
    await act(async () => {
      en.resolve(enMessages);
    });
    expect(screen.getByTestId('label').textContent).toBe('메뉴 닫기');
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBeNull();
    expect(document.documentElement.lang).toBe('ko');
  });

  test('메뉴로 English → 받는 중 메뉴를 다시 열어 한국어 → 대기 중인 전환 취소(받은 뒤에도 한국어, 저장 안 함)', async () => {
    const en = deferred();
    const loader = jest.fn((l: AppLocale) => (l === 'en' ? en.promise : Promise.resolve(koMessages)));
    renderSwitching(loader);
    pickLocale('English');
    expect(screen.queryByRole('menu')).toBeNull();
    pickLocale('한국어');
    expect(screen.queryByRole('menu')).toBeNull();

    await act(async () => {
      en.resolve(enMessages);
    });

    expect(screen.getByTestId('label').textContent).toBe('메뉴 닫기');
    expect(screen.getByRole('button', { name: '언어' })).toBeInTheDocument();
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBeNull();
    expect(document.documentElement.lang).toBe('ko');
    expect(getActiveLocale()).toBe('ko');
    expect(loader).toHaveBeenCalledTimes(1);

    // 취소 뒤 다시 English를 고르면 정상 전환
    const again = deferred();
    loader.mockImplementation((l: AppLocale) => (l === 'en' ? again.promise : Promise.resolve(koMessages)));
    pickLocale('English');
    await act(async () => {
      again.resolve(enMessages);
    });
    expect(screen.getByTestId('label').textContent).toBe('Close menu');
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('en');
  });

  test('메뉴로 English → 받는 중 English 한 번 더 → 한국어 = 취소(두 요청 모두 받은 뒤에도 한국어, 저장 안 함)', async () => {
    const first = deferred();
    const second = deferred();
    let calls = 0;
    renderSwitching((l) => {
      if (l === 'ko') return Promise.resolve(koMessages);
      calls += 1;
      return calls === 1 ? first.promise : second.promise;
    });
    pickLocale('English');
    pickLocale('English');
    pickLocale('한국어');
    await act(async () => {
      first.resolve(enMessages);
      second.resolve(enMessages);
    });
    expect(calls).toBe(2);
    expect(screen.getByTestId('label').textContent).toBe('메뉴 닫기');
    expect(document.documentElement.lang).toBe('ko');
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBeNull();
  });

  test('대기 중인 전환이 없을 때 현재 언어(한국어)를 고르면 목록만 닫힘(받기·저장·다시 그림 없음)', async () => {
    const loader = jest.fn((l: AppLocale) => Promise.resolve(l === 'en' ? enMessages : koMessages));
    renderSwitching(loader);
    const label = screen.getByTestId('label');
    pickLocale('한국어');
    await act(async () => {});
    expect(screen.queryByRole('menu')).toBeNull();
    expect(loader).not.toHaveBeenCalled();
    expect(screen.getByTestId('label')).toBe(label);
    expect(label.textContent).toBe('메뉴 닫기');
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBeNull();
    expect(document.documentElement.lang).toBe('ko');
  });

  test('영어로 전환이 끝난 뒤 English(현재 언어)를 고르면 목록만 닫힘(저장값 en 유지)', async () => {
    const loader = jest.fn((l: AppLocale) => Promise.resolve(l === 'en' ? enMessages : koMessages));
    renderSwitching(loader);
    pickLocale('English');
    await act(async () => {});
    expect(screen.getByTestId('label').textContent).toBe('Close menu');
    pickLocale('English');
    await act(async () => {});
    expect(loader).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('label').textContent).toBe('Close menu');
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('en');
  });

  test('조각 받기 실패 → 이전 언어 유지, 저장 안 함', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    renderSwitching((l) => (l === 'en' ? Promise.reject(new Error('chunk')) : Promise.resolve(koMessages)));
    pickLocale('English');
    await act(async () => {});
    expect(screen.getByTestId('label').textContent).toBe('메뉴 닫기');
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBeNull();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  test('저장소 차단이어도 현재 화면에는 적용(목표 언어도 바뀜)', async () => {
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    renderSwitching((l) => Promise.resolve(l === 'en' ? enMessages : koMessages));
    pickLocale('English');
    await act(async () => {});
    expect(screen.getByTestId('label').textContent).toBe('Close menu');
    expect(getTargetLocale()).toBe('en');
    jest.restoreAllMocks();
  });

  test('떠 있는 토스트는 원래 언어, 전환 뒤 새 토스트는 새 언어', async () => {
    renderSwitching((l) => Promise.resolve(l === 'en' ? enMessages : koMessages));
    fireEvent.click(screen.getByTestId('make-toast'));
    expect(screen.getByTestId('toast').textContent).toContain('로그아웃');
    pickLocale('English');
    await act(async () => {});
    // 떠 있는 토스트는 원래 문구 그대로
    expect(screen.getAllByTestId('toast')[0].textContent).toContain('로그아웃');
    fireEvent.click(screen.getByTestId('make-toast'));
    const toasts = useToastStore.getState().toasts.map((t) => t.message);
    expect(toasts).toEqual(['로그아웃', 'Log out']);
  });
});

describe('영어 메시지 첫 로드 실패', () => {
  test('영어 브라우저 + 영어 조각 받기 실패 → 스피너에 막히지 않고 한국어 화면·언어 버튼 사용 가능', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    setBrowserLanguages(['en-US']);
    renderSwitching((l) => (l === 'en' ? Promise.reject(new Error('chunk')) : Promise.resolve(koMessages)));
    await act(async () => {});

    expect(document.querySelector('.animate-spin')).toBeNull();
    expect(screen.getByTestId('label').textContent).toBe('메뉴 닫기');
    expect(screen.getByRole('button', { name: '언어' })).not.toBeDisabled();
    expect(document.documentElement.lang).toBe('ko');
    expect(getActiveLocale()).toBe('ko');
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  test('저장값 en + 첫 로드 실패 → 저장값 유지, English를 다시 고르면 재시도(실패해도 화면 유지, 성공하면 영어)', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
    const results: Array<'fail' | 'ok'> = ['fail', 'fail', 'ok'];
    const loader = jest.fn((l: AppLocale) => {
      if (l === 'ko') return Promise.resolve(koMessages);
      return results.shift() === 'ok' ? Promise.resolve(enMessages) : Promise.reject(new Error('chunk'));
    });
    renderSwitching(loader);
    await act(async () => {});

    // 첫 로드 실패: 한국어로 표시, 저장값은 지우지 않음
    expect(document.querySelector('.animate-spin')).toBeNull();
    expect(screen.getByTestId('label').textContent).toBe('메뉴 닫기');
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('en');
    expect(loader).toHaveBeenCalledTimes(1);

    // 다시 English → 재시도 실패: 화면 그대로
    pickLocale('English');
    await act(async () => {});
    expect(loader).toHaveBeenCalledTimes(2);
    expect(document.querySelector('.animate-spin')).toBeNull();
    expect(screen.getByTestId('label').textContent).toBe('메뉴 닫기');

    // 한 번 더 English → 재시도 성공: 영어로 교체
    pickLocale('English');
    await act(async () => {});
    expect(loader).toHaveBeenCalledTimes(3);
    expect(screen.getByTestId('label').textContent).toBe('Close menu');
    expect(document.documentElement.lang).toBe('en');
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('en');
    expect(mounts).toBe(1);
    warn.mockRestore();
  });

  test('첫 로드 실패로 한국어 대체 표시 중 English 재시도를 받는 동안 한국어를 고르면 재시도 취소(한국어 유지, 저장값 en 그대로)', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
    const retry = deferred();
    let calls = 0;
    renderSwitching((l) => {
      if (l === 'ko') return Promise.resolve(koMessages);
      calls += 1;
      return calls === 1 ? Promise.reject(new Error('chunk')) : retry.promise;
    });
    await act(async () => {});
    expect(screen.getByTestId('label').textContent).toBe('메뉴 닫기');

    pickLocale('English');
    pickLocale('한국어');
    await act(async () => {
      retry.resolve(enMessages);
    });
    expect(calls).toBe(2);
    expect(screen.getByTestId('label').textContent).toBe('메뉴 닫기');
    expect(document.documentElement.lang).toBe('ko');
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('en');
    warn.mockRestore();
  });
});

describe('고정 언어 루트((en) 루트)', () => {
  test('fixedLocale en: 대기 없이 영어, 브라우저 언어와 무관', () => {
    setAuth({ isInitializing: false, isAuthenticated: true });
    mockPathname = '/en';
    const loader = jest.fn();
    render(
      <I18nProvider fixedLocale="en" fixedMessages={enMessages} loadMessages={loader}>
        <AuthProvider>
          <Content />
        </AuthProvider>
      </I18nProvider>,
    );
    expect(screen.getByTestId('content').textContent).toBe('Log out');
    expect(loader).not.toHaveBeenCalled();
  });

  test('한국어 공개 주소(/)는 영어 브라우저여도 한국어', () => {
    setBrowserLanguages(['en-US']);
    setAuth({ isInitializing: false, isAuthenticated: false });
    mockPathname = '/';
    window.history.pushState({}, '', '/');
    render(
      <I18nProvider>
        <AuthProvider>
          <Content />
        </AuthProvider>
      </I18nProvider>,
    );
    expect(screen.getByTestId('content').textContent).toBe('로그아웃');
    expect(hangul.test(document.documentElement.lang)).toBe(false);
  });
});
