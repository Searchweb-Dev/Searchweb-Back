import { computeWeekSummary, SummaryIncompleteError, validateSummary } from './weekSummary';
import type { CalendarDay, CalendarRange, CalendarSummary } from '@/lib/types/calendar';

const day = (date: string, count: number): CalendarDay => ({ date, count, sites: [], hasMoreSites: false });
const RANGE: CalendarRange = { timezone: 'Asia/Seoul', minDate: '2026-06-01', maxDate: '2026-11-30', today: '2026-11-19' };

describe('computeWeekSummary', () => {
  test('D>0 counts only up to today (Wed 9 example)', () => {
    // 2026-11-16(월) ~ 11-22(일), today=목(11-19) → D=4
    const days = [day('2026-11-16', 2), day('2026-11-17', 0), day('2026-11-18', 9), day('2026-11-19', 1),
      day('2026-11-20', 0), day('2026-11-21', 0), day('2026-11-22', 0)];
    expect(computeWeekSummary('2026-11-16', days, RANGE)).toEqual({
      kind: 'ok', total: 12, average: '3.0', topWeekday: '수요일', topCount: 9, activeDays: 3, denominator: 4,
    });
  });

  test('rounding to one decimal and tie keeps earlier weekday', () => {
    const days = [day('2026-11-16', 3), day('2026-11-17', 3), day('2026-11-18', 1), day('2026-11-19', 0)];
    const r = computeWeekSummary('2026-11-16', days, RANGE);
    expect(r).toMatchObject({ kind: 'ok', total: 7, average: '1.8', topWeekday: '월요일', topCount: 3 });
  });

  test('all zero shows 0 / 0.0 / — / 0', () => {
    const days = ['16', '17', '18', '19'].map((d) => day(`2026-11-${d}`, 0));
    expect(computeWeekSummary('2026-11-16', days, RANGE)).toEqual({
      kind: 'ok', total: 0, average: '0.0', topWeekday: '—', topCount: 0, activeDays: 0, denominator: 4,
    });
  });

  test('D=0 (week entirely after today) shows notYet without division', () => {
    const range = { ...RANGE, today: '2026-11-22' };
    expect(computeWeekSummary('2026-11-23', [day('2026-11-23', 0)], range)).toEqual({ kind: 'notYet' });
  });

  test('missing day or no data is unconfirmed (no fake zero)', () => {
    expect(computeWeekSummary('2026-11-16', null, RANGE)).toEqual({ kind: 'unconfirmed' });
    expect(computeWeekSummary('2026-11-16', [day('2026-11-16', 1)], RANGE)).toEqual({ kind: 'unconfirmed' });
  });

  test('service start boundary week counts only valid days', () => {
    const range = { ...RANGE, today: '2026-06-03' };
    const days = [day('2026-06-01', 1), day('2026-06-02', 1), day('2026-06-03', 1)];
    expect(computeWeekSummary('2026-06-01', days, range)).toMatchObject({ kind: 'ok', denominator: 3, average: '1.0' });
  });
});

describe('validateSummary', () => {
  const ok: CalendarSummary = { from: '2026-11-01', to: '2026-11-03', hostsAvailable: true,
    days: [day('2026-11-01', 0), day('2026-11-02', 1), day('2026-11-03', 0)] };
  test('accepts exact days', () => {
    expect(validateSummary(ok, '2026-11-01', '2026-11-03')).toBe(ok);
  });
  test('rejects missing, duplicated or mismatched days', () => {
    expect(() => validateSummary({ ...ok, days: ok.days.slice(0, 2) }, '2026-11-01', '2026-11-03')).toThrow(SummaryIncompleteError);
    expect(() => validateSummary({ ...ok, days: [ok.days[0], ok.days[0], ok.days[2]] }, '2026-11-01', '2026-11-03')).toThrow(SummaryIncompleteError);
    expect(() => validateSummary(ok, '2026-11-01', '2026-11-04')).toThrow(SummaryIncompleteError);
  });
});
