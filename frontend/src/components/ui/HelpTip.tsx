'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Tooltip } from 'radix-ui';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { FOCUS_RING, TEXT_FAINT } from '@/components/ui/notice';

/**
 * 도움말 상자 공통 부품 (기술 설계 7.2절, 인계서 §6.2·§3.7.1).
 * Radix Tooltip 으로 마우스 올림·키보드 초점·Esc 를 처리하고, 누르기(터치·클릭)는 열림 상태를 직접 토글한다.
 * 트리거 변형: 'info'(ⓘ 버튼, 기본) · 'custom'(children 을 그대로 트리거로, 예: 이메일 글자·시계 버튼).
 * 한 번에 하나만 열린다(누르기로 연 상자 포함).
 */
export type HelpTipAlign = 'start' | 'end';

let closeCurrent: (() => void) | null = null;

export const HELP_TIP_BOX =
  'z-popover w-max rounded-md border border-gray-200 bg-white px-[11px] py-[7px] text-[12px] font-medium leading-[18px] shadow-[0_8px_30px_rgb(0,0,0,0.08)] select-text dark:border-white/8 dark:bg-card-dark dark:shadow-[0_8px_30px_rgb(0,0,0,0.4)]';

export interface HelpTipProps {
  content: ReactNode;
  /** 버튼 기준 왼쪽 −8 시작(start) 또는 오른쪽 −8 맞춤(end). */
  align?: HelpTipAlign;
  /** ⓘ 버튼 접근 이름. */
  label?: string;
  /** 'custom' 이면 children 을 트리거로 쓴다(asChild). */
  children?: ReactNode;
  /** 마우스 올림 뒤 열림 지연(ms). ⓘ 0, 이메일 300. */
  delayMs?: number;
  /** 상자 추가 클래스(최대 폭·글자색 등). 기본 최대 폭 min(360px, 100vw−24px), 글자색 sub. */
  contentClassName?: string;
  /** ⓘ 아이콘 크기(px). 좁은 카드 16. */
  iconBox?: 16 | 18;
  /** 트리거 추가 클래스(ⓘ 변형). */
  className?: string;
  testId?: string;
  /** 외부에서 닫게 할 때 바꾸는 값(스크롤·목록 갱신). 값이 바뀌면 닫힌다. */
  closeSignal?: unknown;
}

export function HelpTip({
  content,
  align = 'start',
  label,
  children,
  delayMs = 0,
  contentClassName,
  iconBox = 18,
  className,
  testId,
  closeSignal,
}: HelpTipProps) {
  const t = useTranslations('ui');
  const [open, setOpen] = useState(false);
  const pinned = useRef(false);

  const close = useCallback(() => {
    pinned.current = false;
    setOpen(false);
  }, []);

  const show = useCallback(() => {
    if (closeCurrent && closeCurrent !== close) closeCurrent();
    closeCurrent = close;
    setOpen(true);
  }, [close]);

  // 외부 닫기 신호(목록 갱신 등)가 바뀌면 닫는다 — 렌더 중 이전 값 비교 패턴
  const [seenSignal, setSeenSignal] = useState(closeSignal);
  if (seenSignal !== closeSignal) {
    setSeenSignal(closeSignal);
    if (open) setOpen(false);
  }
  // 외부 신호로 닫힌 뒤에는 누르기 고정도 풀어, 이후 마우스 올림·초점으로 연 상자가 보통처럼 닫히게 한다
  useEffect(() => {
    pinned.current = false;
  }, [closeSignal]);

  useEffect(() => () => {
    if (closeCurrent === close) closeCurrent = null;
  }, [close]);

  // 바깥 누르기·스크롤로 닫기(누르기로 고정된 상자 포함)
  useEffect(() => {
    if (!open) return;
    const onScroll = () => close();
    window.addEventListener('scroll', onScroll, true);
    return () => window.removeEventListener('scroll', onScroll, true);
  }, [open, close]);

  const onOpenChange = (next: boolean) => {
    if (next) show();
    else if (!pinned.current) close();
  };

  const onPointerDown = (e: React.PointerEvent) => {
    // 글자 트리거(이메일 등)를 마우스로 누를 때는 기본 동작을 막지 않는다 — 막으면 칸 글자를 끌어 선택·복사할 수 없다(D-5, 명세 2.2).
    // 그 밖(ⓘ 버튼·터치)은 Radix 기본(누르면 닫힘)을 막고 토글로 처리한다.
    if (children && e.pointerType === 'mouse') return;
    e.preventDefault();
  };
  const onClick = (e: React.MouseEvent<HTMLElement>) => {
    // 이 트리거(칸) 안에서 글자를 끌어 선택한 직후의 click 은 토글로 보지 않는다(선택한 글자 위로 상자가 뜨지 않게).
    // 다른 곳에 남은 선택은 보지 않는다 — 375 표시 안내·시계 탭이 막히지 않게(D2-1).
    if (children && selectionInside(e.currentTarget)) return;
    if (open && pinned.current) {
      close();
    } else {
      pinned.current = true;
      show();
    }
  };

  const trigger = children ?? (
    <button
      type="button"
      aria-label={label ?? t('helpTipLabel')}
      data-testid={testId}
      className={cn(
        'inline-grid shrink-0 place-items-center rounded-full p-px transition-colors hover:text-violet-700 dark:hover:text-violet-300',
        iconBox === 18 ? 'h-[18px] w-[18px]' : 'h-4 w-4',
        TEXT_FAINT,
        FOCUS_RING,
        className,
      )}
    >
      <span aria-hidden="true" className={cn('material-symbols-outlined', iconBox === 18 ? '!text-[16px]' : '!text-[14px]')}>info</span>
    </button>
  );

  return (
    <Tooltip.Provider delayDuration={delayMs} skipDelayDuration={0}>
      <Tooltip.Root open={open} onOpenChange={onOpenChange}>
        <Tooltip.Trigger asChild onPointerDown={onPointerDown} onClick={onClick}>
          {trigger}
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            side="bottom"
            align={align}
            sideOffset={6}
            alignOffset={-8}
            collisionPadding={12}
            onPointerDownOutside={() => close()}
            onEscapeKeyDown={() => close()}
            className={cn(
              HELP_TIP_BOX,
              'max-w-[min(360px,calc(100vw-24px))] break-keep text-balance text-text-sub dark:text-[#a5b1c2]',
              contentClassName,
            )}
          >
            {content}
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}

/** 비어 있지 않은 글자 선택이 el 안에만 있으면 true(선택 범위의 공통 조상이 el 안). */
function selectionInside(el: Element): boolean {
  const sel = typeof window !== 'undefined' ? window.getSelection() : null;
  if (!sel || sel.rangeCount === 0 || sel.toString() === '') return false;
  for (let i = 0; i < sel.rangeCount; i += 1) {
    if (!el.contains(sel.getRangeAt(i).commonAncestorContainer)) return false;
  }
  return true;
}

/** 날짜 하이픈을 줄바꿈 안 되는 하이픈(U+2011)으로, 구분자 앞 공백을 붙는 공백으로 (인계서 §6.2 글자 다듬기). */
export function tidyTipText(text: string): string {
  return text
    .replace(/(\d{4})-(\d{2})-(\d{2})/g, '$1\u2011$2\u2011$3')
    .replace(/(\d{2}\u2011\d{2}) (\d{2}:\d{2})/g, '$1\u00a0$2')
    .replace(/ (·|~)/g, '\u00a0$1');
}
