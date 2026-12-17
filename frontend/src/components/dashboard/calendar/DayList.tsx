'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { buildGoogleFaviconUrl } from '@/lib/utils/favicon';
import type { CalendarDayFolders, CalendarLinkItem } from '@/lib/types/calendar';
import { type DateKey, kstTime } from '@/lib/calendar/kstDate';
import { formatDateKey, formatNumber } from '@/i18n/format';
import { useTranslations } from 'next-intl';
import { useCalendarI18n } from './calendarI18n';
import { displayQuery } from '@/lib/calendar/searchSummary';
import { FOCUS_RING, Notice, SMALL_BUTTON, TEXT_FAINT, TEXT_MUTED, TEXT_SUB } from './ui';

export type AreaStatus = 'loading' | 'error' | 'forbidden' | 'ok';

function Spinner({ label }: { label: string }) {
  return (
    <div className={cn('flex items-center justify-center gap-2 py-7 text-[12px] leading-4', TEXT_MUTED)}>
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-gray-200 border-t-violet-600 dark:border-white/[0.16] dark:border-t-violet-300" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

function RetryButton({ onClick, label, disabled }: { onClick: () => void; label?: string; disabled?: boolean }) {
  const tCommon = useTranslations('common');
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={SMALL_BUTTON}>
      {label ?? tCommon('retry')}
    </button>
  );
}

/** 목록 빈 화면 (인계서 §3.7): 아이콘 28 faint + 13px sub 문구, 위아래 28. */
function EmptyState({ icon, testId, children, action }: { icon: string; testId: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div data-testid={testId} className="flex flex-col items-center gap-2 py-7 text-center">
      <span aria-hidden="true" className={cn('material-symbols-outlined text-[28px]!', TEXT_FAINT)}>{icon}</span>
      <div className={cn('text-[13px] leading-[18px]', TEXT_SUB)}>{children}</div>
      {action}
    </div>
  );
}

/** 작업99 A안: 검색 결과 날짜 바로가기 입력(이미 받은 기간 집계로 계산, 최신순) */
export interface SearchJump {
  /** 표시 기간 단위(이 달 / 이 주) */
  scope: 'month' | 'week';
  days: { date: DateKey; count: number }[];
  /** 검색어·기간·선택 날짜가 바뀌면 펼침을 접힌 상태로 되돌리는 키(인계서 v1.3 §3) */
  resetKey: string;
  onPick: (date: DateKey) => void;
}

/** 바로가기는 최신 6개까지 보이고 7개 이상이면 `+K일 더 보기`/`접기`(인계서 v1.3-search §3) */
export const JUMP_LIMIT = 6;

/** 선택 날짜 0건 + 기간 결과 ≥ 1 (인계서 v1.3-search §0.1③④·§3) */
function SearchJumpEmpty({ date, query, jump, onClearQuery }: { date: DateKey; query: string; jump: SearchJump; onClearQuery: () => void }) {
  const { t, locale } = useCalendarI18n();
  const [expanded, setExpanded] = useState(false);
  const [prevKey, setPrevKey] = useState(jump.resetKey);
  if (prevKey !== jump.resetKey) { setPrevKey(jump.resetKey); setExpanded(false); }
  const overflow = jump.days.length > JUMP_LIMIT;
  const shown = expanded || !overflow ? jump.days : jump.days.slice(0, JUMP_LIMIT);
  const rest = jump.days.length - JUMP_LIMIT;
  return (
    <div data-testid="list-search-jump" className="flex flex-col items-center gap-2 px-3.5 py-7 text-center">
      <span aria-hidden="true" className={cn('material-symbols-outlined text-[28px]!', TEXT_FAINT)}>search_off</span>
      <strong className="max-w-full text-[14px] font-bold leading-5 text-text-main break-words">
        {t('noResultsOnDate', { date: formatDateKey(date, 'monthDay', locale), query: displayQuery(query) })}
      </strong>
      {/* 작업101: 검색 결과 없음 안내는 가격(margin-top) 5로 다시 수정. */}
      <span className={cn('mt-5 text-[12px] leading-4', TEXT_SUB)}>{t('jumpDates', { scope: jump.scope })}</span>
      <div data-testid="search-jump-list" data-expanded={expanded || undefined}
        className={cn('mb-1 flex max-w-full flex-wrap justify-center gap-1.5', expanded && 'dash-scroll max-h-[108px] overflow-y-auto')}>
        {shown.map((j) => (
          <button key={j.date} type="button" data-testid="search-jump" onClick={() => jump.onPick(j.date)}
            className={cn('inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-2.5 text-[12px] font-semibold leading-4 text-text-main hover:border-violet-600 hover:bg-violet-50 dark:border-white/[0.16] dark:bg-card-dark dark:hover:border-violet-400 dark:hover:bg-violet-600/[0.18]', FOCUS_RING)}>
            <span>{formatDateKey(j.date, 'listHeader', locale)}</span>
            <span className="h-[18px] min-w-[18px] rounded-full bg-violet-600 px-1.5 text-[11px] font-bold leading-[18px] text-white tabular-nums">
              {t('linkCount', { count: j.count })}
            </span>
          </button>
        ))}
        {overflow && (
          <button type="button" data-testid="search-jump-more" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)}
            className={cn('min-h-8 rounded-sm px-1 text-[11px] font-semibold leading-4 text-violet-700 underline dark:text-violet-300', FOCUS_RING)}>
            {expanded ? t('showLess') : t('moreDays', { count: rest })}
          </button>
        )}
      </div>
      <RetryButton onClick={onClearQuery} label={t('clearSearch')} />
    </div>
  );
}

export function FolderChips(props: {
  status: AreaStatus;
  data: CalendarDayFolders | undefined;
  selected: number | null;
  onSelect: (folderId: number | null) => void;
  onRetry: () => void;
  retrying: boolean;
}) {
  const { status, data, selected, onSelect, onRetry, retrying } = props;
  const { t, locale } = useCalendarI18n();
  const tFolder = useTranslations('folder');
  if (status === 'loading') {
    return (
      <div data-testid="chips-loading" className="flex gap-1.5" aria-hidden="true">
        <span className="h-7 w-16 animate-pulse rounded-full bg-gray-200 dark:bg-[#2a364d]" />
        <span className="h-7 w-20 animate-pulse rounded-full bg-gray-200 dark:bg-[#2a364d]" />
      </div>
    );
  }
  if (status === 'forbidden') {
    return <Notice tone="forbidden" testId="chips-forbidden">{t('chipsForbidden')}</Notice>;
  }
  if (status === 'error') {
    return (
      <Notice tone="error" testId="chips-error" action={<RetryButton onClick={onRetry} disabled={retrying} />}>
        {t('chipsError')}
      </Notice>
    );
  }
  if (!data || data.totalCount === 0) return null;
  const chip = (key: string, label: string, count: number, active: boolean, onClick: () => void) => (
    <button
      key={key}
      type="button"
      aria-pressed={active}
      title={label}
      onClick={onClick}
      className={cn(
        // R02: 긴 폴더 이름도 칩 영역 폭을 넘지 않게(max-w-full) 하고 이름만 말줄임. 전체 이름은 title·접근 이름으로 유지
        'inline-flex h-7 min-w-0 max-w-full shrink-0 items-center gap-[5px] whitespace-nowrap rounded-full border px-2 text-[12px] leading-3 transition-colors duration-150',
        FOCUS_RING,
        active
          ? 'border-violet-600 bg-violet-50 font-semibold text-violet-700 dark:border-violet-400 dark:bg-violet-600/[0.18] dark:text-violet-300'
          : 'border-gray-200 bg-gray-100 font-medium text-gray-600 hover:border-zinc-300 hover:bg-zinc-100 hover:text-text-main dark:border-white/8 dark:bg-[#273449] dark:text-slate-300 dark:hover:bg-white/5',
      )}
    >
      <span
        aria-hidden="true"
        className={cn('material-symbols-outlined text-[14px]!', !active && 'text-[#63636b] dark:text-text-sub')}
        style={active ? { fontVariationSettings: "'FILL' 1, 'wght' 400, 'GRAD' 0, 'opsz' 20" } : undefined}
      >folder</span>
      <span data-testid="chip-label" className="min-w-0 truncate">{label}</span>
      <span className={cn(
        'inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full px-[5px] pt-px text-[11px] font-bold leading-[11px] tabular-nums',
        active ? 'bg-violet-600 text-white' : 'bg-black/[0.07] dark:bg-white/12 dark:text-[#a5b1c2]',
      )}>{formatNumber(count, locale)}</span>
    </button>
  );
  return (
    <div data-testid="chips" role="group" aria-label={t('folderFilter')} className="flex min-w-0 max-h-16 flex-wrap gap-1.5 overflow-y-auto pr-1">
      {chip('all', t('allFolders'), data.totalCount, selected === null, () => onSelect(null))}
      {/* 미분류 표시명: ko는 기존 '미분류' 그대로, en은 Unsorted (명세 2.7절) */}
      {data.folders.map((f) => chip(String(f.folderId), f.folderType === 'UNORGANIZED' ? tFolder('unsorted') : f.folderName, f.count,
        selected === f.folderId, () => onSelect(f.folderId)))}
    </div>
  );
}

const MUTED = 'text-[#63636b] dark:text-text-sub';

function CardSiteIcon({ host, faviconUrl }: { host: string | null; faviconUrl: string | null }) {
  const [failed, setFailed] = useState(false);
  // 응답 faviconUrl 우선, 없으면 호스트 기반 (C08)
  const src = !failed ? (faviconUrl || (host ? buildGoogleFaviconUrl(`https://${host}`, 32) : null)) : null;
  return (
    <span data-testid="card-site-icon" aria-hidden="true"
      className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-[9px] border border-gray-200 bg-white p-1.5 dark:border-white/8">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" width={20} height={20} className="h-full w-full object-contain" onError={() => setFailed(true)} referrerPolicy="no-referrer" />
      ) : (
        <span className={cn('material-symbols-outlined text-[16px]!', MUTED)}>public</span>
      )}
    </span>
  );
}

export function LinkCard({ item, onOpen, showFolder = true }: { item: CalendarLinkItem; onOpen: (id: number) => void; showFolder?: boolean }) {
  const { t } = useCalendarI18n();
  const tFolder = useTranslations('folder');
  const [expanded, setExpanded] = useState(false);
  const tags = expanded ? item.tags : item.tags.slice(0, 3);
  const hidden = item.tags.length - 3;
  const time = kstTime(item.createdAt);
  const title = item.title || item.url;
  // 작업99 / 사용자 QA 1번: 카드 전체 클릭 → 원문 새 탭. 링크는 하나(<a>)만 두고 ::after 로 카드 전체를 덮는
  // stretched-link 구조라 중첩 인터랙티브·추가 탭 정지점이 없고, 휠클릭·Ctrl/⌘+클릭·우클릭 메뉴가 브라우저 기본대로 동작한다.
  // 태그 +N/접기 버튼만 덮개 위(z-[1])에 두어 링크를 열지 않는다(AC-07f). 인계서 v1.3-search §0.3·§6:
  // hover 는 카드(group) 전체에 반응, 초점선은 링크가 아니라 카드 둘레(has-focus-visible). 링크에 FOCUS_RING 의
  // focus-visible:relative 를 두면 초점 시 덮개 기준이 링크로 바뀌므로 링크에는 쓰지 않는다.
  return (
    <li data-testid="link-card"
      className="group relative flex cursor-pointer flex-col gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2.5 transition-[border-color,box-shadow] duration-150 hover:border-zinc-300 hover:shadow-[0_6px_20px_-12px_rgba(0,0,0,.25)] has-[a:focus-visible]:outline-3 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-violet-700 dark:border-white/8 dark:bg-card-dark dark:hover:border-white/[0.16] dark:has-[a:focus-visible]:outline-violet-300">
      <a
        href={item.url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t('openInNewTab', { title })}
        onClick={() => onOpen(item.bookmarkId)}
        data-testid="card-link"
        className="flex items-start gap-2.5 rounded-lg outline-none after:absolute after:inset-0 after:rounded-lg after:content-['']"
      >
        <CardSiteIcon host={item.host} faviconUrl={item.faviconUrl} />
        <span className="min-w-0 flex-1">
          <span className={cn('block text-[13.5px] leading-[19px] break-words group-hover:text-violet-700 group-hover:underline dark:group-hover:text-violet-300',
            item.title ? 'font-bold text-text-main' : 'font-medium text-text-sub')}>{title}</span>
          {item.domain && <span className={cn('block text-[11px] leading-[14px]', MUTED)}>{item.domain}</span>}
        </span>
        <span aria-hidden="true" className={cn('material-symbols-outlined mt-0.5 text-[16px]!', MUTED)}>open_in_new</span>
      </a>
      {showFolder && (
        <div className="pl-[42px]">
          <span data-testid="card-folder" className="inline-flex max-w-full items-center gap-1 rounded-md bg-gray-100 py-px pl-1.5 pr-2 text-[11px] leading-4 text-text-sub break-words dark:bg-[#273449]">
            <span aria-hidden="true" className={cn('material-symbols-outlined text-[14px]!', MUTED)}>folder</span>
            {item.folder.folderType === 'UNORGANIZED' ? tFolder('unsorted') : item.folder.folderName}
          </span>
        </div>
      )}
      <div className="mt-[5px] flex min-h-[22px] items-end justify-between gap-2.5 pt-0.5">
        <div className="flex flex-wrap items-center gap-[5px] pl-[42px]">
          {tags.map((t) => (
            <span key={t} className="rounded-[4px] border border-black/12 bg-black/[0.02] px-[6.5px] py-[1.5px] text-[11px] font-medium leading-[14px] text-[#63636b] dark:border-white/[0.16] dark:text-slate-400">#{t}</span>
          ))}
          {hidden > 0 && (
            <button type="button" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)}
              data-testid="tag-toggle"
              className={cn('relative z-[1] min-h-6 rounded-sm text-[11px] font-semibold leading-4 text-violet-700 underline dark:text-violet-300', FOCUS_RING)}>
              {expanded ? t('showLess') : `+${hidden}`}
            </button>
          )}
        </div>
        <span aria-label={t('savedAt', { time })} className={cn('ml-auto inline-flex shrink-0 items-center gap-[3.5px] text-[11px] font-medium leading-3 tabular-nums', MUTED)}>
          <span aria-hidden="true" className="material-symbols-outlined text-[12px]!">schedule</span>
          {time}
        </span>
      </div>
    </li>
  );
}

export function DayListHeader({ date, query, totalCount }: { date: DateKey; query: string; totalCount: number | null }) {
  const { t, locale } = useCalendarI18n();
  return (
    <div className="space-y-1">
      <div className="flex items-baseline">
        <h2 className="text-[15px] font-bold leading-[18px] text-text-main">
          {formatDateKey(date, 'listHeader', locale)}<span className="sr-only">, {formatDateKey(date, 'long', locale)}</span>
        </h2>
        {totalCount !== null && (
          <span data-testid="list-total" className={cn('ml-1.5 text-[13px] font-bold leading-4 tabular-nums',
            // 작업99 A안: 검색 중 0건은 결과 숫자처럼 강조하지 않는다(시안 v7 `.total.v7-zero`)
            query && totalCount === 0 ? TEXT_MUTED : 'text-violet-700 dark:text-violet-300')}>
            {t('linkCount', { count: totalCount })}
          </span>
        )}
      </div>
      {query && <p className="text-[11px] text-text-sub">{t('titleContains', { query: `'${query}'` })}</p>}
    </div>
  );
}

export function DayListBody(props: {
  status: AreaStatus;
  items: CalendarLinkItem[];
  totalCount: number;
  query: string;
  folderName: string | null;
  hasMore: boolean;
  fetchingMore: boolean;
  moreError: boolean;
  onMore: () => void;
  onRetry: () => void;
  retrying: boolean;
  onClearQuery: () => void;
  onShowAll: () => void;
  onBackToMyLinks: () => void;
  onOpen: (id: number) => void;
  /** summary·folders 만 403 일 때 목록 안내 위치의 복귀 1개 (F81-01, AC-10f). links 403 이면 자체 복귀를 쓰므로 무시. */
  otherForbidden?: boolean;
  /** 선택 날짜(작업99 A안 0건 안내 문구용) */
  date: DateKey;
  /** 작업99 A안: 검색 적용·집계 성공 시 기간 안 결과 날짜(최신순). 없거나 비면 기존 안내 유지 */
  searchJump?: SearchJump | null;
}) {
  const p = props;
  const { t, locale } = useCalendarI18n();
  const back = <RetryButton onClick={p.onBackToMyLinks} label={t('backToMyLinks')} />;
  // F81-02 / AC-07b: 목록 바닥 감시 → 다음 페이지 자동 조회 (설계 list-foot).
  // IntersectionObserver 기본 root(뷰포트)는 조상 스크롤 영역의 잘림을 반영하므로 2열 목록 카드 내부 스크롤과
  // 1열·모바일 페이지 스크롤 모두에서 같은 감시로 동작한다.
  // 중복 방지: 같은 항목 수에서는 자동 요청 1회만(requestedFor). 추가 조회 실패(moreError) 중에는 자동 재시도하지 않고
  // [추가 조회 다시 시도]만 둔다 → 실패 무한 반복 없음. 수동 [더 보기]는 그대로 유지.
  const sentinel = useRef<HTMLDivElement | null>(null);
  const requestedFor = useRef<number | null>(null);
  const canAuto = p.status === 'ok' && p.hasMore && !p.fetchingMore && !p.moreError;
  const count = p.items.length;
  const onMore = p.onMore;
  useEffect(() => {
    const el = sentinel.current;
    if (!canAuto || !el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      if (requestedFor.current === count) return;
      requestedFor.current = count;
      onMore();
    }, { rootMargin: '0px 0px 200px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [canAuto, count, onMore]);
  if (p.status === 'loading') return <Spinner label={t('listLoading')} />;
  if (p.status === 'forbidden') {
    return (
      <EmptyState icon="lock" testId="list-forbidden" action={back}>
        <strong className="font-bold text-text-main">{t('forbidden')}</strong>
      </EmptyState>
    );
  }
  const otherForbidden = p.otherForbidden ? (
    <div className="mb-2">
      <Notice tone="forbidden" testId="list-other-forbidden" action={back}>{t('forbidden')}</Notice>
    </div>
  ) : null;
  if (p.status === 'error') {
    return (
      <>
        {otherForbidden}
        <Notice tone="error" testId="list-error" action={<RetryButton onClick={p.onRetry} disabled={p.retrying} />}>
          {t('listError')}
        </Notice>
      </>
    );
  }
  if (p.items.length === 0) {
    let empty: React.ReactNode;
    if (p.folderName) {
      empty = (
        <EmptyState icon="folder_off" testId="list-folder-empty" action={<RetryButton onClick={p.onShowAll} label={t('showAll')} />}>
          {t('folderEmpty', { folder: `'${p.folderName}'` })}
        </EmptyState>
      );
    } else if (p.query && p.searchJump && p.searchJump.days.length > 0) {
      empty = <SearchJumpEmpty date={p.date} query={p.query} jump={p.searchJump} onClearQuery={p.onClearQuery} />;
    } else if (p.query) {
      empty = (
        <EmptyState icon="search_off" testId="list-search-empty" action={<RetryButton onClick={p.onClearQuery} label={t('clearSearch')} />}>
          {t('searchEmpty')}
        </EmptyState>
      );
    } else {
      empty = <EmptyState icon="event_note" testId="list-day-empty">{t('dayEmpty')}</EmptyState>;
    }
    return <>{otherForbidden}{empty}</>;
  }
  return (
    <div>
      {otherForbidden}
      <ul className="space-y-2">
        {p.items.map((it) => <LinkCard key={it.bookmarkId} item={it} onOpen={p.onOpen} showFolder={p.folderName === null} />)}
      </ul>
      {p.moreError && (
        <div className="mt-2">
          <Notice tone="error" testId="more-error" action={<RetryButton onClick={p.onMore} label={t('retryMore')} disabled={p.fetchingMore} />}>
            {t('moreError', { count: p.items.length })}
          </Notice>
        </div>
      )}
      {p.hasMore && !p.moreError && (
        <>
          <button
            type="button"
            data-testid="more-button"
            disabled={p.fetchingMore}
            onClick={() => { requestedFor.current = count; p.onMore(); }}
            className={cn(SMALL_BUTTON, 'mt-3 w-full tabular-nums')}
          >
            {p.fetchingMore ? t('loadingMore') : t('showMore', { shown: formatNumber(p.items.length, locale), total: formatNumber(p.totalCount, locale) })}
          </button>
          <p className={cn('mt-1.5 text-center text-[11px] leading-4', TEXT_MUTED)}>{t('autoLoadHint')}</p>
        </>
      )}
      {p.hasMore && <div ref={sentinel} data-testid="list-sentinel" aria-hidden="true" className="h-px" />}
    </div>
  );
}
