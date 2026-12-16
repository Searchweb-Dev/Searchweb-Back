'use client';

/**
 * 언어 전환 버튼 (명세 2.2절, 설계 3.5절)
 * - 대상 언어 자기 표기(English/한국어) + Material Symbols language 아이콘, 현재 언어 표시는 없음
 * - app-header: 로그인 후 머리글 테마 버튼 왼쪽. 주소 그대로 새 문구 준비 후 한 번에 교체
 * - public-bar·public-panel: 공개 머리글 막대·모바일 메뉴 패널. 저장 후 대응 주소로 전체 이동(쿼리 유지, # 제외)
 */
import { useLocale, useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { useLocaleControl } from '@/i18n/I18nProvider';
import { publicPathFor, type AppLocale } from '@/i18n/config';
import { setStoredLocale } from '@/i18n/localeStore';
import { navigateTo } from '@/i18n/navigation';

/** 로그인 후 머리글 버튼 색 규칙 (테마 버튼과 공유) */
export function appHeaderButtonClass(isPopupMode: boolean) {
  return cn(
    'p-1.5 tablet-lg:p-1 rounded-md transition-colors',
    isPopupMode
      ? 'text-gray-400 hover:text-white hover:bg-white/10'
      : 'text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200 hover:bg-black/5 dark:hover:bg-white/10',
  );
}

/** 공개 머리글 아이콘 버튼 규칙 (테마 버튼과 공유, 전환 버튼은 md 미만에서만 사용) */
export function publicIconButtonClass(isLight: boolean) {
  return `flex items-center justify-center p-1.5 md:p-2 rounded-full transition-colors ${
    isLight
      ? 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-white/10'
      : 'text-white hover:bg-white/10'
  }`;
}

/** 공개 머리글 글자 메뉴 규칙 (옆 nav 링크와 같은 크기·색·hover) */
export function publicNavLinkClass(isLight: boolean) {
  return `text-[13px] font-medium transition-colors ${
    isLight
      ? 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
      : 'text-slate-300 hover:text-white'
  }`;
}

/** 공개 화면 전환: 저장 후 대응 주소로 이동(새 문서라 스크롤은 맨 위, # 미포함) */
function switchPublicLocale(next: AppLocale) {
  setStoredLocale(next);
  navigateTo(publicPathFor(window.location.pathname, next) + window.location.search);
}

type LocaleSwitchProps =
  | { variant: 'app-header'; isPopupMode?: boolean }
  | { variant: 'public-bar'; isLight?: boolean }
  | { variant: 'public-panel'; onBeforeNavigate?: () => void };

export function LocaleSwitch(props: LocaleSwitchProps) {
  const t = useTranslations('common');
  const locale = useLocale();
  const { switchLocale } = useLocaleControl();
  const label = t('switchTo');
  const next: AppLocale = locale === 'en' ? 'ko' : 'en';

  if (props.variant === 'public-bar') {
    const isLight = props.isLight ?? false;
    const onClick = () => switchPublicLocale(next);
    return (
      <>
        <button
          type="button"
          title={label}
          aria-label={label}
          onClick={onClick}
          className={cn('hidden md:flex items-center gap-1', publicNavLinkClass(isLight))}
        >
          <span className="material-symbols-outlined !text-[16px]" aria-hidden="true">language</span>
          <span>{label}</span>
        </button>
        <button
          type="button"
          title={label}
          aria-label={label}
          onClick={onClick}
          className={cn('md:hidden', publicIconButtonClass(isLight))}
        >
          <span className="material-symbols-outlined !text-[18px]" aria-hidden="true">language</span>
        </button>
      </>
    );
  }

  if (props.variant === 'public-panel') {
    return (
      <div className="flex items-center justify-between px-3 py-2.5 bg-white/5 rounded-2xl">
        <span className="text-[13px] text-slate-400 font-medium">{t('language')}</span>
        <button
          type="button"
          aria-label={label}
          onClick={() => {
            props.onBeforeNavigate?.();
            switchPublicLocale(next);
          }}
          className="flex h-8 items-center gap-1 rounded-full bg-slate-800 px-3 text-slate-100 transition-colors hover:bg-slate-700"
        >
          <span className="material-symbols-outlined !text-[14px]" aria-hidden="true">language</span>
          <span className="text-[12px] font-semibold">{label}</span>
        </button>
      </div>
    );
  }

  const isPopupMode = props.isPopupMode ?? true;
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={() => {
        void switchLocale(next);
      }}
      className={cn(appHeaderButtonClass(isPopupMode), 'flex items-center gap-1')}
    >
      <span className="material-symbols-outlined !text-[14px]" aria-hidden="true">language</span>
      <span className="text-[10px] font-bold max-[359px]:hidden">{label}</span>
    </button>
  );
}
