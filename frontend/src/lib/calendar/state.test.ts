import { calendarReducer, initialState, type CalendarState } from './state';
import type { CalendarRange } from '@/lib/types/calendar';

const RANGE: CalendarRange = { timezone: 'Asia/Seoul', minDate: '2026-06-01', maxDate: '2026-11-30', today: '2026-11-22' };
const reduce = calendarReducer(RANGE);
const base = (): CalendarState => initialState(RANGE);
const withFolder = (s: CalendarState): CalendarState => reduce(s, { type: 'selectFolder', folderId: 7 });

describe('calendar reducer (design 4.2 table)', () => {
  test('initial: server today, month view, no query, all folders', () => {
    expect(base()).toMatchObject({ view: 'month', selectedDate: '2026-11-22', appliedQuery: '', folderId: null });
    expect(base().period).toMatchObject({ start: '2026-11-01', end: '2026-11-30' });
  });

  test('date click (even same date) resets folder and list', () => {
    const s = withFolder(base());
    const same = reduce(s, { type: 'selectDate', date: '2026-11-22' });
    expect(same.folderId).toBeNull();
    expect(same.listEpoch).toBeGreaterThan(s.listEpoch);
    expect(reduce(s, { type: 'selectDate', date: '2026-12-01' })).toBe(s); // 범위 밖 무시
  });

  test('prev/next moves to first valid date and resets; blocked at bounds', () => {
    const s = withFolder(base());
    const prev = reduce(s, { type: 'move', dir: -1 });
    expect(prev.period.start).toBe('2026-10-01');
    expect(prev.selectedDate).toBe('2026-10-01');
    expect(prev.folderId).toBeNull();
    expect(reduce(s, { type: 'move', dir: 1 })).toBe(s);
  });

  test('today keeps view/query and always resets', () => {
    let s = reduce(base(), { type: 'setView', view: 'week' });
    s = reduce(s, { type: 'typeQuery', value: 'abc' });
    s = reduce(s, { type: 'applyQuery' });
    s = withFolder(s);
    const t = reduce(s, { type: 'today' });
    expect(t).toMatchObject({ view: 'week', appliedQuery: 'abc', selectedDate: '2026-11-22', folderId: null });
  });

  test('monthChosen month view: same month keeps date & folder, other month selects 1st and resets', () => {
    const s = withFolder(base());
    expect(reduce(s, { type: 'monthChosen', month: '2026-11-01' })).toBe(s);
    const oct = reduce(s, { type: 'monthChosen', month: '2026-10-01' });
    expect(oct).toMatchObject({ selectedDate: '2026-10-01', folderId: null });
  });

  test('monthChosen week view selects week containing the 1st', () => {
    const s = withFolder(reduce(base(), { type: 'setView', view: 'week' }));
    const r = reduce(s, { type: 'monthChosen', month: '2026-10-01' });
    expect(r.period).toMatchObject({ start: '2026-09-28', end: '2026-10-04' });
    expect(r.selectedDate).toBe('2026-10-01');
    expect(r.folderId).toBeNull();
  });

  test('view toggle only keeps selected date and folder', () => {
    const s = withFolder(base());
    const w = reduce(s, { type: 'setView', view: 'week' });
    expect(w).toMatchObject({ selectedDate: '2026-11-22', folderId: 7, listEpoch: s.listEpoch });
    expect(w.period).toMatchObject({ start: '2026-11-16', end: '2026-11-22' });
  });

  test('apply / clear query keeps date and resets list', () => {
    const s = withFolder(base());
    const typed = reduce(s, { type: 'typeQuery', value: '  spring ' });
    expect(typed.folderId).toBe(7);
    const applied = reduce(typed, { type: 'applyQuery' });
    expect(applied).toMatchObject({ appliedQuery: '  spring ', selectedDate: '2026-11-22', folderId: null });
    const cleared = reduce(withFolder(applied), { type: 'clearQuery' });
    expect(cleared).toMatchObject({ appliedQuery: '', pendingQuery: '', folderId: null });
  });

  test('reselecting the active chip returns to all', () => {
    const s = withFolder(base());
    expect(reduce(s, { type: 'selectFolder', folderId: 7 }).folderId).toBeNull();
  });

  test('midnight range change keeps valid selection, corrects expired one', () => {
    const s = withFolder(base());
    const nextDayRange = { ...RANGE, today: '2026-11-23' };
    expect(calendarReducer(nextDayRange)(s, { type: 'rangeChanged', range: nextDayRange })).toBe(s);
    const shrunk = { ...RANGE, minDate: '2026-11-23', today: '2026-11-23' };
    const r = calendarReducer(shrunk)(s, { type: 'rangeChanged', range: shrunk });
    expect(r.selectedDate).toBe('2026-11-23');
  });
});
