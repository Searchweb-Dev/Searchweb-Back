/**
 * 2.3절 전체 화면 S3 렌더 검사 — 앞 단위 시험이 다루지 않은 화면·상태 (단위 ⑤ 끝, 설계 4.3절·11.1절)
 * - 인증 복구 로딩·인증 복구 서버 오류(5xx)·네트워크 오류 → 스피너만, 저장되는 한국어 authError는 어디에도 표시되지 않음
 * - 폴더 이름 변경·삭제 모달, 저장 모달의 태그 선택·추가 상태
 * 다른 화면은 publicI18n·layoutI18n·myLinksI18n·unsortedI18n·dashboardI18n·CreateFolderDialog.i18n·apiErrors 시험이 맡는다.
 */
import React from 'react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderWithIntl } from '@/test/renderWithIntl';
import { expectNoHangul } from '@/test/expectNoHangul';
import { AuthProvider } from '@/components/providers/AuthProvider';
import EnLoginPage from '@/app/(en)/en/login/page';
import { FolderDeleteModal, FolderEditModal } from '@/components/my-links/FolderManagementModals';
import { SaveLinkDialog } from '@/components/dialogs/SaveLinkDialog';
import { fetchClient } from '@/lib/api/fetchClient';
import { useAuthStore } from '@/lib/store/authStore';
import { useUIStore } from '@/lib/store/uiStore';
import { FOLDER_TYPE, type FolderResponse } from '@/lib/types/folder';
import { resetLocaleStoreForTest, setActiveLocale, setStoredLocale } from '@/i18n/localeStore';

let mockPathname = '/my-links';
const mockReplace = jest.fn();
jest.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ push: jest.fn(), replace: mockReplace }),
  useSearchParams: () => new URLSearchParams(),
}));
jest.mock('@/i18n/navigation', () => ({ navigateTo: jest.fn() }));
jest.mock('@/lib/analytics', () => ({ ANALYTICS_EVENTS: {}, trackEvent: jest.fn() }));
jest.mock('@/lib/api/fetchClient', () => ({ ...jest.requireActual('@/lib/api/fetchClient'), fetchClient: jest.fn() }));

const api = fetchClient as jest.Mock;
const HANGUL = /[\uAC00-\uD7A3]/;
const realInitialize = useAuthStore.getState().initialize;
const folder = (id: number, name: string): FolderResponse => ({
  memberFolderId: id, ownerMemberId: 1, parentFolderId: null, folderName: name, description: null,
  folderType: FOLDER_TYPE.CUSTOM, bookmarkCount: 0, pinned: false,
});

function client() {
  return new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
}

beforeEach(() => {
  jest.clearAllMocks();
  resetLocaleStoreForTest();
  setActiveLocale('en');
  window.sessionStorage.clear();
  mockPathname = '/my-links';
});

describe('인증 복구 (명세 2.3절 "인증 복구·전역 로딩")', () => {
  const realFetch = global.fetch;
  afterEach(() => { global.fetch = realFetch; });

  test('복구 중: 문구 없는 스피너만', () => {
    useAuthStore.setState({ isInitializing: true, isAuthenticated: false, initialize: jest.fn(async () => {}) } as never);
    const { container } = renderWithIntl(<AuthProvider><p>secret</p></AuthProvider>, { locale: 'en' });
    expect(container.textContent).toBe('');
    expectNoHangul(container);
  });

  test.each([
    ['서버 5xx', async () => ({ ok: false, status: 503, json: async () => ({}) })],
    ['네트워크 끊김', async () => { throw new TypeError('Failed to fetch'); }],
  ])('%s: 한국어 authError가 저장되지만 화면(보호 화면·영어 로그인 화면)에 나오지 않음', async (_name, impl) => {
    global.fetch = jest.fn(impl) as never;
    setStoredLocale('en');
    window.history.pushState({}, '', '/my-links');
    useAuthStore.setState({ isInitializing: true, isAuthenticated: false, accessToken: null, authError: null, initialize: realInitialize });
    const { container } = renderWithIntl(<AuthProvider><p>secret</p></AuthProvider>, { locale: 'en' });
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/en/login'));
    // 기존 동작: 한국어 사유를 세션 저장소에 남기지만 읽어 표시하는 곳이 없다(저장소 검색 — getItem 0곳)
    expect(window.sessionStorage.getItem('authError')).toMatch(HANGUL);
    expect(container.textContent).toBe('');
    expectNoHangul(container);

    mockPathname = '/en/login';
    window.history.pushState({}, '', '/en/login');
    const login = renderWithIntl(<EnLoginPage />, { locale: 'en' });
    expectNoHangul(login.container, { allow: ['한국어'] });
  });
});

describe('폴더 이름 변경·삭제 모달 (명세 2.3절)', () => {
  test('이름 변경 모달 en 한글 없음(입력값은 사용자 데이터)', () => {
    useAuthStore.setState({ member: { memberId: 1 } as never });
    renderWithIntl(<QueryClientProvider client={client()}><FolderEditModal folder={folder(2, 'Reading')} onClose={() => undefined} /></QueryClientProvider>, { locale: 'en' });
    expect(screen.getByText('Rename Folder')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Enter folder name')).toBeInTheDocument();
    expectNoHangul(document.body);
  });

  test('삭제 모달 en 한글 없음', () => {
    renderWithIntl(<QueryClientProvider client={client()}><FolderDeleteModal folder={folder(2, 'Reading')} onClose={() => undefined} /></QueryClientProvider>, { locale: 'en' });
    expect(screen.getByText('Delete Folder')).toBeInTheDocument();
    expectNoHangul(document.body);
  });
});

describe('저장 모달 태그 선택·추가 (명세 2.3절 "태그 선택·추가")', () => {
  test('태그 목록·검색 입력·새 태그 만들기 상태 en 한글 없음', async () => {
    useAuthStore.setState({ member: { memberId: 1 } as never, isAuthenticated: true, isInitializing: false });
    api.mockImplementation(async (path: string) => {
      if (path.startsWith('/api/tags/owners/')) return [{ tagId: 1, tagName: 'docs' }, { tagId: 2, tagName: 'design' }];
      if (path.includes('/root')) return [folder(2, 'Reading')];
      return [];
    });
    useUIStore.setState({ saveLinkDialogOpen: true, saveLinkDefaultUrl: undefined } as never);
    renderWithIntl(<QueryClientProvider client={client()}><SaveLinkDialog /></QueryClientProvider>, { locale: 'en' });
    expect(await screen.findByText('docs')).toBeInTheDocument();
    fireEvent.click(screen.getByText('docs'));
    expectNoHangul(document.body);
    await act(async () => { fireEvent.click(screen.getByText(/Add tag\.\.\./)); });
    const search = await screen.findByPlaceholderText('Search or create...');
    fireEvent.change(search, { target: { value: 'zz-new' } });
    expectNoHangul(document.body);
  });
});
