/**
 * 대시보드 날짜·숫자 서식 시험 (명세 2.5절, 설계 3.9절, AC-06a·06b·06c — 단위 ④)
 * - 영어는 명세 2.5절 표 형식, 한국어는 기존 함수 출력과 바이트 단위로 같다.
 * - 날짜 키는 브라우저 시간대와 무관(TZ를 바꿔도 같은 결과).
 */
import {
  formatDateKey,
  formatNumber,
  formatWeekTitle,
  weekdayLabels,
  weekdayName,
} from './format';
import { koreanDate, koreanMonth, koreanShortDate, weekTitle, WEEKDAY_LABELS, WEEKDAY_NAMES } from '@/lib/calendar/kstDate';

describe('formatNumber', () => {
  test.each([
    [0, '0'],
    [1, '1'],
    [2, '2'],
    [1234, '1,234'],
    [1234567, '1,234,567'],
  ])('%d → ko·en 모두 %s', (n, expected) => {
    expect(formatNumber(n, 'ko')).toBe(expected);
    expect(formatNumber(n, 'en')).toBe(expected);
    expect(formatNumber(n, 'ko')).toBe(n.toLocaleString('ko-KR'));
  });
});

describe('영어 날짜 형식 (명세 2.5절 표)', () => {
  test('연·월 제목', () => {
    expect(formatDateKey('2026-12-01', 'month', 'en')).toBe('December 2026');
    expect(formatDateKey('2026-11-21', 'month', 'en')).toBe('November 2026');
  });
  test('목록 머리 날짜', () => {
    expect(formatDateKey('2026-11-21', 'listHeader', 'en')).toBe('Sat, Nov 21');
    expect(formatDateKey('2026-06-01', 'listHeader', 'en')).toBe('Mon, Jun 1');
  });
  test('긴 날짜', () => {
    expect(formatDateKey('2026-11-21', 'long', 'en')).toBe('Saturday, November 21, 2026');
  });
  test('짧은 월·일(검색 결과 없음 안내)', () => {
    expect(formatDateKey('2026-11-21', 'monthDay', 'en')).toBe('Nov 21');
  });
  test('달 선택: 연도 2026 · 달 Dec', () => {
    expect(formatDateKey('2026-12-01', 'pickerYear', 'en')).toBe('2026');
    expect(formatDateKey('2026-12-01', 'pickerMonth', 'en')).toBe('Dec');
    expect(formatDateKey('2026-01-01', 'pickerMonth', 'en')).toBe('Jan');
  });
  test('주간 제목: 같은 달 · 달이 바뀜 · 연이 바뀜', () => {
    expect(formatWeekTitle('2026-11-16', 'en')).toBe('Nov 16 – 22, 2026');
    expect(formatWeekTitle('2026-11-30', 'en')).toBe('Nov 30 – Dec 6, 2026');
    expect(formatWeekTitle('2026-12-28', 'en')).toBe('Dec 28, 2026 – Jan 3, 2027');
  });
  test('요일 머리(월요일 시작)·요일 약어', () => {
    expect(weekdayLabels('en')).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    expect(weekdayName(2, 'en')).toBe('Wed');
  });
});

describe('한국어는 기존 함수와 같은 출력', () => {
  const keys = ['2026-11-21', '2026-06-01', '2026-12-28', '2027-01-03', '2026-02-28'];
  test.each(keys)('%s', (key) => {
    expect(formatDateKey(key, 'month', 'ko')).toBe(koreanMonth(key));
    expect(formatDateKey(key, 'listHeader', 'ko')).toBe(koreanShortDate(key));
    expect(formatDateKey(key, 'long', 'ko')).toBe(koreanDate(key));
    expect(formatWeekTitle(key, 'ko')).toBe(weekTitle(key));
  });
  test('달 선택·요일', () => {
    expect(formatDateKey('2026-12-01', 'pickerYear', 'ko')).toBe('2026년');
    expect(formatDateKey('2026-12-01', 'pickerMonth', 'ko')).toBe('12월');
    expect(formatDateKey('2026-11-21', 'monthDay', 'ko')).toBe('11월 21일');
    expect(weekdayLabels('ko')).toEqual([...WEEKDAY_LABELS]);
    expect(weekdayName(2, 'ko')).toBe(WEEKDAY_NAMES[2]);
  });
});

describe('브라우저 시간대와 무관 (AC-06c)', () => {
  const original = process.env.TZ;
  afterAll(() => {
    process.env.TZ = original;
  });
  test.each(['America/Los_Angeles', 'UTC', 'Asia/Seoul', 'Pacific/Kiritimati'])('TZ=%s', (tz) => {
    process.env.TZ = tz;
    expect(formatDateKey('2026-11-21', 'listHeader', 'en')).toBe('Sat, Nov 21');
    expect(formatDateKey('2026-11-21', 'long', 'en')).toBe('Saturday, November 21, 2026');
    expect(formatDateKey('2026-12-01', 'month', 'en')).toBe('December 2026');
    expect(formatWeekTitle('2026-12-28', 'en')).toBe('Dec 28, 2026 – Jan 3, 2027');
  });
});
