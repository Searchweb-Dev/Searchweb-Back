/**
 * 내부 QA 디자인 필수 결함 D-1 시험 (reviews/24-designer-qa.md ②, AC-12a ①②, PM 결정 A안)
 * - 영어 화면의 시스템 미분류 폴더 카드 이름(서비스 문구 "Unsorted"): 말줄임(truncate) 없음, 줄바꿈 허용, 좁은 폭에서 글자 축소
 * - 사용자 폴더 카드(같은 이름 "Unsorted" 포함)는 truncate 유지
 * - 한국어 화면: 미분류 이름은 저장 이름(사용자가 바꿀 수 있는 데이터)이라 기존 truncate 그대로 → 렌더 무변경
 * - DUMP_DIR 환경변수가 있으면 ko/en 내 링크 화면(고정 모드·패널 열림) 렌더 덤프를 남긴다(변경 전후 비교용)
 */
import React from 'react';
import fs from 'fs';
import path from 'path';
import { screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import MyLinksPage from '@/app/(ko)/my-links/page';
import { FolderCard } from './FolderCard';
import { renderWithIntl } from '@/test/renderWithIntl';
import { fetchClient } from '@/lib/api/fetchClient';
import { useAuthStore } from '@/lib/store/authStore';
import { useFolderStore } from '@/lib/store/folderStore';
import { useUIStore } from '@/lib/store/uiStore';
import { FOLDER_TYPE, type FolderResponse } from '@/lib/types/folder';
import type { AppLocale } from '@/i18n/config';
import { resetLocaleStoreForTest } from '@/i18n/localeStore';

jest.mock('@/lib/api/fetchClient', () => ({ ...jest.requireActual('@/lib/api/fetchClient'), fetchClient: jest.fn() }));
jest.mock('@/lib/analytics', () => ({ ANALYTICS_EVENTS: {}, trackEvent: jest.fn() }));
jest.mock('next/navigation', () => ({
  usePathname: () => '/my-links',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));
jest.mock('@/lib/api/bookmarkApi', () => ({
  useBookmarks: () => ({ data: undefined, isFetching: false, isError: false }),
  useInfiniteBookmarks: () => ({
    data: { pages: [{ bookmarks: [], totalCount: 0, matchingFolderIds: [] }] },
    isLoading: false, isError: false, fetchNextPage: jest.fn(), hasNextPage: false, isFetchingNextPage: false,
  }),
  useDeleteBookmark: () => ({ mutate: jest.fn(), isPending: false }),
  useUpdateBookmark: () => ({ mutate: jest.fn(), mutateAsync: jest.fn(), isPending: false }),
  useRecordBookmarkView: () => ({ mutate: jest.fn() }),
  useCreateBookmark: () => ({ mutate: jest.fn(), mutateAsync: jest.fn(), isPending: false }),
  useAnalyzeUrl: () => ({ mutate: jest.fn(), mutateAsync: jest.fn(), isPending: false }),
}));

const api = fetchClient as jest.Mock;
const make = (id: number, name: string, type: FolderResponse['folderType'] = FOLDER_TYPE.CUSTOM): FolderResponse => ({
  memberFolderId: id, ownerMemberId: 1, parentFolderId: null, folderName: name, description: null,
  folderType: type, bookmarkCount: id, pinned: false,
});
const SYSTEM = make(4, '미분류', FOLDER_TYPE.UNORGANIZED);
const USER_UNSORTED = make(5, 'Unsorted');
const LONG_USER = make(6, 'A very long user folder name that should truncate');
const remote = [make(1, 'Work'), make(2, 'Reading'), SYSTEM, USER_UNSORTED, LONG_USER];

function renderUi(ui: React.ReactElement, locale: AppLocale) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(['folders', 'root', 1], remote.map(f => ({ ...f })));
  client.setQueryData(['folders', 'pinned', 1], []);
  return renderWithIntl(<QueryClientProvider client={client}>{ui}</QueryClientProvider>, { locale });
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
  api.mockImplementation(async (p: string) => {
    if (p.endsWith('/me/pinned')) return [];
    if (p.includes('/root')) return remote;
    return [];
  });
  useAuthStore.setState({ member: { memberId: 1 } as NonNullable<ReturnType<typeof useAuthStore.getState>['member']>, isInitializing: false, isAuthenticated: true });
  useFolderStore.setState({ searchQuery: '', searchScope: 'all', savedTodayFilter: false, unreadFilter: false, unorganizedFilter: false, selectedFolderId: null });
  useUIStore.setState({ rightPanelOpen: false, saveLinkDialogOpen: false, createFolderDialogOpen: false });
});

function cardName(folder: FolderResponse, variant: 'default' | 'popup', locale: AppLocale) {
  const view = renderUi(<FolderCard folder={folder} variant={variant} />, locale);
  const h4 = view.container.querySelector('h4') as HTMLElement;
  const info = { text: h4.textContent, cls: h4.className.split(/\s+/), parentCls: (h4.parentElement as HTMLElement).className.split(/\s+/), style: h4.getAttribute('style') };
  view.unmount();
  return info;
}

describe('D-1 영어 시스템 미분류 카드 이름 (서비스 문구, 말줄임 금지)', () => {
  test.each(['default', 'popup'] as const)('en %s: Unsorted, truncate 없음·줄바꿈 허용·좁은 폭 글자 축소', (variant) => {
    const n = cardName(SYSTEM, variant, 'en');
    expect(n.text).toBe('Unsorted');
    expect(n.cls).not.toContain('truncate');
    expect(n.cls).toEqual(expect.arrayContaining(['whitespace-normal', 'break-words']));
    // 이름 칸 폭 기준 글자 축소(넓은 폭에서는 기존 11.5px 그대로): 부모가 크기 질의 컨테이너
    expect(n.cls).toContain('text-[length:min(11.5px,20cqi)]');
    expect(n.parentCls).toContain('@container');
  });

  test.each(['default', 'popup'] as const)('en %s: 사용자 폴더(같은 이름 Unsorted·긴 이름 포함)는 truncate 유지', (variant) => {
    for (const f of [USER_UNSORTED, LONG_USER, make(1, 'Work')]) {
      const n = cardName(f, variant, 'en');
      expect(n.cls).toContain('truncate');
      expect(n.cls).toContain('text-[11.5px]');
      expect(n.cls).not.toContain('whitespace-normal');
      expect(n.parentCls).not.toContain('@container');
    }
  });
});

describe('D-1 한국어 화면 무변경', () => {
  test.each(['default', 'popup'] as const)('ko %s: 미분류 카드는 저장 이름·사용자 폴더와 같은 클래스(truncate)', (variant) => {
    const sys = cardName(SYSTEM, variant, 'ko');
    const user = cardName(make(1, 'Work'), variant, 'ko');
    expect(sys.text).toBe('미분류');
    expect(sys.cls).toContain('truncate');
    expect(sys.cls).toEqual(user.cls);
    expect(sys.parentCls).toEqual(user.parentCls);
  });
});

describe('렌더 덤프 (DUMP_DIR 있을 때만 파일 기록)', () => {
  test.each(['ko', 'en'] as const)('%s 내 링크 고정 모드·패널 열림', async (locale) => {
    useUIStore.setState({ panelMode: 'fixed', rightPanelOpen: true });
    const { container } = renderUi(<MyLinksPage />, locale);
    await screen.findAllByText(locale === 'en' ? 'Unsorted' : '미분류', { selector: 'h4' });
    const html = container.innerHTML.replace(/(id|aria-controls|aria-labelledby|for)="[^"]*:r[0-9a-z]+:[^"]*"/g, '$1="<id>"').replace(/></g, '>\n<');
    expect(html.length).toBeGreaterThan(0);
    const dir = process.env.DUMP_DIR;
    if (dir) {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `my-links-fixed-${locale}.html`), html + '\n');
    }
  });
});
