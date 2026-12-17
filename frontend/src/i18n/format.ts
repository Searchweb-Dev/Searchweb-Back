/**
 * 언어별 날짜·숫자 서식 (설계 3.9절)
 * - 영어 절대 날짜·시각은 모두 KST(Asia/Seoul)로 서식한다(명세 2.5절, D-10).
 * - 한국어 서식은 기존 함수(kstDate.ts)에 그대로 맡긴다(출력 바이트 동일).
 * - 날짜 키(YYYY-MM-DD, 이미 KST 날짜)는 Date.UTC로 만들고 timeZone UTC로 서식해 키가 바뀌지 않게 한다.
 */
import { TIME_ZONE, type AppLocale } from './config';
import {
  addDays,
  type DateKey,
  koreanDate,
  koreanMonth,
  koreanShortDate,
  parseDateKey,
  weekTitle,
  WEEKDAY_LABELS,
  WEEKDAY_NAMES,
} from '@/lib/calendar/kstDate';

const EN_DATE = new Intl.DateTimeFormat('en-US', {
  timeZone: TIME_ZONE,
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

/** ISO 순간값 → 영어 KST 날짜 `Nov 21, 2026` */
export function formatInstantDateEn(iso: string): string {
  return EN_DATE.format(new Date(iso));
}

/** 숫자(천 단위 구분). ko는 기존 toLocaleString('ko-KR') 그대로 */
export function formatNumber(n: number, locale: AppLocale): string {
  return n.toLocaleString(locale === 'en' ? 'en-US' : 'ko-KR');
}

export type DateKeyStyle = 'month' | 'listHeader' | 'long' | 'monthDay' | 'pickerYear' | 'pickerMonth';

const keyFormat = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options });

const EN_KEY_FORMATS = {
  monthYear: keyFormat({ month: 'long', year: 'numeric' }),
  weekdayShort: keyFormat({ weekday: 'short' }),
  weekdayLong: keyFormat({ weekday: 'long' }),
  monthShort: keyFormat({ month: 'short' }),
  monthLong: keyFormat({ month: 'long' }),
};

function keyToUtc(key: DateKey): Date {
  const { y, m, d } = parseDateKey(key);
  return new Date(Date.UTC(y, m - 1, d));
}

function enDateKey(key: DateKey, style: DateKeyStyle): string {
  const date = keyToUtc(key);
  const { y, d } = parseDateKey(key);
  const mon = EN_KEY_FORMATS.monthShort.format(date);
  switch (style) {
    case 'month':
      return EN_KEY_FORMATS.monthYear.format(date); // December 2026
    case 'listHeader':
      return `${EN_KEY_FORMATS.weekdayShort.format(date)}, ${mon} ${d}`; // Sat, Nov 21
    case 'long':
      return `${EN_KEY_FORMATS.weekdayLong.format(date)}, ${EN_KEY_FORMATS.monthLong.format(date)} ${d}, ${y}`; // Saturday, November 21, 2026
    case 'monthDay':
      return `${mon} ${d}`; // Nov 21
    case 'pickerYear':
      return String(y); // 2026
    case 'pickerMonth':
      return mon; // Dec
  }
}

function koDateKey(key: DateKey, style: DateKeyStyle): string {
  const { y, m, d } = parseDateKey(key);
  switch (style) {
    case 'month':
      return koreanMonth(key);
    case 'listHeader':
      return koreanShortDate(key);
    case 'long':
      return koreanDate(key);
    case 'monthDay':
      return `${m}월 ${d}일`;
    case 'pickerYear':
      return `${y}년`;
    case 'pickerMonth':
      return `${m}월`;
  }
}

/** 날짜 키 서식 (명세 2.5절 표) */
export function formatDateKey(key: DateKey, style: DateKeyStyle, locale: AppLocale): string {
  return locale === 'en' ? enDateKey(key, style) : koDateKey(key, style);
}

/** 주간 제목: ko `2026.11.16 – 11.22`(기존), en `Nov 16 – 22, 2026`(연·월이 바뀌면 양쪽 표기) */
export function formatWeekTitle(weekStart: DateKey, locale: AppLocale): string {
  if (locale !== 'en') return weekTitle(weekStart);
  const end = addDays(weekStart, 6);
  const a = parseDateKey(weekStart);
  const b = parseDateKey(end);
  const monA = EN_KEY_FORMATS.monthShort.format(keyToUtc(weekStart));
  const monB = EN_KEY_FORMATS.monthShort.format(keyToUtc(end));
  if (a.y !== b.y) return `${monA} ${a.d}, ${a.y} – ${monB} ${b.d}, ${b.y}`;
  if (a.m !== b.m) return `${monA} ${a.d} – ${monB} ${b.d}, ${b.y}`;
  return `${monA} ${a.d} – ${b.d}, ${b.y}`;
}

const EN_WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

/** 달력 요일 머리(월요일 시작) */
export function weekdayLabels(locale: AppLocale): readonly string[] {
  return locale === 'en' ? EN_WEEKDAYS : WEEKDAY_LABELS;
}

/** 요일 이름(0=월): ko `수요일`(기존 주간 요약), en 3글자 약어 `Wed`(명세 2.5절) */
export function weekdayName(index: number, locale: AppLocale): string {
  return locale === 'en' ? EN_WEEKDAYS[index] : WEEKDAY_NAMES[index];
}
