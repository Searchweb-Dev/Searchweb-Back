'use client';

import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Bookmark, Contact, LogIn } from 'lucide-react';
import { cn } from '@/lib/utils';
import { HelpTip, HELP_TIP_BOX } from '@/components/ui/HelpTip';
import { FOCUS_RING, TEXT_FAINT, TEXT_MUTED, TEXT_SUB } from '@/components/ui/notice';
import { Skeleton } from '@/components/ui/Skeleton';
import { SearchPill } from '@/components/ui/SearchPill';
import { SortDropdown } from '@/components/ui/SortDropdown';
import { FilterChip, FilterResetButton, MY_LINKS_FOCUS } from '@/components/ui/FilterChip';
import { Pager } from '@/components/ui/Pager';
import { useInstantSearch } from '@/lib/hooks/useInstantSearch';
import type { AdminMemberPage, MemberFilters, MemberItem, MemberQuery, MemberSort, SearchScope } from '@/lib/types/admin';
import { AreaError, SectionHeader } from './parts';
import { CARD_SHADOW, LINK_BUTTON, ROW_HOVER, STATUS_PILL, SURFACE, TABLE_HEAD_BG, TABLE_SHADOW } from './tokens';
import { FILTER_NAMES, PLACEHOLDER, SCOPE_NAME, SCOPE_OPTIONS, SORT_OPTIONS, T } from './texts';
import { formatCount } from './format';

export const INITIAL_QUERY: MemberQuery = {
  query: '',
  scope: 'ALL',
  filters: { blocked: false, recentAccess: false, recentSignup: false },
  sort: 'JOINED_DESC',
  page: 1,
};

/** 0건 실명 안내 조건 (설계 8.6절 M-01): 적용 검색어가 있고 범위가 이메일이 아닐 때만. */
export function showRealNameHint(q: Pick<MemberQuery, 'query' | 'scope'>): boolean {
  return q.query.length > 0 && q.scope !== 'EMAIL';
}

/**
 * 목록 조건 변경 로딩 단계 (D-11): 300ms 전 'dim'(이전 행 흐림) → 이후 'skeleton'.
 * key 는 로딩 단위(조회 조건)를 구분한다. 상태 변경은 타이머 콜백에서만 한다.
 */
export function useDelayedPhase(loading: boolean, key: string, delayMs = 300): 'idle' | 'dim' | 'skeleton' {
  const [lateKey, setLateKey] = useState<string | null>(null);
  useEffect(() => {
    if (!loading) return;
    const t = setTimeout(() => setLateKey(key), delayMs);
    return () => clearTimeout(t);
  }, [loading, key, delayMs]);
  if (!loading) return 'idle';
  return lateKey === key ? 'skeleton' : 'dim';
}

type SortCol = 'JOINED' | 'LAST_ACTIVITY' | 'KEPT_LINKS' | 'FOLDERS';

function sortParts(sort: MemberSort): { col: SortCol; dir: 'DESC' | 'ASC' } {
  const dir = sort.endsWith('_ASC') ? 'ASC' : 'DESC';
  return { col: sort.replace(/_(ASC|DESC)$/, '') as SortCol, dir };
}

export interface MemberSectionProps {
  query: MemberQuery;
  setQuery: (updater: (q: MemberQuery) => MemberQuery) => void;
  result: { data: AdminMemberPage | undefined; isPending: boolean; isFetching: boolean; isError: boolean; refetch: () => void };
  refreshing: boolean;
  narrow: boolean | null;
  /** 기간 전환 시 바뀌는 값 — 목록 상자 임시 최소 높이 해제. */
  releaseKey: unknown;
}

export function MemberSection({ query, setQuery, result, refreshing, narrow, releaseKey }: MemberSectionProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const anchor = useRef<{ el: HTMLElement; top: number } | null>(null);
  const [minH, setMinH] = useState<number | undefined>(undefined);
  // 직전 결과 보관(조건 변경 중 흐린 이전 행 표시용) — 렌더 중 이전 값 갱신 패턴
  const [lastData, setLastData] = useState<AdminMemberPage | undefined>(undefined);
  if (result.data && result.data !== lastData) setLastData(result.data);
  // 기간 전환 때 목록 상자 임시 최소 높이 해제
  const [seenReleaseKey, setSeenReleaseKey] = useState(releaseKey);
  if (seenReleaseKey !== releaseKey) {
    setSeenReleaseKey(releaseKey);
    setMinH(undefined);
  }

  const changing = !refreshing && result.isFetching && !result.data;
  const phase = useDelayedPhase(changing, JSON.stringify(query));
  const shown = result.data ?? (changing ? lastData : undefined);
  const busy = result.isFetching;

  /** 조작 직전: 기준 요소 위치 기록 + 목록 상자 높이 유지. */
  const beginChange = (anchorEl: HTMLElement | null) => {
    if (anchorEl) anchor.current = { el: anchorEl, top: anchorEl.getBoundingClientRect().top };
    const h = boxRef.current?.offsetHeight;
    setMinH(h && h > 0 ? h : undefined);
  };

  // 새 결과(또는 골격)를 그린 직후 기준 요소가 같은 화면 위치에 오도록 스크롤 보정 (설계 8.5절)
  useLayoutEffect(() => {
    const a = anchor.current;
    const scroller = boxRef.current?.closest<HTMLElement>('[data-admin-scroll]');
    if (!a || !scroller || !a.el.isConnected) return;
    const diff = a.el.getBoundingClientRect().top - a.top;
    if (diff !== 0) scroller.scrollTop += diff;
    if (!busy) anchor.current = null;
  });

  // 표↔카드 전환 때 목록 안에 있던 초점이 사라지면 목록 상자로 옮긴다(설계 8.9). 목록 밖 초점(검색창 등)은 그대로 둔다.
  // 지워지는 요소는 blur 를 보장하지 않으므로, 마지막 초점 위치를 focusin·바깥 누르기로 기록해 둔다.
  const focusInList = useRef(false);
  useEffect(() => {
    const onFocusIn = (e: FocusEvent) => {
      focusInList.current = !!boxRef.current?.contains(e.target as Node);
    };
    const onPointerDown = (e: PointerEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) focusInList.current = false;
    };
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, []);
  const prevNarrow = useRef(narrow);
  useLayoutEffect(() => {
    const before = prevNarrow.current;
    prevNarrow.current = narrow;
    if (before === null || narrow === null || before === narrow || !focusInList.current) return;
    const active = document.activeElement;
    // 초점이 아직 살아 있으면(쪽 이동 등 유지된 요소) 옮기지 않는다
    if (active && active !== document.body && active.isConnected) return;
    boxRef.current?.focus({ preventScroll: true });
  }, [narrow]);

  const update = (anchorEl: HTMLElement | null, fn: (q: MemberQuery) => MemberQuery) => {
    beginChange(anchorEl);
    setQuery(fn);
  };

  const searchAnchor = useRef<HTMLDivElement>(null);
  const anyFilter = query.filters.blocked || query.filters.recentAccess || query.filters.recentSignup;
  const showApplied = query.query.length > 0 || anyFilter;
  const total = shown && !busy ? shown.totalCount : null;
  const search = useInstantSearch({
    delayMs: 250,
    // 전체 실패 안내 뒤 다시 마운트돼도 입력창·적용값을 부모에 유지된 검색어와 맞춘다
    initial: query.query,
    onApply: (q) => update(searchAnchor.current, (s) => ({ ...s, query: q, page: 1 })),
  });
  /** 모두 지우기·검색·필터 모두 지우기: 검색어·필터 해제(범위·정렬 유지), 1쪽 — 한 번의 조회. */
  const clearAll = () => {
    search.resetSilently();
    update(searchAnchor.current, (s) => ({ ...s, query: '', filters: { blocked: false, recentAccess: false, recentSignup: false }, page: 1 }));
  };

  const view: 'skeleton' | 'error' | 'data' =
    refreshing || (result.isPending && !shown) || (result.isError && result.isFetching) ? 'skeleton'
      : result.isError ? 'error' : 'data';

  return (
    <section aria-labelledby="admin-members-title" className={cn(SURFACE, 'p-3 @min-[730px]/admin:px-4 @min-[730px]/admin:pb-4 @min-[730px]/admin:pt-3.5')} data-testid="area-members">
      <SectionHeader id="admin-members-title" icon={Contact} title={T.memberSection} help={T.memberHelp} />
      <div ref={searchAnchor}>
        <MemberToolbar
          query={query}
          search={search}
          onScope={(scope) => (query.query
            // 적용 검색어가 있으면 즉시 재조회·첫 페이지
            ? update(searchAnchor.current, (s) => ({ ...s, scope, page: 1 }))
            // 없으면 조회하지 않는다(자리표시·버튼만 변경, 명세 4.2) — 위치 보정·최소 높이도 걸지 않는다
            : setQuery((s) => ({ ...s, scope })))}
          onSort={(sort) => update(searchAnchor.current, (s) => ({ ...s, sort, page: 1 }))}
          onFilters={(filters) => update(searchAnchor.current, (s) => ({ ...s, filters, page: 1 }))}
        />
      </div>
      {showApplied && (
        <AppliedLine query={query} total={total} onClearAll={clearAll} />
      )}
      <div ref={boxRef} tabIndex={-1} className="outline-none" style={minH ? { minHeight: minH } : undefined} data-testid="member-box">
        {view === 'error' ? (
          <AreaError text={T.areaFail.members} onRetry={result.refetch} retrying={false} testId="error-members" />
        ) : view === 'skeleton' || narrow === null || !shown ? (
          <ListSkeleton />
        ) : shown.totalCount === 0 && !busy ? (
          <MemberEmpty hint={showRealNameHint(query)} onClear={clearAll} />
        ) : (
          <>
            {narrow ? (
              <>
                <CardListLegend />
                <MemberCardList items={shown.items} sort={query.sort} phase={phase} />
              </>
            ) : (
              <MemberTable
                items={shown.items}
                sort={query.sort}
                phase={phase}
                onSort={(col, el) => update(el, (s) => {
                  const cur = sortParts(s.sort);
                  const dir = cur.col === col ? (cur.dir === 'DESC' ? 'ASC' : 'DESC') : 'DESC';
                  return { ...s, sort: `${col}_${dir}` as MemberSort, page: 1 };
                })}
              />
            )}
            {shown.totalPages > 0 && (
              <Pager
                page={shown.page}
                totalPages={shown.totalPages}
                totalLabel={total === null ? null : `총 ${formatCount(total)}명`}
                busy={busy}
                onPage={(next, source) => {
                  const el = boxRef.current?.querySelector<HTMLElement>(`[data-testid="pager-${source}"]`) ?? null;
                  update(el, (s) => ({ ...s, page: next }));
                }}
              />
            )}
          </>
        )}
      </div>
    </section>
  );
}

// ---------------- 도구 줄 ----------------

function MemberToolbar({ query, search, onScope, onSort, onFilters }: {
  query: MemberQuery;
  search: ReturnType<typeof useInstantSearch>;
  onScope: (s: SearchScope) => void;
  onSort: (s: MemberSort) => void;
  onFilters: (f: MemberFilters) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const f = query.filters;
  const anyOn = f.blocked || f.recentAccess || f.recentSignup;

  return (
    <div className="mb-1">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchPill
          ref={inputRef}
          className="w-full @min-[730px]/admin:w-auto @min-[730px]/admin:flex-1"
          value={search.input}
          maxLength={255}
          placeholder={PLACEHOLDER[query.scope]}
          aria-label={PLACEHOLDER[query.scope]}
          aria-describedby="admin-search-desc"
          onChange={(e) => search.setInput(e.target.value)}
          onKeyDown={search.onKeyDown}
          onCompositionStart={search.onCompositionStart}
          onCompositionEnd={search.onCompositionEnd}
          showClear={search.input.length > 0}
          onClear={() => {
            search.clear();
            inputRef.current?.focus();
          }}
          scopeSlot={(
            <SortDropdown
              size="md"
              menuSemantics
              closeOnEscape
              value={query.scope}
              onChange={(v) => onScope(v as SearchScope)}
              options={SCOPE_OPTIONS}
              className="shrink-0 mr-1 ml-1"
              panelClassName="w-[132px] right-[-12px]"
              align="right"
              renderTrigger={({ selectedOption, isOpen, toggle, triggerAria }) => (
                <button
                  type="button"
                  onClick={toggle}
                  {...triggerAria}
                  title={`검색 범위: ${SCOPE_NAME[query.scope]}`}
                  aria-label={`검색 범위: ${SCOPE_NAME[query.scope]}`}
                  className={cn(
                    'flex items-center justify-center h-7 w-7 text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-full transition-all duration-200',
                    isOpen && 'bg-gray-100 dark:bg-gray-800 text-purple-500 dark:text-purple-400',
                    MY_LINKS_FOCUS,
                  )}
                >
                  <span aria-hidden="true" className="material-symbols-outlined !text-[16px]">{selectedOption?.icon || 'filter_alt'}</span>
                </button>
              )}
            />
          )}
        />
        <span id="admin-search-desc" className="sr-only">{T.searchDescription}</span>
        <SortDropdown
          size="md"
          menuSemantics
          closeOnEscape
          triggerLabel={`정렬: ${SORT_OPTIONS.find((o) => o.id === query.sort)?.label ?? ''}`}
          value={query.sort}
          onChange={(v) => onSort(v as MemberSort)}
          options={SORT_OPTIONS}
          align="right"
          className="ml-auto"
        />
      </div>
      <div className="flex flex-wrap items-center gap-1 pb-1 pl-1">
        <FilterResetButton anyOn={anyOn} onClick={() => anyOn && onFilters({ blocked: false, recentAccess: false, recentSignup: false })} />
        <div aria-hidden="true" className="mx-0.5 h-2.5 w-px bg-gray-300 dark:bg-gray-700" />
        <FilterChip testId="chip-blocked" tone="rose" icon="block" label={FILTER_NAMES.blocked} pressed={f.blocked} onClick={() => onFilters({ ...f, blocked: !f.blocked })} />
        <FilterChip testId="chip-access" tone="blue" icon="login" label={FILTER_NAMES.recentAccess} pressed={f.recentAccess} onClick={() => onFilters({ ...f, recentAccess: !f.recentAccess })} />
        <FilterChip testId="chip-signup" tone="emerald" icon="person_add" label={FILTER_NAMES.recentSignup} pressed={f.recentSignup} onClick={() => onFilters({ ...f, recentSignup: !f.recentSignup })} />
      </div>
    </div>
  );
}

function AppliedLine({ query, total, onClearAll }: { query: MemberQuery; total: number | null; onClearAll: () => void }) {
  const parts: ReactNode[] = [];
  if (query.query) {
    parts.push(
      <span key="q">
        <b className="font-semibold text-text-main select-text">&apos;{query.query}&apos;</b>
        {query.scope !== 'ALL' && `(${SCOPE_NAME[query.scope]})`}
      </span>,
    );
  }
  const names = (Object.keys(FILTER_NAMES) as Array<keyof MemberFilters>).filter((k) => query.filters[k]).map((k) => FILTER_NAMES[k]);
  if (names.length) parts.push(<span key="f">{names.join(' · ')}</span>);
  return (
    <div className={cn('mb-2 flex flex-wrap items-center gap-x-1 text-[12px] leading-4', TEXT_SUB)} data-testid="applied-line">
      {parts.map((p, i) => <Fragment key={i}>{i > 0 && ' · '}{p}</Fragment>)}
      {total !== null && <span data-testid="applied-count">결과 <b className="font-semibold text-text-main tabular-nums">{formatCount(total)}</b>명</span>}
      <span aria-hidden="true">·</span>
      <button type="button" className={LINK_BUTTON} onClick={onClearAll}>{T.clearAll}</button>
    </div>
  );
}

// ---------------- 본문 ----------------

function ListSkeleton() {
  return (
    <div className={cn('rounded-lg border border-gray-200 px-3 py-1 dark:border-white/8', TABLE_SHADOW)} data-testid="members-skeleton" aria-busy="true">
      {Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="my-3 h-4 w-full" />)}
    </div>
  );
}

function MemberEmpty({ hint, onClear }: { hint: boolean; onClear: () => void }) {
  return (
    <div className={cn('flex flex-col items-center rounded-lg border border-gray-200 px-3 py-7 text-center dark:border-white/8', TABLE_SHADOW)} data-testid="members-empty">
      <span aria-hidden="true" className={cn('material-symbols-outlined mb-1.5 !text-[28px]', TEXT_FAINT)}>person_search</span>
      <p className={cn('text-[13px] leading-[18px]', TEXT_SUB)}>{T.emptyTitle}</p>
      <p className={cn('mt-1 text-[11.5px] leading-4', TEXT_FAINT)}>
        {hint && <span data-testid="empty-realname">{T.emptyRealName}</span>}
        <button type="button" className={LINK_BUTTON} onClick={onClear}>{T.clearAllLong}</button>
      </p>
    </div>
  );
}

function Avatar() {
  return (
    <span aria-hidden="true" className="grid h-6 w-6 flex-none place-items-center rounded-full bg-[#eceef2] text-zinc-500 ring-1 ring-inset ring-zinc-200 dark:bg-white/8 dark:text-[#a5b1c2] dark:ring-white/10">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8" r="4" /><path d="M4 20c0-4 3.6-6 8-6s8 2 8 6z" /></svg>
    </span>
  );
}

export function StatusPill({ status }: { status: MemberItem['status'] }) {
  return (
    <span className={cn('inline-flex h-[22px] items-center rounded-full px-[9px] text-[12px] font-semibold leading-[22px] ring-1 ring-inset', STATUS_PILL[status])}>
      {status === 'BLOCKED' ? '차단' : '정상'}
    </span>
  );
}

function SourceDot({ source }: { source: 'ACCESS' | 'SAVE' }) {
  const access = source === 'ACCESS';
  return (
    <span
      role="img"
      aria-label={access ? '접속' : '저장'}
      title={access ? T.legendAccess : T.legendSave}
      className={cn(
        'grid h-4 w-4 flex-none place-items-center rounded-full',
        access ? 'bg-sky-100 text-sky-700 dark:bg-sky-500/[0.18] dark:text-sky-300' : 'bg-slate-100 text-slate-500 dark:bg-white/[0.07] dark:text-slate-400',
      )}
    >
      {access ? <LogIn size={10} strokeWidth={2.4} /> : <Bookmark size={10} strokeWidth={2.4} />}
    </span>
  );
}

export function LastActivity({ value }: { value: MemberItem['lastActivity'] }) {
  if (!value) return <span className={TEXT_FAINT} title="활동 기록 없음">—</span>;
  return (
    <span className="inline-flex h-[22px] items-center gap-1.5">
      <span className="tabular-nums">{value.date}</span>
      <SourceDot source={value.source} />
    </span>
  );
}

function LegendRows() {
  return (
    <div className="flex flex-col gap-0.5 whitespace-nowrap">
      <span className="flex items-center gap-1.5"><SourceDot source="ACCESS" />{T.legendAccess}</span>
      <span className="flex items-center gap-1.5"><SourceDot source="SAVE" />{T.legendSave}</span>
      <span>{T.legendNone}</span>
      <span>{T.legendSort}</span>
    </div>
  );
}

/** 이메일 글자 사이 줄바꿈 기회(@ . + - _ 뒤). */
export function emailWithBreaks(email: string): ReactNode[] {
  const out: ReactNode[] = [];
  let buf = '';
  for (const ch of email) {
    buf += ch;
    if ('@.+-_'.includes(ch)) {
      out.push(buf, <wbr key={out.length} />);
      buf = '';
    }
  }
  if (buf) out.push(buf);
  return out;
}

/** 표 이메일 칸: 말줄임된 경우에만 전체 주소 툴팁·Tab 정지 (인계서 v1.1 §3.7.1). title 속성 없음. */
function EmailCell({ email, listSignal }: { email: string | null; listSignal: unknown }) {
  // 콜백 ref 로 실제 붙어 있는 글자 요소를 관찰한다(D-5): 말줄임 판정 뒤 HelpTip 으로 감싸면 글자 span 이 새로 만들어지는데,
  // 고정 ref + [email] effect 는 떨어져 나간 옛 요소를 계속 관찰해(크기 0 → 말줄임 아님) 툴팁·Tab 정지가 사라졌다.
  const [el, setEl] = useState<HTMLSpanElement | null>(null);
  const ref = useCallback((node: HTMLSpanElement | null) => setEl(node), []);
  const [truncated, setTruncated] = useState(false);
  useEffect(() => {
    if (!el) return;
    const check = () => {
      if (el.isConnected) setTruncated(el.scrollWidth > el.clientWidth);
    };
    check();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el, email]);
  if (!email) return <span className={TEXT_FAINT}>—</span>;
  const text = (
    <span
      ref={ref}
      tabIndex={truncated ? 0 : undefined}
      data-truncated={truncated || undefined}
      className={cn('min-w-0 truncate select-text font-medium text-text-main group-hover/row:text-violet-700 dark:group-hover/row:text-violet-300', truncated && cn('rounded-[4px]', FOCUS_RING.replace('outline-offset-2', 'outline-offset-2')))}
    >
      {email}
    </span>
  );
  return (
    <span className="flex min-w-0 items-center gap-[9px]">
      <Avatar />
      {truncated ? (
        <HelpTip
          delayMs={300}
          closeSignal={listSignal}
          content={<span className="[overflow-wrap:anywhere]">{emailWithBreaks(email)}</span>}
          contentClassName="max-w-[min(480px,calc(100vw-24px))] text-text-main dark:text-text-main break-normal text-wrap"
        >
          {text}
        </HelpTip>
      ) : text}
    </span>
  );
}

function SortHeader({ label, col, sort, onSort, iconLeft = false }: {
  label: string; col: SortCol; sort: MemberSort; onSort: (col: SortCol, el: HTMLElement) => void; iconLeft?: boolean;
}) {
  const cur = sortParts(sort);
  const active = cur.col === col;
  const title = active
    ? `${label} 기준 정렬 (${cur.dir === 'DESC' ? '내림차순 — 누르면 오름차순' : '오름차순 — 누르면 내림차순'})`
    : `${label} 기준 정렬`;
  const icon = (
    <span aria-hidden="true" className={cn('grid h-[18px] w-[14px] place-items-center transition-opacity', active ? 'opacity-100' : 'opacity-40 group-hover/sort:opacity-80')}>
      <span className="material-symbols-outlined !text-[14px]">{active ? (cur.dir === 'DESC' ? 'arrow_downward' : 'arrow_upward') : 'unfold_more'}</span>
    </span>
  );
  return (
    <button
      type="button"
      title={title}
      data-sort-col={col}
      onClick={(e) => onSort(col, e.currentTarget)}
      className={cn(
        'group/sort -mx-[5px] -my-[3px] inline-flex items-center gap-0.5 rounded-[6px] px-[5px] py-[3px] transition-colors hover:bg-zinc-100 dark:hover:bg-white/[0.07]',
        'focus-visible:relative focus-visible:z-[2] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-violet-700 dark:focus-visible:outline-violet-300',
        active && 'text-violet-700 dark:text-violet-300',
      )}
    >
      {iconLeft && icon}
      {label}
      {!iconLeft && icon}
    </button>
  );
}

function MemberTable({ items, sort, phase, onSort }: {
  items: MemberItem[]; sort: MemberSort; phase: 'idle' | 'dim' | 'skeleton'; onSort: (col: SortCol, el: HTMLElement) => void;
}) {
  const cur = sortParts(sort);
  const ariaSort = (col: SortCol) => (cur.col === col ? (cur.dir === 'DESC' ? 'descending' : 'ascending') : undefined);
  // 머리 높이 37 고정(인계서 §4): border-collapse 에서 아래선 1px 의 절반만 행 높이에 들어가 36.5 가 되던 것을 정수로(D-4)
  const th = cn('h-[37px] overflow-visible whitespace-nowrap border-b border-zinc-300 px-3.5 py-2 text-left align-middle text-[11px] font-bold leading-[18px] tracking-[0.02em] dark:border-white/[0.16]', TEXT_SUB, TABLE_HEAD_BG);
  // 행 높이 37 고정: 마지막 행은 아래선이 없어 border-collapse 에서 36.5 가 되고 페이지 바닥이 .5px 어긋나던 것을 정수로(D-4)
  const td = cn('h-[37px] overflow-hidden text-ellipsis whitespace-nowrap border-b border-gray-200 px-3.5 py-1.5 align-middle text-[12.5px] leading-[22px] group-last/row:border-b-0 dark:border-white/8', ROW_HOVER);
  const wrap = 'flex h-5 items-center gap-1';
  return (
    <div className={cn('overflow-x-auto overflow-y-hidden rounded-lg border border-gray-200 dark:border-white/8', TABLE_SHADOW)}>
      <table className="w-full min-w-[1080px] table-fixed border-collapse" data-testid="member-table">
        <colgroup>
          <col style={{ width: 56 }} />
          <col />
          <col style={{ width: 128 }} />
          <col style={{ width: 128 }} />
          <col style={{ width: 120 }} />
          <col style={{ width: 148 }} />
          <col style={{ width: 100 }} />
          <col style={{ width: 80 }} />
          <col style={{ width: 76 }} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" className={cn(th, 'pl-2 pr-3.5 text-right')}><div className={cn(wrap, 'justify-end text-[11.5px]')}><abbr title="번호" className="no-underline">No.</abbr></div></th>
            <th scope="col" className={th}><div className={wrap}>이메일</div></th>
            <th scope="col" className={th}><div className={wrap}>이름</div></th>
            <th scope="col" className={th}><div className={wrap}>닉네임</div></th>
            <th scope="col" className={th} aria-sort={ariaSort('JOINED')}><div className={wrap}><SortHeader label="가입일" col="JOINED" sort={sort} onSort={onSort} /></div></th>
            <th scope="col" className={th} aria-sort={ariaSort('LAST_ACTIVITY')}>
              <div className={wrap}>
                <SortHeader label="마지막 활동일" col="LAST_ACTIVITY" sort={sort} onSort={onSort} />
                <HelpTip content={<LegendRows />} contentClassName="max-w-none" />
              </div>
            </th>
            <th scope="col" className={cn(th, 'text-right')} aria-sort={ariaSort('KEPT_LINKS')}><div className={cn(wrap, 'justify-end')}><SortHeader label="보관 링크 수" col="KEPT_LINKS" sort={sort} onSort={onSort} iconLeft /></div></th>
            <th scope="col" className={cn(th, 'text-right')} aria-sort={ariaSort('FOLDERS')}><div className={cn(wrap, 'justify-end')}><SortHeader label="폴더 수" col="FOLDERS" sort={sort} onSort={onSort} iconLeft /></div></th>
            <th scope="col" className={th}><div className={wrap}>상태<HelpTip align="end" content={T.statusHelp} /></div></th>
          </tr>
        </thead>
        {phase === 'skeleton' ? (
          <tbody data-testid="members-skeleton" aria-busy="true">
            {Array.from({ length: 8 }, (_, i) => (
              <tr key={i}><td colSpan={9} className="px-3 py-3"><Skeleton className="h-4 w-full" /></td></tr>
            ))}
          </tbody>
        ) : (
          <tbody aria-busy={phase === 'dim' || undefined} className={cn(phase === 'dim' && 'pointer-events-none opacity-50')} data-testid="member-rows">
            {items.map((m) => (
              <tr key={m.memberId} className="group/row">
                <td className={cn(td, 'pl-2 text-right text-[11.5px] tabular-nums', TEXT_FAINT)}>{m.no}</td>
                <td className={cn(td, 'overflow-visible')}><EmailCell email={m.email} listSignal={items} /></td>
                <td className={cn(td, TEXT_SUB)}>{m.maskedName ?? <span className={TEXT_FAINT}>—</span>}</td>
                <td className={cn(td, TEXT_SUB)}>{m.nickname ?? <span className={TEXT_FAINT}>—</span>}</td>
                <td className={cn(td, 'tabular-nums text-text-main')}>{m.joinedDate}</td>
                <td className={cn(td, 'text-text-main')}><LastActivity value={m.lastActivity} /></td>
                <td className={cn(td, 'text-right tabular-nums text-text-main')}>{formatCount(m.keptLinks)}</td>
                <td className={cn(td, 'text-right tabular-nums text-text-main')}>{formatCount(m.folders)}</td>
                <td className={td}><StatusPill status={m.status} /></td>
              </tr>
            ))}
          </tbody>
        )}
      </table>
    </div>
  );
}

/** 카드 목록 위 "표시 안내" (인계서 v1.1 §3.8.1). 문구는 표 머리 ⓘ 와 같은 상수. */
function CardListLegend() {
  // 위 8(도구 줄 mb-1 과 겹쳐 접히므로 mt-2 = 필터 줄 끝에서 8), 아래 8 → 필터 줄 끝 → 첫 카드 36(인계서 §3.8.1, 디자인 R-3)
  return (
    <div className="mb-2 mt-2 flex h-5 justify-end" data-testid="card-legend">
      <HelpTip
        align="end"
        content={(
          <div className="flex flex-col">
            <b className="text-[11px] font-bold leading-4 text-text-main">마지막 활동일</b>
            <LegendRows />
            <div className="my-2 h-px bg-gray-200 dark:bg-white/8" />
            <b className="text-[11px] font-bold leading-4 text-text-main">상태</b>
            <span>{T.statusHelp}</span>
          </div>
        )}
      >
        <button
          type="button"
          aria-label={T.cardLegendAria}
          className={cn('-mx-1 -my-1.5 inline-flex h-5 items-center gap-1 rounded-[6px] px-1 py-1.5 box-content hover:text-violet-700 dark:hover:text-violet-300', TEXT_MUTED, FOCUS_RING)}
        >
          <span aria-hidden="true" className={cn('material-symbols-outlined !text-[16px]', TEXT_FAINT)}>info</span>
          <span className="text-[11px] font-semibold leading-4">{T.cardLegendButton}</span>
        </button>
      </HelpTip>
    </div>
  );
}

function MemberCardList({ items, sort, phase }: { items: MemberItem[]; sort: MemberSort; phase: 'idle' | 'dim' | 'skeleton' }) {
  const col = sortParts(sort).col;
  if (phase === 'skeleton') return <ListSkeleton />;
  const dt = (c: SortCol | null) => cn('text-[10.5px] leading-[14px]', c && c === col ? 'font-semibold text-violet-700 dark:text-violet-300' : TEXT_FAINT);
  const dd = 'mt-px text-[12px] leading-4 text-text-main';
  return (
    <ul className={cn('flex flex-col gap-2', phase === 'dim' && 'pointer-events-none opacity-50')} aria-busy={phase === 'dim' || undefined} data-testid="member-cards">
      {items.map((m) => (
        <li key={m.memberId} className={cn('rounded-lg border border-gray-200 bg-white px-3 py-2.5 dark:border-white/8 dark:bg-card-dark', CARD_SHADOW)}>
          <div className="flex items-start justify-between gap-2">
            <span className={cn('mt-px min-w-7 text-[11px] font-bold leading-4 tabular-nums', TEXT_FAINT)}>
              <span className="font-medium opacity-75">No. </span>{m.no}
            </span>
            <span className="flex min-w-0 flex-1 items-start gap-2">
              <Avatar />
              <span className="min-w-0 select-text text-[13px] font-semibold leading-4 text-text-main [overflow-wrap:anywhere]">
                {m.email ? emailWithBreaks(m.email) : '—'}
              </span>
            </span>
            <StatusPill status={m.status} />
          </div>
          <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
            <div><dt className={dt(null)}>이름</dt><dd className={cn(dd, TEXT_SUB)}>{m.maskedName ?? '—'}</dd></div>
            <div><dt className={dt(null)}>닉네임</dt><dd className={cn(dd, TEXT_SUB)}>{m.nickname ?? '—'}</dd></div>
            <div><dt className={dt('JOINED')}>가입일</dt><dd className={cn(dd, 'tabular-nums')}>{m.joinedDate}</dd></div>
            <div><dt className={dt('LAST_ACTIVITY')}>마지막 활동일</dt><dd className={dd}><LastActivity value={m.lastActivity} /></dd></div>
            <div><dt className={dt('KEPT_LINKS')}>보관 링크 수</dt><dd className={cn(dd, 'tabular-nums')}>{formatCount(m.keptLinks)}</dd></div>
            <div><dt className={dt('FOLDERS')}>폴더 수</dt><dd className={cn(dd, 'tabular-nums')}>{formatCount(m.folders)}</dd></div>
          </dl>
        </li>
      ))}
    </ul>
  );
}

export { HELP_TIP_BOX };
