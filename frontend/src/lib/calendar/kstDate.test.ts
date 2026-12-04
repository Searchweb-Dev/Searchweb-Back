import {
  addDays,
  eachDay,
  kstTime,
  lastOfMonth,
  monthGrid,
  nextKstMidnightMs,
  startOfWeek,
  weekdayIndex,
  koreanDate,
  koreanShortDate,
  weekTitle,
} from './kstDate';
import { adjacentPeriod, firstValidDate, isSelectableMonth, periodOf, requestWindow } from './period';
import type { CalendarRange } from '@/lib/types/calendar';

const RANGE: CalendarRange = { timezone: 'Asia/Seoul', minDate: '2026-06-01', maxDate: '2026-11-30', today: '2026-11-22' };

describe('kstDate', () => {
  test('month grid is 6 rows x 7 from Monday', () => {
    const grid = monthGrid('2026-11-15');
    expect(grid).toHaveLength(42);
    expect(grid[0].key).toBe('2026-10-26');
    expect(weekdayIndex(grid[0].key)).toBe(0);
    expect(grid.filter((c) => c.inMonth)).toHaveLength(30);
    expect(grid.find((c) => c.inMonth)?.key).toBe('2026-11-01');
  });

  test('leap year and year-end week', () => {
    expect(lastOfMonth('2028-02-03')).toBe('2028-02-29');
    expect(lastOfMonth('2026-02-03')).toBe('2026-02-28');
    expect(startOfWeek('2027-01-01')).toBe('2026-12-28');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(eachDay('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  });

  test('KST time formatting independent of browser zone', () => {
    expect(kstTime('2026-11-20T14:59:59Z')).toBe('23:59');
    expect(kstTime('2026-11-20T15:00:00Z')).toBe('00:00');
    expect(kstTime('2026-11-21T09:05:00+09:00')).toBe('09:05');
  });

  test('next KST midnight', () => {
    expect(new Date(nextKstMidnightMs('2026-11-30')).toISOString()).toBe('2026-11-30T15:00:00.000Z');
  });

  test('korean date name', () => {
    expect(koreanDate('2026-11-21')).toBe('2026년 11월 21일 토요일');
  });

  test('korean short date for list header (handoff 3.5)', () => {
    expect(koreanShortDate('2026-11-21')).toBe('11월 21일 (토)');
    expect(koreanShortDate('2026-11-28')).toBe('11월 28일 (토)');
    expect(koreanShortDate('2026-06-01')).toBe('6월 1일 (월)');
  });

  test('week title (handoff 3.1), year on right only when it changes', () => {
    expect(weekTitle('2026-11-23')).toBe('2026.11.23 – 11.29');
    expect(weekTitle('2026-12-28')).toBe('2026.12.28 – 2027.01.03');
  });
});

describe('period', () => {
  test('month window and future month blocked', () => {
    const nov = periodOf('month', '2026-11-22');
    expect(requestWindow(nov, RANGE)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(adjacentPeriod(nov, 1, RANGE)).toBeNull();
    expect(adjacentPeriod(nov, -1, RANGE)?.start).toBe('2026-10-01');
    const june = periodOf('month', '2026-06-10');
    expect(adjacentPeriod(june, -1, RANGE)).toBeNull();
  });

  test('boundary week keeps 7 columns but requests only the valid intersection', () => {
    const w = periodOf('week', '2026-06-01'); // 2026-06-01 은 월요일
    expect(w.start).toBe('2026-06-01');
    const prev = adjacentPeriod(w, -1, RANGE);
    expect(prev).toBeNull();
    const lastWeek = periodOf('week', '2026-11-30');
    expect(lastWeek.end).toBe('2026-12-06');
    expect(requestWindow(lastWeek, RANGE)).toEqual({ from: '2026-11-30', to: '2026-11-30' });
    expect(adjacentPeriod(lastWeek, 1, RANGE)).toBeNull();
    const mayWeek = periodOf('week', '2026-05-28'); // 05-25~05-31: 범위와 겹침 없음
    expect(firstValidDate(mayWeek, RANGE)).toBeNull();
    const midWeekStart = { ...RANGE, minDate: '2026-06-03' };
    expect(firstValidDate(periodOf('week', '2026-06-01'), midWeekStart)).toBe('2026-06-03');
  });

  test('selectable months', () => {
    expect(isSelectableMonth('2026-05-01', RANGE)).toBe(false);
    expect(isSelectableMonth('2026-06-01', RANGE)).toBe(true);
    expect(isSelectableMonth('2026-12-01', RANGE)).toBe(false);
  });
});
