/** 토큰 갱신 실패 처리 (C5): 서버가 거절했을 때만 로그아웃하고, 서버 오류나 연결 실패면 로그인을 유지한다. */
import { ApiError, fetchClient } from './fetchClient';
import { useAuthStore } from '@/lib/store/authStore';

const realFetch = global.fetch;
const logout = jest.fn(async () => {});
const reply = (status: number, body: unknown = {}) => ({ ok: status < 400, status, text: async () => JSON.stringify(body), json: async () => body });

let refresh: () => unknown;
let calls: string[];

beforeEach(() => {
  calls = [];
  logout.mockClear();
  useAuthStore.setState({ accessToken: 'old', isAuthenticated: true, logout });
  global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
    calls.push(url);
    if (url.endsWith('/api/auth/refresh')) return refresh();
    const token = new Headers(init?.headers).get('Authorization');
    return token === 'Bearer new' ? reply(200, { success: true, data: 'ok' }) : reply(401);
  }) as never;
});
afterEach(() => { global.fetch = realFetch; });

test.each([
  ['500', () => reply(500)],
  ['502', () => reply(502)],
  ['429', () => reply(429)],
  ['연결 실패', () => { throw new TypeError('Failed to fetch'); }],
])('갱신 %s → 로그인 유지, 오류 전달, 다음 요청은 이어서 성공', async (_name, impl) => {
  refresh = impl;
  const error = await fetchClient('/api/x').catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ApiError);
  // 401이나 AUTH_EXPIRED면 화면들이 만료로 보고 로그아웃한다
  expect(error).toMatchObject({ status: 503, code: 'C006' });
  expect(logout).not.toHaveBeenCalled();
  expect(useAuthStore.getState()).toMatchObject({ accessToken: 'old', isAuthenticated: true });

  refresh = () => reply(200, { data: { accessToken: 'new' } });
  await expect(fetchClient('/api/x')).resolves.toBe('ok');
});

// jsdom은 화면 이동을 지원하지 않아 이동 자체는 확인하지 않는다(콘솔 오류만 막는다)
test.each([401, 403])('갱신 %s → 로그아웃', async (status) => {
  const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  refresh = () => reply(status);
  await expect(fetchClient('/api/x')).rejects.toMatchObject({ status: 401, code: 'AUTH_EXPIRED' });
  expect(logout).toHaveBeenCalledTimes(1);
  consoleError.mockRestore();
});

test('동시에 만료돼도 갱신은 한 번만 요청한다', async () => {
  refresh = () => reply(200, { data: { accessToken: 'new' } });
  await Promise.all([fetchClient('/api/a'), fetchClient('/api/b')]);
  expect(calls.filter((url) => url.endsWith('/api/auth/refresh'))).toHaveLength(1);
});
