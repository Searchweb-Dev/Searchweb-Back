import { computeSearchSummary, displayQuery } from './searchSummary';
import { periodOf } from './period';

const RANGE = { timezone: 'Asia/Seoul', minDate: '2026-06-03', maxDate: '2026-11-30', today: '2026-11-29' };
const day = (date: string, count: number) => ({ date, count, sites: [], hasMoreSites: false });

test('month: sums only in-period, in-range, non-future days; dates newest first', () => {
  const s = computeSearchSummary(periodOf('month', '2026-11-27'), [
    day('2026-11-20', 1), day('2026-11-26', 2), day('2026-11-28', 1), day('2026-11-27', 0),
    day('2026-11-30', 5), // 미래(오늘 29일) — 제외
    day('2026-10-31', 4), // 이웃 달 — 제외
  ], RANGE);
  expect(s).toEqual({ total: 4, days: [
    { date: '2026-11-28', count: 1 }, { date: '2026-11-26', count: 2 }, { date: '2026-11-20', count: 1 },
  ] });
});

test('excludes days before service start', () => {
  const s = computeSearchSummary(periodOf('month', '2026-06-10'), [day('2026-06-01', 3), day('2026-06-03', 2)], RANGE);
  expect(s).toEqual({ total: 2, days: [{ date: '2026-06-03', count: 2 }] });
});

test('week period and no results', () => {
  expect(computeSearchSummary(periodOf('week', '2026-11-26'), [day('2026-11-23', 0)], RANGE)).toEqual({ total: 0, days: [] });
  const s = computeSearchSummary(periodOf('week', '2026-11-26'), [day('2026-11-22', 9), day('2026-11-24', 3)], RANGE);
  expect(s).toEqual({ total: 3, days: [{ date: '2026-11-24', count: 3 }] });
});

test('displayQuery: curly quotes, trims, 20 chars + …, surrogate-safe', () => {
  expect(displayQuery('  아키  ')).toBe('\u2018아키\u2019');
  expect(displayQuery('a'.repeat(20))).toBe(`\u2018${'a'.repeat(20)}\u2019`);
  expect(displayQuery('a'.repeat(21))).toBe(`\u2018${'a'.repeat(20)}…\u2019`);
  expect(displayQuery('😀'.repeat(21))).toBe(`\u2018${'😀'.repeat(20)}…\u2019`);
});
