import { WEEKDAY_LABELS, weekdayIndex } from '@/lib/calendar/kstDate';

/**
 * 관리자 화면 서식 (기술 설계 8.8절): 서버 문자열만 쓰고 Date 로 파싱하지 않는다(브라우저 시간대 무관).
 * 시각은 '+09:00' ISO 문자열('2027-01-08T14:32:05+09:00')에서 잘라 쓴다.
 */
const NUMBER = new Intl.NumberFormat('en-US');

export function formatCount(n: number): string {
  return NUMBER.format(n);
}

/** 71.4 → '71.4%' (서버가 소수 1자리로 반올림한 값). */
export function formatPercent(rate: number): string {
  return `${rate.toFixed(1)}%`;
}

/** '2027-01-08T14:32:05+09:00' → '2027-01-08 14:32:05' */
export function formatDateTime(iso: string): string {
  return `${iso.slice(0, 10)} ${iso.slice(11, 19)}`;
}

/** '2026-12-22T15:40:00+09:00' → '2026-12-22 15:40' */
export function formatMinute(iso: string): string {
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;
}

/** '...T14:32:05+09:00' → '14:32' */
export function hhmm(iso: string): string {
  return iso.slice(11, 16);
}

/** '2027-01-08' → '01-08' */
export function mmdd(date: string): string {
  return date.slice(5);
}

/** '2027-01-08' → '2027-01-08 (금)' */
export function dateWithWeekday(date: string): string {
  return `${date} (${WEEKDAY_LABELS[weekdayIndex(date)]})`;
}

/** ISO 문자열 비교로 가장 최근 시각(모두 +09:00 고정이라 문자열 비교 = 시각 비교). */
export function latestIso(values: Array<string | null | undefined>): string | null {
  let best: string | null = null;
  for (const v of values) {
    if (v && (best === null || v > best)) best = v;
  }
  return best;
}
