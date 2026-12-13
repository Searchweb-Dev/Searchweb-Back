'use client';

import { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';
import { FOCUS_RING, TEXT_MUTED, TEXT_SUB } from '@/components/ui/notice';

/**
 * 페이지 바닥 공통 부품 (기술 설계 7.2·8.5절, 인계서 §3.7.5): 총 N명 | ‹ 이전 p / N 다음 › | 빈 칸.
 * - 첫·끝 쪽에서 해당 버튼 disabled.
 * - busy(목록 로딩 중)에는 disabled 대신 aria-disabled + 클릭 무시(누른 버튼 초점 유지).
 * - 쪽 이동 뒤 초점은 누른 버튼에 남고, 그 버튼이 비활성이 되면 반대 버튼으로 옮긴다.
 * - totalLabel 이 null 이면(로딩 중) 총 N명을 숨긴다.
 */
export const PAGER_BUTTON = cn(
  'inline-flex h-7 items-center gap-1 rounded-[6px] border border-gray-200 bg-white px-2.5 text-[11.5px] font-semibold leading-[18px] text-text-main transition-colors',
  'hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-45 aria-disabled:cursor-not-allowed dark:border-white/8 dark:bg-card-dark dark:hover:bg-white/5',
  FOCUS_RING,
);

export function Pager({ page, totalPages, totalLabel, busy = false, onPage }: {
  page: number;
  totalPages: number;
  totalLabel: string | null;
  busy?: boolean;
  onPage: (next: number, source: 'prev' | 'next') => void;
}) {
  const prevRef = useRef<HTMLButtonElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const pressed = useRef<{ source: 'prev' | 'next'; target: number } | null>(null);
  const atFirst = page <= 1;
  const atLast = page >= totalPages;

  useEffect(() => {
    const p = pressed.current;
    if (!p || busy) return;
    pressed.current = null;
    // 그 사이 다른 조작(정렬·검색 등)으로 다른 쪽이 되었거나 초점이 다른 곳으로 갔으면 건드리지 않는다
    if (page !== p.target) return;
    const active = typeof document !== 'undefined' ? document.activeElement : null;
    if (active && active !== document.body && active !== prevRef.current && active !== nextRef.current) return;
    if (p.source === 'next') (atLast ? prevRef : nextRef).current?.focus();
    else (atFirst ? nextRef : prevRef).current?.focus();
  }, [page, busy, atFirst, atLast]);

  const go = (source: 'prev' | 'next') => {
    if (busy) return;
    const next = source === 'prev' ? page - 1 : page + 1;
    if (next < 1 || next > totalPages) return;
    pressed.current = { source, target: next };
    onPage(next, source);
  };

  return (
    <nav aria-label="페이지" className="mt-2.5 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
      <div className={cn('text-[12px] leading-4 tabular-nums', TEXT_MUTED)}>{totalLabel}</div>
      <div className="flex items-center gap-2.5">
        <button
          ref={prevRef}
          type="button"
          className={PAGER_BUTTON}
          disabled={atFirst}
          aria-disabled={busy || undefined}
          onClick={() => go('prev')}
          data-testid="pager-prev"
        >
          <span aria-hidden="true" className="material-symbols-outlined !text-[18px]">chevron_left</span>
          이전
        </button>
        <span className={cn('min-w-11 text-center text-[12px] font-semibold leading-4 tabular-nums', TEXT_SUB)} data-testid="pager-page">
          {page} / {totalPages}
        </span>
        <button
          ref={nextRef}
          type="button"
          className={PAGER_BUTTON}
          disabled={atLast}
          aria-disabled={busy || undefined}
          onClick={() => go('next')}
          data-testid="pager-next"
        >
          다음
          <span aria-hidden="true" className="material-symbols-outlined !text-[18px]">chevron_right</span>
        </button>
      </div>
      <div />
    </nav>
  );
}
