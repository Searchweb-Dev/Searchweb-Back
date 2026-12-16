'use client';

/**
 * 언어 전환 버튼 (명세 2.2절, 설계 3.5절)
 * - 대상 언어 자기 표기(English/한국어) + Material Symbols language 아이콘, 현재 언어 표시는 없음
 * - app-header: 로그인 후 머리글 테마 버튼 왼쪽. 주소 그대로 새 문구 준비 후 한 번에 교체
 */
import { useLocale, useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { useLocaleControl } from '@/i18n/I18nProvider';

/** 로그인 후 머리글 버튼 색 규칙 (테마 버튼과 공유) */
export function appHeaderButtonClass(isPopupMode: boolean) {
  return cn(
    'p-1.5 tablet-lg:p-1 rounded-md transition-colors',
    isPopupMode
      ? 'text-gray-400 hover:text-white hover:bg-white/10'
      : 'text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200 hover:bg-black/5 dark:hover:bg-white/10',
  );
}

interface LocaleSwitchProps {
  variant: 'app-header';
  isPopupMode?: boolean;
}

export function LocaleSwitch({ isPopupMode = true }: LocaleSwitchProps) {
  const t = useTranslations('common');
  const locale = useLocale();
  const { switchLocale } = useLocaleControl();
  const label = t('switchTo');
  const next = locale === 'en' ? 'ko' : 'en';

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
