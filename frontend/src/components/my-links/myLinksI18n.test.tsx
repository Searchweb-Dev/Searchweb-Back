/**
 * 내 링크 화면·링크 패널·고정·공용 부품 영어 지원 시험 (설계 3.5·3.9·4.4절, 11.1절 — 단위 ③)
 * - S3: 영어 렌더(내 링크 주요 상태·링크 패널·고정 메뉴·정렬 메뉴)에 한글 없음
 * - 토스트 언어: 결과 안내는 끝난 시점에 적용된 언어
 * - 전환 상태 유지: 폴더 선택·검색어·필터·폴더 메뉴·저장 모달 입력 유지, 재조회 없음, 같은 DOM 노드
 * - 링크 패널 7일 이상 날짜: en은 KST `Nov 21, 2026`, ko는 기존 toLocaleDateString()
 * - Toaster 최대 폭, AI 분석 요청 language
 */
import React, { useState } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import MyLinksPage from '@/app/(ko)/my-links/page';
import { RightPanel, formatRelativeTime } from './RightPanel';
import { PinAction } from './PinAction';
import { SortDropdown } from '@/components/ui/SortDropdown';
import { Toaster } from '@/components/ui/Toaster';
import { SaveLinkDialog } from '@/components/dialogs/SaveLinkDialog';
import { LocaleSwitch } from '@/components/layout/LocaleSwitch';
import { I18nProvider } from '@/i18n/I18nProvider';
import { renderWithIntl } from '@/test/renderWithIntl';
import { expectNoHangul } from '@/test/expectNoHangul';
import { fetchClient, ApiError } from '@/lib/api/fetchClient';
import { analyzeLink } from '@/lib/api/linkAnalysisApi';
import { useAuthStore } from '@/lib/store/authStore';
import { useFolderStore } from '@/lib/store/folderStore';
import { useToastStore } from '@/lib/store/toastStore';
import { useUIStore } from '@/lib/store/uiStore';
import { FOLDER_TYPE, type FolderResponse } from '@/lib/types/folder';
import type { BookmarkResponse } from '@/lib/types/bookmark';
import { TIME_ZONE, type AppLocale } from '@/i18n/config';
import { koMessages, type Messages } from '@/i18n/messages';
import { enMessages } from '@/i18n/messages/en';
import { resetLocaleStoreForTest, setActiveLocale } from '@/i18n/localeStore';

jest.mock('@/lib/api/fetchClient', () => ({ ...jest.requireActual('@/lib/api/fetchClient'), fetchClient: jest.fn() }));
jest.mock('@/lib/analytics', () => ({ ANALYTICS_EVENTS: {}, trackEvent: jest.fn() }));
jest.mock('next/navigation', () => ({
  usePathname: () => '/my-links',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

const NOW = new Date('2026-12-16T03:00:00Z').getTime();
const OLD_ISO = '2026-11-20T15:30:00Z'; // KST 2026-11-21 00:30 (UTC·LA에서는 11-20)

let bookmarks: BookmarkResponse[] = [];
jest.mock('@/lib/api/bookmarkApi', () => ({
  useBookmarks: () => ({ data: undefined, isFetching: false, isError: false }),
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
const make = (id: number, name: string, pinned = false, type: FolderResponse['folderType'] = FOLDER_TYPE.CUSTOM): FolderResponse => ({
  memberFolderId: id, ownerMemberId: 1, parentFolderId: null, folderName: name, description: null,
  folderType: type, bookmarkCount: id, pinned,
});
let remote: FolderResponse[];

function serveFolders() {
  api.mockImplementation(async (path: string) => {
    if (path.endsWith('/me/pinned')) return remote.filter(f => f.pinned).map(f => ({ ...f }));
    if (path.includes('/root')) return remote.map(f => ({ ...f }));
    if (path.includes('/tags')) return [];
    return [];
  });
}

function makeClient(prefill = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  if (prefill) {
    client.setQueryData(['folders', 'root', 1], remote.map(f => ({ ...f })));
    client.setQueryData(['folders', 'pinned', 1], remote.filter(f => f.pinned).map(f => ({ ...f })));
  }
  return client;
}

function bookmark(id: number, createdAt: string): BookmarkResponse {
  return {
    bookmarkId: id, linkId: id, memberFolderId: 1, displayTitle: `Docs ${id}`, note: 'Read later', primaryCategoryId: null,
    viewCount: 0, lastViewedAt: null, tags: ['docs'], createdAt, updatedAt: null,
    link: {
      linkId: id, canonicalUrl: `https://example.com/${id}`, originalUrl: `https://example.com/${id}`, domain: 'example.com',
      title: `Docs ${id}`, description: null, thumbnailUrl: null, faviconUrl: null, contentType: 'WEB', createdAt, updatedAt: null,
    },
  };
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
  window.localStorage.clear();
  remote = [make(1, 'Work', true), make(2, 'Reading'), make(3, 'Design'), make(4, 'Inbox', false, FOLDER_TYPE.UNORGANIZED)];
  bookmarks = [];
  serveFolders();
  useAuthStore.setState({ member: { memberId: 1 } as NonNullable<ReturnType<typeof useAuthStore.getState>['member']>, isInitializing: false, isAuthenticated: true });
  useFolderStore.setState({ searchQuery: '', searchScope: 'all', savedTodayFilter: false, unreadFilter: false, unorganizedFilter: false, selectedFolderId: null });
  useToastStore.setState({ toasts: [] });
  useUIStore.setState({ rightPanelOpen: false, saveLinkDialogOpen: false, createFolderDialogOpen: false });
});

describe('정렬 메뉴 "선택 불가" (D-18)', () => {
  test('en: Unavailable', () => {
    renderWithIntl(<SortDropdown value="" onChange={() => undefined} options={[]} />, { locale: 'en' });
    expect(screen.getByText('Unavailable')).toBeInTheDocument();
  });

  test('md 크기 en: Unavailable', () => {
    const { container } = renderWithIntl(<SortDropdown size="md" value="" onChange={() => undefined} options={[]} />, { locale: 'en' });
    expectNoHangul(container);
  });

  test('ko: 선택 불가 (기존 그대로)', () => {
    renderWithIntl(<SortDropdown value="" onChange={() => undefined} options={[]} />, { locale: 'ko' });
    expect(screen.getByText('선택 불가')).toBeInTheDocument();
  });
});

describe('내 링크 화면 영어 렌더 한글 없음 (S3, AC-04a)', () => {
  function renderPage(client: QueryClient, locale: AppLocale = 'en') {
    return renderWithIntl(<QueryClientProvider client={client}><MyLinksPage /></QueryClientProvider>, { locale });
  }

  test('기본 상태(고정 폴더·내 폴더·필터·모드 버튼)', async () => {
    const { container } = renderPage(makeClient());
    await screen.findByRole('region', { name: 'Pinned folders' });
    expectNoHangul(container);
    expect(screen.getByTitle('Open folders in a pop-up drawer')).toBeInTheDocument();
    expect(screen.getByTitle('Keep the right panel open')).toBeInTheDocument();
  });

  test('고정 폴더 로딩', () => {
    const client = makeClient(false);
    client.setQueryData(['folders', 'root', 1], remote.map(f => ({ ...f })));
    api.mockImplementation(() => new Promise(() => {}));
    const { container } = renderPage(client);
    expect(screen.getByText('Loading pinned folders...')).toBeInTheDocument();
    expectNoHangul(container);
  });

  test('고정 폴더 오류 + Try again', async () => {
    const client = makeClient(false);
    client.setQueryData(['folders', 'root', 1], remote.map(f => ({ ...f })));
    api.mockImplementation(async (path: string) => {
      if (path.endsWith('/me/pinned')) throw new ApiError({ status: 500, message: '서버 오류' });
      return remote;
    });
    const { container } = renderPage(client);
    const alert = await screen.findByText(/Couldn't load pinned folders\./);
    expect(within(alert).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expectNoHangul(container);
  });

  test('고정 폴더 빈 상태', async () => {
    remote = remote.map(f => ({ ...f, pinned: false }));
    const { container } = renderPage(makeClient());
    expect(await screen.findByText('Pin the folders you use most 📌')).toBeInTheDocument();
    expectNoHangul(container);
  });

  test('폴더 목록 오류', async () => {
    const client = makeClient(false);
    api.mockImplementation(async () => { throw new ApiError({ status: 500, message: '서버 오류' }); });
    const { container } = renderPage(client);
    expect(await screen.findByText("Couldn't load your folders")).toBeInTheDocument();
    expectNoHangul(container);
  });

  test('한국어 화면 문구는 기존 그대로', async () => {
    remote = remote.map(f => ({ ...f, pinned: false }));
    renderPage(makeClient(), 'ko');
    expect(await screen.findByText('자주 찾는 폴더를 고정해보세요 📌')).toBeInTheDocument();
    expect(screen.getByTitle('폴더 클릭 시 팝업(드로어) 모드')).toBeInTheDocument();
    expect(screen.getByTitle('우측 패널 상시 고정 모드')).toBeInTheDocument();
  });
});

describe('링크 패널 영어 렌더 (S3·AC-06e)', () => {
  beforeEach(() => {
    jest.spyOn(Date, 'now').mockReturnValue(NOW);
    useUIStore.setState({ rightPanelOpen: true });
    useFolderStore.setState({ selectedFolderId: 1 });
    bookmarks = [bookmark(1, OLD_ISO), bookmark(2, new Date(NOW - 3 * 86_400_000).toISOString())];
  });
  afterEach(() => jest.restoreAllMocks());

  test('목록·7일 이상 날짜(KST)·상대 시간, 한글 없음', async () => {
    const { container } = renderWithIntl(<QueryClientProvider client={makeClient()}><RightPanel /></QueryClientProvider>, { locale: 'en' });
    expect(await screen.findByText('Nov 21, 2026')).toBeInTheDocument();
    expect(screen.getByText('3d ago')).toBeInTheDocument();
    expectNoHangul(container.ownerDocument.body);
  });

  test('편집 모드의 폴더 이동 버튼 title은 영어', async () => {
    renderWithIntl(<QueryClientProvider client={makeClient()}><RightPanel /></QueryClientProvider>, { locale: 'en' });
    fireEvent.click(screen.getAllByTitle('More actions')[0]);
    fireEvent.click(screen.getAllByText('Edit')[0]);
    expect(screen.getByTitle('Move to folder')).toBeInTheDocument();
    expectNoHangul(document.body);
  });
});

describe('링크 패널 7일 이상 날짜 (D-10, AC-06e)', () => {
  const originalTz = process.env.TZ;
  afterEach(() => {
    process.env.TZ = originalTz;
    jest.restoreAllMocks();
  });

  test.each(['America/Los_Angeles', 'UTC', 'Asia/Seoul'])('TZ=%s 에서도 en은 KST 날짜 Nov 21, 2026', (tz) => {
    process.env.TZ = tz;
    jest.spyOn(Date, 'now').mockReturnValue(NOW);
    expect(formatRelativeTime(OLD_ISO, 'en')).toBe('Nov 21, 2026');
  });

  test('en 날짜는 대시보드 날짜 키(KST)와 같은 날', () => {
    jest.spyOn(Date, 'now').mockReturnValue(NOW);
    const kstKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(OLD_ISO));
    expect(kstKey).toBe('2026-11-21');
    expect(formatRelativeTime(OLD_ISO, 'en')).toBe('Nov 21, 2026');
  });

  test.each(['America/Los_Angeles', 'UTC'])('TZ=%s 에서 ko는 기존 toLocaleDateString() 그대로', (tz) => {
    process.env.TZ = tz;
    jest.spyOn(Date, 'now').mockReturnValue(NOW);
    expect(formatRelativeTime(OLD_ISO, 'ko')).toBe(new Date(OLD_ISO).toLocaleDateString());
    expect(formatRelativeTime(OLD_ISO)).toBe(new Date(OLD_ISO).toLocaleDateString());
  });

  test('7일 미만 상대 시간은 두 언어 공통', () => {
    jest.spyOn(Date, 'now').mockReturnValue(NOW);
    for (const locale of ['ko', 'en'] as const) {
      expect(formatRelativeTime(new Date(NOW - 10_000).toISOString(), locale)).toBe('Just now');
      expect(formatRelativeTime(new Date(NOW - 5 * 60_000).toISOString(), locale)).toBe('5m ago');
      expect(formatRelativeTime(new Date(NOW - 3 * 3_600_000).toISOString(), locale)).toBe('3h ago');
      expect(formatRelativeTime(new Date(NOW - 2 * 86_400_000).toISOString(), locale)).toBe('2d ago');
    }
  });
});

describe('고정·해제 토스트와 상태 문구 (AC-04a)', () => {
  const folder = make(2, 'Reading');

  function SwitchableIntl({ children, initial }: { children: React.ReactNode; initial: AppLocale }) {
    const [locale, setLocale] = useState<AppLocale>(initial);
    return (
      <NextIntlClientProvider locale={locale} messages={(locale === 'en' ? enMessages : koMessages) as Messages} timeZone={TIME_ZONE}>
        <button type="button" data-testid="to-en" onClick={() => setLocale('en')} />
        {children}
      </NextIntlClientProvider>
    );
  }

  function renderPin(locale: AppLocale) {
    const client = makeClient();
    return render(
      <QueryClientProvider client={client}>
        <SwitchableIntl initial={locale}><PinAction folder={folder} ownerMemberId={1} /></SwitchableIntl>
      </QueryClientProvider>,
    );
  }

  test('en: 저장 실패 토스트·저장 중 표기 영어', async () => {
    let reject!: (e: unknown) => void;
    api.mockImplementation((_path: string, options?: RequestInit) =>
      options?.method === 'PATCH' ? new Promise((_r, rj) => { reject = rj; }) : Promise.resolve([]));
    const { container } = renderPin('en');
    fireEvent.click(screen.getByRole('button', { name: 'Pin folder' }));
    expect(await screen.findByText('Saving')).toBeInTheDocument();
    expectNoHangul(container);
    await act(async () => { reject(new ApiError({ status: 500, message: '서버 오류' })); });
    await waitFor(() => expect(useToastStore.getState().toasts.map(t => t.message)).toEqual(["Couldn't save pin status. Please try again."]));
  });

  test('en: 결과 불명확 → 재확인 성공 info, 재확인 실패 → Recheck 버튼과 오류 토스트', async () => {
    api.mockImplementation((_path: string, options?: RequestInit) =>
      options?.method === 'PATCH' ? Promise.reject(new TypeError('network')) : Promise.resolve([]));
    const first = renderPin('en');
    fireEvent.click(screen.getByRole('button', { name: 'Pin folder' }));
    await waitFor(() => expect(useToastStore.getState().toasts[0]).toMatchObject({ kind: 'info', message: 'Result unclear, so we rechecked the server.' }));
    first.unmount();

    useToastStore.setState({ toasts: [] });
    api.mockImplementation(() => Promise.reject(new TypeError('network')));
    const { container } = renderPin('en');
    fireEvent.click(screen.getByRole('button', { name: 'Pin folder' }));
    expect(await screen.findByRole('button', { name: 'Recheck' })).toBeInTheDocument();
    expect(useToastStore.getState().toasts[0].message).toBe("Couldn't check the server. Please recheck.");
    fireEvent.click(screen.getByRole('button', { name: 'Recheck' }));
    await waitFor(() => expect(useToastStore.getState().toasts.map(t => t.message)).toContain('Check failed. Please try again.'));
    expectNoHangul(container);
  });

  test('요청 중 언어가 바뀌면 끝난 뒤 토스트는 바뀐 언어(명세 4.2절)', async () => {
    let reject!: (e: unknown) => void;
    api.mockImplementation((_path: string, options?: RequestInit) =>
      options?.method === 'PATCH' ? new Promise((_r, rj) => { reject = rj; }) : Promise.resolve([]));
    renderPin('ko');
    fireEvent.click(screen.getByRole('button', { name: 'Pin folder' }));
    expect(await screen.findByText('저장 중')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('to-en'));
    expect(await screen.findByText('Saving')).toBeInTheDocument();
    await act(async () => { reject(new ApiError({ status: 500, message: '서버 오류' })); });
    await waitFor(() => expect(useToastStore.getState().toasts.map(t => t.message)).toEqual(["Couldn't save pin status. Please try again."]));
  });
});

describe('토스트 상자 최대 폭 (D-15, 명세 5.2절)', () => {
  test('바깥 묶음에 w-max·max-w-[min(420px,calc(100vw-32px))], 위치 클래스는 그대로', () => {
    useToastStore.setState({ toasts: [{ id: 1, message: "Couldn't create the folder. Please try again.", kind: 'error' }] as never });
    render(<Toaster />);
    const wrapper = screen.getByTestId('toast').parentElement as HTMLElement;
    expect(wrapper).toHaveClass('fixed', 'bottom-4', 'left-1/2', '-translate-x-1/2', 'z-[100]', 'flex', 'flex-col', 'gap-2', 'w-max', 'max-w-[min(420px,calc(100vw-32px))]');
  });
});

describe('AI 분석 요청 language (AC-09a, 진행 기록 ⑥ 남은 일)', () => {
  test.each([['en', 'en'], ['ko', 'ko']] as const)('적용 언어 %s → 본문 language=%s', async (locale, expected) => {
    api.mockResolvedValue({});
    setActiveLocale(locale);
    await analyzeLink('https://example.com/a');
    expect(api).toHaveBeenCalledWith('/api/link-analysis/analyze', expect.objectContaining({ method: 'POST' }));
    expect(JSON.parse(api.mock.calls[0][1].body)).toEqual({ url: 'https://example.com/a', language: expected });
  });

  test('저장 모달의 분석 버튼 요청에 화면 언어가 담긴다', async () => {
    setActiveLocale('en');
    api.mockImplementation(async (path: string) => {
      if (path === '/api/link-analysis/analyze') return { title: 'T', description: 'D', suggestedTags: [], suggestedFolder: null };
      if (path.includes('/root')) return remote;
      return [];
    });
    useUIStore.setState({ saveLinkDialogOpen: true, saveLinkDefaultUrl: undefined } as never);
    renderWithIntl(<QueryClientProvider client={makeClient()}><SaveLinkDialog /></QueryClientProvider>, { locale: 'en' });
    fireEvent.change(screen.getByPlaceholderText('https://example.com'), { target: { value: 'https://example.com/b' } });
    fireEvent.click(screen.getByText('Request AI Analysis'));
    await waitFor(() => expect(api.mock.calls.some(([path]) => path === '/api/link-analysis/analyze')).toBe(true));
    const call = api.mock.calls.find(([path]) => path === '/api/link-analysis/analyze')!;
    expect(JSON.parse(call[1].body)).toEqual({ url: 'https://example.com/b', language: 'en' });
  });
});

describe('로그인 후 전환 상태 유지 (D-05, AC-03c)', () => {
  function deferredLoader() {
    const control: { releaseEn: () => void } = { releaseEn: () => undefined };
    const loader = jest.fn((locale: AppLocale) => (locale === 'en'
      ? new Promise<Messages>((resolve) => { control.releaseEn = () => resolve(enMessages as Messages); })
      : Promise.resolve(koMessages)));
    return { loader, control };
  }

  function renderApp(loader: (locale: AppLocale) => Promise<Messages>) {
    return render(
      <QueryClientProvider client={makeClient()}>
        <I18nProvider loadMessages={loader}>
          <LocaleSwitch variant="app-header" />
          <MyLinksPage />
          <SaveLinkDialog />
        </I18nProvider>
      </QueryClientProvider>,
    );
  }

  test('내 링크: 검색어·필터·폴더 메뉴 유지, 재조회 없음, 같은 DOM 노드, 문구만 영어로', async () => {
    const { loader, control } = deferredLoader();
    renderApp(loader);
    const pinnedRegion = await screen.findByRole('region', { name: 'Pinned folders' });

    const search = screen.getByPlaceholderText('Search folders or links') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'Rea' } });
    fireEvent.click(screen.getByText('Unread'));
    fireEvent.click(within(pinnedRegion).getAllByText('more_horiz')[0].closest('button')!);
    const menu = screen.getByRole('menu');
    const callsBefore = api.mock.calls.length;

    fireEvent.click(screen.getByRole('button', { name: 'English' }));
    // 준비 중에는 이전 언어 그대로(로딩 표시·섞임 없음)
    expect(screen.getByRole('button', { name: 'English' })).toBeInTheDocument();
    expect(document.documentElement.lang).not.toBe('en');
    await act(async () => { control.releaseEn(); });
    await screen.findByRole('button', { name: '한국어' });

    expect(screen.getByPlaceholderText('Search folders or links')).toBe(search);
    expect(search.value).toBe('Rea');
    expect(useFolderStore.getState().unreadFilter).toBe(true);
    expect(screen.getByRole('menu')).toBe(menu);
    expect(api.mock.calls.length).toBe(callsBefore);
    expect(document.documentElement.lang).toBe('en');
  });

  test('저장 모달: 열린 채 입력한 URL·메모 유지, 같은 DOM 노드', async () => {
    const { loader, control } = deferredLoader();
    renderApp(loader);
    await screen.findByRole('region', { name: 'Pinned folders' });
    act(() => useUIStore.setState({ saveLinkDialogOpen: true } as never));
    const urlInput = screen.getByPlaceholderText('https://example.com') as HTMLInputElement;
    fireEvent.change(urlInput, { target: { value: 'https://example.com/keep' } });
    const noteInput = screen.getByPlaceholderText('Add a personal note or key takeaway...') as HTMLTextAreaElement;
    fireEvent.change(noteInput, { target: { value: 'my note' } });
    const callsBefore = api.mock.calls.length;

    fireEvent.click(screen.getByRole('button', { name: 'English', hidden: true }));
    await act(async () => { control.releaseEn(); });
    await screen.findByRole('button', { name: '한국어', hidden: true });

    expect(screen.getByPlaceholderText('https://example.com')).toBe(urlInput);
    expect(urlInput.value).toBe('https://example.com/keep');
    expect(screen.getByPlaceholderText('Add a personal note or key takeaway...')).toBe(noteInput);
    expect(noteInput.value).toBe('my note');
    expect(useUIStore.getState().saveLinkDialogOpen).toBe(true);
    expect(api.mock.calls.length).toBe(callsBefore);
  });
});
