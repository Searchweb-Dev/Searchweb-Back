import type { CalendarRange } from '@/lib/types/calendar';
import {
  addDays,
  compareKeys,
  type DateKey,
  firstOfMonth,
  lastOfMonth,
  maxKey,
  minKey,
  startOfWeek,
} from './kstDate';

/** 월간/주간 보기 기간 계산과 이동 가능 범위 (설계 2.1·2.2·4.2절, AC-03d~f). */
export type CalendarView = 'month' | 'week';

export interface Period {
  view: CalendarView;
  /** 화면 표시 기간(월간=1일~말일, 주간=월~일 7칸) */
  start: DateKey;
  end: DateKey;
}

export function periodOf(view: CalendarView, date: DateKey): Period {
  if (view === 'month') return { view, start: firstOfMonth(date), end: lastOfMonth(date) };
  const start = startOfWeek(date);
  return { view, start, end: addDays(start, 6) };
}

/** 서버 요청 구간 = 표시 기간 ∩ [minDate, maxDate]. 겹침이 없으면 null. */
export function requestWindow(period: Period, range: CalendarRange): { from: DateKey; to: DateKey } | null {
  const from = maxKey(period.start, range.minDate);
  const to = minKey(period.end, range.maxDate);
  return compareKeys(from, to) <= 0 ? { from, to } : null;
}

export function inRange(date: DateKey, range: CalendarRange): boolean {
  return compareKeys(date, range.minDate) >= 0 && compareKeys(date, range.maxDate) <= 0;
}

export function isFuture(date: DateKey, range: CalendarRange): boolean {
  return compareKeys(date, range.today) > 0;
}

function shift(period: Period, dir: -1 | 1): Period {
  if (period.view === 'month') {
    const anchor = dir < 0 ? addDays(period.start, -1) : addDays(period.end, 1);
    return periodOf('month', anchor);
  }
  return periodOf('week', addDays(period.start, dir * 7));
}

export function adjacentPeriod(period: Period, dir: -1 | 1, range: CalendarRange): Period | null {
  const next = shift(period, dir);
  return requestWindow(next, range) ? next : null;
}

/** 기간 안에서 선택이 유효하지 않으면 첫 유효 날짜(범위 교집합의 시작). */
export function firstValidDate(period: Period, range: CalendarRange): DateKey | null {
  return requestWindow(period, range)?.from ?? null;
}

export function containsDate(period: Period, date: DateKey): boolean {
  return compareKeys(date, period.start) >= 0 && compareKeys(date, period.end) <= 0;
}

/** 달 선택기에서 고를 수 있는 달인지(서비스 시작 월~이번 달). monthKey 는 그 달의 아무 날짜. */
export function isSelectableMonth(monthKey: DateKey, range: CalendarRange): boolean {
  const first = firstOfMonth(monthKey);
  return compareKeys(first, firstOfMonth(range.minDate)) >= 0 && compareKeys(first, firstOfMonth(range.maxDate)) <= 0;
}
