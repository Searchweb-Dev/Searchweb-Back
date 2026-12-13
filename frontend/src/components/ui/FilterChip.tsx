'use client';

import { cn } from '@/lib/utils';

/**
 * 필터 알약 공통 부품 (기술 설계 7.2절, 인계서 §3.6). My Links 필터 알약과 같은 클래스 구성 + aria-pressed.
 * 글자 leading-3 → 알약 22(시안 23, 인계서 §4 의도 차이).
 */
export type FilterChipTone = 'rose' | 'blue' | 'emerald';

const ON: Record<FilterChipTone, string> = {
  rose: 'bg-rose-50 dark:bg-rose-900/20 border-rose-200 dark:border-rose-600 text-rose-700 dark:text-rose-300',
  blue: 'bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-600 text-blue-700 dark:text-blue-300',
  emerald: 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200 dark:border-emerald-600 text-emerald-700 dark:text-emerald-300',
};
const ICON: Record<FilterChipTone, { off: string; on: string }> = {
  rose: { off: 'text-rose-400', on: 'text-rose-400' },
  blue: { off: 'text-blue-500', on: 'text-blue-500' },
  emerald: { off: 'text-green-500', on: 'text-emerald-500' },
};
const OFF = 'bg-white dark:bg-card-dark border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800';
export const MY_LINKS_FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-purple-500';

export function FilterChip({ tone, icon, label, pressed, onClick, testId }: {
  tone: FilterChipTone; icon: string; label: string; pressed: boolean; onClick: () => void; testId?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      data-testid={testId}
      className={cn(
        'flex items-center justify-center gap-1 px-2.5 py-1 rounded-full text-[9px] leading-3 font-medium transition-colors shadow-sm border',
        pressed ? ON[tone] : OFF,
        MY_LINKS_FOCUS,
      )}
    >
      <span aria-hidden="true" className={cn('material-symbols-outlined !text-[12px]', pressed ? ICON[tone].on : ICON[tone].off)}>{icon}</span>
      {label}
    </button>
  );
}

/** [필터] 버튼: 켜진 필터를 모두 끈다(없으면 변화 없음, title 만 "필터"). */
export function FilterResetButton({ anyOn, onClick }: { anyOn: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      title={anyOn ? '필터 모두 끄기' : '필터'}
      onClick={onClick}
      className={cn(
        'flex items-center justify-center gap-1 px-2 py-0.5 bg-white dark:bg-card-dark border border-gray-200 dark:border-gray-700 rounded-full text-[9px] leading-3 font-medium text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors shadow-sm',
        MY_LINKS_FOCUS,
      )}
    >
      <span aria-hidden="true" className="material-symbols-outlined !text-[12px]">tune</span> 필터
    </button>
  );
}
