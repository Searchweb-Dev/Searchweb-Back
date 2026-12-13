'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { cn } from '@/lib/utils';
import { Notice } from '@/components/ui/notice';
import { useAuthStore } from '@/lib/store/authStore';
import { adminSession, isStatus } from '@/lib/query/protectedSession';
import { useAdminActivation, useAdminMembers, useAdminOverview, useAdminPeriod } from '@/lib/api/adminApi';
import { useElementWidth } from '@/lib/hooks/useElementWidth';
import type { MemberQuery, PeriodDays } from '@/lib/types/admin';
import { PageHeader, type ClockState } from './PageHeader';
import { ForbiddenState } from './parts';
import { OverviewSection, PeriodSection, areaView } from './sections';
import { INITIAL_QUERY, MemberSection } from './MemberSection';
import { BUTTON_28, PAGE_BG } from './tokens';
import { T } from './texts';
import { latestIso } from './format';

/**
 * 관리자 이용자 현황 화면 (기술 설계 8절).
 * 진입 순서: AuthProvider 초기화(기존 로딩) → 미인증 /login(기존) → 비관리자 즉시 권한 없음(요청 없음)
 * → 관리자: 머리 + 네 영역 골격 → 네 API 동시 요청. 403 → 권한 없음(메뉴 숨김), 최종 401 → logout·/login(골격 유지).
 */
export function AdminDashboard() {
  const role = useAuthStore((s) => s.member?.role);
  const denied = adminSession.useSession((s) => s.denied);
  adminSession.useSessionWatcher();

  if (role !== 'ROLE_ADMIN' || denied) {
    return (
      <div className={cn('h-full overflow-y-auto', PAGE_BG)}>
        <ForbiddenState />
      </div>
    );
  }
  return <AdminScreen />;
}

function AdminScreen() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const blocked = adminSession.useSession((s) => s.blocked);
  const [days, setDays] = useState<PeriodDays>(30);
  const [memberQuery, setMemberQuery] = useState<MemberQuery>(INITIAL_QUERY);
  const [refreshing, setRefreshing] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [prevAsOf, setPrevAsOf] = useState<string | null>(null);
  const [bodyRef, bodyWidth] = useElementWidth<HTMLDivElement>();

  const overview = useAdminOverview(true);
  const period = useAdminPeriod(days, true);
  const activation = useAdminActivation(days, true);
  const members = useAdminMembers(memberQuery, true);
  const all = [overview, period, activation, members];

  // 403 → 권한 없음(서버 거부 표시), 최종 401 → 로그인 복귀. 401 이 섞이면 401 우선.
  const errors = all.map((q) => q.error);
  const has401 = errors.some((e) => isStatus(e, 401));
  const has403 = errors.some((e) => isStatus(e, 403));
  useEffect(() => {
    if (has401) void adminSession.handleUnauthorized(queryClient, (p) => router.push(p));
    else if (has403) adminSession.handleForbidden(queryClient);
  }, [has401, has403, queryClient, router]);

  // 기간 전환 로딩(새로고침 비활성)
  useEffect(() => {
    if (switching && !period.isFetching && !activation.isFetching) setSwitching(false);
  }, [switching, period.isFetching, activation.isFetching]);

  const asOfs = [overview, period, activation, members].map((q) => (q.isSuccess && !q.isFetching ? q.data?.asOf : null));
  const latest = latestIso(asOfs);
  useEffect(() => {
    if (latest) setPrevAsOf((p) => (p && p > latest ? p : latest));
  }, [latest]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.allSettled([overview.refetch(), period.refetch(), activation.refetch(), members.refetch()]);
    } finally {
      setRefreshing(false);
    }
  }, [overview, period, activation, members]);

  const onDays = (d: PeriodDays) => {
    if (d === days) return;
    setSwitching(true);
    setDays(d);
  };

  const allFailed = all.every((q) => q.isError && !q.isFetching);
  const allLoading = refreshing || all.every((q) => q.isPending || q.isFetching);
  const clock: ClockState = allFailed
    ? { kind: 'failed' }
    : allLoading || !latest
      ? { kind: 'loading', previous: prevAsOf }
      : { kind: 'asOf', asOf: latest };

  const skeletonAll = blocked || has401;
  const narrow = bodyWidth === null ? null : bodyWidth < 730;

  return (
    <div className={cn('@container/page h-full overflow-y-auto', PAGE_BG)} data-testid="admin-scroll" data-admin-scroll="">
      <div
        ref={bodyRef}
        data-testid="admin-body"
        className="@container/admin mx-auto w-full max-w-[1440px] px-3 pb-[104px] pt-3.5 min-[641px]:px-4 min-[641px]:pt-4 tablet-lg:px-7 tablet-lg:pb-8 tablet-lg:pt-5"
      >
        <PageHeader clock={clock} onRefresh={onRefresh} refreshDisabled={refreshing || switching || skeletonAll} />
        {allFailed && !skeletonAll ? (
          <Notice
            tone="error"
            className="px-3.5 py-3"
            title={T.allFail}
            testId="all-fail"
            action={<button type="button" className={BUTTON_28} onClick={onRefresh}>{T.retry}</button>}
          />
        ) : (
          <>
            <OverviewSection view={areaView(overview, refreshing || skeletonAll)} onRetry={() => void overview.refetch()} />
            <PeriodSection
              days={days}
              onDays={onDays}
              period={areaView(period, refreshing || skeletonAll)}
              activation={areaView(activation, refreshing || skeletonAll)}
              onRetryPeriod={() => void period.refetch()}
              onRetryActivation={() => void activation.refetch()}
            />
            <MemberSection
              query={memberQuery}
              setQuery={(fn) => setMemberQuery(fn)}
              result={{
                data: members.data,
                isPending: members.isPending,
                isFetching: members.isFetching,
                isError: members.isError,
                refetch: () => void members.refetch(),
              }}
              refreshing={refreshing || skeletonAll}
              narrow={narrow}
              releaseKey={days}
            />
          </>
        )}
      </div>
    </div>
  );
}
