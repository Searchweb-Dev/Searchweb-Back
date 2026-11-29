'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** 키보드 초점선: 3px focus색 바깥선, 간격 2, 초점 요소 위로 (인계서 §6.1). */
export const FOCUS_RING =
  'focus-visible:relative focus-visible:z-[2] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-violet-700 dark:focus-visible:outline-violet-300';

/** 색 토큰 (인계서 §2.2·§2.3). 흰/카드 바탕에서 4.5:1 이상. */
export const TEXT_MUTED = 'text-[#63636b] dark:text-text-sub';
export const TEXT_SUB = 'text-text-sub dark:text-[#a5b1c2]';
export const TEXT_FAINT = 'text-[#6b6b74] dark:text-[#8b9ab0]';

export const SMALL_BUTTON = cn(
  'inline-flex h-9 shrink-0 items-center justify-center rounded-md border border-gray-200 bg-white px-3 text-[12px] font-semibold leading-4 text-text-main',
  'hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/8 dark:bg-card-dark dark:hover:bg-white/5',
  FOCUS_RING,
);

type Tone = 'info' | 'error' | 'forbidden';

const TONE: Record<Tone, { box: string; icon: string }> = {
  info: { box: 'border-gray-200 bg-slate-50 dark:border-white/8 dark:bg-slate-900', icon: 'info' },
  error: { box: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/35 dark:bg-rose-500/12 dark:text-rose-300', icon: 'error_outline' },
  forbidden: { box: 'border-gray-200 bg-slate-50 dark:border-white/8 dark:bg-slate-900', icon: 'lock' },
};

/**
 * 안내 공통 부품 (인계서 §3.7): 여백 8 10, 모서리 10, 1px 테두리, 12px, 간격 8, 아이콘 18, 버튼 오른쪽.
 * 오류는 role="alert". 정보·권한 안내는 역할 없음(단일 live 영역이 낭독).
 */
export function Notice({ tone, icon, children, action, testId }: {
  tone: Tone; icon?: string; children: ReactNode; action?: ReactNode; testId?: string;
}) {
  const t = TONE[tone];
  return (
    <div
      role={tone === 'error' ? 'alert' : undefined}
      data-testid={testId}
      className={cn('flex flex-wrap items-center gap-2 rounded-md border px-2.5 py-2 text-[12px] leading-4', t.box, tone !== 'error' && TEXT_SUB)}
    >
      <span aria-hidden="true" className="material-symbols-outlined text-[18px]!">{icon ?? t.icon}</span>
      <span className="min-w-0 flex-1">{children}</span>
      {action}
    </div>
  );
}
