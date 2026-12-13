import { useQuery } from '@tanstack/react-query';
import { fetchClient } from './fetchClient';
import { adminSession, protectedRetry } from '@/lib/query/protectedSession';
import { useAuthStore } from '@/lib/store/authStore';
import type {
  AdminActivation,
  AdminMemberPage,
  AdminOverview,
  AdminPeriod,
  MemberQuery,
  PeriodDays,
} from '@/lib/types/admin';

/**
 * 관리자 이용자 현황 API (기술 설계 5·8.3절).
 * 키 접두사 ['admin', memberId, epoch], staleTime 0, 창 포커스 자동 재조회 없음, placeholderData 미사용.
 * 회원 목록은 검색어가 주소에 남지 않도록 POST 본문으로 보낸다. 검색값을 콘솔·분석 도구로 보내지 않는다.
 */
const BASE = '/api/admin';

export function adminKeyPrefix(memberId: number | null | undefined, epoch: number) {
  return ['admin', memberId ?? null, epoch] as const;
}

function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  return adminSession.withEpoch(() => fetchClient<T>(path, init));
}

export const adminApi = {
  overview: (signal?: AbortSignal) => call<AdminOverview>(`${BASE}/overview`, { signal }),
  period: (days: PeriodDays, signal?: AbortSignal) => call<AdminPeriod>(`${BASE}/period?days=${days}`, { signal }),
  activation: (days: PeriodDays, signal?: AbortSignal) =>
    call<AdminActivation>(`${BASE}/activation?days=${days}`, { signal }),
  members: (q: MemberQuery, signal?: AbortSignal) =>
    call<AdminMemberPage>(`${BASE}/members/search`, {
      method: 'POST',
      signal,
      body: JSON.stringify({
        query: q.query || null,
        scope: q.scope,
        filters: q.filters,
        sort: q.sort,
        page: q.page,
      }),
    }),
};

function useCommon(enabled: boolean) {
  const memberId = useAuthStore((s) => s.member?.memberId);
  const epoch = adminSession.useSession((s) => s.epoch);
  const blocked = adminSession.useSession((s) => s.blocked);
  const denied = adminSession.useSession((s) => s.denied);
  return {
    prefix: adminKeyPrefix(memberId, epoch),
    enabled: enabled && memberId != null && !blocked && !denied,
  };
}

// gcTime 0: 관찰이 끝난 키(이전 기간·이전 목록 조건)의 캐시를 바로 지워, 되돌아가도 이전 값 대신 로딩을 보인다(8.3절).
const COMMON = { staleTime: 0, gcTime: 0, retry: protectedRetry, refetchOnWindowFocus: false } as const;

export function useAdminOverview(enabled: boolean) {
  const c = useCommon(enabled);
  return useQuery({
    queryKey: [...c.prefix, 'overview'],
    queryFn: ({ signal }) => adminApi.overview(signal),
    enabled: c.enabled,
    ...COMMON,
  });
}

export function useAdminPeriod(days: PeriodDays, enabled: boolean) {
  const c = useCommon(enabled);
  return useQuery({
    queryKey: [...c.prefix, 'period', days],
    queryFn: ({ signal }) => adminApi.period(days, signal),
    enabled: c.enabled,
    ...COMMON,
  });
}

export function useAdminActivation(days: PeriodDays, enabled: boolean) {
  const c = useCommon(enabled);
  return useQuery({
    queryKey: [...c.prefix, 'activation', days],
    queryFn: ({ signal }) => adminApi.activation(days, signal),
    enabled: c.enabled,
    ...COMMON,
  });
}

/**
 * 조회에 쓰는 조건 (명세 4.2 검색 범위): 적용 검색어가 없으면 범위는 자리표시·버튼 표시에만 쓰고
 * 조회 키·본문에는 넣지 않는다(ALL 로 정규화) — 검색어 없이 범위만 바꾸면 다시 조회하지 않는다.
 */
export function effectiveMemberQuery(query: MemberQuery): MemberQuery {
  return query.query ? query : { ...query, scope: 'ALL' };
}

export function useAdminMembers(query: MemberQuery, enabled: boolean) {
  const c = useCommon(enabled);
  const effective = effectiveMemberQuery(query);
  return useQuery({
    queryKey: [...c.prefix, 'members', effective],
    queryFn: ({ signal }) => adminApi.members(effective, signal),
    enabled: c.enabled,
    ...COMMON,
  });
}
