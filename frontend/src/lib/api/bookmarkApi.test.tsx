/** 안 읽은 링크 목록: 받은 링크를 모두 읽어도 서버에 남은 링크가 이어서 나온다 */
import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useInfiniteBookmarks, useRecordBookmarkView } from './bookmarkApi';
import { fetchClient } from './fetchClient';

jest.mock('./fetchClient');

test('마지막으로 받은 쪽을 모두 읽으면 남은 링크를 바로 다시 받는다', async () => {
  let unread = [1, 2, 3, 4, 5].map((bookmarkId) => ({ bookmarkId, viewCount: 0 }));
  let listRequests = 0;
  (fetchClient as jest.Mock).mockImplementation(async (path: string) => {
    const read = path.match(/bookmarks\/(\d+)\/read$/);
    if (read) {
      unread = unread.filter((b) => b.bookmarkId !== Number(read[1]));
      return { bookmarkId: Number(read[1]), viewCount: 1 };
    }
    listRequests++;
    const offset = Number(new URLSearchParams(path.split('?')[1]).get('offset') ?? 0);
    return { bookmarks: unread.slice(offset, offset + 2), totalCount: unread.length, matchingFolderIds: [] };
  });
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000 } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => ({
    list: useInfiniteBookmarks({ unreadOnly: true, limit: 2 }),
    read: useRecordBookmarkView(),
  }), { wrapper });
  const ids = () => result.current.list.data?.pages.flatMap((page) => page.bookmarks.map((b) => b.bookmarkId));
  await waitFor(() => expect(ids()).toEqual([1, 2]));

  await act(async () => { await result.current.read.mutateAsync(1); });
  await waitFor(() => expect(ids()).toEqual([2]));
  expect(listRequests).toBe(1); // 이어 받을 수 있으면 다시 조회하지 않는다

  await act(async () => { await result.current.read.mutateAsync(2); });
  await waitFor(() => expect(ids()).toEqual([3, 4]));
  expect(result.current.list.hasNextPage).toBe(true);
});
