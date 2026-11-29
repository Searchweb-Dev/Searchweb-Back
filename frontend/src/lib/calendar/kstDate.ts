/**
 * 대시보드 달력 날짜 유틸 (설계 4.5절).
 * - 날짜 키는 'YYYY-MM-DD' 문자열, 산술은 UTC Date 로만 수행(브라우저 로컬 시간대 미사용)
 * - 주는 월요일 시작
 * - 저장 시각 표시는 Intl(Asia/Seoul, h23)
 */
export type DateKey = string;

const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseDateKey(key: DateKey): { y: number; m: number; d: number } {
  const match = DATE_KEY.exec(key);
  if (!match) throw new Error(`invalid date key: ${key}`);
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

function toUtc(key: DateKey): Date {
  const { y, m, d } = parseDateKey(key);
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUtc(date: Date): DateKey {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function makeDateKey(y: number, m: number, d: number): DateKey {
  return fromUtc(new Date(Date.UTC(y, m - 1, d)));
}

export function addDays(key: DateKey, days: number): DateKey {
  const date = toUtc(key);
  date.setUTCDate(date.getUTCDate() + days);
  return fromUtc(date);
}

export function compareKeys(a: DateKey, b: DateKey): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function minKey(a: DateKey, b: DateKey): DateKey {
  return compareKeys(a, b) <= 0 ? a : b;
}

export function maxKey(a: DateKey, b: DateKey): DateKey {
  return compareKeys(a, b) >= 0 ? a : b;
}

/** 0=월요일 … 6=일요일 */
export function weekdayIndex(key: DateKey): number {
  return (toUtc(key).getUTCDay() + 6) % 7;
}

export const WEEKDAY_LABELS = ['월', '화', '수', '목', '금', '토', '일'] as const;
export const WEEKDAY_NAMES = ['월요일', '화요일', '수요일', '목요일', '금요일', '토요일', '일요일'] as const;

export function startOfWeek(key: DateKey): DateKey {
  return addDays(key, -weekdayIndex(key));
}

export function firstOfMonth(key: DateKey): DateKey {
  const { y, m } = parseDateKey(key);
  return makeDateKey(y, m, 1);
}

export function lastOfMonth(key: DateKey): DateKey {
  const { y, m } = parseDateKey(key);
  return fromUtc(new Date(Date.UTC(y, m, 0)));
}

export function sameMonth(a: DateKey, b: DateKey): boolean {
  return a.slice(0, 7) === b.slice(0, 7);
}

export function daysBetweenInclusive(from: DateKey, to: DateKey): number {
  return Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / 86_400_000) + 1;
}

export function eachDay(from: DateKey, to: DateKey): DateKey[] {
  const out: DateKey[] = [];
  for (let d = from; compareKeys(d, to) <= 0; d = addDays(d, 1)) out.push(d);
  return out;
}

/** 월간 6행 42칸: 첫 주 월요일부터. inMonth=false 칸은 화면에서 빈 칸으로 그린다. */
export function monthGrid(monthKey: DateKey): { key: DateKey; inMonth: boolean }[] {
  const first = firstOfMonth(monthKey);
  const start = startOfWeek(first);
  return Array.from({ length: 42 }, (_, i) => {
    const key = addDays(start, i);
    return { key, inMonth: sameMonth(key, first) };
  });
}

export function koreanDate(key: DateKey): string {
  const { y, m, d } = parseDateKey(key);
  return `${y}년 ${m}월 ${d}일 ${WEEKDAY_NAMES[weekdayIndex(key)]}`;
}

/** 목록 머리 형식 "11월 21일 (토)" (인계서 §3.5). */
export function koreanShortDate(key: DateKey): string {
  const { m, d } = parseDateKey(key);
  return `${m}월 ${d}일 (${WEEKDAY_LABELS[weekdayIndex(key)]})`;
}

/** 주간 제목 "2026.11.16 – 11.22", 연도가 바뀌면 오른쪽에도 연도 (인계서 §3.1). */
export function weekTitle(weekStart: DateKey): string {
  const a = parseDateKey(weekStart);
  const b = parseDateKey(addDays(weekStart, 6));
  const pad = (n: number) => String(n).padStart(2, '0');
  const right = a.y === b.y ? `${pad(b.m)}.${pad(b.d)}` : `${b.y}.${pad(b.m)}.${pad(b.d)}`;
  return `${a.y}.${pad(a.m)}.${pad(a.d)} – ${right}`;
}

export function koreanMonth(key: DateKey): string {
  const { y, m } = parseDateKey(key);
  return `${y}년 ${m}월`;
}

const KST_TIME = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** ISO 시각 → KST HH:mm */
export function kstTime(iso: string): string {
  const parts = KST_TIME.formatToParts(new Date(iso));
  const hh = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const mm = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return `${hh.padStart(2, '0')}:${mm.padStart(2, '0')}`;
}

/** 서버 today 의 다음 날 KST 00:00 을 epoch ms 로 (자정 갱신 예약용). */
export function nextKstMidnightMs(today: DateKey): number {
  const { y, m, d } = parseDateKey(addDays(today, 1));
  return Date.UTC(y, m - 1, d) - 9 * 60 * 60 * 1000;
}
