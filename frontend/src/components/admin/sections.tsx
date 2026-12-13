'use client';

import type { UseQueryResult } from '@tanstack/react-query';
import { Activity, ChartLine } from 'lucide-react';
import { cn } from '@/lib/utils';
import { HelpTip, tidyTipText } from '@/components/ui/HelpTip';
import { Notice, TEXT_SUB } from '@/components/ui/notice';
import { Skeleton } from '@/components/ui/Skeleton';
import type { AdminActivation, AdminOverview, AdminPeriod, PeriodDays, Rate, SevenDayRate } from '@/lib/types/admin';
import { AreaError, GroupLabel, PeriodSegment, SectionHeader, StatCard, StatCardSkeleton } from './parts';
import { AccessLegend, DailyChart } from './DailyChart';
import { SURFACE } from './tokens';
import { T, accessHelp } from './texts';
import { formatCount, formatMinute, formatPercent, hhmm } from './format';

/** 영역 표시 상태: 골격 / 오류 / 데이터. 새로고침 중이거나 다시 시도 중이면 골격. */
export type AreaView<T> = { kind: 'skeleton' } | { kind: 'error'; retrying: boolean } | { kind: 'data'; data: T };

export function areaView<T>(q: UseQueryResult<T, unknown>, forceSkeleton: boolean): AreaView<T> {
  if (forceSkeleton || q.isPending) return { kind: 'skeleton' };
  if (q.isError) return q.isFetching ? { kind: 'skeleton' } : { kind: 'error', retrying: false };
  return { kind: 'data', data: q.data as T };
}

// ---------------- ① 현재 현황 ----------------

export function OverviewSection({ view, onRetry }: { view: AreaView<AdminOverview>; onRetry: () => void }) {
  return (
    <section aria-labelledby="admin-overview-title" className="mb-[18px]" data-testid="area-overview">
      <SectionHeader id="admin-overview-title" icon={Activity} title={T.overviewSection} help={T.overviewHelp} />
      {view.kind === 'error' ? (
        <AreaError text={T.areaFail.overview} onRetry={onRetry} retrying={view.retrying} testId="error-overview" />
      ) : (
        <div className="grid grid-cols-2 gap-3 @min-[730px]/admin:grid-cols-3 @min-[1060px]/admin:grid-cols-5">
          {view.kind === 'skeleton'
            ? Array.from({ length: 5 }, (_, i) => <StatCardSkeleton key={i} className={i === 0 ? 'col-span-2 @min-[730px]/admin:col-span-1' : undefined} />)
            : <OverviewCards o={view.data} />}
        </div>
      )}
    </section>
  );
}

function OverviewCards({ o }: { o: AdminOverview }) {
  const r = o.collectionStartedAt ? formatMinute(o.collectionStartedAt) : null;
  const a = o.activeMembers;
  return (
    <>
      <StatCard testId="card-total" className="col-span-2 @min-[730px]/admin:col-span-1" icon="group" label={T.totalMembers} help={T.totalMembersHelp} value={formatCount(o.totalMembers)} unit="명" />
      <StatCard testId="card-kept" icon="bookmark" label={T.keptLinks} help={T.keptLinksHelp} value={formatCount(o.keptLinks)} unit="개" />
      <StatCard
        testId="card-today"
        icon="today"
        label={T.today}
        help={tidyTipText(accessHelp(`${o.today} 00:00 ~ ${hhmm(o.asOf)} KST`, r))}
        value={a.today.count === null ? null : formatCount(a.today.count)}
        unit="명"
      />
      <StatCard
        testId="card-7"
        icon="date_range"
        label={T.last7}
        help={tidyTipText(accessHelp(`${a.last7Days.from} ~ ${a.last7Days.to}`, r))}
        value={a.last7Days.count === null ? null : formatCount(a.last7Days.count)}
        unit="명"
      />
      <StatCard
        testId="card-30"
        icon="calendar_month"
        label={T.last30}
        helpAlign="end"
        help={tidyTipText(accessHelp(`${a.last30Days.from} ~ ${a.last30Days.to}`, r, ' — 그 이전 날짜는 세지 않음'))}
        value={a.last30Days.count === null ? null : formatCount(a.last30Days.count)}
        unit="명"
      />
    </>
  );
}

// ---------------- ②③ 기간 분석 ----------------

export function PeriodSection({ days, onDays, period, activation, onRetryPeriod, onRetryActivation }: {
  days: PeriodDays;
  onDays: (d: PeriodDays) => void;
  period: AreaView<AdminPeriod>;
  activation: AreaView<AdminActivation>;
  onRetryPeriod: () => void;
  onRetryActivation: () => void;
}) {
  const range = period.kind === 'data' ? period.data : activation.kind === 'data' ? activation.data : null;
  return (
    <section aria-labelledby="admin-period-title" className={cn(SURFACE, 'mb-[18px] p-3 @min-[730px]/admin:px-4 @min-[730px]/admin:pb-4 @min-[730px]/admin:pt-3.5')} data-testid="area-period">
      <SectionHeader
        id="admin-period-title"
        icon={ChartLine}
        title={T.periodSection}
        className="mb-3"
        extra={range ? (
          <span className={cn('whitespace-nowrap text-[12px] leading-4 tabular-nums', TEXT_SUB)} data-testid="period-range">{range.from} ~ {range.to}</span>
        ) : null}
        help={`KST · 오늘 포함 ${days}일. 선택 기간은 기간 지표·추이·활성화에만 적용`}
        right={<PeriodSegment value={days} onChange={onDays} />}
      />
      <div className="mb-3 grid gap-4 @min-[1300px]/admin:grid-cols-2">
        {/* 2열 배치(1920)에서 같은 줄 카드 높이를 맞춘다(인계서 §1.3: 기간 지표 카드 = 활성화 카드 높이) — 열을 세로 flex 로, 카드 그리드는 남은 높이를 채움 */}
        <div className="flex flex-col">
          <GroupLabel text={T.periodGroup} />
          {period.kind === 'error' ? (
            <AreaError text={T.areaFail.period} onRetry={onRetryPeriod} retrying={period.retrying} testId="error-period" />
          ) : (
            <div className="grid flex-1 grid-cols-2 gap-3">
              {period.kind === 'skeleton' ? (
                <><StatCardSkeleton /><StatCardSkeleton /></>
              ) : (
                <>
                  <StatCard testId="card-new" icon="person_add" label={T.newMembers} help={T.newMembersHelp} value={formatCount(period.data.newMembers)} unit="명" />
                  <StatCard testId="card-saves" icon="bookmark_add" label={T.saves} help={T.savesHelp} value={formatCount(period.data.saves)} unit="회" />
                </>
              )}
            </div>
          )}
        </div>
        <div className="flex flex-col">
          <GroupLabel text={T.activationGroup} help={T.activationGroupHelp} />
          {activation.kind === 'error' ? (
            <AreaError text={T.areaFail.activation} onRetry={onRetryActivation} retrying={activation.retrying} testId="error-activation" />
          ) : (
            <div className="grid flex-1 gap-3 @min-[730px]/admin:grid-cols-2">
              {activation.kind === 'skeleton' ? (
                <><StatCardSkeleton /><StatCardSkeleton /></>
              ) : (
                <>
                  <RateCard testId="card-first" icon="flag" label={T.firstSave} help={T.firstSaveHelp} rate={activation.data.firstSave} />
                  <RateCard testId="card-seven" icon="timer" label={T.sevenDay} help={T.sevenDayHelp} helpAlign="end" rate={activation.data.sevenDaySave} />
                </>
              )}
            </div>
          )}
        </div>
      </div>
      {period.kind === 'data' && period.data.noData && (
        <Notice tone="info" className="mb-2" testId="period-nodata">{T.noData}</Notice>
      )}
      {period.kind !== 'error' && (
        <div className="grid gap-3 @min-[730px]/admin:grid-cols-3">
          {period.kind === 'skeleton' ? (
            Array.from({ length: 3 }, (_, i) => (
              <div key={i} className={cn(SURFACE, 'px-3.5 pb-2.5 pt-3')} data-testid="chart-skeleton">
                <Skeleton className="mb-3.5 h-3 w-2/5" />
                <Skeleton className="h-[170px] w-full" />
              </div>
            ))
          ) : (
            <Charts p={period.data} />
          )}
        </div>
      )}
    </section>
  );
}

function Charts({ p }: { p: AdminPeriod }) {
  const r = p.collectionStartedAt ? formatMinute(p.collectionStartedAt) : null;
  const accessHelpText = r
    ? `관리자 제외 · 접속 기록 시작(${r} KST) 전 날짜는 그리지 않음`
    : '관리자 제외 · 접속 기록이 아직 시작되지 않았습니다';
  return (
    <>
      <DailyChart
        testId="chart-signups" title={T.chartSignups} help={T.chartSignupsHelp} kind="bar" label="신규 가입" unit="명"
        points={p.daily.map((d) => ({ date: d.date, value: d.newMembers }))}
        today={p.to} asOf={p.asOf} collectionStartedAt={p.collectionStartedAt}
      />
      <DailyChart
        testId="chart-access" title={T.chartAccess}
        help={<>{tidyTipText(accessHelpText)}<AccessLegend /></>}
        kind="line" label="접속자(관리자 제외)" unit="명"
        points={p.daily.map((d) => ({ date: d.date, value: d.access.count, state: d.access.state }))}
        today={p.to} asOf={p.asOf} collectionStartedAt={p.collectionStartedAt}
      />
      <DailyChart
        testId="chart-saves" title={T.chartSaves} help={T.chartSavesHelp} helpAlign="end" kind="bar" label="저장 횟수(삭제 포함)" unit="회"
        points={p.daily.map((d) => ({ date: d.date, value: d.saves }))}
        today={p.to} asOf={p.asOf} collectionStartedAt={p.collectionStartedAt}
      />
    </>
  );
}

function RateCard({ icon, label, help, helpAlign, rate, testId }: {
  icon: string; label: string; help: string; helpAlign?: 'start' | 'end'; rate: Rate | SevenDayRate; testId: string;
}) {
  const waiting = 'waiting' in rate ? rate.waiting : 0;
  if (rate.ratePercent === null) {
    const reason = rate.emptyReason === 'WAITING'
      ? (
        <span className="mt-2 flex items-center justify-between gap-2 text-[11.5px] leading-4" data-testid={`${testId}-reason`}>
          <span className={TEXT_SUB}>관찰 대기 {formatCount(waiting)}명</span>
          <HelpTip align="end" content={`가입 후 7일이 지난 회원이 아직 없습니다(관찰 대기 ${formatCount(waiting)}명)`} />
        </span>
      )
      : <span className={cn('mt-2 block text-[11.5px] leading-4', TEXT_SUB)} data-testid={`${testId}-reason`}>{T.noSignups}</span>;
    return <StatCard testId={testId} icon={icon} label={label} help={help} helpAlign={helpAlign} value={null} below={reason} />;
  }
  const pct = rate.denominator > 0 ? (rate.numerator / rate.denominator) * 100 : 0;
  return (
    <StatCard
      testId={testId}
      icon={icon}
      label={label}
      help={help}
      helpAlign={helpAlign}
      value={formatPercent(rate.ratePercent)}
      below={(
        <>
          <span className={cn('mt-3 block text-[12px] font-semibold leading-4 tabular-nums', TEXT_SUB)} data-testid={`${testId}-fraction`}>
            {formatCount(rate.numerator)} / {formatCount(rate.denominator)}명
          </span>
          <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full border border-gray-200 bg-zinc-100 dark:border-white/8 dark:bg-white/5" aria-hidden="true">
            <span className="block h-full rounded-full bg-primary dark:bg-violet-500" style={{ width: `${pct}%` }} />
          </span>
        </>
      )}
    >
      {waiting > 0 && (
        <span
          title={T.waitingBadgeTitle}
          className={cn('inline-flex h-5 items-center rounded-full border border-gray-200 bg-zinc-100 px-[7px] text-[10.5px] font-semibold leading-[14px] dark:border-white/8 dark:bg-white/5', TEXT_SUB)}
          data-testid={`${testId}-waiting`}
        >
          대기 {formatCount(waiting)}명
        </span>
      )}
    </StatCard>
  );
}
