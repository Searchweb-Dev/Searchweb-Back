/**
 * 언어 전환 지구본 드롭다운 시험 (명세 2.2절 — 확정 디자인)
 * - 버튼: 지구본 아이콘만, 테마 버튼과 같은 클래스, 이름 Language/언어
 * - 목록: body 포털·fixed, 현재 언어 ✓, 각 언어 자기 이름, hover 열림·180ms 지연 닫힘·클릭 고정·Esc·바깥 누르기·항목 선택
 * - 모바일 패널: 현재 언어 알약 → 패널 안 목록
 * - 로그인 후 머리글: 다른 펼침 메뉴와 동시에 열리지 않음
 */
import { act, fireEvent, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { renderWithIntl } from '@/test/renderWithIntl';
import { SortDropdown } from '@/components/ui/SortDropdown';
import {
  LocaleSwitch,
  appHeaderButtonClass,
  publicIconButtonClass,
} from './LocaleSwitch';
import { LandingHeader } from './LandingHeader';
import { Header } from './Header';
import { LOCALE_STORAGE_KEY } from '@/i18n/config';
import { resetLocaleStoreForTest } from '@/i18n/localeStore';
import { navigateTo } from '@/i18n/navigation';

jest.mock('@/i18n/navigation', () => ({ navigateTo: jest.fn() }));

let mockPathname = '/';
jest.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

const FOLDER_MENU_OPEN_EVENT = 'searchweb:folder-menu-open';

// jsdom에는 PointerEvent가 없어 pointerType이 사라진다 → 이 파일에서만 MouseEvent 기반으로 채운다
if (typeof window.PointerEvent === 'undefined') {
  class TestPointerEvent extends MouseEvent {
    pointerType: string;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerType = init.pointerType ?? '';
    }
  }
  (window as unknown as { PointerEvent: typeof TestPointerEvent }).PointerEvent = TestPointerEvent;
}

function setPath(path: string) {
  mockPathname = path.split(/[?#]/)[0];
  window.history.pushState({}, '', path);
}

function stored() {
  return window.localStorage.getItem(LOCALE_STORAGE_KEY);
}

const mouse = { pointerType: 'mouse' } as const;
const touch = { pointerType: 'touch' } as const;

function globe(name: 'Language' | '언어' = '언어') {
  return screen.getByRole('button', { name });
}

function queryMenu() {
  return screen.queryByRole('menu');
}

beforeEach(() => {
  jest.useFakeTimers();
  (navigateTo as jest.Mock).mockReset();
  window.localStorage.clear();
  resetLocaleStoreForTest();
  setPath('/');
  window.innerWidth = 1440;
});

afterEach(() => {
  act(() => {
    jest.runOnlyPendingTimers();
  });
  jest.useRealTimers();
  window.history.pushState({}, '', '/');
});

describe('버튼: 지구본 아이콘만 (글자 없음)', () => {
  test.each([
    ['ko', '언어'],
    ['en', 'Language'],
  ] as const)('public-bar %s: 버튼 1개, 이름·title=%s, 내용은 아이콘뿐, 테마 버튼과 같은 클래스', (locale, name) => {
    const { container } = renderWithIntl(<LocaleSwitch variant="public-bar" isLight />, { locale });
    const buttons = container.querySelectorAll('button');
    expect(buttons).toHaveLength(1);
    const button = screen.getByRole('button', { name });
    expect(button).toHaveAttribute('title', name);
    expect(button).toHaveAttribute('aria-haspopup', 'menu');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button.textContent).toBe('language');
    expect(within(button).getByText('language')).toHaveClass('material-symbols-outlined', '!text-[18px]');
    expect(button.className).toBe(publicIconButtonClass(true));
    expect(container.textContent).not.toMatch(/English|한국어|▾/);
  });

  test('app-header: 테마 버튼과 같은 클래스·14px 아이콘, 글자 없음', () => {
    renderWithIntl(<LocaleSwitch variant="app-header" isPopupMode />, { locale: 'en' });
    const button = globe('Language');
    expect(button.className).toBe(appHeaderButtonClass(true));
    expect(button.textContent).toBe('language');
    expect(within(button).getByText('language')).toHaveClass('!text-[14px]');
  });
});

describe('목록: body 포털, 현재 언어 ✓, 각 언어 자기 이름', () => {
  test('누르면 목록이 body 바로 아래에 fixed로 열리고 버튼 오른쪽 끝·아래 6px에 맞춤', () => {
    window.innerWidth = 1440;
    const { container } = renderWithIntl(<LocaleSwitch variant="public-bar" isLight />, { locale: 'ko' });
    const button = globe();
    button.getBoundingClientRect = () => ({ top: 5, bottom: 39, left: 1284, right: 1318, width: 34, height: 34, x: 1284, y: 5, toJSON: () => ({}) });
    fireEvent.click(button);
    const menu = screen.getByRole('menu');
    expect(menu.parentElement).toBe(document.body);
    expect(container.contains(menu)).toBe(false);
    expect(menu).toHaveClass('fixed', 'w-max', 'p-1.5', 'rounded-lg', 'border', 'z-popover');
    expect(menu).not.toHaveClass('rounded-xl');
    expect(menu.style.top).toBe('45px');
    expect(menu.style.right).toBe('122px');
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(button).toHaveAttribute('aria-controls', menu.id);
    expect(menu).toHaveAttribute('aria-label', '언어');
  });

  test('화면 오른쪽 가장자리에서도 최소 8px 안쪽', () => {
    window.innerWidth = 375;
    renderWithIntl(<LocaleSwitch variant="public-bar" isLight />, { locale: 'ko' });
    const button = globe();
    button.getBoundingClientRect = () => ({ top: 3, bottom: 33, left: 347, right: 377, width: 30, height: 30, x: 347, y: 3, toJSON: () => ({}) });
    fireEvent.click(button);
    expect(screen.getByRole('menu').style.right).toBe('8px');
  });

  test.each(['ko', 'en'] as const)('%s 화면: English·한국어 자기 이름, 현재 언어만 aria-checked + check', (locale) => {
    renderWithIntl(<LocaleSwitch variant="public-bar" />, { locale });
    fireEvent.click(globe(locale === 'en' ? 'Language' : '언어'));
    const items = screen.getAllByRole('menuitemradio');
    expect(items.map((i) => i.textContent?.replace(/check$/, ''))).toEqual(['English', '한국어']);
    expect(items.map((i) => i.getAttribute('lang'))).toEqual(['en', 'ko']);
    const current = items.find((i) => i.getAttribute('lang') === locale)!;
    const other = items.find((i) => i.getAttribute('lang') !== locale)!;
    expect(current).toHaveAttribute('aria-checked', 'true');
    expect(other).toHaveAttribute('aria-checked', 'false');
    expect(within(current).getByText('check')).toHaveClass('material-symbols-outlined', '!text-[16px]');
    expect(within(other).queryByText('check')).toBeNull();
    expect(current).toHaveClass('font-semibold');
    for (const item of items) expect(item).toHaveClass('whitespace-nowrap', 'gap-4', 'px-2.5', 'py-2', 'text-[13px]', 'rounded-sm');
  });
});

describe('동작: hover·클릭 고정·닫힘', () => {
  test('마우스 hover로 열림, 벗어나면 180ms 뒤 닫힘(그 전 다시 들어오면 취소)', () => {
    renderWithIntl(<LocaleSwitch variant="public-bar" isLight />, { locale: 'ko' });
    const button = globe();
    fireEvent.pointerEnter(button, mouse);
    expect(queryMenu()).toBeInTheDocument();
    fireEvent.pointerLeave(button, mouse);
    act(() => jest.advanceTimersByTime(179));
    expect(queryMenu()).toBeInTheDocument();
    fireEvent.pointerEnter(button, mouse);
    act(() => jest.advanceTimersByTime(400));
    expect(queryMenu()).toBeInTheDocument();
    fireEvent.pointerLeave(button, mouse);
    act(() => jest.advanceTimersByTime(180));
    expect(queryMenu()).toBeNull();
    expect(button).toHaveAttribute('aria-expanded', 'false');
  });

  test('버튼 → 목록으로 옮겨 가는 동안 유지, 목록에서 벗어나면 180ms 뒤 닫힘', () => {
    renderWithIntl(<LocaleSwitch variant="public-bar" isLight />, { locale: 'ko' });
    const button = globe();
    fireEvent.pointerEnter(button, mouse);
    fireEvent.pointerLeave(button, mouse);
    act(() => jest.advanceTimersByTime(60));
    const menu = screen.getByRole('menu');
    fireEvent.pointerEnter(menu, mouse);
    act(() => jest.advanceTimersByTime(1000));
    expect(queryMenu()).toBe(menu);
    fireEvent.pointerLeave(menu, mouse);
    act(() => jest.advanceTimersByTime(180));
    expect(queryMenu()).toBeNull();
  });

  test('터치 pointerenter로는 열리지 않음(탭 = 클릭 규칙)', () => {
    renderWithIntl(<LocaleSwitch variant="public-bar" isLight />, { locale: 'ko' });
    fireEvent.pointerEnter(globe(), touch);
    expect(queryMenu()).toBeNull();
    fireEvent.click(globe());
    expect(queryMenu()).toBeInTheDocument();
  });

  test('hover로 연 뒤 누르면 고정(닫지 않음), 벗어나도 유지, 다시 누르면 닫힘', () => {
    renderWithIntl(<LocaleSwitch variant="public-bar" isLight />, { locale: 'ko' });
    const button = globe();
    fireEvent.pointerEnter(button, mouse);
    fireEvent.click(button);
    expect(queryMenu()).toBeInTheDocument();
    fireEvent.pointerLeave(button, mouse);
    act(() => jest.advanceTimersByTime(1000));
    expect(queryMenu()).toBeInTheDocument();
    fireEvent.click(button);
    expect(queryMenu()).toBeNull();
  });

  test('열린 동안 버튼 바탕은 hover 값 유지', () => {
    renderWithIntl(<LocaleSwitch variant="public-bar" isLight />, { locale: 'ko' });
    fireEvent.click(globe());
    expect(globe()).toHaveClass('bg-slate-200/50', 'dark:bg-white/10');
  });

  test('Esc로 닫히고 포커스는 버튼으로', () => {
    renderWithIntl(<LocaleSwitch variant="public-bar" isLight />, { locale: 'ko' });
    fireEvent.click(globe());
    const item = screen.getAllByRole('menuitemradio')[0];
    item.focus();
    fireEvent.keyDown(item, { key: 'Escape' });
    expect(queryMenu()).toBeNull();
    expect(document.activeElement).toBe(globe());
  });

  test('바깥 누르기로 닫힘, 목록 안 누르기로는 안 닫힘', () => {
    renderWithIntl(
      <>
        <LocaleSwitch variant="public-bar" isLight />
        <p>outside</p>
      </>,
      { locale: 'ko' },
    );
    fireEvent.click(globe());
    fireEvent.pointerDown(screen.getByRole('menu'));
    expect(queryMenu()).toBeInTheDocument();
    fireEvent.pointerDown(screen.getByText('outside'));
    expect(queryMenu()).toBeNull();
  });

  test('키보드: 버튼에서 ↓ = 열고 현재 언어에 포커스, 목록 안 ↑↓ 순환', () => {
    renderWithIntl(<LocaleSwitch variant="public-bar" isLight />, { locale: 'ko' });
    fireEvent.keyDown(globe(), { key: 'ArrowDown' });
    const [en, ko] = screen.getAllByRole('menuitemradio');
    expect(document.activeElement).toBe(ko);
    fireEvent.keyDown(ko, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(en);
    fireEvent.keyDown(en, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(ko);
  });
});

describe('항목 선택 (공개 화면 D-02 절차 유지)', () => {
  test('같은 언어 선택 = 닫기만(저장·이동 없음)', () => {
    setPath('/?utm=x');
    renderWithIntl(<LocaleSwitch variant="public-bar" />, { locale: 'ko' });
    fireEvent.click(globe());
    fireEvent.click(screen.getByRole('menuitemradio', { name: '한국어' }));
    expect(queryMenu()).toBeNull();
    expect(stored()).toBeNull();
    expect(navigateTo).not.toHaveBeenCalled();
  });

  test('/ 에서 English → 닫고 저장 en + /en 이동(쿼리 유지, # 제외)', () => {
    setPath('/?utm=x#features');
    renderWithIntl(<LocaleSwitch variant="public-bar" />, { locale: 'ko' });
    fireEvent.click(globe());
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'English' }));
    expect(queryMenu()).toBeNull();
    expect(stored()).toBe('en');
    expect(navigateTo).toHaveBeenCalledWith('/en?utm=x');
  });

  test('/en/login 에서 한국어 → 저장 ko + /login 이동', () => {
    setPath('/en/login?error=true');
    renderWithIntl(<LocaleSwitch variant="public-bar" isLight />, { locale: 'en' });
    fireEvent.click(globe('Language'));
    fireEvent.click(screen.getByRole('menuitemradio', { name: '한국어' }));
    expect(stored()).toBe('ko');
    expect(navigateTo).toHaveBeenCalledWith('/login?error=true');
  });

  test('English 선택 후 페이지가 바뀌기 전 메뉴를 다시 열어 한국어 → 대기 중인 이동 취소(저장값 시작 전으로 + 지금 주소로 다시 이동)', () => {
    setPath('/?utm=x#features');
    renderWithIntl(<LocaleSwitch variant="public-bar" />, { locale: 'ko' });
    fireEvent.click(globe());
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'English' }));
    expect(stored()).toBe('en');
    expect(navigateTo).toHaveBeenLastCalledWith('/en?utm=x');
    fireEvent.click(globe());
    fireEvent.click(screen.getByRole('menuitemradio', { name: '한국어' }));
    expect(queryMenu()).toBeNull();
    expect(stored()).toBeNull();
    expect(navigateTo).toHaveBeenLastCalledWith('/?utm=x');
    expect(navigateTo).toHaveBeenCalledTimes(2);
    // 취소 뒤 한 번 더 한국어 = 대기 없음 → 닫기만
    fireEvent.click(globe());
    fireEvent.click(screen.getByRole('menuitemradio', { name: '한국어' }));
    expect(navigateTo).toHaveBeenCalledTimes(2);
  });

  test('English → 페이지가 바뀌기 전 English 한 번 더 → 한국어 = 취소, 저장값은 처음 누르기 전(없음)으로', () => {
    setPath('/');
    renderWithIntl(<LocaleSwitch variant="public-bar" />, { locale: 'ko' });
    for (const name of ['English', 'English', '한국어'] as const) {
      fireEvent.click(globe());
      fireEvent.click(screen.getByRole('menuitemradio', { name }));
    }
    expect(stored()).toBeNull();
    expect(navigateTo).toHaveBeenLastCalledWith('/');
    expect(navigateTo).toHaveBeenCalledTimes(3);
  });

  test('저장값 ko, 머리글 English → 모바일 패널 English → 패널 한국어 = 취소, 저장값 ko로', () => {
    setPath('/login');
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'ko');
    renderWithIntl(<LandingHeader />, { locale: 'ko' });
    fireEvent.click(globe());
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'English' }));
    expect(stored()).toBe('en');
    fireEvent.click(screen.getByLabelText('메뉴 열기'));
    const pill = within(screen.getByText('언어').parentElement as HTMLElement).getByRole('button');
    fireEvent.click(pill);
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'English' }));
    fireEvent.click(pill);
    fireEvent.click(screen.getByRole('menuitemradio', { name: '한국어' }));
    expect(stored()).toBe('ko');
    expect(navigateTo).toHaveBeenLastCalledWith('/login');
  });

  test('English → 한국어(취소) → English = 저장 en, 영어 주소로 이동', () => {
    setPath('/login');
    renderWithIntl(<LocaleSwitch variant="public-bar" />, { locale: 'ko' });
    for (const name of ['English', '한국어', 'English'] as const) {
      fireEvent.click(globe());
      fireEvent.click(screen.getByRole('menuitemradio', { name }));
    }
    expect(stored()).toBe('en');
    expect(navigateTo).toHaveBeenLastCalledWith('/en/login');
  });

  test('뒤로 가기 캐시로 돌아온 화면(pageshow persisted)에서는 현재 언어 선택 = 닫기만', () => {
    setPath('/');
    renderWithIntl(<LocaleSwitch variant="public-bar" />, { locale: 'ko' });
    fireEvent.click(globe());
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'English' }));
    const event = new Event('pageshow') as Event & { persisted: boolean };
    Object.defineProperty(event, 'persisted', { value: true });
    act(() => {
      window.dispatchEvent(event);
    });
    (navigateTo as jest.Mock).mockClear();
    fireEvent.click(globe());
    fireEvent.click(screen.getByRole('menuitemradio', { name: '한국어' }));
    expect(navigateTo).not.toHaveBeenCalled();
    expect(stored()).toBe('en');
  });

  test('키보드로 고르면(포커스가 목록 안) 닫힌 뒤 포커스는 버튼으로', () => {
    renderWithIntl(<LocaleSwitch variant="public-bar" isLight />, { locale: 'ko' });
    fireEvent.keyDown(globe(), { key: 'ArrowDown' });
    const ko = screen.getByRole('menuitemradio', { name: '한국어' });
    expect(document.activeElement).toBe(ko);
    fireEvent.click(ko);
    expect(queryMenu()).toBeNull();
    expect(document.activeElement).toBe(globe());
  });
});

describe('공개 머리글 배치 (LandingHeader)', () => {
  test.each([
    ['light', 'bg-slate-300', 'dark:bg-white/16'],
    ['dark', 'bg-white/16', null],
  ] as const)('%s 면: [구분선(md 이상)] [지구본] [테마] 순서, 버튼 클래스 동일', (surface, color, darkColor) => {
    renderWithIntl(<LandingHeader surface={surface} />, { locale: 'ko' });
    const theme = screen.getByLabelText('테마 전환');
    const group = theme.parentElement as HTMLElement;
    const children = Array.from(group.children);
    const divider = children[0];
    expect(divider).toHaveAttribute('aria-hidden', 'true');
    expect(divider).toHaveClass('hidden', 'md:block', 'w-px', 'h-4', 'mr-2', color);
    if (darkColor) expect(divider).toHaveClass(darkColor);
    expect(children[1]).toBe(globe());
    expect(children[2]).toBe(theme);
    expect(globe().className).toBe(theme.className);
  });

  test('어두운 면(랜딩): 목록은 다크 규칙(라이트 테마에서도)', () => {
    renderWithIntl(<LandingHeader surface="dark" />, { locale: 'ko' });
    fireEvent.click(globe());
    const menu = screen.getByRole('menu');
    expect(menu).toHaveClass('bg-[#0a0a0b]', 'border-white/10');
    expect(menu).not.toHaveClass('bg-white');
  });

  test('밝은 면(로그인): 목록은 라이트 + dark: 규칙', () => {
    renderWithIntl(<LandingHeader surface="light" />, { locale: 'ko' });
    fireEvent.click(globe());
    expect(screen.getByRole('menu')).toHaveClass('bg-white', 'border-slate-200', 'dark:bg-[#0a0a0b]', 'dark:border-white/10');
  });
});

describe('모바일 메뉴 패널: 현재 언어 알약 → 패널 안 목록', () => {
  function openPanel(locale: 'ko' | 'en') {
    renderWithIntl(<LandingHeader />, { locale });
    fireEvent.click(screen.getByLabelText(locale === 'en' ? 'Open menu' : '메뉴 열기'));
    const row = screen.getByText(locale === 'en' ? 'Language' : '언어').parentElement as HTMLElement;
    return row;
  }

  test('알약 = 현재 언어 이름 + expand_more, 누르면 바로 아래 목록(포털 아님)·expand_less', () => {
    setPath('/en');
    const row = openPanel('en');
    const pill = within(row).getByRole('button');
    expect(pill).toHaveClass('h-8', 'rounded-full', 'pl-3', 'pr-2', 'bg-slate-800', 'text-slate-100');
    expect(pill.textContent).toBe('Englishexpand_more');
    expect(pill).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(pill);
    expect(pill).toHaveAttribute('aria-expanded', 'true');
    expect(pill.textContent).toBe('Englishexpand_less');
    const list = screen.getByRole('menu');
    expect(pill).toHaveAttribute('aria-controls', list.id);
    expect(list.parentElement).toBe(row.parentElement);
    expect(list).toHaveClass('mt-1.5', 'p-1', 'rounded-2xl', 'bg-white/5');
    const items = within(list).getAllByRole('menuitemradio');
    expect(items[0]).toHaveAttribute('aria-checked', 'true');
    for (const item of items) expect(item).toHaveClass('text-[14px]', 'px-3', 'py-2.5', 'rounded-xl');
  });

  test('같은 언어 = 목록만 접힘, 다른 언어 = 저장 + 대응 주소 이동', () => {
    setPath('/en');
    const row = openPanel('en');
    const pill = within(row).getByRole('button');
    fireEvent.click(pill);
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'English' }));
    expect(queryMenu()).toBeNull();
    expect(navigateTo).not.toHaveBeenCalled();
    fireEvent.click(pill);
    fireEvent.click(screen.getByRole('menuitemradio', { name: '한국어' }));
    expect(stored()).toBe('ko');
    expect(navigateTo).toHaveBeenCalledWith('/');
    // 메뉴 패널은 닫지 않는다(명세 2.2 표)
    expect(screen.getByText('Theme')).toBeInTheDocument();
  });

  test('한국어 선택 후 페이지가 바뀌기 전 알약을 다시 눌러 English(현재 언어) → 대기 중인 이동 취소(저장값 en 그대로 + 지금 주소로 다시 이동)', () => {
    setPath('/en/login?error=true');
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
    const row = openPanel('en');
    const pill = within(row).getByRole('button');
    fireEvent.click(pill);
    fireEvent.click(screen.getByRole('menuitemradio', { name: '한국어' }));
    expect(stored()).toBe('ko');
    expect(navigateTo).toHaveBeenLastCalledWith('/login?error=true');
    fireEvent.click(pill);
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'English' }));
    expect(queryMenu()).toBeNull();
    expect(stored()).toBe('en');
    expect(navigateTo).toHaveBeenLastCalledWith('/en/login?error=true');
    expect(navigateTo).toHaveBeenCalledTimes(2);
  });

  test('한국어 → 페이지가 바뀌기 전 한국어 한 번 더 → English(현재 언어) = 취소, 저장값 en 그대로', () => {
    setPath('/en');
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
    const row = openPanel('en');
    const pill = within(row).getByRole('button');
    for (const name of ['한국어', '한국어', 'English'] as const) {
      fireEvent.click(pill);
      fireEvent.click(screen.getByRole('menuitemradio', { name }));
    }
    expect(stored()).toBe('en');
    expect(navigateTo).toHaveBeenLastCalledWith('/en');
    expect(navigateTo).toHaveBeenCalledTimes(3);
  });

  test('머리글 지구본도 모바일에서 그대로 보임(md:hidden 아님)', () => {
    renderWithIntl(<LandingHeader />, { locale: 'ko' });
    expect(globe().className).not.toMatch(/(^|\s)(hidden|md:hidden)(\s|$)/);
  });
});

describe('로그인 후 머리글(Header): 다른 펼침 메뉴와 동시에 열리지 않음', () => {
  test('지구본과 테마 버튼이 같은 클래스, 테마 버튼 바로 왼쪽', () => {
    renderWithIntl(<Header />, { locale: 'en' });
    const button = globe('Language');
    const theme = button.nextElementSibling as HTMLElement;
    expect(theme.textContent).toMatch(/dark_mode|light_mode/);
    expect(button.className).toBe(theme.className);
  });

  test('목록 색은 현재 테마 규칙(popup·기본 모드 모두 라이트 + dark:), 열린 동안 버튼은 hover 바탕', () => {
    const { unmount } = renderWithIntl(<LocaleSwitch variant="app-header" isPopupMode />, { locale: 'en' });
    fireEvent.click(globe('Language'));
    expect(screen.getByRole('menu')).toHaveClass('bg-white', 'dark:bg-[#0a0a0b]');
    expect(globe('Language')).toHaveClass('bg-white/10');
    unmount();
    renderWithIntl(<LocaleSwitch variant="app-header" isPopupMode={false} />, { locale: 'en' });
    fireEvent.click(globe('Language'));
    expect(screen.getByRole('menu')).toHaveClass('bg-white', 'dark:bg-[#0a0a0b]');
    expect(globe('Language')).toHaveClass('bg-black/5', 'dark:bg-white/10');
  });

  /** 실제 누르기 순서(pointerdown → mousedown → click) */
  function press(el: Element) {
    fireEvent.pointerDown(el, mouse);
    fireEvent.mouseDown(el);
    fireEvent.click(el);
  }

  test('다른 펼침 메뉴(정렬)와 서로 닫힘: 지구본 누르면 정렬 닫힘, 정렬 누르면 언어 목록 닫힘', () => {
    function Sort() {
      const [value, setValue] = useState('a');
      return (
        <SortDropdown
          value={value}
          onChange={setValue}
          options={[{ id: 'a', label: 'A', icon: 'sort' }, { id: 'b', label: 'B', icon: 'sort' }]}
          menuSemantics
          triggerLabel="Sort"
          size="md"
        />
      );
    }
    renderWithIntl(
      <>
        <LocaleSwitch variant="app-header" />
        <Sort />
      </>,
      { locale: 'en' },
    );
    const sortTrigger = screen.getByRole('button', { name: 'Sort' });
    press(sortTrigger);
    expect(screen.getAllByRole('menu')).toHaveLength(1);
    expect(sortTrigger).toHaveAttribute('aria-expanded', 'true');
    press(globe('Language'));
    expect(sortTrigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getAllByRole('menu')).toHaveLength(1);
    expect(screen.getByRole('menu')).toHaveAttribute('aria-label', 'Language');
    press(sortTrigger);
    expect(globe('Language')).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getAllByRole('menu')).toHaveLength(1);
    expect(sortTrigger).toHaveAttribute('aria-expanded', 'true');
  });

  test('다른 폴더 메뉴가 열리면 언어 목록 닫힘', () => {
    renderWithIntl(<LocaleSwitch variant="app-header" />, { locale: 'en' });
    fireEvent.click(globe('Language'));
    act(() => {
      window.dispatchEvent(new CustomEvent(FOLDER_MENU_OPEN_EVENT, { detail: 'other' }));
    });
    expect(queryMenu()).toBeNull();
  });

  test('다른 펼침 메뉴가 열려 있으면 hover로는 열지 않음(누르면 열림)', () => {
    renderWithIntl(
      <>
        <LocaleSwitch variant="app-header" />
        <button type="button" aria-haspopup="menu" aria-expanded="true">other</button>
      </>,
      { locale: 'en' },
    );
    fireEvent.pointerEnter(globe('Language'), mouse);
    expect(queryMenu()).toBeNull();
    fireEvent.click(globe('Language'));
    expect(queryMenu()).toBeInTheDocument();
  });

  test('언어 전환 버튼끼리도 하나만 열림', () => {
    renderWithIntl(
      <>
        <LocaleSwitch variant="app-header" />
        <LocaleSwitch variant="public-bar" />
      </>,
      { locale: 'en' },
    );
    const [a, b] = screen.getAllByRole('button', { name: 'Language' });
    fireEvent.click(a);
    fireEvent.click(b);
    expect(screen.getAllByRole('menu')).toHaveLength(1);
    expect(a).toHaveAttribute('aria-expanded', 'false');
    expect(b).toHaveAttribute('aria-expanded', 'true');
  });
});
