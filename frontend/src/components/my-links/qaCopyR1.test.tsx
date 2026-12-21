/**
 * 내부 QA 1회차 영어 표기 수정 시험 (reviews/24-planner-qa.md ② R-01·R-02, 명세 2.4·2.5)
 * - R-01 링크 패널 머리 개수: en `1 link`/`5 links`(폴더 카드와 같은 소문자·복수형), ko 기존 `N Links` 그대로
 * - R-02 링크 이동 대화상자 개수: en `1 item`/`2 items`, ko 기존 `N items` 그대로
 * - 같은 종류: 폴더 카드 개수 en `1 link`/`5 links`(고정·팝업 모두), ko 기존 `N Links`(고정)·`N links`(팝업) 그대로
 */
import React from 'react';
import { fireEvent, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RightPanel } from './RightPanel';
import { FolderCard } from './FolderCard';
import { renderWithIntl } from '@/test/renderWithIntl';
import { fetchClient } from '@/lib/api/fetchClient';
import { useAuthStore } from '@/lib/store/authStore';
import { useFolderStore } from '@/lib/store/folderStore';
import { useUIStore } from '@/lib/store/uiStore';
import { FOLDER_TYPE, type FolderResponse } from '@/lib/types/folder';
import type { BookmarkResponse } from '@/lib/types/bookmark';
import type { AppLocale } from '@/i18n/config';
import { resetLocaleStoreForTest } from '@/i18n/localeStore';

jest.mock('@/lib/api/fetchClient', () => ({ ...jest.requireActual('@/lib/api/fetchClient'), fetchClient: jest.fn() }));
jest.mock('@/lib/analytics', () => ({ ANALYTICS_EVENTS: {}, trackEvent: jest.fn() }));
jest.mock('next/navigation', () => ({
  usePathname: () => '/my-links',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

let bookmarks: BookmarkResponse[] = [];
let totalCount = 0;
jest.mock('@/lib/api/bookmarkApi', () => ({
  useBookmarks: () => ({ data: undefined, isFetching: false, isError: false }),
  useInfiniteBookmarks: () => ({
    data: { pages: [{ bookmarks, totalCount, matchingFolderIds: [] }] },
    isLoading: false, isError: false, fetchNextPage: jest.fn(), hasNextPage: false, isFetchingNextPage: false,
  }),
  useDeleteBookmark: () => ({ mutate: jest.fn(), isPending: false }),
  useUpdateBookmark: () => ({ mutate: jest.fn(), mutateAsync: jest.fn(), isPending: false }),
  useRecordBookmarkView: () => ({ mutate: jest.fn() }),
  useCreateBookmark: () => ({ mutate: jest.fn(), mutateAsync: jest.fn(), isPending: false }),
  useAnalyzeUrl: () => ({ mutate: jest.fn(), mutateAsync: jest.fn(), isPending: false }),
}));

const api = fetchClient as jest.Mock;
const make = (id: number, name: string, bookmarkCount: number): FolderResponse => ({
  memberFolderId: id, ownerMemberId: 1, parentFolderId: null, folderName: name, description: null,
  folderType: FOLDER_TYPE.CUSTOM, bookmarkCount, pinned: false,
});
const remote = [make(1, 'Work', 5), make(2, 'Reading', 1)];

function bookmark(id: number): BookmarkResponse {
  return {
    bookmarkId: id, linkId: id, memberFolderId: 1, displayTitle: `Docs ${id}`, note: null, primaryCategoryId: null,
    viewCount: 0, lastViewedAt: null, tags: [], createdAt: new Date().toISOString(), updatedAt: null,
    link: {
      linkId: id, canonicalUrl: `https://example.com/${id}`, originalUrl: `https://example.com/${id}`, domain: 'example.com',
      title: `Docs ${id}`, description: null, thumbnailUrl: null, faviconUrl: null, contentType: 'WEB', createdAt: new Date().toISOString(), updatedAt: null,
    },
  };
}

function renderUi(ui: React.ReactElement, locale: AppLocale) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(['folders', 'root', 1], remote.map(f => ({ ...f })));
  client.setQueryData(['folders', 'pinned', 1], []);
  return renderWithIntl(<QueryClientProvider client={client}>{ui}</QueryClientProvider>, { locale });
}

function withLinks(n: number) {
  bookmarks = Array.from({ length: n }, (_, i) => bookmark(i + 1));
  totalCount = n;
}

beforeAll(() => {
  (globalThis as unknown as { IntersectionObserver: unknown }).IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

beforeEach(() => {
  jest.clearAllMocks();
  resetLocaleStoreForTest();
  api.mockImplementation(async (path: string) => {
    if (path.endsWith('/me/pinned')) return [];
    if (path.includes('/root')) return remote;
    return [];
  });
  useAuthStore.setState({ member: { memberId: 1 } as NonNullable<ReturnType<typeof useAuthStore.getState>['member']>, isInitializing: false, isAuthenticated: true });
  useFolderStore.setState({ searchQuery: '', searchScope: 'all', savedTodayFilter: false, unreadFilter: false, unorganizedFilter: false, selectedFolderId: 1 });
  useUIStore.setState({ rightPanelOpen: true, saveLinkDialogOpen: false, createFolderDialogOpen: false });
});

/** 링크 패널 머리의 개수 줄(제목 h2 바로 아래 p) */
function panelCount() {
  return screen.getByRole('heading', { level: 2 }).nextElementSibling?.textContent;
}

/** ⋯ → Bulk Edit → 링크 n개 선택 → Move → 이동 대화상자 머리 개수 */
function openMoveDialog(n: number) {
  fireEvent.click(screen.getByText('more_horiz', { selector: 'button > span' }));
  fireEvent.click(screen.getByText('Bulk Edit'));
  for (let i = 1; i <= n; i += 1) fireEvent.click(screen.getByText(`Docs ${i}`));
  fireEvent.click(screen.getByRole('button', { name: /Move$/ }));
  const title = screen.getByText('Move Links');
  return title.nextElementSibling?.textContent;
}

describe('R-01 링크 패널 머리 개수', () => {
  test.each([
    [1, '1 link'],
    [5, '5 links'],
    [0, '0 links'],
    [1234, '1,234 links'],
  ])('en %d → %s', async (n, expected) => {
    withLinks(Math.min(n, 5));
    totalCount = n;
    renderUi(<RightPanel />, 'en');
    await screen.findByText('Docs 1').catch(() => undefined);
    expect(panelCount()).toBe(expected);
  });

  test.each([
    [1, '1 Links'],
    [5, '5 Links'],
    [1234, '1234 Links'],
  ])('ko %d → 기존 %s 그대로', async (n, expected) => {
    withLinks(Math.min(n, 5));
    totalCount = n;
    renderUi(<RightPanel />, 'ko');
    await screen.findByText('Docs 1');
    expect(panelCount()).toBe(expected);
  });
});

describe('R-02 링크 이동 대화상자 개수', () => {
  test('en: 1 item / 2 items', async () => {
    withLinks(3);
    const first = renderUi(<RightPanel />, 'en');
    await screen.findByText('Docs 1');
    expect(openMoveDialog(1)).toBe('1 item');
    first.unmount();

    renderUi(<RightPanel />, 'en');
    await screen.findByText('Docs 1');
    expect(openMoveDialog(2)).toBe('2 items');
  });

  test('ko: 기존 1 items / 2 items 그대로', async () => {
    withLinks(3);
    const first = renderUi(<RightPanel />, 'ko');
    await screen.findByText('Docs 1');
    expect(openMoveDialog(1)).toBe('1 items');
    first.unmount();

    renderUi(<RightPanel />, 'ko');
    await screen.findByText('Docs 1');
    expect(openMoveDialog(2)).toBe('2 items');
  });
});

describe('폴더 카드 개수 (R-01과 같은 표기)', () => {
  function cardCount(folder: FolderResponse, variant: 'default' | 'popup', locale: AppLocale) {
    const view = renderUi(<FolderCard folder={folder} variant={variant} />, locale);
    const text = within(view.container).getByRole('heading', { level: 4 }).nextElementSibling?.textContent;
    view.unmount();
    return text;
  }

  test('en: 고정·팝업 모두 1 link / 5 links', () => {
    expect(cardCount(make(2, 'Reading', 1), 'default', 'en')).toBe('1 link');
    expect(cardCount(make(1, 'Work', 5), 'default', 'en')).toBe('5 links');
    expect(cardCount(make(2, 'Reading', 1), 'popup', 'en')).toBe('1 link');
    expect(cardCount(make(1, 'Work', 5), 'popup', 'en')).toBe('5 links');
  });

  test('ko: 기존 고정 N Links · 팝업 N links 그대로', () => {
    expect(cardCount(make(2, 'Reading', 1), 'default', 'ko')).toBe('1 Links');
    expect(cardCount(make(1, 'Work', 5), 'default', 'ko')).toBe('5 Links');
    expect(cardCount(make(2, 'Reading', 1), 'popup', 'ko')).toBe('1 links');
    expect(cardCount(make(1, 'Work', 5), 'popup', 'ko')).toBe('5 links');
  });
});
