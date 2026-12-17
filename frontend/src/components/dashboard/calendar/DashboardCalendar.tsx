'use client';

import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/lib/store/authStore';
import {
  handleCalendarUnauthorized,
  isStatus,
  useCalendarFolders,
  useCalendarLinks,
  useCalendarRange,
  useCalendarSummary,
} from '@/lib/api/calendarApi';
import { useRecordBookmarkView } from '@/lib/api/bookmarkApi';
import { useCalendarSession } from '@/lib/calendar/session';
import type { CalendarDay, CalendarRange } from '@/lib/types/calendar';
import { type DateKey, makeDateKey, nextKstMidnightMs, parseDateKey } from '@/lib/calendar/kstDate';
import { adjacentPeriod, isSelectableMonth, requestWindow } from '@/lib/calendar/period';
import { calendarReducer, type CalendarState, initialState } from '@/lib/calendar/state';
import { computeWeekSummary } from '@/lib/calendar/weekSummary';
import { computeSearchSummary, displayQuery } from '@/lib/calendar/searchSummary';
import { formatDateKey, formatWeekTitle } from '@/i18n/format';
import { HelpTip } from '@/components/ui/HelpTip';
import { useTranslations } from 'next-intl';
import { type CalendarI18n, koCalendarI18n, useCalendarI18n } from './calendarI18n';
import { CalendarGrid, iconSlots, type SummaryStatus, WeekSummaryView } from './CalendarGrid';
import { type AreaStatus, DayListBody, DayListHeader, FolderChips } from './DayList';
import { FOCUS_RING, Notice, SMALL_BUTTON, TEXT_FAINT, TEXT_MUTED, TEXT_SUB } from './ui';

function areaStatus(q: { isPending: boolean; isError: boolean; error: unknown; isFetching?: boolean; data?: unknown }): AreaStatus {
  if (q.isError) return isStatus(q.error, 403) ? 'forbidden' : 'error';
  if (q.isPending) return 'loading';
  return 'ok';
}

/** 로그아웃·계정 교체·재로그인 감지 → 세대 증가·진행 중 요청 취소·이전 접두사 제거 (설계 4.4절 R-04). */
function useSessionWatcher() {
  const queryClient = useQueryClient();
  const memberId = useAuthStore((s) => s.member?.memberId ?? null);
  const accessToken = useAuthStore((s) => s.accessToken);
  const prev = useRef<{ memberId: number | null; hasToken: boolean } | null>(null);
  useEffect(() => {
    const now = { memberId, hasToken: accessToken !== null };
    const before = prev.current;
    prev.current = now;
    if (!before) return;
    const loggedOut = (before.memberId !== null && now.memberId === null) || (before.hasToken && !now.hasToken);
    const switched = now.memberId !== null && before.memberId !== now.memberId;
    if (loggedOut || switched) {
      const session = useCalendarSession.getState();
      session.bump();
      void queryClient.cancelQueries({ queryKey: ['dashboard', 'calendar'] });
      queryClient.removeQueries({ queryKey: ['dashboard', 'calendar'] });
      if (switched) session.unblock();
    }
  }, [memberId, accessToken, queryClient]);
}

function useUnauthorizedGuard(errors: unknown[]) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const has401 = errors.some((e) => isStatus(e, 401));
  useEffect(() => {
    if (has401) void handleCalendarUnauthorized(queryClient, (p) => router.push(p));
  }, [has401, queryClient, router]);
  return has401;
}

function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(1200);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => setWidth(entries[0].contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** 단일 role=status 알림 조정자 (설계 6.2절). 같은 문구는 다시 읽지 않는다. */
function LiveRegion({ message }: { message: string }) {
  return <div role="status" aria-live="polite" className="sr-only" data-testid="live">{message}</div>;
}
// 화면 권한 안내와 같은 문구(새 문구 아님)는 calendar.forbidden 메시지를 함께 쓴다
// 조작 줄 공통 모양(정상 화면과 range 상태가 같은 외형을 쓰도록 공유, Q03)
const ICON_BTN = cn('inline-flex h-9 w-9 items-center justify-center rounded-md border border-gray-200 bg-white text-text-main hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-white dark:border-white/8 dark:bg-card-dark dark:hover:bg-white/5', FOCUS_RING);
const TODAY_BTN = cn('inline-flex h-9 items-center gap-1 rounded-md border border-gray-200 bg-white px-2.5 text-[12px] font-semibold leading-4 text-text-main hover:bg-zinc-100 dark:border-white/8 dark:bg-card-dark dark:hover:bg-white/5', FOCUS_RING);
const VIEW_GROUP = 'flex rounded-lg border border-gray-200 bg-gray-100 p-0.5 dark:border-white/8 dark:bg-[#273449]';

export function DashboardCalendar() {
  useSessionWatcher();
  const tDash = useTranslations('dashboard');
  const member = useAuthStore((s) => s.member);
  const blocked = useCalendarSession((s) => s.blocked);
  const rangeQuery = useCalendarRange(member != null);
  const has401 = useUnauthorizedGuard([rangeQuery.error]);

  // KST 자정·60초 주기·포커스/가시성 복귀 때 range 재조회 (설계 4.5절)
  const { refetch } = rangeQuery;
  const today = rangeQuery.data?.today;
  useEffect(() => {
    if (!today) return;
    const wait = Math.max(1000, nextKstMidnightMs(today) - Date.now() + 500);
    const t = setTimeout(() => void refetch(), wait);
    const iv = setInterval(() => void refetch(), 60_000);
    const onVis = () => { if (document.visibilityState === 'visible') void refetch(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearTimeout(t); clearInterval(iv); document.removeEventListener('visibilitychange', onVis); };
  }, [today, refetch]);

  if (blocked || has401) {
    return <div data-testid="auth-blocked" className="p-6 text-[13px] text-slate-500">{tDash('redirecting')}</div>;
  }

  const rangeOk = rangeQuery.data && !rangeQuery.isError;
  // 폭 판정은 콘텐츠 안쪽 폭(콘텐츠 − 좌우 32) 기준(인계서 §1.2). 컨테이너 "dash" = 콘텐츠 영역 전체 폭이므로
  // 안쪽 900/1400/520 ⇔ 컨테이너 932/1432/552.
  return (
    <section className="mx-auto flex w-full max-w-[1472px] flex-col gap-3 px-4 pb-[104px] pt-4 min-[1400px]:pb-6 @min-[932px]/dash:h-full">
      <h1 className="sr-only">Dashboard</h1>
      <div role="tablist" aria-label={tDash('tabsLabel')} className="flex border-b border-gray-200 dark:border-white/8">
        <button type="button" role="tab" aria-selected="true"
          className={cn('-mb-px inline-flex items-center gap-1.5 border-b-2 border-violet-600 px-2.5 pb-2 pt-1.5 text-[13px] font-semibold leading-4 text-text-main', FOCUS_RING)}>
          <span aria-hidden="true" className="material-symbols-outlined text-[16px]!">calendar_month</span>
          {tDash('tab')}
        </button>
      </div>
      {rangeOk ? (
        <CalendarScreen range={rangeQuery.data!} />
      ) : (
        <RangeState
          status={rangeQuery.isError ? (isStatus(rangeQuery.error, 403) ? 'forbidden' : 'error') : 'loading'}
          onRetry={() => void refetch()}
          retrying={rangeQuery.isFetching}
        />
      )}
    </section>
  );
}

/**
 * 작업99 A안 검색 요약 줄 (인계서 v1.3-search §0.1①·§1, 달력 카드 맨 위·요일 머리 위). 집계 성공·기간 결과 ≥ 1 일 때만 그린다.
 * 월간: "‘검색어’ 이 달 N건 · M일" + 안내. 주간: 주간 요약 4종과 숫자가 겹치지 않도록 숫자 없는 문구.
 * 좁음(안쪽 폭 < 520)은 안내를 항상 다음 줄·들여쓰기 26, 그 밖은 오른쪽 끝(모자라면 자연 줄바꿈).
 */
function SearchSummaryLine({ query, view, total, dayCount, narrow }: { query: string; view: 'month' | 'week'; total: number; dayCount: number; narrow: boolean }) {
  const { t } = useCalendarI18n();
  const q = displayQuery(query);
  const strong = (chunks: React.ReactNode) => <strong className="font-extrabold tabular-nums text-violet-700 dark:text-violet-300">{chunks}</strong>;
  return (
    <div data-testid="search-summary" data-narrow={narrow || undefined}
      className="flex flex-wrap items-center gap-x-2 gap-y-0 rounded-md bg-violet-50 px-3 py-2 text-[13px] leading-[18px] text-text-main dark:bg-violet-600/[0.18]">
      <span aria-hidden="true" className="material-symbols-outlined text-[18px]! leading-[18px]! text-violet-700 dark:text-violet-300">manage_search</span>
      {view === 'week' ? (
        <span className="min-w-0 break-words">{t('searchWeek', { query: q })}</span>
      ) : (
        <>
          <span className="min-w-0 break-words">
            {t.rich('searchMonth', { query: q, total, days: dayCount, num: strong })}
          </span>
          <span data-testid="search-summary-hint" className={cn('text-[12px] leading-4', narrow ? 'basis-full pl-[26px]' : 'ml-auto', TEXT_SUB)}>
            {t('searchHint')}
          </span>
        </>
      )}
    </div>
  );
}

function RangeState({ status, onRetry, retrying }: { status: 'loading' | 'error' | 'forbidden'; onRetry: () => void; retrying: boolean }) {
  const router = useRouter();
  const { t } = useCalendarI18n();
  const tCommon = useTranslations('common');
  return (
    <div className="space-y-3">
      {/* Q02: range 403 도 같은 단일 조정자가 권한 문구를 1회 알린다(오류는 Notice role=alert 이 담당) */}
      <LiveRegion message={status === 'forbidden' ? t('forbidden') : ''} />
      {/* Q03(작업88 계약): 정상 조작 줄의 아이콘·자리·모양을 재사용하고 전부 비활성. 유효 범위가 없으므로 제목(연월)은 비우고
          검색창·날짜·목록·칩 등 종속 데이터는 표시하지 않는다(가짜 연월·보호 검색값 복원 금지). */}
      <div role="toolbar" aria-label={t('toolbarLabel')} data-testid="range-toolbar" className="flex flex-wrap items-center gap-2">
        <button type="button" aria-label={t('prevPeriod')} disabled className={ICON_BTN}>
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]!">chevron_left</span>
        </button>
        <button type="button" aria-label={t('chooseMonth')} disabled data-testid="range-month-slot"
          className="inline-flex h-9 min-w-[168px] items-center justify-end rounded-[9px] border border-transparent pl-2.5 pr-1.5 text-text-main disabled:cursor-not-allowed disabled:opacity-35">
          <span aria-hidden="true" className="material-symbols-outlined text-[20px]! text-text-sub">expand_more</span>
        </button>
        <button type="button" aria-label={t('nextPeriod')} disabled className={ICON_BTN}>
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]!">chevron_right</span>
        </button>
        <button type="button" disabled className={cn(TODAY_BTN, 'disabled:cursor-not-allowed disabled:opacity-35')}>
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]!">today</span>
          {t('today')}
        </button>
        <div role="group" aria-label={t('viewLabel')} className={cn(VIEW_GROUP, 'opacity-35')}>
          {(['month', 'week'] as const).map((v) => (
            <button key={v} type="button" disabled aria-pressed={false}
              className="inline-flex h-8 cursor-not-allowed items-center gap-1 rounded-[9px] px-3 text-[12px] font-semibold leading-4 text-text-sub">
              {t(`view.${v}`)}
            </button>
          ))}
        </div>
      </div>
      {status === 'loading' && (
        <Notice tone="info" icon="progress_activity" testId="range-loading">{t('countsLoading')}</Notice>
      )}
      {status === 'error' && (
        <Notice tone="error" testId="range-error"
          action={<button type="button" onClick={onRetry} disabled={retrying} className={SMALL_BUTTON}>{tCommon('retry')}</button>}>
          {t('rangeError')}
        </Notice>
      )}
      {status === 'forbidden' && (
        <Notice tone="forbidden" testId="range-forbidden"
          action={<button type="button" onClick={() => router.push('/my-links')} className={SMALL_BUTTON}>{t('backToMyLinks')}</button>}>
          {t('forbidden')}
        </Notice>
      )}
    </div>
  );
}

/** 달 칸 낭독 이름 (인계서 §3.4): "2026년 11월, 이번 달" / "…, 미래라 선택 불가" / "…, 서비스 시작 전이라 선택 불가". */
export function monthCellName(key: DateKey, range: CalendarRange, i18n: CalendarI18n = koCalendarI18n()): string {
  const { t, locale } = i18n;
  const parts = [formatDateKey(key, 'month', locale)];
  if (key.slice(0, 7) === range.today.slice(0, 7)) parts.push(t('thisMonth'));
  if (!isSelectableMonth(key, range)) {
    parts.push(key.slice(0, 7) < range.minDate.slice(0, 7) ? t('beforeService') : t('futureMonth'));
  }
  return parts.join(', ');
}

function MonthPicker({ range, current, title, onChoose, narrow, wide }: {
  range: CalendarRange; current: DateKey; title: string; onChoose: (month: DateKey) => void; narrow: boolean; wide: boolean;
}) {
  const i18n = useCalendarI18n();
  const { t, locale } = i18n;
  const [open, setOpen] = useState(false);
  const cur = parseDateKey(current);
  // 초점 위치 = 절대 달 번호(연*12 + 월-1). 연도 표시는 초점 달에서 계산.
  const [focusIdx, setFocusIdx] = useState(cur.y * 12 + cur.m - 1);
  const year = Math.floor(focusIdx / 12);
  const minYear = parseDateKey(range.minDate).y;
  const maxYear = parseDateKey(range.maxDate).y;
  const cols = narrow ? 3 : 4;
  const trigger = useRef<HTMLButtonElement | null>(null);
  const panel = useRef<HTMLDivElement | null>(null);
  const keyOf = (idx: number) => makeDateKey(Math.floor(idx / 12), (idx % 12) + 1, 1);
  const valid = (idx: number) => isSelectableMonth(keyOf(idx), range);

  // 닫는 중 제목 복귀를 시트 초점 가두기가 되돌리지 않도록 표시
  const closing = useRef(false);
  const close = (restore: boolean) => { closing.current = true; setOpen(false); if (restore) trigger.current?.focus(); };
  // 키보드 이동·열기 때만 달 칸으로 초점을 옮긴다(연도 버튼 클릭은 초점 유지)
  const moveFocus = useRef(false);
  const openPicker = () => { moveFocus.current = true; closing.current = false; setFocusIdx(cur.y * 12 + cur.m - 1); setOpen(true); };

  // 열면 초점은 현재 표시 중인 달 칸, 이후 키보드 이동을 따라간다
  useEffect(() => {
    if (!open || !moveFocus.current) return;
    moveFocus.current = false;
    panel.current?.querySelector<HTMLElement>(`[data-month-idx="${focusIdx}"]`)?.focus();
  }, [open, focusIdx]);

  // 바깥 클릭 · 바깥에서 Esc · 팝오버↔시트 구간 변경 시 닫힘
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      // 시트 배경은 자체 onClick 으로 닫고 제목에 초점을 돌려준다(여기서 먼저 닫으면 click 이 사라져 초점이 body 로 감)
      if ((t as HTMLElement).dataset?.sheetBackdrop !== undefined) return;
      if (!panel.current?.contains(t) && !trigger.current?.contains(t)) close(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); close(true); } };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);
  // 팝오버↔시트 구간이 바뀌면 선택 없이 닫힘 (렌더 중 이전 값 비교 — effect 안 setState 회피)
  const [prevNarrow, setPrevNarrow] = useState(narrow);
  if (prevNarrow !== narrow) {
    setPrevNarrow(narrow);
    if (open) setOpen(false);
  }

  const moveTo = (idx: number) => { if (valid(idx)) { moveFocus.current = true; setFocusIdx(idx); } };
  const onGridKey = (e: React.KeyboardEvent) => {
    // R1-02: 키 이벤트를 실제로 받은 달 칸 기준(클릭 등으로 로빙 위치와 다른 칸에 초점이 있을 수 있음)
    const fromCell = (e.target as HTMLElement).closest<HTMLElement>('[data-month-idx]')?.dataset.monthIdx;
    const at = fromCell !== undefined ? Number(fromCell) : focusIdx;
    const col = (at % 12) % cols;
    const rowStart = at - col;
    const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols, PageUp: -12, PageDown: 12 };
    if (e.key in step) { e.preventDefault(); moveTo(at + step[e.key]); return; }
    if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      const row = Array.from({ length: cols }, (_, i) => rowStart + i).filter((i) => Math.floor(i / 12) === year && valid(i));
      const target = e.key === 'Home' ? row[0] : row[row.length - 1];
      if (target !== undefined) { moveFocus.current = true; setFocusIdx(target); }
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (valid(at)) { onChoose(keyOf(at)); close(true); }
    }
  };
  // 바텀시트: Tab / Shift+Tab 은 시트 안에서만 순환 (AC-15c, 인계서 §6.2).
  // F86-01: 이전 구현은 tabIndex=-1 달 칸(로빙)까지 순환 목록에 넣어 "마지막"을 잘못 골랐고, 실제 마지막 탭 정지점(현재 달 칸)에서
  // 기본 Tab 이 배경으로 나갔다. 실제 탭 정지점(tabIndex ≥ 0, disabled·숨김 제외)만 모아 시트 안에서 항상 직접 이동한다.
  const tabStops = () => [...(panel.current?.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]') ?? [])]
    .filter((el) => el.tabIndex >= 0 && !el.hasAttribute('disabled') && !el.closest('[aria-hidden="true"], [hidden], [inert]'));
  const onPanelKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'Tab' || !narrow || !panel.current) return;
    const items = tabStops();
    e.preventDefault();
    if (items.length === 0) return;
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = at === -1
      ? (e.shiftKey ? items[items.length - 1] : items[0])
      : items[(at + (e.shiftKey ? -1 : 1) + items.length) % items.length];
    next.focus();
  };
  // 시트가 열린 동안 초점이 어떤 경로로든 배경으로 나가면 시트 안으로 되돌린다(닫는 중 제목 복귀는 예외).
  useEffect(() => {
    if (!open || !narrow) return;
    const onFocusIn = (e: FocusEvent) => {
      if (closing.current || !panel.current || panel.current.contains(e.target as Node)) return;
      (panel.current.querySelector<HTMLElement>('[data-month-idx][tabindex="0"]') ?? tabStops()[0])?.focus();
    };
    document.addEventListener('focusin', onFocusIn);
    return () => document.removeEventListener('focusin', onFocusIn);
  }, [open, narrow]);
  // 팝오버: Tab 으로 벗어나면 닫고 사용자가 옮긴 곳에 초점 유지
  const onPanelBlur = (e: React.FocusEvent) => {
    if (narrow) return;
    const next = e.relatedTarget as Node | null;
    if (next && !panel.current?.contains(next) && !trigger.current?.contains(next)) close(false);
  };

  const yearBtn = cn('inline-flex h-8 w-8 items-center justify-center rounded-md text-text-main hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent dark:hover:bg-white/5', FOCUS_RING);
  const body = (
    <>
      <div className="mb-2 flex h-8 items-center justify-between">
        <button type="button" aria-label={t('prevYear')} disabled={year <= minYear}
          onClick={() => setFocusIdx(Math.max(focusIdx - 12, minYear * 12))} className={yearBtn}>
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]!">chevron_left</span>
        </button>
        <span className="text-[15px] font-bold leading-5 text-text-main">{formatDateKey(makeDateKey(year, 1, 1), 'pickerYear', locale)}</span>
        <button type="button" aria-label={t('nextYear')} disabled={year >= maxYear}
          onClick={() => setFocusIdx(Math.min(focusIdx + 12, maxYear * 12 + 11))} className={yearBtn}>
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]!">chevron_right</span>
        </button>
      </div>
      <div role="grid" aria-label={t('yearMonths', { year: String(year) })} onKeyDown={onGridKey}
        className={cn('grid', narrow ? 'grid-cols-3 gap-2' : 'grid-cols-4 gap-1.5')}>
        {Array.from({ length: 12 }, (_, i) => {
          const idx = year * 12 + i;
          const key = keyOf(idx);
          const ok = valid(idx);
          const shown = key.slice(0, 7) === current.slice(0, 7);
          const thisMonth = key.slice(0, 7) === range.today.slice(0, 7);
          return (
            <button
              key={key}
              type="button"
              role="gridcell"
              data-month-idx={idx}
              tabIndex={idx === focusIdx ? 0 : -1}
              aria-disabled={!ok}
              aria-selected={shown}
              aria-label={monthCellName(key, range, i18n)}
              onClick={() => { if (ok) { onChoose(key); close(true); } }}
              className={cn(
                'relative rounded-md border font-semibold transition-colors',
                'focus-visible:z-[2] focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-violet-700 dark:focus-visible:outline-violet-300',
                narrow ? 'h-[52px] text-[15px]' : 'h-11 px-1.5 py-px text-[13px] leading-4',
                !ok
                  ? cn('cursor-not-allowed border-dashed border-gray-200 bg-transparent dark:border-white/8', TEXT_FAINT)
                  : shown
                    ? 'border-violet-600 bg-violet-600 text-white'
                    : thisMonth
                      ? 'border-[1.5px] border-violet-700 bg-white text-violet-700 dark:border-violet-300 dark:bg-card-dark dark:text-violet-300'
                      : 'border-gray-200 bg-white text-text-main hover:border-zinc-300 hover:bg-zinc-100 dark:border-white/8 dark:bg-card-dark dark:hover:bg-white/5',
              )}
            >
              {formatDateKey(key, 'pickerMonth', locale)}
              {thisMonth && ok && (
                <span aria-hidden="true" className={cn('absolute right-1.5 top-[5px] h-1.5 w-1.5 rounded-full', shown ? 'bg-white' : 'bg-violet-700 dark:bg-violet-300')} />
              )}
            </button>
          );
        })}
      </div>
      {!narrow && <p aria-hidden="true" className={cn('mt-2 text-[11px] leading-4', TEXT_MUTED)}>{t('pickerHint')}</p>}
    </>
  );

  return (
    <div className="relative">
      <button
        ref={trigger}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => (open ? close(false) : openPicker())}
        className={cn(
          'inline-flex h-9 items-center justify-center gap-0.5 rounded-[9px] border pl-2.5 pr-1.5 font-bold leading-5 transition-colors',
          FOCUS_RING,
          wide ? 'min-w-[184px] text-[17px]' : narrow ? 'text-[15px]' : 'min-w-[168px] text-[15px]',
          open
            ? 'border-violet-600 bg-violet-50 text-violet-700 dark:border-violet-400 dark:bg-violet-600/[0.18] dark:text-violet-300'
            : 'border-transparent text-text-main hover:border-gray-200 hover:bg-zinc-100 dark:hover:border-white/8 dark:hover:bg-white/5',
        )}
      >
        {title}
        <span aria-hidden="true" className={cn('material-symbols-outlined text-[20px]! text-text-sub transition-transform duration-150', open && 'rotate-180')}>expand_more</span>
      </button>
      {open && !narrow && (
        <div
          ref={panel}
          role="dialog"
          aria-label={t('chooseMonth')}
          onBlur={onPanelBlur}
          className="absolute left-1/2 top-full z-[200] mt-2 w-[288px] -translate-x-1/2 rounded-xl border border-gray-200 bg-white p-3 shadow-[0_18px_48px_-12px_rgba(15,23,42,.35),0_2px_6px_rgba(15,23,42,.08)] dark:border-slate-700 dark:bg-card-dark dark:shadow-[0_18px_48px_-8px_rgba(0,0,0,.7)]"
        >
          {body}
        </div>
      )}
      {open && narrow && (
        <>
          <div data-testid="month-sheet-backdrop" data-sheet-backdrop="" aria-hidden="true" onClick={() => close(true)} className="fixed inset-0 z-[150] bg-[rgba(2,6,23,.5)]" />
          <div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-label={t('chooseMonth')}
            onKeyDown={onPanelKey}
            className="fixed inset-x-0 bottom-0 z-[160] max-h-[78%] overflow-y-auto rounded-t-2xl bg-white px-4 pt-2 pb-[calc(16px+env(safe-area-inset-bottom))] dark:bg-card-dark"
          >
            <div aria-hidden="true" className="mx-auto mb-2 h-1 w-10 rounded-full bg-zinc-300 dark:bg-white/[0.16]" />
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-[16px] font-bold leading-6 text-text-main">{t('chooseMonth')}</h2>
              <button type="button" aria-label={t('close')} onClick={() => close(true)}
                className={cn('inline-flex h-9 w-9 items-center justify-center rounded-md text-text-main hover:bg-zinc-100 dark:hover:bg-white/5', FOCUS_RING)}>
                <span aria-hidden="true" className="material-symbols-outlined text-[20px]!">close</span>
              </button>
            </div>
            {body}
          </div>
        </>
      )}
    </div>
  );
}

function SearchInput({ value, onType, onApply, onClear }: {
  value: string; onType: (v: string) => void; onApply: () => void; onClear: () => void;
}) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 작업101(사용자 QA 2차): My Links 검색과 같게 입력값이 바뀔 때마다 100ms 뒤 적용한다.
  // 한글 IME 조합 중(마지막 글자 미확정)에도 바로 검색한다 — 조합 완료까지 기다리면 Enter·포커스 이동 전까지 검색되지 않았다.
  const schedule = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(onApply, 100);
  };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const { t } = useCalendarI18n();
  return (
    <div role="search" className="relative flex w-full items-center">
      <label htmlFor="calendar-title-search" className="sr-only">{t('searchLabel')}</label>
      <span aria-hidden="true" className="material-symbols-outlined pointer-events-none absolute left-2.5 text-[18px]! text-[#63636b] dark:text-text-sub">search</span>
      <input
        id="calendar-title-search"
        type="search"
        value={value}
        placeholder={t('searchLabel')}
        onChange={(e) => { onType(e.target.value); schedule(); }}
        onCompositionEnd={() => schedule()}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (timer.current) clearTimeout(timer.current); onApply(); }}}
        className="h-[38px] w-full rounded-lg border border-zinc-300 bg-slate-50 pl-[34px] pr-9 text-[13px] text-text-main outline-none placeholder:text-[#63636b] focus:border-violet-600 focus:ring-[3px] focus:ring-violet-100 dark:border-white/[0.16] dark:bg-slate-900 dark:focus:ring-violet-600/[0.28] [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button type="button" aria-label={t('clearSearch')} onClick={() => { if (timer.current) clearTimeout(timer.current); onClear(); }}
          className={cn('absolute right-1 inline-flex h-8 w-8 items-center justify-center rounded-full text-[#63636b] hover:bg-zinc-100 dark:text-text-sub dark:hover:bg-white/5', FOCUS_RING)}>
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]!">close</span>
        </button>
      )}
    </div>
  );
}

function CalendarScreen({ range }: { range: CalendarRange }) {
  const reducer = useMemo(() => calendarReducer(range), [range]);
  const [state, dispatch] = useReducer(reducer, range, initialState);
  // Q01: [오늘]은 이미 오늘이 선택돼 있어도 격자 진입점을 선택 날짜로 되돌려야 하므로 조작 횟수를 따로 센다
  const [todayTick, setTodayTick] = useState(0);
  const rangeKey = `${range.minDate}|${range.maxDate}|${range.today}`;
  useEffect(() => { dispatch({ type: 'rangeChanged', range }); }, [rangeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const [rootRef, innerWidth] = useElementWidth<HTMLDivElement>();
  const [gridRef, gridWidth] = useElementWidth<HTMLDivElement>();
  const narrow = innerWidth < 520;
  const wide = innerWidth >= 1400;
  const slots = iconSlots(gridWidth / 7, innerWidth);
  const router = useRouter();
  const recordView = useRecordBookmarkView();

  const win = requestWindow(state.period, range);
  const q = state.appliedQuery.trim();
  const summaryQuery = useCalendarSummary(win ? { from: win.from, to: win.to, q, today: range.today } : null);
  const foldersQuery = useCalendarFolders({ date: state.selectedDate, q, today: range.today });
  // R1-06: listEpoch(같은 날짜 재선택·오늘·폴더 칩 등 목록 초기화 신호)를 링크 쿼리 식별자에 포함 → 항상 첫 100건부터
  const linksQuery = useCalendarLinks({ date: state.selectedDate, q, folderId: state.folderId, today: range.today, listEpoch: state.listEpoch });
  useUnauthorizedGuard([summaryQuery.error, foldersQuery.error, linksQuery.error]);

  const summaryStatus: SummaryStatus = areaStatus(summaryQuery);
  const days = useMemo(() => new Map<DateKey, CalendarDay>((summaryQuery.data?.days ?? []).map((d) => [d.date, d])), [summaryQuery.data]);
  // 작업99 A안: 검색 적용 중·집계 성공일 때만 기간 요약·결과 날짜 계산(로딩·오류·403·401 은 null → 숫자 숨김, 임의 0 금지)
  const searchSummary = useMemo(
    () => (q && summaryStatus === 'ok' && summaryQuery.data ? computeSearchSummary(state.period, summaryQuery.data.days, range) : null),
    [q, summaryStatus, summaryQuery.data, state.period, range],
  );
  const weekSummary = state.view === 'week'
    ? computeWeekSummary(state.period.start, summaryStatus === 'ok' ? summaryQuery.data?.days : null, range)
    : null;

  // R1-04: 캐시가 있어도 재조회(포커스·무효화) 실패는 목록 오류로 표시(다음 페이지 실패만 기존 항목 유지 + 추가 조회 재시도).
  // 요약·칩의 areaStatus 와 같은 규칙: 실패를 정상 결과처럼 보이지 않게 한다(AC-10b·AC-13b).
  const firstPageError = linksQuery.isError && !linksQuery.isFetchNextPageError;
  const linksStatus: AreaStatus = linksQuery.isError && isStatus(linksQuery.error, 403)
    ? 'forbidden'
    : firstPageError ? 'error' : linksQuery.isPending ? 'loading' : 'ok';
  const items = linksQuery.data?.pages.flatMap((p) => p.items) ?? [];
  const totalCount = linksQuery.data?.pages[0]?.totalCount ?? 0;
  const moreError = linksQuery.isFetchNextPageError;
  const foldersStatus = areaStatus(foldersQuery);
  const { t, locale } = useCalendarI18n();
  const tCommon = useTranslations('common');
  const tFolder = useTranslations('folder');
  const selectedFolder = state.folderId === null ? null : foldersQuery.data?.folders.find((f) => f.folderId === state.folderId);
  // 미분류 표시명: en은 Unsorted, ko는 지금처럼 저장 이름(명세 2.7절)
  const selectedFolderName = state.folderId === null ? null
    : selectedFolder
      ? (locale === 'en' && selectedFolder.folderType === 'UNORGANIZED' ? tFolder('unsorted') : selectedFolder.folderName)
      : t('unknownFolder');

  // 성공한 칩 재조회에서 선택 폴더가 사라졌으면 전체로 보정(실패를 삭제로 간주하지 않음)
  useEffect(() => {
    if (state.folderId !== null && foldersQuery.isSuccess
      && !foldersQuery.data.folders.some((f) => f.folderId === state.folderId)) {
      dispatch({ type: 'selectFolder', folderId: null });
    }
  }, [foldersQuery.isSuccess, foldersQuery.data, state.folderId]);

  const canPrev = adjacentPeriod(state.period, -1, range) !== null;
  const canNext = adjacentPeriod(state.period, 1, range) !== null;
  // 주간 제목 "2026.11.23 – 11.29" (N07, 인계서 §3.1) / en "Nov 23 – 29, 2026"
  const periodLabel = state.view === 'month' ? formatDateKey(state.period.start, 'month', locale) : formatWeekTitle(state.period.start, locale);

  // 단일 live 영역 (설계 §6.2). 오류는 각 role=alert 가 알리므로 여기서 반복하지 않는다(N11).
  // 목록 총수는 목록 조회가 성공했을 때만 읽는다 — 403·오류에서 "0건" 거짓 낭독 금지(N09).
  const loadingText = t('live.loading');
  const live = (() => {
    if (summaryQuery.isFetching || linksQuery.isPending) return loadingText;
    const count = linksStatus === 'ok' ? t('linkCount', { count: totalCount }) : null;
    const periodText = t('live.period', { period: periodLabel, date: formatDateKey(state.selectedDate, 'long', locale) });
    if (q) return count ? t('live.searchResult', { count }) : periodText;
    return `${periodText}${count ? `, ${count}` : ''}`;
  })();
  const otherForbidden = linksStatus !== 'forbidden' && (summaryStatus === 'forbidden' || foldersStatus === 'forbidden');
  // Q02(작업88 계약, 설계 §6.2): 403 전환은 이 루트 조정자가 권한 문구로 1회 알린다(상자별 role 추가 없음).
  // 복수 403 은 한 문구로 합치고, 은폐된 총수·폴더명은 읽지 않는다. 정상 영역 값(날짜·성공한 목록 총수)은 그대로 둔다.
  const anyForbidden = summaryStatus === 'forbidden' || foldersStatus === 'forbidden' || linksStatus === 'forbidden';
  const liveMessage = anyForbidden && live !== loadingText ? `${live}. ${t('forbidden')}` : live;

  const iconBtn = ICON_BTN;
  return (
    <div ref={rootRef} className="flex min-h-0 flex-1 flex-col gap-3">
      <LiveRegion message={liveMessage} />
      <div role="toolbar" aria-label={t('toolbarLabel')} className="flex flex-wrap items-center gap-2">
        <button type="button" aria-label={t('prevPeriod')} disabled={!canPrev} onClick={() => dispatch({ type: 'move', dir: -1 })} className={iconBtn}>
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]!">chevron_left</span>
        </button>
        <MonthPicker range={range} current={state.period.view === 'month' ? state.period.start : state.selectedDate}
          title={periodLabel} narrow={narrow} wide={wide} onChoose={(m) => dispatch({ type: 'monthChosen', month: m })} />
        {/* Q-06: 영어 화면에만 기간 제목 옆 KST 안내(한국어 화면 무변경) */}
        {locale === 'en' && (
          <HelpTip testId="kst-help" content={t('kstNotice')} />
        )}
        <button type="button" aria-label={t('nextPeriod')} disabled={!canNext} onClick={() => dispatch({ type: 'move', dir: 1 })} className={iconBtn}>
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]!">chevron_right</span>
        </button>
        <button type="button" onClick={() => { setTodayTick((n) => n + 1); dispatch({ type: 'today' }); }}
          className={TODAY_BTN}>
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]!">today</span>
          {t('today')}
        </button>
        <div role="group" aria-label={t('viewLabel')} className={VIEW_GROUP}>
          {(['month', 'week'] as const).map((v) => (
            <button key={v} type="button" aria-pressed={state.view === v} onClick={() => dispatch({ type: 'setView', view: v })}
              className={cn('inline-flex h-8 items-center gap-1 rounded-[9px] px-3 text-[12px] font-semibold leading-4', FOCUS_RING,
                state.view === v ? 'bg-white text-text-main shadow-xs dark:bg-card-dark' : 'text-text-sub hover:text-text-main')}>
              {state.view === v && <span aria-hidden="true" className="text-[11px]">✓</span>}
              {t(`view.${v}`)}
            </button>
          ))}
        </div>
        <div className="basis-full @min-[932px]/dash:ml-auto @min-[932px]/dash:basis-[380px] @min-[1432px]/dash:basis-[420px]">
          <SearchInput
            value={state.pendingQuery}
            onType={(v) => dispatch({ type: 'typeQuery', value: v })}
            onApply={() => dispatch({ type: 'applyQuery' })}
            onClear={() => dispatch({ type: 'clearQuery' })}
          />
        </div>
      </div>
      <p className="sr-only">{periodLabel}</p>

      <div className="grid grid-cols-[minmax(0,1fr)] items-stretch gap-3 @min-[932px]/dash:min-h-0 @min-[932px]/dash:flex-1 @min-[932px]/dash:grid-rows-[minmax(0,1fr)] @min-[932px]/dash:grid-cols-[minmax(0,1fr)_380px] @min-[1432px]/dash:grid-cols-[minmax(0,1fr)_420px] @min-[1432px]/dash:gap-4">
        <div className={cn(
          'dash-scroll flex flex-col gap-3 rounded-xl border border-gray-200 bg-slate-50 dark:border-white/8 dark:bg-slate-900 @min-[932px]/dash:min-h-0 @min-[932px]/dash:overflow-y-auto',
          narrow ? 'px-1.5 py-2' : wide ? 'p-4' : 'p-3',
          state.view === 'week' && '@min-[932px]/dash:self-start',
        )}>
          {summaryStatus === 'loading' && (
            <Notice tone="info" icon="progress_activity" testId="summary-loading">{t('countsLoading')}</Notice>
          )}
          {summaryStatus === 'error' && (
            <Notice tone="error" testId="summary-error"
              action={<button type="button" onClick={() => void summaryQuery.refetch()} disabled={summaryQuery.isFetching} className={SMALL_BUTTON}>{tCommon('retry')}</button>}>
              {t('summaryError')}
            </Notice>
          )}
          {summaryStatus === 'forbidden' && (
            <Notice tone="forbidden" testId="summary-forbidden">{t('forbidden')}</Notice>
          )}
          {summaryStatus === 'ok' && summaryQuery.data && !summaryQuery.data.days.some((d) => d.count > 0) && (
            <Notice tone="info" icon={q ? 'search_off' : 'event_busy'} testId="period-empty">
              {q ? t('periodEmptySearch') : t('periodEmpty')}
            </Notice>
          )}
          {searchSummary && searchSummary.total > 0 && (
            <SearchSummaryLine query={q} view={state.view} total={searchSummary.total} dayCount={searchSummary.days.length} narrow={narrow} />
          )}
          <div ref={gridRef} className={cn(state.view === 'month' && 'flex flex-1 flex-col')}>
            <CalendarGrid
              period={state.period}
              range={range}
              days={days}
              status={summaryStatus}
              selectedDate={state.selectedDate}
              slots={slots}
              narrow={narrow}
              wide={wide}
              hasQuery={q !== ''}
              onSelect={(d) => dispatch({ type: 'selectDate', date: d })}
              entryToken={todayTick}
            />
          </div>
          {state.view === 'week' && <WeekSummaryView result={weekSummary} />}
        </div>

        <div key={`${state.selectedDate}|${q}|${state.folderId}|${state.listEpoch}`}
          className="dash-scroll flex flex-col rounded-xl border border-gray-200 bg-white dark:border-white/8 dark:bg-card-dark @min-[932px]/dash:min-h-0 @min-[932px]/dash:overflow-y-auto">
          <div className="sticky top-0 z-10 flex flex-col gap-2.5 rounded-t-xl border-b border-gray-200 bg-white px-3.5 pb-3 pt-3.5 dark:border-white/8 dark:bg-card-dark">
            <DayListHeader date={state.selectedDate} query={q} totalCount={linksStatus === 'ok' ? totalCount : null} />
            <FolderChips
              status={foldersStatus}
              data={foldersQuery.data}
              selected={state.folderId}
              onSelect={(id) => dispatch({ type: 'selectFolder', folderId: id })}
              onRetry={() => void foldersQuery.refetch()}
              retrying={foldersQuery.isFetching}
            />
          </div>
          <div className="px-3 pb-3 pt-2">
          <DayListBody
            status={linksStatus}
            items={items}
            totalCount={totalCount}
            query={q}
            folderName={selectedFolderName}
            hasMore={linksQuery.hasNextPage}
            // R1-05: 목록 재조회 중에도 추가 조회를 막는다(fetchNextPage 기본 cancelRefetch 가 갱신을 취소해 이전 페이지가 남는 것 방지)
            fetchingMore={linksQuery.isFetching}
            moreError={moreError}
            onMore={() => void linksQuery.fetchNextPage()}
            onRetry={() => void linksQuery.refetch()}
            retrying={linksQuery.isFetching}
            onClearQuery={() => dispatch({ type: 'clearQuery' })}
            onShowAll={() => dispatch({ type: 'selectFolder', folderId: null })}
            onBackToMyLinks={() => router.push('/my-links')}
            onOpen={(id) => recordView.mutate(id)}
            otherForbidden={otherForbidden}
            date={state.selectedDate}
            searchJump={searchSummary && searchSummary.total > 0 ? {
              scope: state.view,
              days: searchSummary.days,
              resetKey: `${q}|${state.period.start}|${state.selectedDate}`,
              // 바로가기 = 그 날짜 칸 누름과 같다(selectDate: 폴더 전체·목록 처음부터). 누른 뒤 초점은 새 선택 칸(인계서 v1.3 §3)
              onPick: (d) => {
                dispatch({ type: 'selectDate', date: d });
                requestAnimationFrame(() => (document.querySelector(`[data-date="${d}"]`) as HTMLElement | null)?.focus());
              },
            } : null}
          />
          </div>
        </div>
      </div>
    </div>
  );
}

export type { CalendarState };
