'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { HelpTip, tidyTipText, type HelpTipAlign } from '@/components/ui/HelpTip';
import { FOCUS_RING, Notice, TEXT_FAINT, TEXT_MUTED, TEXT_SUB } from '@/components/ui/notice';
import { Skeleton } from '@/components/ui/Skeleton';
import type { PeriodDays } from '@/lib/types/admin';
import { BUTTON_28, BUTTON_32, ICON_BOX, SURFACE } from './tokens';
import { T } from './texts';

/** 구역 머리 (인계서 §3.3): 아이콘 상자 30(좁음 28) + h2 15/700/20 + ⓘ + 오른쪽 조작. */
export function SectionHeader({ icon: Icon, title, help, helpAlign, right, extra, id, className }: {
  icon: LucideIcon; title: string; help: ReactNode; helpAlign?: HelpTipAlign; right?: ReactNode; extra?: ReactNode;
  id?: string; className?: string;
}) {
  return (
    <div className={cn('mb-2.5 flex flex-wrap items-center gap-x-3 gap-y-2', className)}>
      <h2 id={id} className="flex items-center gap-2.5 text-[15px] font-bold leading-5 tracking-[-0.01em] text-text-main">
        <span aria-hidden="true" className={cn('grid h-7 w-7 place-items-center rounded-[9px] text-zinc-800 dark:text-slate-200 @min-[730px]/admin:h-[30px] @min-[730px]/admin:w-[30px]', ICON_BOX)}>
          <Icon size={18} strokeWidth={1.8} />
        </span>
        {title}
      </h2>
      {extra}
      <HelpTip content={help} align={helpAlign} />
      {right && <div className="ml-auto flex items-center">{right}</div>}
    </div>
  );
}

/** 그룹 라벨(기간 지표·활성화 지표) 11/700 muted + ⓘ. */
export function GroupLabel({ text, help }: { text: string; help?: ReactNode }) {
  return (
    <div className="mb-1.5 flex h-[18px] items-center gap-1.5">
      <h3 className={cn('text-[11px] font-bold leading-[18px]', TEXT_MUTED)}>{text}</h3>
      {help && <HelpTip content={help} />}
    </div>
  );
}

/**
 * 카드 (인계서 §3.4): 여백 16 16 14 74, 아이콘 상자 44(좁음 40) 절대 위치, 라벨 18 + 값 24.
 * value 가 null 이면 '—'(faint).
 */
export function StatCard({ icon, label, help, helpAlign, value, unit, children, className, testId, below }: {
  icon: string; label: string; help: ReactNode; helpAlign?: HelpTipAlign; value: ReactNode | null; unit?: string;
  children?: ReactNode; className?: string; testId?: string; below?: ReactNode;
}) {
  return (
    <div
      data-testid={testId}
      className={cn(
        SURFACE,
        'relative flex flex-col pb-3 pl-16 pr-3 pt-3 @min-[730px]/admin:pb-3.5 @min-[730px]/admin:pl-[74px] @min-[730px]/admin:pr-4 @min-[730px]/admin:pt-4',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'absolute left-3 top-3 grid h-10 w-10 place-items-center rounded-[11px] @min-[730px]/admin:left-4 @min-[730px]/admin:top-4 @min-[730px]/admin:h-11 @min-[730px]/admin:w-11 @min-[730px]/admin:rounded-lg',
          ICON_BOX,
          TEXT_FAINT,
        )}
      >
        <span className="material-symbols-outlined !text-[22px] [font-variation-settings:'FILL'_0,'wght'_500] @min-[730px]/admin:!text-[24px]">{icon}</span>
      </span>
      <div className="flex min-h-4 items-center gap-[9px] @min-[730px]/admin:h-[18px]">
        <span className={cn('break-keep text-[12px] font-semibold leading-4 @min-[730px]/admin:leading-[18px]', TEXT_SUB)}>{label}</span>
        <HelpTip content={help} align={helpAlign} className="@max-[730px]/admin:h-4 @max-[730px]/admin:w-4" />
      </div>
      {/* 값 줄은 높이 24 고정·세로 가운데(시안 v10/grid.css: .v{display:flex;align-items:center;min-height} + 단위 줄 높이 24).
          좁음에서도 줄 24 → 카드 68/84(인계서 §1.3), 대기 배지(20)는 가운데 정렬로 줄을 늘리지 않는다(D-2·D-3). */}
      <div className="mt-0.5 flex min-h-6 flex-wrap items-center gap-x-2 gap-y-0.5">
        {value === null ? (
          <span className={cn('text-[22px] font-bold leading-[22px] @min-[730px]/admin:text-[24px] @min-[730px]/admin:leading-6', TEXT_FAINT)} data-testid={testId && `${testId}-value`}>—</span>
        ) : (
          <span className="text-[22px] font-bold leading-[22px] tracking-[-0.02em] tabular-nums text-text-main @min-[730px]/admin:text-[24px] @min-[730px]/admin:leading-6" data-testid={testId && `${testId}-value`}>
            {value}
            {/* 단위는 줄 높이 1(leading-none)로 값 줄 상자(24/좁음 22)를 늘리지 않게 한다 — 기준선 정렬 때 줄 상자가 커져 카드가 +4 되던 문제(D-3) */}
            {unit && <span className={cn('ml-0.5 text-[12px] font-semibold leading-none tracking-normal', TEXT_MUTED)}>{unit}</span>}
          </span>
        )}
        {children}
      </div>
      {below}
    </div>
  );
}

export function StatCardSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn(SURFACE, 'flex flex-col gap-2 p-3 @min-[730px]/admin:px-4 @min-[730px]/admin:pb-3.5 @min-[730px]/admin:pt-4', className)} data-testid="stat-skeleton">
      <Skeleton className="h-3 w-1/2" />
      <Skeleton className="h-[26px] w-2/5" />
    </div>
  );
}

/** 기간 버튼 (인계서 §3.4 PeriodSegment). */
export function PeriodSegment({ value, onChange }: { value: PeriodDays; onChange: (d: PeriodDays) => void }) {
  const items: Array<{ d: PeriodDays; label: string }> = [
    { d: 7, label: '최근 7일' },
    { d: 30, label: '최근 30일' },
    { d: 90, label: '최근 90일' },
  ];
  return (
    <div role="group" aria-label="기간 선택" className="inline-flex gap-0.5 rounded-[9px] border border-gray-200 bg-zinc-100 p-0.5 dark:border-white/8 dark:bg-white/5">
      {items.map((it) => {
        const on = it.d === value;
        return (
          <button
            key={it.d}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(it.d)}
            className={cn(
              'h-7 rounded-[7px] px-3 text-[12px] font-semibold leading-4 transition-colors',
              on
                ? 'bg-white text-violet-700 shadow-xs dark:bg-violet-600 dark:text-white'
                : cn('hover:bg-violet-600/8 hover:text-text-main', TEXT_SUB),
              FOCUS_RING,
            )}
          >
            {it.label}
          </button>
        );
      })}
    </div>
  );
}

/** 영역 오류 (인계서 §5): error_outline + 고정 문구 + [다시 시도](28px). */
export function AreaError({ text, onRetry, retrying, testId }: { text: string; onRetry: () => void; retrying: boolean; testId?: string }) {
  return (
    <Notice
      tone="error"
      testId={testId}
      action={<button type="button" className={BUTTON_28} onClick={onRetry} disabled={retrying}>{T.retry}</button>}
    >
      {text}
    </Notice>
  );
}

/** 권한 없음 단독 화면 (인계서 §5, 설계 8.2절 3번). */
export function ForbiddenState() {
  return (
    <div className="grid min-h-[calc(100%-40px)] place-items-center px-4 pb-[104px] pt-6" data-testid="admin-forbidden">
      <Notice
        tone="forbidden"
        className="w-full max-w-[460px] px-4 py-3.5"
        title={T.forbiddenTitle}
        action={<Link href="/my-links" className={BUTTON_32}>{T.backToLinks}</Link>}
      >
        <span className={cn('mt-1 block text-[11.5px] leading-4', TEXT_MUTED)}>{T.forbiddenSub}</span>
      </Notice>
    </div>
  );
}

export { tidyTipText };
