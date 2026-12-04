import type { CalendarDay, CalendarRange } from '@/lib/types/calendar';
import { compareKeys, type DateKey, eachDay } from './kstDate';
import { inRange, isFuture, type Period } from './period';

/** 검색 결과 안내 A안(작업99, 시안 v7 A·인계서 v1.3-search): 이미 받은 기간 날짜별 개수(검색 적용 집계)로 계산한다. 새 API 없음. */

/** 새 안내 문구의 검색어 표시: ‘ ’(U+2018/2019)로 감싸고 20자 초과는 20자 + "…" (인계서 v1.3 §0.2). 문자 단위(서로게이트 안전). */
export function displayQuery(query: string): string {
  const chars = Array.from(query.trim());
  return `\u2018${chars.length > 20 ? `${chars.slice(0, 20).join('')}…` : chars.join('')}\u2019`;
}
export interface SearchSummary {
  /** 표시 기간 안(서비스 범위 안·미래 제외) 검색 결과 합계 */
  total: number;
  /** 결과가 있는 날짜, 최신순 */
  days: { date: DateKey; count: number }[];
}

/**
 * 집계가 성공(ok)했을 때만 호출한다. 로딩·오류·403·401 에서는 호출하지 않아 임의 0을 만들지 않는다(AC-17e 원칙).
 * 표시 기간 밖(월간 격자의 이웃 달 칸 포함)·서비스 범위 밖·미래 날짜는 세지 않는다.
 */
export function computeSearchSummary(period: Period, days: CalendarDay[], range: CalendarRange): SearchSummary {
  const byDate = new Map(days.map((d) => [d.date, d.count]));
  const hit: { date: DateKey; count: number }[] = [];
  for (const date of eachDay(period.start, period.end)) {
    if (!inRange(date, range) || isFuture(date, range)) continue;
    const count = byDate.get(date) ?? 0;
    if (count > 0) hit.push({ date, count });
  }
  hit.sort((a, b) => compareKeys(b.date, a.date));
  return { total: hit.reduce((s, d) => s + d.count, 0), days: hit };
}
