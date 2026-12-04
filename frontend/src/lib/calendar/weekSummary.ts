import type { CalendarDay, CalendarRange, CalendarSummary } from '@/lib/types/calendar';
import { addDays, compareKeys, type DateKey, eachDay, weekdayIndex, WEEKDAY_NAMES } from './kstDate';

/**
 * 성공 응답이라도 요청 기간의 날짜가 정확히 1번씩 오지 않으면 데이터 미확인으로 본다(설계 4.3절, 프런트 0 채움 금지).
 */
export function validateSummary(summary: CalendarSummary, from: DateKey, to: DateKey): CalendarSummary {
  const expected = eachDay(from, to);
  const dates = summary.days.map((d) => d.date);
  const ok = summary.from === from && summary.to === to && dates.length === expected.length
    && dates.every((d, i) => d === expected[i]);
  if (!ok) {
    throw new SummaryIncompleteError();
  }
  return summary;
}

export class SummaryIncompleteError extends Error {
  constructor() {
    super('날짜별 개수 응답이 요청 기간과 일치하지 않습니다.');
    this.name = 'SummaryIncompleteError';
  }
}

export type WeekSummaryResult =
  | { kind: 'unconfirmed' }
  | { kind: 'notYet' }
  | { kind: 'ok'; total: number; average: string; topWeekday: string; topCount: number; activeDays: number; denominator: number };

/**
 * 주간 요약 (설계 4.6절, AC-17).
 * D = 현재 주 ∩ [minDate, today] 날짜 수, T = 그 날짜 합, A = 1건 이상 날 수.
 * D=0 이면 나눗셈 없이 notYet. summary 가 없거나 해당 날짜가 하나라도 빠지면 unconfirmed.
 * 일평균 = round(T*10/D)/10 을 소수 1자리로, 최다 저장 요일은 동률이면 앞 요일, 전체 0이면 '—'.
 */
export function computeWeekSummary(
  weekStart: DateKey,
  days: CalendarDay[] | null | undefined,
  range: CalendarRange,
): WeekSummaryResult {
  if (!days) return { kind: 'unconfirmed' };
  const byDate = new Map(days.map((d) => [d.date, d]));
  const counted: CalendarDay[] = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(weekStart, i);
    if (compareKeys(date, range.minDate) < 0 || compareKeys(date, range.today) > 0) continue;
    const day = byDate.get(date);
    if (!day) return { kind: 'unconfirmed' };
    counted.push(day);
  }
  const D = counted.length;
  if (D === 0) return { kind: 'notYet' };
  const T = counted.reduce((s, d) => s + d.count, 0);
  const A = counted.filter((d) => d.count > 0).length;
  const average = (Math.round((T * 10) / D) / 10).toFixed(1);
  let top = '—';
  let topCount = 0;
  if (T > 0) {
    let best = counted[0];
    for (const d of counted) {
      if (d.count > best.count) best = d; // 동률이면 앞 요일 유지
    }
    top = WEEKDAY_NAMES[weekdayIndex(best.date)];
    topCount = best.count;
  }
  return { kind: 'ok', total: T, average, topWeekday: top, topCount, activeDays: A, denominator: D };
}
