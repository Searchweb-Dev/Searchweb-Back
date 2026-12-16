import { useInfiniteQuery, useQuery, type QueryClient } from '@tanstack/react-query';
import { ApiError, fetchClient } from './fetchClient';
import type {
  CalendarDayFolders,
  CalendarDayLinks,
  CalendarRange,
  CalendarSummary,
} from '@/lib/types/calendar';
import { validateSummary } from '@/lib/calendar/weekSummary';
import { useCalendarSession, withEpoch } from '@/lib/calendar/session';
import { useAuthStore } from '@/lib/store/authStore';
import { loginPath } from '@/i18n/config';
import { getTargetLocale } from '@/i18n/localeStore';

/**
 * 대시보드 달력 API (설계 2절·4.3절).
 * 키 공통 접두사 ['dashboard','calendar',memberId,sessionEpoch], staleTime 0,
 * 400/401/403/404 는 재시도 0회, 네트워크/5xx 만 최대 1회, placeholderData 미사용.
 */
const BASE = '/api/dashboard/calendar';

export function calendarKeyPrefix(memberId: number | undefined | null, epoch: number) {
  return ['dashboard', 'calendar', memberId ?? null, epoch] as const;
}

/** 본인 달력 전체 무효화용 접두사(세대 무관). */
export function calendarMemberPrefix(memberId: number | undefined | null) {
  return ['dashboard', 'calendar', memberId ?? null] as const;
}

const NO_RETRY_STATUS = new Set([400, 401, 403, 404]);

export function calendarRetry(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status !== undefined && NO_RETRY_STATUS.has(error.status)) return false;
  if (error instanceof ApiError && error.status !== undefined && error.status < 500) return false;
  if (error instanceof Error && (error.name === 'StaleCalendarResponseError' || error.name === 'SummaryIncompleteError')) {
    return false;
  }
  return failureCount < 1;
}

export function isStatus(error: unknown, status: number): boolean {
  return error instanceof ApiError && error.status === status;
}

function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  return withEpoch(() => fetchClient<T>(path, { signal }));
}

function qs(params: Record<string, string | number | null | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== null && v !== undefined && v !== '') sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

function useCommon() {
  const memberId = useAuthStore((s) => s.member?.memberId);
  const epoch = useCalendarSession((s) => s.epoch);
  const blocked = useCalendarSession((s) => s.blocked);
  return { memberId, epoch, blocked, prefix: calendarKeyPrefix(memberId, epoch) };
}

export function useCalendarRange(enabled: boolean) {
  const { prefix, blocked, memberId } = useCommon();
  return useQuery({
    queryKey: [...prefix, 'range'],
    queryFn: ({ signal }) => get<CalendarRange>(`${BASE}/range`, signal),
    enabled: enabled && !blocked && memberId != null,
    staleTime: 0,
    retry: calendarRetry,
    refetchOnWindowFocus: true,
  });
}

export function useCalendarSummary(params: { from: string; to: string; q: string; today: string } | null) {
  const { prefix, blocked } = useCommon();
  return useQuery({
    queryKey: [...prefix, 'summary', params],
    queryFn: async ({ signal }) => {
      const p = params!;
      const data = await get<CalendarSummary>(`${BASE}/summary${qs({ from: p.from, to: p.to, query: p.q })}`, signal);
      return validateSummary(data, p.from, p.to);
    },
    enabled: params !== null && !blocked,
    staleTime: 0,
    retry: calendarRetry,
  });
}

export function useCalendarFolders(params: { date: string; q: string; today: string } | null) {
  const { prefix, blocked } = useCommon();
  return useQuery({
    queryKey: [...prefix, 'folders', params],
    queryFn: ({ signal }) =>
      get<CalendarDayFolders>(`${BASE}/days/${params!.date}/folders${qs({ query: params!.q })}`, signal),
    enabled: params !== null && !blocked,
    staleTime: 0,
    retry: calendarRetry,
  });
}

export function useCalendarLinks(params: { date: string; q: string; folderId: number | null; today: string; listEpoch?: number } | null) {
  const { prefix, blocked } = useCommon();
  return useInfiniteQuery({
    queryKey: [...prefix, 'links', params],
    initialPageParam: null as string | null,
    queryFn: ({ signal, pageParam }) =>
      get<CalendarDayLinks>(
        `${BASE}/days/${params!.date}/links${qs({ query: params!.q, folderId: params!.folderId, cursor: pageParam })}`,
        signal,
      ),
    getNextPageParam: (last) => (last.hasMore ? last.nextCursor : undefined),
    enabled: params !== null && !blocked,
    staleTime: 0,
    retry: calendarRetry,
  });
}

let authFailureInFlight: Promise<void> | null = null;

/**
 * 최종 401: 보호 데이터 렌더 차단 → 진행 중 요청 취소 → 달력 query 제거 → 기존 logout → /login.
 * 여러 영역이 동시에 401 을 받아도 1회만 실행(single-flight).
 */
export function handleCalendarUnauthorized(queryClient: QueryClient, redirect: (path: string) => void): Promise<void> {
  if (authFailureInFlight) return authFailureInFlight;
  const session = useCalendarSession.getState();
  session.block();
  session.bump();
  void queryClient.cancelQueries({ queryKey: ['dashboard', 'calendar'] });
  queryClient.removeQueries({ queryKey: ['dashboard', 'calendar'] });
  authFailureInFlight = (async () => {
    try {
      await useAuthStore.getState().logout();
    } finally {
      redirect(loginPath(getTargetLocale()));
      authFailureInFlight = null;
    }
  })();
  return authFailureInFlight;
}

/** 본인 저장/수정/삭제 성공 후 본인 달력만 무효화. 실패해도 저장 성공을 뒤집지 않는다. */
export function invalidateOwnCalendar(queryClient: QueryClient): void {
  try {
    const memberId = useAuthStore.getState().member?.memberId;
    if (memberId == null) return;
    void queryClient.invalidateQueries({ queryKey: calendarMemberPrefix(memberId) }).catch(() => undefined);
  } catch {
    // 비차단
  }
}
