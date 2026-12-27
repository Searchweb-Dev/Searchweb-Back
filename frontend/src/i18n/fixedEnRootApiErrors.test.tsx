/**
 * 고정 영어 루트(/en)의 서버 오류 알림 언어 시험 (명세 2.6절, 설계 5절 — PR 리뷰 X3)
 * - 실제 배포처럼 영어 루트 레이아웃은 "서버"에서만 평가하고(별도 모듈 공간), 브라우저 쪽에는
 *   레이아웃이 I18nProvider에 넘기는 props(JSON 직렬화)만 전달한다.
 * - 로그인 사용자가 /en 하단 바 "New Folder" → 폴더 만들기 → 서버 오류(F002) → 실패 안내(토스트)가 영어여야 한다.
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nProvider } from './I18nProvider';
import { resetLocaleStoreForTest } from './localeStore';
import { QueryProvider } from '@/components/providers/QueryProvider';
import { MobileBottomNavBar } from '@/components/layout/MobileBottomNavBar';
import { CreateFolderDialog } from '@/components/dialogs/CreateFolderDialog';
import { useAuthStore } from '@/lib/store/authStore';
import { useUIStore } from '@/lib/store/uiStore';
import { useToastStore } from '@/lib/store/toastStore';

let mockPathname = '/en';
jest.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ replace: jest.fn(), push: jest.fn() }),
}));
// 서버 레이아웃 평가용(브라우저 시험과 무관한 글꼴·GTM·전역 CSS)
jest.mock('next/font/google', () => ({ Inter: () => ({ variable: 'font-inter' }) }));
jest.mock('@next/third-parties/google', () => ({ GoogleTagManager: () => null }));
jest.mock('@/app/globals.css', () => ({}));

type ProviderProps = React.ComponentProps<typeof I18nProvider>;

/** 서버 쪽: 실제 루트 레이아웃 → RootDocument → I18nProvider 요소의 props를 직렬화해 돌려준다 */
function serverProviderProps(layoutPath: '@/app/(en)/layout' | '@/app/(ko)/layout'): Omit<ProviderProps, 'children'> {
  let props: Record<string, unknown> = {};
  jest.isolateModules(() => {
    /* eslint-disable @typescript-eslint/no-require-imports */
    const { default: Layout } = require(layoutPath);
    const { RootDocument } = require('@/components/layout/RootDocument');
    const { I18nProvider: ServerI18nProvider } = require('./I18nProvider');
    /* eslint-enable @typescript-eslint/no-require-imports */
    const rootElement = Layout({ children: null }) as React.ReactElement<Record<string, unknown>>;
    expect(rootElement.type).toBe(RootDocument);
    const html = RootDocument(rootElement.props) as React.ReactElement;
    const found = findElement(html, ServerI18nProvider);
    if (!found) throw new Error('I18nProvider 요소를 찾지 못함');
    const rest = { ...(found.props as Record<string, unknown>) };
    delete rest.children;
    props = JSON.parse(JSON.stringify(rest)) as Record<string, unknown>;
  });
  return props as Omit<ProviderProps, 'children'>;
}

function findElement(node: unknown, type: unknown): React.ReactElement | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = findElement(child, type);
      if (hit) return hit;
    }
    return null;
  }
  if (!React.isValidElement(node)) return null;
  if (node.type === type) return node;
  return findElement((node.props as { children?: unknown }).children, type);
}

function mockFolderConflict() {
  global.fetch = jest.fn(async () => ({
    ok: false,
    status: 409,
    text: async () => JSON.stringify({ success: false, error: { code: 'F002', message: '이미 존재하는 폴더명입니다.' } }),
  })) as never;
}

async function createFolderFromBottomBar(providerProps: Omit<ProviderProps, 'children'>) {
  render(
    <I18nProvider {...providerProps}>
      <QueryProvider>
        <MobileBottomNavBar />
        <CreateFolderDialog />
      </QueryProvider>
    </I18nProvider>,
  );
  await act(async () => { fireEvent.click(await screen.findByRole('button', { name: /New Folder|새 폴더/ })); });
  fireEvent.change(await screen.findByLabelText('Folder Name'), { target: { value: 'Design' } });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Create Folder' })); });
}

const realFetch = global.fetch;
let alertSpy: jest.SpyInstance;

beforeEach(() => {
  window.localStorage.clear();
  resetLocaleStoreForTest();
  useToastStore.setState({ toasts: [] });
  useUIStore.setState({ createFolderDialogOpen: false, saveLinkDialogOpen: false });
  useAuthStore.setState({
    isAuthenticated: true,
    isInitializing: false,
    accessToken: null,
    member: { memberId: 1 } as never,
    authError: null,
  });
  alertSpy = jest.spyOn(window, 'alert').mockImplementation(() => undefined);
  mockFolderConflict();
});

afterEach(() => {
  alertSpy.mockRestore();
  global.fetch = realFetch;
});

describe('고정 영어 루트 서버 오류 알림 (리뷰 X3)', () => {
  test('/en 하단 바 폴더 만들기 → 서버 오류 F002 → 토스트 영어 문구', async () => {
    mockPathname = '/en';
    await createFolderFromBottomBar(serverProviderProps('@/app/(en)/layout'));
    await waitFor(() => expect(useToastStore.getState().toasts.map((toast) => toast.message)).toEqual(['A folder with this name already exists.']));
    expect(alertSpy).not.toHaveBeenCalled();
  });

  test('영어 메시지 모듈은 불러오기만으로 표를 등록하지 않고, loadMessages(en)가 등록한다', async () => {
    const error = { name: 'ApiError', message: '이미 존재하는 폴더명입니다.', code: 'F002' };
    await jest.isolateModulesAsync(async () => {
      /* eslint-disable @typescript-eslint/no-require-imports */
      const { translateApiError } = require('./apiErrors');
      require('./messages/en');
      const toError = () => Object.assign(new Error(error.message), error);
      expect(translateApiError(toError(), 'en')).toBe('이미 존재하는 폴더명입니다.');
      await require('./messages').loadMessages('en');
      /* eslint-enable @typescript-eslint/no-require-imports */
      expect(translateApiError(toError(), 'en')).toBe('A folder with this name already exists.');
    });
  });

  test('한국어 루트(/)는 그대로 서버 한국어 문구', async () => {
    mockPathname = '/';
    await createFolderFromBottomBar(serverProviderProps('@/app/(ko)/layout'));
    await waitFor(() => expect(useToastStore.getState().toasts.map((toast) => toast.message)).toEqual(['이미 존재하는 폴더명입니다.']));
    expect(alertSpy).not.toHaveBeenCalled();
  });
});
