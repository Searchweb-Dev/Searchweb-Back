import { useQuery, useMutation, useQueryClient, useInfiniteQuery, type InfiniteData } from '@tanstack/react-query';
import { fetchClient } from './fetchClient';
import { invalidateOwnCalendar } from './calendarApi';
import { HANDLES_OWN_ERROR } from './failureToast';
import type {
  BookmarkResponse,
  BookmarkSearchResponse,
  BookmarkSearchParams,
  BookmarkCreateResponse,
  CreateBookmarkRequest,
  UpdateBookmarkRequest,
} from '@/lib/types/bookmark';

/**
 * 북마크(링크) 목록 조회 (GET /api/bookmarks)
 * @param params 검색 필터 (폴더 ID, 정렬, 검색어 등)
 */
async function fetchBookmarks(params: BookmarkSearchParams): Promise<BookmarkSearchResponse> {
  const searchParams = new URLSearchParams();
  if (params.folderId != null) searchParams.set('folderId', String(params.folderId));
  if (params.sort) searchParams.set('sort', params.sort);
  if (params.query) searchParams.set('query', params.query);
  if (params.categoryId != null) searchParams.set('categoryId', String(params.categoryId));
  if (params.unreadOnly === true) searchParams.set('unreadOnly', 'true');
  if (params.savedTodayOnly === true) searchParams.set('savedTodayOnly', 'true');
  if (params.limit != null) searchParams.set('limit', String(params.limit));
  if (params.offset != null) searchParams.set('offset', String(params.offset));

  const qs = searchParams.toString();
  return fetchClient<BookmarkSearchResponse>(`/api/bookmarks${qs ? `?${qs}` : ''}`);
}

/**
 * 북마크 생성 (POST /api/bookmarks)
 * @param data 북마크 생성 정보 (URL, 폴더 ID, 메모, 태그 등)
 */
async function createBookmark(data: CreateBookmarkRequest): Promise<BookmarkCreateResponse> {
  return fetchClient<BookmarkCreateResponse>('/api/bookmarks', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

/**
 * 북마크 정보 수정 (PUT /api/bookmarks/{bookmarkId})
 * @param bookmarkId 수정할 북마크 ID
 * @param data 수정할 내용
 */
async function updateBookmark({ bookmarkId, ...data }: UpdateBookmarkRequest & { bookmarkId: number }): Promise<number> {
  return fetchClient<number>(`/api/bookmarks/${bookmarkId}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

/**
 * 북마크 삭제 (DELETE /api/bookmarks/{bookmarkId})
 * @param bookmarkId 삭제할 북마크 ID
 */
async function deleteBookmark(bookmarkId: number): Promise<number> {
  return fetchClient<number>(`/api/bookmarks/${bookmarkId}`, {
    method: 'DELETE',
  });
}

/**
 * 북마크 조회 기록 (PATCH /api/bookmarks/{bookmarkId}/read)
 * - 서버에서 view_count += 1, last_viewed_at = now() 처리
 */
async function recordBookmarkView(bookmarkId: number): Promise<BookmarkResponse> {
  return fetchClient<BookmarkResponse>(`/api/bookmarks/${bookmarkId}/read`, {
    method: 'PATCH',
  });
}

function queryKeyHasUnreadOnly(queryKey: readonly unknown[]): boolean {
  return queryKey.some((part) => {
    if (!part || typeof part !== 'object' || Array.isArray(part)) return false;
    return (part as { unreadOnly?: unknown }).unreadOnly === true;
  });
}

function updateReadStateInResponse(
  data: BookmarkSearchResponse,
  updatedBookmark: BookmarkResponse,
  removeFromUnreadQuery: boolean,
): BookmarkSearchResponse {
  let changed = false;
  let removed = false;
  const bookmarks = data.bookmarks.flatMap((bookmark) => {
    if (bookmark.bookmarkId !== updatedBookmark.bookmarkId) return [bookmark];
    changed = true;
    if (removeFromUnreadQuery) {
      removed = true;
      return [];
    }
    return [updatedBookmark];
  });

  if (!changed) return data;
  return {
    ...data,
    bookmarks,
    totalCount: removed ? Math.max(data.totalCount - 1, 0) : data.totalCount,
  };
}

function isInfiniteBookmarkData(data: unknown): data is InfiniteData<BookmarkSearchResponse> {
  return Boolean(data && typeof data === 'object' && Array.isArray((data as { pages?: unknown }).pages));
}

function isBookmarkSearchResponse(data: unknown): data is BookmarkSearchResponse {
  return Boolean(data && typeof data === 'object' && Array.isArray((data as { bookmarks?: unknown }).bookmarks));
}

function updateReadStateInCacheData(
  data: unknown,
  updatedBookmark: BookmarkResponse,
  removeFromUnreadQuery: boolean,
): unknown {
  if (isInfiniteBookmarkData(data)) {
    return {
      ...data,
      pages: data.pages.map((page) => updateReadStateInResponse(page, updatedBookmark, removeFromUnreadQuery)),
    };
  }
  if (isBookmarkSearchResponse(data)) {
    return updateReadStateInResponse(data, updatedBookmark, removeFromUnreadQuery);
  }
  return data;
}

/**
 * URL 분석 (GET /api/bookmarks/analyze)
 * @param url 분석할 URL
 */
async function analyzeUrl(url: string): Promise<string> {
  const searchParams = new URLSearchParams({ url });
  return fetchClient<string>(`/api/bookmarks/analyze?${searchParams.toString()}`);
}

// ──────────────────────────────────────────────
// React Query Hooks (UI 연동)
// ──────────────────────────────────────────────

/**
 * [조회 Hook] 북마크 목록을 가져오고 캐싱합니다.
 */
export function useBookmarks(params: BookmarkSearchParams, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: ['bookmarks', params], 
    queryFn: () => fetchBookmarks(params),
    enabled: options?.enabled,
  });
}

/**
 * [무한 스크롤 조회 Hook] 북마크 목록을 페이징하여 가져옵니다.
 */
export function useInfiniteBookmarks(params: BookmarkSearchParams, options?: { enabled?: boolean }) {
  const limit = params.limit ?? 100;
  return useInfiniteQuery({
    queryKey: ['bookmarks', 'infinite', params],
    queryFn: ({ pageParam = 0 }) => fetchBookmarks({ ...params, limit, offset: pageParam as number }),
    getNextPageParam: (lastPage, allPages) => {
      const currentCount = allPages.length * limit;
      if (currentCount < lastPage.totalCount) {
        return currentCount;
      }
      return undefined;
    },
    initialPageParam: 0,
    enabled: options?.enabled,
  });
}

/**
 * [생성 Hook] 새로운 북마크를 생성합니다.
 */
export function useCreateBookmark() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createBookmark,
    meta: HANDLES_OWN_ERROR,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['bookmarks'] });
      queryClient.invalidateQueries({ queryKey: ['folders'] });
      queryClient.invalidateQueries({ queryKey: ['tags'] });
      invalidateOwnCalendar(queryClient);
    },
  });
}

/**
 * [수정 Hook] 기존 북마크 정보를 업데이트합니다.
 */
export function useUpdateBookmark() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateBookmark,
    meta: HANDLES_OWN_ERROR,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['bookmarks'] });
      queryClient.invalidateQueries({ queryKey: ['tags'] });
      invalidateOwnCalendar(queryClient);
    },
  });
}

/**
 * [삭제 Hook] 북마크를 삭제합니다.
 */
export function useDeleteBookmark() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteBookmark,
    meta: HANDLES_OWN_ERROR,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['bookmarks'] });
      queryClient.invalidateQueries({ queryKey: ['tags'] });
      invalidateOwnCalendar(queryClient);
    },
  });
}

/**
 * [조회 기록 Hook] 북마크 열람 시 view_count 증가 및 읽음 처리.
 */
export function useRecordBookmarkView() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: recordBookmarkView,
    onSuccess: (updatedBookmark) => {
      const bookmarkQueries = queryClient.getQueryCache().findAll({ queryKey: ['bookmarks'] });
      bookmarkQueries.forEach((query) => {
        const removeFromUnreadQuery = queryKeyHasUnreadOnly(query.queryKey);
        queryClient.setQueryData(query.queryKey, (oldData: unknown) =>
          updateReadStateInCacheData(oldData, updatedBookmark, removeFromUnreadQuery)
        );
      });
      queryClient.invalidateQueries({
        predicate: (query) => query.queryKey[0] === 'bookmarks' && queryKeyHasUnreadOnly(query.queryKey),
        refetchType: 'none',
      });
    },
  });
}

/**
 * [분석 Hook] URL에서 제목을 추출합니다.
 */
export function useAnalyzeUrl() {
  return useMutation({
    mutationFn: analyzeUrl,
    meta: HANDLES_OWN_ERROR,
  });
}
