'use client';

import { useState } from 'react';
import { cn } from '@/lib/utils';
import { buildGoogleFaviconUrl } from '@/lib/utils/favicon';
import type { CalendarDay, CalendarRange, CalendarSite } from '@/lib/types/calendar';
import {
  compareKeys,
  type DateKey,
  eachDay,
  koreanDate,
  monthGrid,
  parseDateKey,
  WEEKDAY_LABELS,
} from '@/lib/calendar/kstDate';
import { inRange, isFuture, type Period } from '@/lib/calendar/period';
import type { WeekSummaryResult } from '@/lib/calendar/weekSummary';
import { FOCUS_RING, TEXT_MUTED } from './ui';

/** 칸 폭 기준 대표 아이콘 개수 (설계 4.7절: 96 이상 4개, 76 이상 3개, 미만 1개, 안쪽 520 미만은 1개). */
export function iconSlots(cellWidth: number, innerWidth: number): number {
  if (innerWidth < 520) return 1;
  if (cellWidth >= 96) return 4;
  if (cellWidth >= 76) return 3;
  return 1;
}

export type SummaryStatus = 'loading' | 'error' | 'forbidden' | 'ok';

export function formatCount(n: number, narrow: boolean): string {
  if (narrow && n > 999) return '999+';
  return n.toLocaleString('ko-KR');
}

const FAINT = 'text-[#6b6b74] dark:text-[#8b9ab0]';
const MUTED = 'text-[#63636b] dark:text-text-sub';

/** 칸 대표 아이콘 크기: 넓음 24 · 기본 22 · 좁음 16 (인계서 §3.2). */
type CellSize = 'wide' | 'default' | 'narrow';

function iconBoxClass(size: CellSize): string {
  return cn(
    'inline-flex shrink-0 items-center justify-center overflow-hidden bg-white ring-1 ring-gray-200 dark:ring-white/8 -ml-[9px] first:ml-0',
    size === 'narrow'
      ? 'h-4 w-4 rounded-[4px] border border-white p-px dark:border-card-dark'
      : cn('rounded-[7px] border-2 border-white p-0.5 dark:border-card-dark', size === 'wide' ? 'h-6 w-6' : 'h-[22px] w-[22px]'),
  );
}

function SiteIcon({ site, size }: { site: CalendarSite; size: CellSize }) {
  const [failed, setFailed] = useState(false);
  // 응답의 faviconUrl 을 우선 쓰고, 없으면 호스트 기반 파비콘 (C08)
  const src = !failed ? (site.faviconUrl || (site.host ? buildGoogleFaviconUrl(`https://${site.host}`, 32) : null)) : null;
  return (
    <span data-testid="site-icon" data-host={site.host ?? ''} className={iconBoxClass(size)}>
      {src ? (
        // 이미지 실패는 같은 위치 아이콘만 기본 아이콘으로 바꾼다(키·순서·초과 불변).
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" width={16} height={16} className="h-full w-full object-contain" onError={() => setFailed(true)} referrerPolicy="no-referrer" />
      ) : (
        <span className={cn('flex h-full w-full items-center justify-center rounded-[inherit] bg-gray-100 dark:bg-[#273449]', MUTED)}>
          <span className="material-symbols-outlined text-[12px]!">public</span>
        </span>
      )}
    </span>
  );
}

export function SiteIconStack({ day, slots, size = 'default' }: { day: CalendarDay; slots: number; size?: CellSize }) {
  if (!day.sites || day.sites.length === 0) return null;
  const shown = day.sites.slice(0, slots);
  const more = day.hasMoreSites === true || day.sites.length > slots;
  return (
    <span aria-hidden="true" data-testid="site-icons" className="flex min-w-0 items-center overflow-hidden p-px">
      {shown.map((s, i) => <SiteIcon key={`${s.host ?? 'invalid'}-${i}`} site={s} size={size} />)}
      {more && (
        size === 'narrow'
          ? <span data-testid="sites-more" className={cn('ml-0.5 text-[11px] font-extrabold leading-[11px]', MUTED)}>…</span>
          : <span data-testid="sites-more" className={cn(iconBoxClass(size), 'bg-gray-100 text-[12px] font-extrabold leading-3 text-gray-600 dark:bg-[#273449] dark:text-slate-300')}>…</span>
      )}
    </span>
  );
}

interface CellProps {
  date: DateKey;
  range: CalendarRange;
  day: CalendarDay | undefined;
  status: SummaryStatus;
  selected: boolean;
  focusable: boolean;
  slots: number;
  narrow: boolean;
  wide: boolean;
  onSelect: (date: DateKey) => void;
  onKeyNav: (date: DateKey, key: string) => void;
}

export function dayAccessibleName(
  date: DateKey, range: CalendarRange, day: CalendarDay | undefined, status: SummaryStatus,
  selected: boolean, hasQuery: boolean,
): string {
  const parts = [koreanDate(date)];
  if (!inRange(date, range)) {
    parts.push('선택할 수 없음');
    return parts.join(', ');
  }
  if (isFuture(date, range)) parts.push(`${hasQuery ? '검색 결과 ' : ''}0건`);
  else if (status === 'loading') parts.push('개수 조회 중');
  else if (status === 'error') parts.push('개수 확인 실패');
  else if (status === 'forbidden') parts.push('개수 표시 안 함');
  else if (day) parts.push(`${hasQuery ? '검색 결과 ' : ''}${day.count.toLocaleString('ko-KR')}건`);
  if (date === range.today) parts.push('오늘');
  if (selected) parts.push('선택됨');
  return parts.join(', ');
}

function DayCell(props: CellProps & { hasQuery: boolean }) {
  const { date, range, day, status, selected, focusable, slots, narrow, wide, onSelect, onKeyNav, hasQuery } = props;
  const enabled = inRange(date, range);
  const future = isFuture(date, range);
  const isToday = date === range.today;
  const { d } = parseDateKey(date);
  const size: CellSize = narrow ? 'narrow' : wide ? 'wide' : 'default';
  // 0건(과거·오늘)·미래·범위 밖은 투명 바탕 + 점선 (인계서 §3.2)
  const zero = enabled && !future && status === 'ok' && day !== undefined && day.count === 0;
  const flat = !enabled || future || zero;
  // 작업99 A안: 검색 중 선택한 날짜가 0건이면 결과 칸처럼 보이지 않도록 점선 선택 테두리만(채움·그림자·숫자 없음, 시안 v7 A)
  const selEmpty = selected && hasQuery && zero;
  const zeroText = cn(narrow ? 'text-[11px] leading-[14px]' : 'text-[12px] leading-[15px]', 'font-medium tabular-nums', FAINT);
  let countNode: React.ReactNode = null;
  if (enabled && !future) {
    if (status === 'loading') countNode = <span data-testid="count-loading" className="block h-2.5 w-1/2 animate-pulse rounded bg-gray-200 dark:bg-[#2a364d]" />;
    else if (status === 'error') countNode = <span data-testid="count-error" className={zeroText}>?</span>;
    else if (status === 'forbidden') countNode = <span data-testid="count-forbidden" className={zeroText}>–</span>;
    else if (day && day.count === 0) countNode = <span data-testid="count" className={cn(zeroText, selEmpty && 'invisible')}>0</span>;
    else if (day) {
      countNode = (
        <span data-testid="count" className={cn('font-extrabold tabular-nums text-text-main',
          narrow ? 'text-[11px] leading-[14px]' : wide ? 'text-[16px] leading-5' : 'text-[15px] leading-[19px]')}>
          {formatCount(day.count, narrow)}
        </span>
      );
    }
  } else if (enabled && future) {
    countNode = <span data-testid="count-future" className={zeroText}>0</span>;
  }
  const icons = enabled && !future && status === 'ok' && day ? <SiteIconStack day={day} slots={slots} size={size} /> : null;
  const dateNode = (
    <span className={cn('font-bold tabular-nums', wide ? 'text-[14px] leading-[14px]' : 'text-[13px] leading-[13px]',
      !enabled || future ? FAINT : 'text-text-main',
      narrow && isToday && 'text-violet-700 underline underline-offset-2 dark:text-violet-300')}>{d}</span>
  );
  return (
    <button
      type="button"
      role="gridcell"
      data-date={date}
      aria-label={dayAccessibleName(date, range, day, status, selected, hasQuery)}
      aria-selected={selected}
      aria-disabled={!enabled}
      data-sel-empty={selEmpty || undefined}
      tabIndex={focusable ? 0 : -1}
      onClick={() => enabled && onSelect(date)}
      onKeyDown={(e) => {
        if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'Enter', ' '].includes(e.key)) e.preventDefault();
        onKeyNav(date, e.key);
      }}
      className={cn(
        'flex h-full flex-col text-left transition-[border-color,box-shadow] duration-150',
        FOCUS_RING,
        narrow
          ? cn('min-h-[56px] items-center justify-center gap-0.5 rounded-[9px]', selected ? 'px-px py-[3px]' : 'px-0.5 py-1')
          : cn('min-h-[84px] justify-between rounded-lg', selected ? (wide ? 'p-[9px]' : 'p-[7px]') : (wide ? 'p-2.5' : 'p-2')),
        selected
          ? selEmpty
            ? 'border-2 border-dashed border-violet-600 bg-transparent dark:border-violet-400'
            : 'border-2 border-violet-600 bg-violet-50 shadow-[0_10px_24px_-14px_rgba(124,58,237,.8)] dark:border-violet-400 dark:bg-violet-600/[0.18]'
          : flat
            ? 'border border-dashed border-gray-200 bg-transparent dark:border-white/8'
            : 'border border-gray-200 bg-white shadow-xs dark:border-white/8 dark:bg-card-dark',
        enabled ? 'cursor-pointer' : 'cursor-default',
        enabled && !selected && 'hover:border-zinc-300 hover:shadow-[0_6px_18px_-10px_rgba(15,23,42,.35)] dark:hover:border-white/[0.16]',
      )}
    >
      {narrow ? (
        <>
          {dateNode}
          {icons}
          {countNode}
        </>
      ) : (
        <>
          <span className="flex w-full items-start justify-between gap-1">
            {dateNode}
            {isToday && (
              <span aria-hidden="true" className="rounded-full border border-violet-700 px-1.5 text-[10px] font-bold leading-[15px] text-violet-700 dark:border-violet-300 dark:text-violet-300">오늘</span>
            )}
          </span>
          {/* R03: 개수(정확한 수)는 항상 칸 안에 두고, 자리가 모자라면 아이콘 묶음이 잘린다 */}
          <span className="flex w-full min-w-0 items-end justify-between gap-1">
            {icons ?? <span />}
            {countNode && <span data-testid="count-slot" className="shrink-0">{countNode}</span>}
          </span>
        </>
      )}
    </button>
  );
}

interface GridProps {
  period: Period;
  range: CalendarRange;
  days: Map<DateKey, CalendarDay>;
  status: SummaryStatus;
  selectedDate: DateKey;
  slots: number;
  narrow: boolean;
  wide?: boolean;
  hasQuery: boolean;
  onSelect: (date: DateKey) => void;
  /** Q01: 격자 밖 조작([오늘] 등)으로 선택이 정해질 때 바뀌는 값. 바뀌면 화살표 탐색 위치를 버리고 진입점 = 선택 날짜 */
  entryToken?: string | number;
}

export function CalendarGrid({ period, range, days, status, selectedDate, slots, narrow, wide = false, hasQuery, onSelect, entryToken }: GridProps) {
  const cells = period.view === 'month'
    ? monthGrid(period.start)
    : eachDay(period.start, period.end).map((key) => ({ key, inMonth: true }));
  const [focusDate, setFocusDate] = useState<DateKey | null>(null);
  // Q01(작업88 계약): 외부 조작으로 선택이 바뀌면 다음 Tab 진입점도 선택 날짜로 동기화(로빙 tabindex 0 은 하나).
  // 화살표 탐색은 선택을 바꾸지 않으므로 이 값이 바뀌지 않아 탐색 위치는 그대로 유지된다. DOM 초점은 옮기지 않는다.
  const [prevEntry, setPrevEntry] = useState({ token: entryToken, selectedDate });
  if (prevEntry.token !== entryToken || prevEntry.selectedDate !== selectedDate) {
    setPrevEntry({ token: entryToken, selectedDate });
    setFocusDate(null);
  }
  const focusKey = focusDate && cells.some((c) => c.key === focusDate && c.inMonth) ? focusDate : selectedDate;

  const onKeyNav = (date: DateKey, key: string) => {
    const deltas: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    let target: DateKey | null = null;
    if (key in deltas) {
      const idx = cells.findIndex((c) => c.key === date);
      const next = cells[idx + deltas[key]];
      if (next && next.inMonth && inRange(next.key, range)) target = next.key;
    } else if (key === 'Home' || key === 'End') {
      // 그 주 월요일 / 일요일 (명세 AC-11g, 인계서 §6.2). 범위 밖·다른 달 칸은 건너뛰어 같은 주 안의 가장 가까운 유효 칸에서 멈춘다.
      const idx = cells.findIndex((c) => c.key === date);
      const rowStart = idx - (idx % 7);
      const row = cells.slice(rowStart, rowStart + 7);
      const valid = row.filter((c) => c.inMonth && inRange(c.key, range));
      target = key === 'Home' ? valid[0]?.key ?? null : valid[valid.length - 1]?.key ?? null;
    } else if (key === 'Enter' || key === ' ') {
      onSelect(date);
      return;
    }
    if (target) {
      setFocusDate(target);
      requestAnimationFrame(() => {
        (document.querySelector(`[data-date="${target}"]`) as HTMLElement | null)?.focus();
      });
    }
  };

  // 월간은 항상 6행 42칸이 남은 높이를 채운다(인계서 §1.3). 주간은 내용 높이.
  const month = period.view === 'month';
  return (
    <div
      role="grid"
      aria-label="저장 링크 달력"
      className={cn(
        'grid h-full grid-cols-7',
        narrow ? 'gap-[3px]' : wide ? 'gap-2' : 'gap-1.5',
        month && (narrow ? 'grid-rows-[auto_repeat(6,minmax(56px,1fr))]' : 'grid-rows-[auto_repeat(6,minmax(84px,1fr))]'),
        !month && 'grid-rows-[auto_112px]',
      )}
    >
      {WEEKDAY_LABELS.map((w, i) => (
        <div key={w} role="columnheader" className={cn('py-1 text-center text-[11px] font-semibold leading-4', i >= 5 ? 'text-text-sub' : 'text-[#63636b] dark:text-text-sub')}>{w}</div>
      ))}
      {cells.map((c) =>
        c.inMonth ? (
          <DayCell
            key={c.key}
            date={c.key}
            range={range}
            day={days.get(c.key)}
            status={status}
            selected={c.key === selectedDate}
            focusable={c.key === focusKey}
            slots={slots}
            narrow={narrow}
            wide={wide}
            hasQuery={hasQuery}
            onSelect={onSelect}
            onKeyNav={onKeyNav}
          />
        ) : (
          <div key={c.key} aria-hidden="true" className={narrow ? 'min-h-[56px]' : 'min-h-[84px]'} />
        ),
      )}
    </div>
  );
}

const SUMMARY_GRID = 'mt-[2px] grid grid-cols-2 gap-2 @min-[932px]/dash:grid-cols-4';
const SUMMARY_CARD = 'rounded-lg border border-gray-200 bg-white dark:border-white/8 dark:bg-card-dark';

export function WeekSummaryView({ result }: { result: WeekSummaryResult | null }) {
  if (!result) return null;
  if (result.kind === 'notYet') {
    return (
      <div data-testid="week-summary-not-yet" aria-live="polite"
        className={cn(SUMMARY_CARD, 'mt-[2px] px-4 py-7 text-center text-[13px] leading-[18px] text-text-sub dark:text-[#a5b1c2]')}>
        아직 지나지 않은 주입니다
      </div>
    );
  }
  if (result.kind === 'unconfirmed') {
    return (
      <div data-testid="week-summary-hidden" aria-hidden="true" className={SUMMARY_GRID}>
        {[0, 1, 2, 3].map((i) => <div key={i} className={cn(SUMMARY_CARD, 'h-[72px]')} />)}
      </div>
    );
  }
  // 이름 · 아이콘 · 값 · 단위 (인계서 §3.3). 값 20/800, 단위 12/600 muted, 글자형 값 15/800.
  const items: { label: string; icon: string; value: string; unit?: string; text?: boolean }[] = [
    { label: '주간 총 저장', icon: 'bookmark', value: result.total.toLocaleString('ko-KR'), unit: '건' },
    { label: '일평균', icon: 'avg_pace', value: result.average, unit: '건' },
    result.topCount > 0
      ? { label: '최다 저장 요일', icon: 'local_fire_department', value: `${result.topWeekday} · ${result.topCount.toLocaleString('ko-KR')}건`, text: true }
      : { label: '최다 저장 요일', icon: 'local_fire_department', value: '—', text: true },
    { label: '저장한 요일 수', icon: 'event_available', value: `${result.activeDays} / ${result.denominator}`, unit: '일' },
  ];
  return (
    <dl data-testid="week-summary" className={SUMMARY_GRID}>
      {items.map((it) => (
        <div key={it.label} className={cn(SUMMARY_CARD, 'flex flex-col gap-1.5 px-3.5 py-3')}>
          <dt className={cn('flex items-center gap-[5px] text-[11.5px] font-semibold leading-4', TEXT_MUTED)}>
            <span aria-hidden="true" className="material-symbols-outlined text-[15px]! text-violet-700 dark:text-violet-300">{it.icon}</span>
            {it.label}
          </dt>
          <dd className="flex items-baseline gap-[3px] tabular-nums text-text-main">
            <span className={it.text ? 'text-[15px] font-extrabold leading-[17px]' : 'text-[20px] font-extrabold leading-[23px]'}>{it.value}</span>
            {it.unit && <span className={cn('text-[12px] font-semibold leading-[14px]', TEXT_MUTED)}>{it.unit}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function isPastOrToday(date: DateKey, range: CalendarRange): boolean {
  return compareKeys(date, range.today) <= 0;
}
