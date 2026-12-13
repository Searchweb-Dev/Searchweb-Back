'use client';

import { forwardRef, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { MY_LINKS_FOCUS } from '@/components/ui/FilterChip';

/**
 * 알약 검색창 공통 부품 (기술 설계 7.2절, 인계서 §3.6) — My Links 검색 알약과 같은 클래스.
 * 범위 버튼 자리(scopeSlot)·지우기 버튼(값이 있을 때만)을 둔다. 입력 값·적용 규칙은 useInstantSearch 가 맡는다.
 * 검색 입력 자체는 바깥 초점선이 없고(왼쪽 아이콘 색만 진해짐), 지우기 버튼은 2px purple-500 초점선.
 */
export interface SearchPillProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'className'> {
  scopeSlot?: ReactNode;
  showClear: boolean;
  onClear: () => void;
  className?: string;
  clearLabel?: string;
}

export const SearchPill = forwardRef<HTMLInputElement, SearchPillProps>(function SearchPill(
  { scopeSlot, showClear, onClear, className, clearLabel = '검색어 지우기', ...inputProps },
  ref,
) {
  return (
    <div className={cn('relative w-full max-w-md', className)}>
      <div className="group bg-white dark:bg-gray-900 rounded-full flex items-center p-1 shadow-sm border border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600 transition-all duration-300">
        <div className="pl-3 pr-2 text-gray-400 dark:text-gray-500 group-focus-within:text-gray-600 dark:group-focus-within:text-gray-300 transition-colors flex items-center">
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">search</span>
        </div>
        <input
          ref={ref}
          type="text"
          className="w-full bg-transparent border-none focus:outline-none focus:ring-0 text-xs leading-4 py-1.5 px-1 text-gray-800 dark:text-gray-100 placeholder-gray-400 font-normal select-text"
          {...inputProps}
        />
        {scopeSlot}
        {showClear && (
          <button
            type="button"
            aria-label={clearLabel}
            onClick={onClear}
            className={cn(
              'group/close flex items-center justify-center h-[18px] w-[18px] aspect-square bg-gray-200/70 dark:bg-gray-800 text-gray-500 dark:text-gray-400 hover:bg-gray-300 dark:hover:bg-gray-700 rounded-full transition-all duration-200 mr-1.5 shrink-0',
              MY_LINKS_FOCUS,
            )}
          >
            <svg aria-hidden="true" className="w-2.5 h-2.5 transition-transform duration-200 group-hover/close:rotate-90" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
});
