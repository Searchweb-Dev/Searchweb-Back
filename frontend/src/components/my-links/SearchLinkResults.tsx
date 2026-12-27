'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useRecordBookmarkView } from '@/lib/api/bookmarkApi';
import { ANALYTICS_EVENTS, trackEvent } from '@/lib/analytics';
import { buildGoogleFaviconUrl, getUrlHostname } from '@/lib/utils/favicon';
import { useFolderDisplayName } from '@/i18n/folderDisplay';
import type { BookmarkResponse } from '@/lib/types/bookmark';
import type { FolderResponse } from '@/lib/types/folder';
import { formatRelativeTime, getDaysSinceSaveBucket } from './linkTime';

/**
 * 내 링크 검색에서 찾은 링크 목록. 누르면 새 탭에서 연다.
 * 한 번에 받은 것보다 결과가 많으면 링크 패널에서 전체를 볼 수 있다.
 */
export function SearchLinkResults({ bookmarks, totalCount, folders, onShowAll }: {
  bookmarks: BookmarkResponse[];
  totalCount: number;
  folders: FolderResponse[];
  onShowAll: () => void;
}) {
  const t = useTranslations('myLinks');
  const locale = useLocale();
  const displayName = useFolderDisplayName();
  const recordView = useRecordBookmarkView();

  const handleOpen = (bookmark: BookmarkResponse) => {
    // KPI: 북마크 클릭(재사용) 이벤트 전송
    trackEvent(ANALYTICS_EVENTS.BOOKMARK_CLICK, {
      event_params: { source: 'search', days_since_save_bucket: getDaysSinceSaveBucket(bookmark.createdAt) },
    });
    recordView.mutate(bookmark.bookmarkId);
  };

  return (
    <section aria-label="Link search results">
      <h3 className="text-xs font-bold text-gray-800 dark:text-gray-100 ml-1 mb-2">Links</h3>
      <ul className="flex flex-col gap-1.5">
        {bookmarks.map((bookmark) => {
          const host = getUrlHostname(bookmark.link?.originalUrl);
          const faviconUrl = bookmark.link?.faviconUrl ?? buildGoogleFaviconUrl(bookmark.link?.originalUrl);
          const folder = folders.find((candidate) => candidate.memberFolderId === bookmark.memberFolderId);
          return (
            <li key={bookmark.bookmarkId}>
              <a
                href={host ? bookmark.link?.originalUrl : undefined}
                target="_blank"
                rel="noopener noreferrer"
                onClick={host ? () => handleOpen(bookmark) : undefined}
                className="flex items-center gap-3 rounded-xl border border-gray-200/70 dark:border-white/5 bg-white dark:bg-card-dark px-3 py-2.5 shadow-sm transition-colors hover:border-purple-300 dark:hover:border-white/10 hover:bg-purple-50/30 dark:hover:bg-white/[0.03] focus-visible:outline-2 focus-visible:outline-purple-500"
              >
                <span aria-hidden="true" className="relative flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-gray-100 dark:bg-white/5 text-xs font-bold uppercase text-gray-400 dark:text-slate-400">
                  {(host ?? bookmark.displayTitle)[0]}
                  {faviconUrl && (
                    // eslint-disable-next-line @next/next/no-img-element -- 주소가 정해지지 않은 외부 아이콘이라 next/image를 쓸 수 없다
                    <img src={faviconUrl} alt="" className="absolute inset-0 m-auto h-5 w-5 object-contain" onError={(event) => { event.currentTarget.hidden = true; }} />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-semibold text-gray-900 dark:text-gray-100">{bookmark.displayTitle}</span>
                  <span className="block truncate text-[10px] font-medium text-gray-400 dark:text-slate-400">
                    {[host, folder && displayName(folder)].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span className="shrink-0 text-[9.5px] text-gray-400 dark:text-gray-500">{formatRelativeTime(bookmark.createdAt, locale)}</span>
              </a>
            </li>
          );
        })}
      </ul>
      {totalCount > bookmarks.length && (
        <button type="button" onClick={onShowAll} className="mt-3 ml-1 text-xs font-medium text-violet-600 dark:text-violet-300 underline underline-offset-2">
          {t('showAllLinks', { count: totalCount })}
        </button>
      )}
    </section>
  );
}
