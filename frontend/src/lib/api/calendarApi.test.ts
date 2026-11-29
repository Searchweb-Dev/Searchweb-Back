import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './fetchClient';
import { calendarRetry, handleCalendarUnauthorized, invalidateOwnCalendar } from './calendarApi';
import { StaleCalendarResponseError, useCalendarSession, withEpoch } from '@/lib/calendar/session';
import { useAuthStore } from '@/lib/store/authStore';

describe('calendarRetry', () => {
  test('no retry for 400/401/403/404 and other 4xx', () => {
    for (const status of [400, 401, 403, 404, 409]) {
      expect(calendarRetry(0, new ApiError({ message: 'x', status }))).toBe(false);
    }
  });
  test('network / 5xx at most once', () => {
    expect(calendarRetry(0, new ApiError({ message: 'x', status: 500 }))).toBe(true);
    expect(calendarRetry(1, new ApiError({ message: 'x', status: 503 }))).toBe(false);
    expect(calendarRetry(0, new TypeError('network'))).toBe(true);
    expect(calendarRetry(0, new StaleCalendarResponseError())).toBe(false);
  });
});

describe('epoch', () => {
  beforeEach(() => useCalendarSession.setState({ epoch: 0, blocked: false }));
  test('response from previous session generation is discarded', async () => {
    let resolve!: (v: string) => void;
    const p = withEpoch(() => new Promise<string>((r) => { resolve = r; }));
    useCalendarSession.getState().bump();
    resolve('old member data');
    await expect(p).rejects.toBeInstanceOf(StaleCalendarResponseError);
  });
  test('same generation passes', async () => {
    await expect(withEpoch(async () => 1)).resolves.toBe(1);
  });
});

describe('invalidation and 401', () => {
  beforeEach(() => useCalendarSession.setState({ epoch: 0, blocked: false }));

  test('invalidates only own calendar prefix', async () => {
    useAuthStore.setState({ member: { memberId: 1, name: 'a', email: 'a', role: 'ROLE_USER' } });
    const qc = new QueryClient();
    qc.setQueryData(['dashboard', 'calendar', 1, 0, 'range'], { ok: 1 });
    qc.setQueryData(['dashboard', 'calendar', 2, 0, 'range'], { ok: 2 });
    invalidateOwnCalendar(qc);
    await Promise.resolve();
    expect(qc.getQueryState(['dashboard', 'calendar', 1, 0, 'range'])?.isInvalidated).toBe(true);
    expect(qc.getQueryState(['dashboard', 'calendar', 2, 0, 'range'])?.isInvalidated).toBe(false);
  });

  test('final 401 clears calendar cache, logs out and redirects once (single-flight)', async () => {
    const logout = jest.fn().mockResolvedValue(undefined);
    useAuthStore.setState({ logout });
    const qc = new QueryClient();
    qc.setQueryData(['dashboard', 'calendar', 1, 0, 'summary'], { secret: true });
    const redirect = jest.fn();
    const a = handleCalendarUnauthorized(qc, redirect);
    const b = handleCalendarUnauthorized(qc, redirect);
    expect(qc.getQueryData(['dashboard', 'calendar', 1, 0, 'summary'])).toBeUndefined();
    expect(useCalendarSession.getState().blocked).toBe(true);
    await Promise.all([a, b]);
    expect(logout).toHaveBeenCalledTimes(1);
    expect(redirect).toHaveBeenCalledTimes(1);
    expect(redirect).toHaveBeenCalledWith('/login');
  });
});
