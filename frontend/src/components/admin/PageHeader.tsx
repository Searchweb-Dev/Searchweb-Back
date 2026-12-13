'use client';

import { Users } from 'lucide-react';
import { cn } from '@/lib/utils';
import { HelpTip } from '@/components/ui/HelpTip';
import { Spinner } from '@/components/ui/spinner';
import { FOCUS_RING, TEXT_FAINT, TEXT_MUTED } from '@/components/ui/notice';
import { BUTTON_32 } from './tokens';
import { T } from './texts';
import { formatDateTime } from './format';

/** 시계 상태 (설계 8.8절): 성공 영역 중 가장 최근 asOf / 조회 중(+이전 조회) / 조회하지 못했습니다. */
export type ClockState =
  | { kind: 'asOf'; asOf: string }
  | { kind: 'loading'; previous: string | null }
  | { kind: 'failed' };

export function clockText(s: ClockState): string {
  if (s.kind === 'asOf') return `${formatDateTime(s.asOf)} KST 기준`;
  if (s.kind === 'failed') return T.clockFailed;
  return s.previous ? `${T.clockLoading}\n이전 조회 ${formatDateTime(s.previous)} KST` : T.clockLoading;
}

function RefreshClock({ state }: { state: ClockState }) {
  return (
    <HelpTip
      align="end"
      content={<span className="whitespace-pre-line" data-testid="clock-text">{clockText(state)}</span>}
      contentClassName="max-w-[320px] whitespace-nowrap text-text-main dark:text-text-main break-normal"
    >
      <button
        type="button"
        aria-label={T.clockLabel}
        data-testid="clock"
        data-state={state.kind}
        className={cn(
          'group grid h-8 w-8 place-items-center rounded-[6px] border border-gray-200 bg-white transition-colors hover:bg-zinc-100 dark:border-white/8 dark:bg-card-dark dark:hover:bg-white/5',
          FOCUS_RING,
        )}
      >
        {state.kind === 'loading' ? (
          <Spinner className="h-3.5 w-3.5 text-primary" />
        ) : (
          <span aria-hidden="true" className={cn('material-symbols-outlined !text-[20px] group-hover:text-violet-700 dark:group-hover:text-violet-300', state.kind === 'failed' ? TEXT_FAINT : TEXT_MUTED)}>schedule</span>
        )}
      </button>
    </HelpTip>
  );
}

export function PageHeader({ clock, onRefresh, refreshDisabled }: { clock: ClockState; onRefresh: () => void; refreshDisabled: boolean }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
      <h1 className="flex items-center gap-3 text-[18px] font-bold leading-7 tracking-[-0.02em] text-text-main @min-[730px]/admin:text-[20px]">
        <span aria-hidden="true" className="grid h-[34px] w-[34px] place-items-center rounded-[11px] bg-violet-50 text-violet-700 dark:bg-violet-600/[0.18] dark:text-violet-300 @min-[730px]/admin:h-[38px] @min-[730px]/admin:w-[38px]">
          <Users className="h-5 w-5 @min-[730px]/admin:h-[22px] @min-[730px]/admin:w-[22px]" strokeWidth={1.85} />
        </span>
        {T.pageTitle}
      </h1>
      <div className="flex items-center gap-2">
        <RefreshClock state={clock} />
        <button type="button" className={BUTTON_32} onClick={onRefresh} disabled={refreshDisabled} data-testid="refresh">
          <span aria-hidden="true" className="material-symbols-outlined !text-[18px]">refresh</span>
          {T.refresh}
        </button>
      </div>
    </div>
  );
}
