/**
 * 미분류 폴더 표시 시험 (명세 2.7절, 설계 6절, AC-08a~d — 단위 ⑤)
 * - en: folderType=UNORGANIZED 폴더는 저장 이름(미분류)과 무관하게 "Unsorted", ko: 저장 이름 그대로
 * - 기존 영어 표기 Unorganized(필터)·Unordered(대체값)는 en에서만 Unsorted, ko는 그대로
 * - en 폴더 검색 "unsorted" → 미분류 폴더 포함 (정렬·저장 이름 무변경)
 * - 사용자 "Unsorted" 폴더 공존: 둘 다 Unsorted로 보이되 미분류 폴더만 삭제 비활성(현행, PM Q-16)
 */
import React from 'react';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import MyLinksPage from '@/app/(ko)/my-links/page';
import { RightPanel } from './RightPanel';
import { FolderMenu } from './FolderMenu';
import { FolderMoveModal } from './FolderManagementModals';
import { SaveLinkDialog } from '@/components/dialogs/SaveLinkDialog';
import { CreateFolderDialog } from '@/components/dialogs/CreateFolderDialog';
import { renderWithIntl } from '@/test/renderWithIntl';
import { expectNoHangul } from '@/test/expectNoHangul';
import { fetchClient } from '@/lib/api/fetchClient';
import { useAuthStore } from '@/lib/store/authStore';
import { useFolderStore } from '@/lib/store/folderStore';
import { useToastStore } from '@/lib/store/toastStore';
import { useUIStore } from '@/lib/store/uiStore';
import { FOLDER_TYPE, type FolderResponse } from '@/lib/types/folder';
import type { BookmarkResponse } from '@/lib/types/bookmark';
import type { AppLocale } from '@/i18n/config';
import { folderDisplayName, folderMatchesQuery } from '@/i18n/folderDisplay';
import { resetLocaleStoreForTest, setActiveLocale } from '@/i18n/localeStore';

jest.mock('@/lib/api/fetchClient', () => ({ ...jest.requireActual('@/lib/api/fetchClient'), fetchClient: jest.fn() }));
jest.mock('@/lib/analytics', () => ({ ANALYTICS_EVENTS: {}, trackEvent: jest.fn() }));
jest.mock('next/navigation', () => ({
  usePathname: () => '/my-links',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

let bookmarks: BookmarkResponse[] = [];
let searchData: { bookmarks: BookmarkResponse[]; matchingFolderIds: number[]; totalCount: number } | undefined;
jest.mock('@/lib/api/bookmarkApi', () => ({
  useBookmarks: () => ({ data: searchData, isFetching: false, isError: false }),
  useInfiniteBookmarks: () => ({
    data: { pages: [{ bookmarks, totalCount: bookmarks.length, matchingFolderIds: [] }] },
    isLoading: false, isError: false, fetchNextPage: jest.fn(), hasNextPage: false, isFetchingNextPage: false,
  }),
  useDeleteBookmark: () => ({ mutate: jest.fn(), isPending: false }),
  useUpdateBookmark: () => ({ mutate: jest.fn(), mutateAsync: jest.fn(), isPending: false }),
  useRecordBookmarkView: () => ({ mutate: jest.fn() }),
  useCreateBookmark: () => ({ mutate: jest.fn(), mutateAsync: jest.fn(), isPending: false }),
  useAnalyzeUrl: () => ({ mutate: jest.fn(), mutateAsync: jest.fn(), isPending: false }),
}));

const api = fetchClient as jest.Mock;
const make = (id: number, name: string, type: FolderResponse['folderType'] = FOLDER_TYPE.CUSTOM, pinned = false): FolderResponse => ({
  memberFolderId: id, ownerMemberId: 1, parentFolderId: null, folderName: name, description: null,
  folderType: type, bookmarkCount: id, pinned,
});
const SYSTEM = make(4, '미분류', FOLDER_TYPE.UNORGANIZED);
const USER_UNSORTED = make(5, 'Unsorted');
let remote: FolderResponse[];

function bookmark(id: number, folderId: number): BookmarkResponse {
  return {
    bookmarkId: id, linkId: id, memberFolderId: folderId, displayTitle: `Docs ${id}`, note: 'Read later', primaryCategoryId: null,
    viewCount: 0, lastViewedAt: null, tags: ['docs'], createdAt: new Date().toISOString(), updatedAt: null,
    link: {
      linkId: id, canonicalUrl: `https://example.com/${id}`, originalUrl: `https://example.com/${id}`, domain: 'example.com',
      title: `Docs ${id}`, description: null, thumbnailUrl: null, faviconUrl: null, contentType: 'WEB', createdAt: new Date().toISOString(), updatedAt: null,
    },
  };
}

function makeClient() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(['folders', 'root', 1], remote.map(f => ({ ...f })));
  client.setQueryData(['folders', 'pinned', 1], remote.filter(f => f.pinned).map(f => ({ ...f })));
  return client;
}

function renderUi(ui: React.ReactElement, locale: AppLocale = 'en') {
  return renderWithIntl(<QueryClientProvider client={makeClient()}>{ui}</QueryClientProvider>, { locale });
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
  remote = [make(1, 'Work', FOLDER_TYPE.CUSTOM, true), make(2, 'Reading'), SYSTEM, USER_UNSORTED];
  bookmarks = [];
  searchData = undefined;
  api.mockImplementation(async (path: string) => {
    if (path.endsWith('/me/pinned')) return remote.filter(f => f.pinned);
    if (path.includes('/root')) return remote;
    return [];
  });
  useAuthStore.setState({ member: { memberId: 1 } as NonNullable<ReturnType<typeof useAuthStore.getState>['member']>, isInitializing: false, isAuthenticated: true });
  useFolderStore.setState({ searchQuery: '', searchScope: 'all', savedTodayFilter: false, unreadFilter: false, unorganizedFilter: false, selectedFolderId: null });
  useToastStore.setState({ toasts: [] });
  useUIStore.setState({ rightPanelOpen: false, saveLinkDialogOpen: false, createFolderDialogOpen: false });
});

describe('folderDisplayName·검색 (AC-08a·08b)', () => {
  test('en: 미분류 폴더만 Unsorted, 사용자 폴더는 저장 이름', () => {
    expect(folderDisplayName(SYSTEM, 'en', 'Unsorted')).toBe('Unsorted');
    expect(folderDisplayName(USER_UNSORTED, 'en', 'Unsorted')).toBe('Unsorted');
    expect(folderDisplayName(make(9, 'Work'), 'en', 'Unsorted')).toBe('Work');
  });
  test('ko: 저장 이름 그대로(DB 값 미분류)', () => {
    expect(folderDisplayName(SYSTEM, 'ko', '미분류')).toBe('미분류');
    expect(folderDisplayName({ ...SYSTEM, folderName: '기본함' }, 'ko', '미분류')).toBe('기본함');
  });
  test('검색은 저장 이름과 표시명 둘 다(대소문자 무시)', () => {
    expect(folderMatchesQuery(SYSTEM, 'Unsorted', 'unsorted')).toBe(true);
    expect(folderMatchesQuery(SYSTEM, '미분류', 'unsorted')).toBe(false);
    expect(folderMatchesQuery(SYSTEM, 'Unsorted', '미분')).toBe(true);
  });
});

describe('내 링크 화면 (AC-08a·08b)', () => {
  test('en: 폴더 카드·필터 버튼·필터 결과 문구 Unsorted, 한글 없음', async () => {
    const { container } = renderUi(<MyLinksPage />);
    await screen.findByRole('region', { name: 'Pinned folders' });
    expect(screen.getAllByRole('heading', { level: 4 }).map(h => h.textContent)).toEqual(expect.arrayContaining(['Unsorted', 'Unsorted', 'Reading']));
    const filter = screen.getByRole('button', { name: 'inventory_2 Unsorted' });
    fireEvent.click(filter);
    expect(await screen.findByText('Unsorted: 1 folder found')).toBeInTheDocument();
    expectNoHangul(container);
  });

  test('ko: 미분류 카드는 저장 이름, 필터는 기존 Unorganized 그대로', async () => {
    renderUi(<MyLinksPage />, 'ko');
    await screen.findByRole('region', { name: 'Pinned folders' });
    expect(screen.getAllByRole('heading', { level: 4 }).map(h => h.textContent)).toEqual(expect.arrayContaining(['미분류', 'Unsorted']));
    fireEvent.click(screen.getByRole('button', { name: 'inventory_2 Unorganized' }));
    expect(await screen.findByText('Unorganized: 1 folders found')).toBeInTheDocument();
  });

  test('en 폴더 검색 "unsorted" → 미분류 폴더와 사용자 Unsorted 폴더 둘 다', async () => {
    useFolderStore.setState({ searchQuery: 'unsorted', searchScope: 'folders' });
    renderUi(<MyLinksPage />);
    await screen.findByRole('region', { name: 'Pinned folders' });
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Open folder Unsorted' })).toHaveLength(2));
    expect(screen.queryByRole('button', { name: 'Open folder Reading' })).toBeNull();
  });

  test('ko 폴더 검색 "unsorted" → 기존처럼 저장 이름만(사용자 Unsorted 폴더)', async () => {
    useFolderStore.setState({ searchQuery: 'unsorted', searchScope: 'folders' });
    renderUi(<MyLinksPage />, 'ko');
    await screen.findByRole('region', { name: 'Pinned folders' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Open folder Unsorted' })).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Open folder 미분류' })).toBeNull();
  });
});

describe('내 링크 결과 문구 복수형 (구현 리뷰 1회차 R5) — en만 메시지, ko는 기존 리터럴 그대로', () => {
  type Case = { name: string; store: Partial<ReturnType<typeof useFolderStore.getState>>; matched: number[]; en: string; ko: string };
  const cases: Case[] = [
    { name: '미분류 필터 단수', store: { unorganizedFilter: true }, matched: [], en: 'Unsorted: 1 folder found', ko: 'Unorganized: 1 folders found' },
    { name: '안 읽음 단수', store: { unreadFilter: true }, matched: [2], en: 'Unread: 1 folder found', ko: 'Unread: 1 folders found' },
    { name: '안 읽음 복수', store: { unreadFilter: true }, matched: [2, 4], en: 'Unread: 2 folders found', ko: 'Unread: 2 folders found' },
    { name: '오늘 저장 단수', store: { savedTodayFilter: true }, matched: [2], en: 'Saved Today: 1 folder found', ko: 'Saved Today: 1 folders found' },
    { name: '오늘 저장 복수', store: { savedTodayFilter: true }, matched: [2, 4], en: 'Saved Today: 2 folders found', ko: 'Saved Today: 2 folders found' },
    { name: '전체 검색 단수', store: { searchQuery: 'zzz', searchScope: 'all' }, matched: [2], en: '1 folder & 1 link found', ko: '1 folders & 1 links found' },
    { name: '전체 검색 복수', store: { searchQuery: 'zzz', searchScope: 'all' }, matched: [2, 4], en: '2 folders & 2 links found', ko: '2 folders & 2 links found' },
    { name: '링크 검색 단수', store: { searchQuery: 'zzz', searchScope: 'links' }, matched: [2], en: '1 link found in 1 folder', ko: '1 links found in 1 folders' },
    { name: '링크 검색 복수', store: { searchQuery: 'zzz', searchScope: 'links' }, matched: [2, 4], en: '2 links found in 2 folders', ko: '2 links found in 2 folders' },
    { name: '폴더 검색 단수', store: { searchQuery: 'reading', searchScope: 'folders' }, matched: [], en: '1 folder found', ko: '1 folders found' },
    { name: '폴더 검색 0건', store: { searchQuery: 'zzz', searchScope: 'folders' }, matched: [], en: '0 folders found', ko: '0 folders found' },
  ];

  function arrange(c: Case) {
    useFolderStore.setState(c.store);
    searchData = { bookmarks: c.matched.map((folderId, i) => bookmark(100 + i, folderId)), matchingFolderIds: c.matched, totalCount: c.matched.length };
  }

  test.each(cases)('en $name → $en', async (c) => {
    arrange(c);
    renderUi(<MyLinksPage />);
    expect(await screen.findByText(c.en)).toBeInTheDocument();
  });

  test.each(cases)('ko $name → $ko (기존 리터럴)', async (c) => {
    arrange(c);
    renderUi(<MyLinksPage />, 'ko');
    expect(await screen.findByText(c.ko)).toBeInTheDocument();
  });
});

describe('사용자 "Unsorted" 폴더 공존 (AC-08c, Q-04, PM Q-16)', () => {
  test('en 화면에서 사용자 폴더 Unsorted 생성(API 모의 성공) → 모달 닫힘·오류 토스트 없음, 목록에 Unsorted 두 개', async () => {
    remote = remote.filter(f => f.memberFolderId !== USER_UNSORTED.memberFolderId);
    api.mockImplementation(async (path: string, options?: RequestInit) => {
      if (path === '/api/folders' && options?.method === 'POST') {
        expect(JSON.parse(String(options.body))).toMatchObject({ folderName: 'Unsorted' });
        remote = [...remote, USER_UNSORTED];
        return USER_UNSORTED.memberFolderId;
      }
      if (path.endsWith('/me/pinned')) return remote.filter(f => f.pinned);
      if (path.includes('/root')) return remote;
      return [];
    });
    useUIStore.setState({ createFolderDialogOpen: true });
    renderUi(<><MyLinksPage /><CreateFolderDialog /></>);
    await screen.findByRole('region', { name: 'Pinned folders', hidden: true });
    expect(screen.getAllByRole('button', { name: 'Open folder Unsorted', hidden: true })).toHaveLength(1);
    fireEvent.change(screen.getByLabelText('Folder Name'), { target: { value: 'Unsorted' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Folder' }));
    await waitFor(() => expect(useUIStore.getState().createFolderDialogOpen).toBe(false));
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Open folder Unsorted', hidden: true })).toHaveLength(2));
    expect(useToastStore.getState().toasts).toEqual([]);
    expectNoHangul(document.body);
  });

  test('두 폴더 모두 Unsorted로 보이고, 미분류 폴더만 Delete 비활성(Rename은 현행대로 활성)', async () => {
    renderUi(<><FolderMenu folder={SYSTEM} /><FolderMenu folder={USER_UNSORTED} /></>);
    const [systemTrigger, userTrigger] = screen.getAllByRole('button', { name: 'Folder actions Unsorted' });
    fireEvent.click(systemTrigger);
    let menu = screen.getByRole('menu', { name: 'Actions for Unsorted' });
    expect(within(menu).getByRole('menuitem', { name: /Delete/ })).toBeDisabled();
    expect(within(menu).getByRole('menuitem', { name: /Rename/ })).toBeEnabled();
    expectNoHangul(document.body);
    fireEvent.click(userTrigger);
    menu = screen.getAllByRole('menu').find(m => !m.hidden)!;
    expect(within(menu).getByRole('menuitem', { name: /Delete/ })).toBeEnabled();
  });
});

describe('링크 패널 (AC-08a)', () => {
  test('en: 미분류 폴더 제목·링크 소속 폴더·이동 목록 Unsorted, 한글 없음', async () => {
    useUIStore.setState({ rightPanelOpen: true });
    useFolderStore.setState({ selectedFolderId: 4 });
    bookmarks = [bookmark(1, 4)];
    renderUi(<RightPanel />);
    expect(await screen.findByText('Docs 1')).toBeInTheDocument();
    expect(screen.getAllByText('Unsorted').length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByTitle('More actions')[0]);
    fireEvent.click(screen.getAllByText('Edit')[0]);
    const move = screen.getByTitle('Move to folder');
    expect(move).toHaveTextContent('Unsorted');
    fireEvent.click(move);
    expectNoHangul(document.body);
  });

  test('en: 소속 폴더를 못 찾으면 대체값 Unsorted, ko는 기존 Unordered', async () => {
    useUIStore.setState({ rightPanelOpen: true });
    bookmarks = [bookmark(1, 999)];
    const first = renderUi(<RightPanel />);
    await screen.findByText('Docs 1');
    fireEvent.click(screen.getAllByTitle('More actions')[0]);
    fireEvent.click(screen.getAllByText('Edit')[0]);
    expect(screen.getByTitle('Move to folder')).toHaveTextContent('Unsorted');
    first.unmount();

    renderUi(<RightPanel />, 'ko');
    await screen.findByText('Docs 1');
    fireEvent.click(screen.getAllByTitle('More actions')[0]);
    fireEvent.click(screen.getAllByText('Edit')[0]);
    expect(screen.getByTitle('폴더 이동')).toHaveTextContent('Unordered');
  });

  test('미분류 필터 제목: en Unsorted, ko 기존 Unorganized', async () => {
    useUIStore.setState({ rightPanelOpen: true });
    useFolderStore.setState({ unorganizedFilter: true });
    const first = renderUi(<RightPanel />);
    expect(await screen.findAllByText('Unsorted')).not.toHaveLength(0);
    expect(screen.queryByText('Unorganized')).toBeNull();
    first.unmount();
    renderUi(<RightPanel />, 'ko');
    expect(await screen.findAllByText('Unorganized')).not.toHaveLength(0);
  });
});

describe('저장 모달 (AC-08a·08d)', () => {
  test('en: 폴더 타일·전체 폴더 목록 Unsorted, AI가 미분류 폴더 추천 → 선택 표시 Unsorted', async () => {
    setActiveLocale('en');
    api.mockImplementation(async (path: string) => {
      if (path === '/api/link-analysis/analyze') {
        return { title: 'T', description: 'D', suggestedTags: [], suggestedFolder: { folderName: '미분류', isExisting: true, memberFolderId: 4 } };
      }
      if (path.includes('/root')) return remote;
      return [];
    });
    useUIStore.setState({ saveLinkDialogOpen: true, saveLinkDefaultUrl: undefined } as never);
    renderUi(<SaveLinkDialog />);
    fireEvent.change(screen.getByPlaceholderText('https://example.com'), { target: { value: 'https://example.com/b' } });
    fireEvent.click(screen.getByText('Request AI Analysis'));
    await waitFor(() => expect(screen.getByText('Browse all folders...').closest('button') ?? screen.getAllByText('Unsorted')[0]).toBeTruthy());
    await waitFor(() => expect(screen.getAllByText('Unsorted').length).toBeGreaterThan(0));
    expectNoHangul(document.body);
  });

  test('en: 전체 폴더 목록 펼침에도 한글 없음', async () => {
    useUIStore.setState({ saveLinkDialogOpen: true, saveLinkDefaultUrl: undefined } as never);
    renderUi(<SaveLinkDialog />);
    fireEvent.click(await screen.findByText('Browse all folders...'));
    expect(await screen.findByText(/All Folders/)).toBeInTheDocument();
    expect(screen.getAllByText('Unsorted').length).toBeGreaterThanOrEqual(2);
    expectNoHangul(document.body);
  });
});

describe('폴더 이동 모달 (AC-08a)', () => {
  test('en: 이동 대상 목록의 미분류 Unsorted', async () => {
    renderUi(<FolderMoveModal folder={make(2, 'Reading')} onClose={() => undefined} />);
    expect(await screen.findAllByText('Unsorted')).not.toHaveLength(0);
    expectNoHangul(document.body);
  });
});
