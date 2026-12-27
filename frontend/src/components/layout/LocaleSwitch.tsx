'use client';

/**
 * 언어 전환 (명세 2.2절, 설계 3.5절 — 지구본 아이콘 드롭다운)
 * - 버튼: 테마 버튼과 같은 클래스, Material Symbols language 아이콘만. 이름(title·aria-label) = Language/언어
 * - 목록: body 포털 + fixed(머리글 층보다 위). 각 언어 자기 이름(English/한국어), 현재 언어 ✓
 *   마우스는 올리면 열리고 벗어나면 180ms 뒤 닫힘, 누르면 고정. Esc·바깥 누르기·항목 선택으로 닫힘
 * - app-header: 로그인 후 머리글. 주소 그대로 새 문구 준비 후 한 번에 교체(D-05)
 * - public-bar·public-panel: 공개 머리글 막대·모바일 메뉴 패널. 저장 후 대응 주소로 전체 이동(쿼리 유지, # 제외)
 */
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { useLocale, useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { useLocaleControl } from '@/i18n/I18nProvider';
import { publicPathFor, type AppLocale } from '@/i18n/config';
import { cancelPublicSwitch, startPublicSwitch } from '@/i18n/localeStore';
import { navigateTo } from '@/i18n/navigation';

const LOCALES: AppLocale[] = ['en', 'ko'];
/** 각 언어 자기 이름(화면 언어와 무관) */
const LOCALE_NAMES: Record<AppLocale, string> = { en: 'English', ko: '한국어' };
/** 마우스가 버튼·목록을 모두 벗어난 뒤 닫힐 때까지 */
const HOVER_CLOSE_DELAY_MS = 180;
/** 언어 전환 목록끼리 하나만 열리게 하는 신호 */
const SWITCH_OPEN_EVENT = 'searchweb:locale-switch-open';
/** 폴더 메뉴(FolderMenu)가 열릴 때 보내는 신호: 받으면 언어 목록을 닫는다 */
const FOLDER_MENU_OPEN_EVENT = 'searchweb:folder-menu-open';

/** 로그인 후 머리글 버튼 색 규칙 (테마 버튼과 공유) */
export function appHeaderButtonClass(isPopupMode: boolean) {
  return cn(
    'p-1.5 tablet-lg:p-1 rounded-md transition-colors',
    isPopupMode
      ? 'text-gray-400 hover:text-white hover:bg-white/10'
      : 'text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200 hover:bg-black/5 dark:hover:bg-white/10',
  );
}

/** 공개 머리글 아이콘 버튼 규칙 (테마 버튼과 공유) */
export function publicIconButtonClass(isLight: boolean) {
  return `flex items-center justify-center p-1.5 md:p-2 rounded-full transition-colors ${
    isLight
      ? 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-white/10'
      : 'text-white hover:bg-white/10'
  }`;
}

/** 공개 머리글 구분선(글자 메뉴와 도구 묶음 사이, md 이상) */
export function publicDividerClass(isLight: boolean) {
  return cn('hidden md:block w-px h-4 mr-2 shrink-0', isLight ? 'bg-slate-300 dark:bg-white/16' : 'bg-white/16');
}

/** 공개 화면 전환: 저장 후 대응 주소로 이동(새 문서라 스크롤은 맨 위, # 미포함) */
function switchPublicLocale(next: AppLocale) {
  startPublicSwitch(next);
  navigateTo(publicPathFor(window.location.pathname, next) + window.location.search);
}

/**
 * 공개 화면에서 현재 언어를 다시 고름: 다른 언어로 이동이 대기 중이면 취소(저장값을 시작 전으로 되돌리고, 지금 주소로의 새 이동이 앞선 이동을 대체),
 * 대기 없으면 아무것도 하지 않음(목록만 닫힘)
 */
function reselectPublicLocale(current: AppLocale) {
  if (!cancelPublicSwitch()) return;
  navigateTo(publicPathFor(window.location.pathname, current) + window.location.search);
}

/** 목록 색: 'dark' = 어두운 면(항상 다크), 'theme' = 라이트 + dark: 테마 규칙 */
type MenuTone = 'dark' | 'theme';

function menuClass(tone: MenuTone) {
  return cn(
    'fixed z-popover w-max rounded-lg border p-1.5',
    // 투명 다리: 버튼–목록 틈(6px)을 hover 영역에 포함
    "before:absolute before:-top-2.5 before:-inset-x-1.5 before:h-2.5 before:content-['']",
    tone === 'dark'
      ? 'border-white/10 bg-[#0a0a0b] shadow-[0_12px_32px_rgb(0_0_0/0.5)]'
      : 'border-slate-200 bg-white shadow-[0_12px_32px_rgb(15_23_42/0.14)] dark:border-white/10 dark:bg-[#0a0a0b] dark:shadow-[0_12px_32px_rgb(0_0_0/0.5)]',
  );
}

function menuItemClass(tone: MenuTone, current: boolean) {
  return cn(
    'flex w-full items-center justify-between gap-4 whitespace-nowrap rounded-sm px-2.5 py-2 text-left text-[13px] outline-none transition-colors',
    current ? 'font-semibold' : 'font-medium',
    tone === 'dark'
      ? cn('hover:bg-white/10 focus-visible:bg-white/10', current ? 'text-white' : 'text-slate-300')
      : cn(
          'hover:bg-slate-200/50 focus-visible:bg-slate-200/50 dark:hover:bg-white/10 dark:focus-visible:bg-white/10',
          current ? 'text-slate-900 dark:text-white' : 'text-slate-700 dark:text-slate-300',
        ),
  );
}

function checkClass(tone: MenuTone) {
  return cn(
    'material-symbols-outlined w-4 !text-[16px]',
    tone === 'dark' ? 'text-violet-500' : 'text-violet-600 dark:text-violet-500',
  );
}

/** 다른 펼침 메뉴(폴더 메뉴·정렬 등)가 열려 있는지: hover로는 겹쳐 열지 않는다 */
function otherPopupOpen(own: HTMLElement | null) {
  return Array.from(document.querySelectorAll<HTMLElement>('[aria-haspopup][aria-expanded="true"]')).some((el) => el !== own);
}

function focusSibling(container: HTMLElement | null, key: string) {
  const items = Array.from(container?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? []);
  if (!items.length) return;
  const index = items.indexOf(document.activeElement as HTMLElement);
  let next = 0;
  if (key === 'End') next = items.length - 1;
  else if (key === 'ArrowDown') next = (index + 1) % items.length;
  else if (key === 'ArrowUp') next = (index - 1 + items.length) % items.length;
  items[next].focus();
}

type Position = { top: number; right: number };

function positionFor(button: HTMLElement): Position {
  const rect = button.getBoundingClientRect();
  return { top: rect.bottom + 6, right: Math.max(8, window.innerWidth - rect.right) };
}

/** 머리글 지구본 버튼 + body 포털 목록 */
function GlobeMenu({
  locale,
  label,
  buttonClass,
  openClass,
  iconClass,
  tone,
  onPick,
  onReselect,
}: {
  locale: AppLocale;
  label: string;
  buttonClass: string;
  openClass: string;
  iconClass: string;
  tone: MenuTone;
  onPick: (code: AppLocale) => void;
  /** 현재 언어(✓)를 고름: 대기 중인 전환이 있으면 취소, 없으면 아무것도 안 함(목록만 닫힘) */
  onReselect: (code: AppLocale) => void;
}) {
  const id = useId();
  const menuId = `${id}-menu`;
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusCurrentRef = useRef(false);
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [position, setPosition] = useState<Position>({ top: 0, right: 8 });

  const clearTimer = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  };

  const close = useCallback((focusButton = false) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    setOpen(false);
    setPinned(false);
    if (focusButton) buttonRef.current?.focus();
  }, []);

  const show = (pin: boolean) => {
    clearTimer();
    if (buttonRef.current) setPosition(positionFor(buttonRef.current));
    if (!open) window.dispatchEvent(new CustomEvent(SWITCH_OPEN_EVENT, { detail: id }));
    setOpen(true);
    if (pin) setPinned(true);
  };

  // 다른 언어 전환 목록·폴더 메뉴가 열리면 닫힘
  useEffect(() => {
    const otherOpened = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== id) close();
    };
    window.addEventListener(SWITCH_OPEN_EVENT, otherOpened);
    window.addEventListener(FOLDER_MENU_OPEN_EVENT, otherOpened);
    return () => {
      window.removeEventListener(SWITCH_OPEN_EVENT, otherOpened);
      window.removeEventListener(FOLDER_MENU_OPEN_EVENT, otherOpened);
    };
  }, [id, close]);

  // 사라질 때 남은 닫힘 예약 취소
  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  useEffect(() => {
    if (!open) return;
    // 키보드(↓)로 연 경우: 목록이 그려진 뒤 현재 언어 항목에 포커스
    if (focusCurrentRef.current) {
      focusCurrentRef.current = false;
      menuRef.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    }
    const place = () => {
      if (buttonRef.current) setPosition(positionFor(buttonRef.current));
    };
    const outside = (event: Event) => {
      const target = event.target as Node;
      if (!menuRef.current?.contains(target) && !buttonRef.current?.contains(target)) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      close(true);
    };
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, close]);

  const onPointerEnter = (event: ReactPointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    clearTimer();
    if (!open && !otherPopupOpen(buttonRef.current)) show(false);
  };
  const onPointerLeave = (event: ReactPointerEvent) => {
    if (event.pointerType !== 'mouse' || pinned) return;
    clearTimer();
    timerRef.current = setTimeout(() => close(), HOVER_CLOSE_DELAY_MS);
  };

  const pick = (code: AppLocale) => {
    // 포커스가 목록 안에 있었을 때만 버튼으로 돌려준다(목록이 사라져 포커스가 body로 빠지지 않게)
    const focusInMenu = !!menuRef.current?.contains(document.activeElement);
    close(focusInMenu);
    if (code !== locale) onPick(code);
    else onReselect(code);
  };

  const onMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      focusSibling(menuRef.current, event.key);
    }
    // 포털 목록에서 Tab: 버튼으로 돌아간 뒤 기본 Tab 이동
    if (event.key === 'Tab') close(true);
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        title={label}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onPointerEnter={onPointerEnter}
        onPointerLeave={onPointerLeave}
        onClick={() => {
          if (open && pinned) close();
          else show(true);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown') return;
          event.preventDefault();
          if (open) {
            menuRef.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
            return;
          }
          focusCurrentRef.current = true;
          show(true);
        }}
        className={cn(buttonClass, open && openClass)}
      >
        <span className={cn('material-symbols-outlined', iconClass)} aria-hidden="true">language</span>
      </button>
      {open &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label={label}
            className={menuClass(tone)}
            style={{ top: position.top, right: position.right }}
            onPointerEnter={onPointerEnter}
            onPointerLeave={onPointerLeave}
            onKeyDown={onMenuKeyDown}
          >
            {LOCALES.map((code) => {
              const current = code === locale;
              return (
                <button
                  key={code}
                  type="button"
                  role="menuitemradio"
                  aria-checked={current}
                  lang={code}
                  onClick={() => pick(code)}
                  className={menuItemClass(tone, current)}
                >
                  <span>{LOCALE_NAMES[code]}</span>
                  <span className={checkClass(tone)} aria-hidden="true">{current ? 'check' : ''}</span>
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}

/** 모바일 메뉴 패널: 현재 언어 알약 → 바로 아래 패널 안 목록 */
function PanelSwitch({ locale, label }: { locale: AppLocale; label: string }) {
  const id = useId();
  const listId = `${id}-list`;
  const [open, setOpen] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const pick = (code: AppLocale) => {
    setOpen(false);
    if (code !== locale) switchPublicLocale(code);
    else reselectPublicLocale(code);
  };
  return (
    <div>
      <div className="flex items-center justify-between px-3 py-2.5 bg-white/5 rounded-2xl">
        <span className="text-[13px] text-slate-400 font-medium">{label}</span>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          onClick={() => setOpen((value) => !value)}
          className="flex h-8 items-center gap-1 rounded-full bg-slate-800 pl-3 pr-2 text-slate-100 transition-colors hover:bg-slate-700"
        >
          <span className="text-[12px] font-semibold" lang={locale}>{LOCALE_NAMES[locale]}</span>
          <span className="material-symbols-outlined !text-[16px]" aria-hidden="true">{open ? 'expand_less' : 'expand_more'}</span>
        </button>
      </div>
      {open && (
        <div
          ref={listRef}
          id={listId}
          role="menu"
          aria-label={label}
          className="mt-1.5 p-1 rounded-2xl bg-white/5"
          onKeyDown={(event) => {
            if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            focusSibling(listRef.current, event.key);
          }}
        >
          {LOCALES.map((code) => {
            const current = code === locale;
            return (
              <button
                key={code}
                type="button"
                role="menuitemradio"
                aria-checked={current}
                lang={code}
                onClick={() => pick(code)}
                className={cn(
                  'flex w-full items-center justify-between gap-4 whitespace-nowrap rounded-xl px-3 py-2.5 text-left text-[14px] outline-none transition-colors hover:bg-white/8 focus-visible:bg-white/8',
                  current ? 'font-semibold text-white' : 'font-medium text-slate-300',
                )}
              >
                <span>{LOCALE_NAMES[code]}</span>
                <span className="material-symbols-outlined w-4 !text-[16px] text-violet-500" aria-hidden="true">{current ? 'check' : ''}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

type LocaleSwitchProps =
  | { variant: 'app-header'; isPopupMode?: boolean }
  | { variant: 'public-bar'; isLight?: boolean }
  | { variant: 'public-panel' };

export function LocaleSwitch(props: LocaleSwitchProps) {
  const t = useTranslations('common');
  const locale = useLocale() as AppLocale;
  const { switchLocale, cancelPendingSwitch } = useLocaleControl();
  const label = t('language');

  if (props.variant === 'public-panel') {
    return <PanelSwitch locale={locale} label={label} />;
  }

  if (props.variant === 'public-bar') {
    const isLight = props.isLight ?? false;
    return (
      <GlobeMenu
        locale={locale}
        label={label}
        buttonClass={publicIconButtonClass(isLight)}
        openClass={isLight ? 'bg-slate-200/50 dark:bg-white/10' : 'bg-white/10'}
        iconClass="!text-[18px]"
        tone={isLight ? 'theme' : 'dark'}
        onPick={switchPublicLocale}
        onReselect={reselectPublicLocale}
      />
    );
  }

  const isPopupMode = props.isPopupMode ?? true;
  return (
    <GlobeMenu
      locale={locale}
      label={label}
      buttonClass={appHeaderButtonClass(isPopupMode)}
      openClass={isPopupMode ? 'bg-white/10 text-white' : 'bg-black/5 text-gray-800 dark:bg-white/10 dark:text-gray-200'}
      iconClass="!text-[14px]"
      tone="theme"
      onPick={(code) => {
        void switchLocale(code);
      }}
      onReselect={() => {
        cancelPendingSwitch();
      }}
    />
  );
}
