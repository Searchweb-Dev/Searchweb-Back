import { useEffect, useRef } from 'react';
import { create, type StoreApi, type UseBoundStore } from 'zustand';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api/fetchClient';
import { useAuthStore } from '@/lib/store/authStore';
import { loginPath } from '@/i18n/config';
import { getTargetLocale } from '@/i18n/localeStore';

/**
 * 보호 데이터 조회 세션 (기술 설계 7.2절 A안 공통 모듈, 8.3·8.4절).
 * - 세대(epoch): 로그아웃·계정 교체·403·최종 401 때 올려 이전 세대 응답을 캐시·화면에 쓰지 않는다.
 * - blocked: 최종 401 처리 중(보호 데이터 렌더 차단).
 * - denied: 서버 403 표시. 로그아웃·재로그인·앱 재초기화 때 해제된다.
 * 달력(lib/calendar/session.ts)은 기존 코드를 유지하고 후속 작업에서 이 모듈로 옮긴다.
 */
export interface ProtectedSessionState {
  epoch: number;
  blocked: boolean;
  denied: boolean;
  bump: () => void;
  block: () => void;
  unblock: () => void;
  deny: () => void;
  reset: () => void;
}

export class StaleProtectedResponseError extends Error {
  constructor() {
    super('stale protected response');
    this.name = 'StaleProtectedResponseError';
  }
}

const NO_RETRY_STATUS = new Set([400, 401, 403, 404]);

/** 400·401·403·404·그 외 4xx 재시도 0회, 네트워크·5xx 1회. */
export function protectedRetry(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status !== undefined && NO_RETRY_STATUS.has(error.status)) return false;
  if (error instanceof ApiError && error.status !== undefined && error.status < 500) return false;
  if (error instanceof Error && error.name === 'StaleProtectedResponseError') return false;
  return failureCount < 1;
}

export function isStatus(error: unknown, status: number): boolean {
  return error instanceof ApiError && error.status === status;
}

export interface ProtectedSession {
  /** 쿼리 키 접두사 첫 요소(예: 'admin'). */
  prefix: string;
  useSession: UseBoundStore<StoreApi<ProtectedSessionState>>;
  /** 요청 시작 세대와 응답 처리 세대가 다르거나 차단 중이면 폐기. */
  withEpoch: <T>(run: () => Promise<T>) => Promise<T>;
  /** 최종 401: 차단 → 취소 → 제거 → logout → redirect, single-flight. */
  handleUnauthorized: (queryClient: QueryClient, redirect: (path: string) => void) => Promise<void>;
  /** 403: 세대 증가·취소·제거 + 서버 거부 표시. */
  handleForbidden: (queryClient: QueryClient) => void;
  /** 로그아웃·계정 교체 감지 훅. */
  useSessionWatcher: () => void;
}

export function createProtectedSession(prefix: string): ProtectedSession {
  const useSession = create<ProtectedSessionState>((set) => ({
    epoch: 0,
    blocked: false,
    denied: false,
    bump: () => set((s) => ({ epoch: s.epoch + 1 })),
    block: () => set({ blocked: true }),
    unblock: () => set({ blocked: false }),
    deny: () => set({ denied: true }),
    reset: () => set((s) => ({ epoch: s.epoch + 1, blocked: false, denied: false })),
  }));

  async function withEpoch<T>(run: () => Promise<T>): Promise<T> {
    const started = useSession.getState().epoch;
    const result = await run();
    const now = useSession.getState();
    if (now.epoch !== started || now.blocked) {
      throw new StaleProtectedResponseError();
    }
    return result;
  }

  function purge(queryClient: QueryClient) {
    void queryClient.cancelQueries({ queryKey: [prefix] });
    queryClient.removeQueries({ queryKey: [prefix] });
  }

  let inFlight: Promise<void> | null = null;

  function handleUnauthorized(queryClient: QueryClient, redirect: (path: string) => void): Promise<void> {
    if (inFlight) return inFlight;
    const s = useSession.getState();
    s.block();
    s.bump();
    purge(queryClient);
    inFlight = (async () => {
      try {
        await useAuthStore.getState().logout();
      } finally {
        redirect(loginPath(getTargetLocale()));
        inFlight = null;
      }
    })();
    return inFlight;
  }

  function handleForbidden(queryClient: QueryClient) {
    const s = useSession.getState();
    if (s.denied) return;
    s.bump();
    s.deny();
    purge(queryClient);
  }

  function useSessionWatcher() {
    const queryClient = useQueryClient();
    const memberId = useAuthStore((st) => st.member?.memberId ?? null);
    const accessToken = useAuthStore((st) => st.accessToken);
    const prev = useRef<{ memberId: number | null; hasToken: boolean } | null>(null);
    useEffect(() => {
      const now = { memberId, hasToken: accessToken !== null };
      const before = prev.current;
      prev.current = now;
      if (!before) return;
      const loggedOut = (before.memberId !== null && now.memberId === null) || (before.hasToken && !now.hasToken);
      const switched = now.memberId !== null && before.memberId !== now.memberId;
      if (loggedOut || switched) {
        purge(queryClient);
        const s = useSession.getState();
        s.bump();
        // 최종 401 처리 중 차단은 로그인 이동까지 유지, 계정 교체면 해제
        if (switched) s.reset();
      }
    }, [memberId, accessToken, queryClient]);
  }

  return { prefix, useSession, withEpoch, handleUnauthorized, handleForbidden, useSessionWatcher };
}

/** 관리자 화면 조회 세션(사이드바 메뉴 숨김과 화면이 같은 표시를 본다). */
export const adminSession = createProtectedSession('admin');

// 로그아웃·재로그인·앱 재초기화 때 서버 거부 표시를 해제한다(설계 8.2절 3번).
useAuthStore.subscribe((state, prev) => {
  const loggedOut = prev.isAuthenticated && !state.isAuthenticated;
  const relogin = !prev.isAuthenticated && state.isAuthenticated;
  const switched = state.member?.memberId !== prev.member?.memberId && state.member != null;
  if (loggedOut || relogin || switched) {
    const s = adminSession.useSession.getState();
    if (relogin || switched) {
      if (s.denied || s.blocked) s.reset();
    } else if (s.denied) {
      // 로그아웃: 서버 거부 표시만 해제(최종 401 처리 중의 차단은 로그인 이동까지 유지)
      adminSession.useSession.setState({ denied: false });
    }
  }
});
