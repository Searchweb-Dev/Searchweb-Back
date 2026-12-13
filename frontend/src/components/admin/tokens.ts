/**
 * 관리자 화면 전용 값 모음 (인계서 v1.2 §2·§9 "신규 값은 한 파일에").
 */
import { cn } from '@/lib/utils';
import { FOCUS_RING, TEXT_SUB } from '@/components/ui/notice';

export const PAGE_BG = 'bg-[#fafafa] dark:bg-white/[0.04]';
export const SURFACE = 'rounded-lg border border-gray-200 bg-white dark:border-white/8 dark:bg-card-dark';
export const TABLE_HEAD_BG = 'bg-[#f1f2f5] dark:bg-white/[0.06]';
export const ROW_HOVER = 'group-hover/row:bg-[#f8f7fc] dark:group-hover/row:bg-violet-600/12';
export const TABLE_SHADOW = 'shadow-[0_1px_2px_rgba(16,24,40,.06),0_1px_3px_rgba(16,24,40,.04)]';
export const CARD_SHADOW = 'shadow-[0_1px_2px_rgba(16,24,40,.06)]';
export const ICON_BOX = 'bg-zinc-100 ring-1 ring-inset ring-zinc-200 dark:bg-white/[0.07] dark:ring-white/12';

export const STATUS_PILL = {
  ACTIVE: 'text-emerald-700 bg-[#f5fdf9] ring-[#d3f5e6] dark:text-emerald-300 dark:bg-emerald-500/[0.07] dark:ring-emerald-500/20',
  BLOCKED: 'text-rose-700 bg-[#fff7f8] ring-[#fde0e4] dark:text-rose-300 dark:bg-rose-500/[0.08] dark:ring-rose-500/25',
} as const;

/** 차트 색 (라이트 / 다크). SVG 에 class 로 적용. */
export const CHART = {
  main: 'fill-violet-600 dark:fill-violet-500',
  stroke: 'stroke-violet-600 dark:stroke-violet-500',
  grid: 'stroke-[#eef0f3] dark:stroke-white/6',
  none: 'fill-[#f1f2f5] dark:fill-white/[0.035]',
  hatch: 'fill-[#d9dce3] dark:fill-white/12',
  hatchStroke: 'stroke-[#d9dce3] dark:stroke-white/12',
  band: 'fill-violet-600/8',
};

/** 관리자 버튼 32px(새로고침·내 링크로 돌아가기) / 28px(다시 시도). 모서리 6. */
export const BUTTON_32 = cn(
  'inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-[6px] border border-gray-200 bg-white px-3 text-[12px] font-semibold leading-[18px] text-text-main transition-colors',
  'hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/8 dark:bg-card-dark dark:hover:bg-white/5',
  FOCUS_RING,
);
export const BUTTON_28 = cn(
  'inline-flex h-7 shrink-0 items-center justify-center gap-1 rounded-[6px] border border-gray-200 bg-white px-2.5 text-[11.5px] font-semibold leading-[18px] text-text-main transition-colors',
  'hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/8 dark:bg-card-dark dark:hover:bg-white/5',
  FOCUS_RING,
);
export const LINK_BUTTON = cn(
  'rounded-[4px] px-1 py-0.5 text-[12px] font-semibold leading-4 text-violet-700 underline underline-offset-2 transition-colors hover:bg-violet-50 dark:text-violet-300 dark:hover:bg-violet-600/[0.18]',
  FOCUS_RING,
);
export const GROUP_LABEL = 'text-[11px] font-bold leading-[18px] text-[#63636b] dark:text-text-sub';
export const SUB = TEXT_SUB;
