/**
 * 링크 저장 창: 늦게 온 분석 결과, 이미 저장된 링크, 직접 쓴 제목, 태그, 실패 안내
 */
import React from 'react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { SaveLinkDialog } from './SaveLinkDialog';
import { QueryProvider } from '@/components/providers/QueryProvider';
import { Toaster } from '@/components/ui/Toaster';
import { renderWithIntl } from '@/test/renderWithIntl';
import { ApiError, fetchClient } from '@/lib/api/fetchClient';
import { useAuthStore } from '@/lib/store/authStore';
import { useToastStore } from '@/lib/store/toastStore';
import { useUIStore } from '@/lib/store/uiStore';
import { FOLDER_TYPE } from '@/lib/types/folder';

jest.mock('@/lib/api/fetchClient', () => ({ ...jest.requireActual('@/lib/api/fetchClient'), fetchClient: jest.fn() }));
jest.mock('@/lib/analytics', () => ({ ANALYTICS_EVENTS: {}, trackEvent: jest.fn() }));

const api = fetchClient as jest.Mock;
const alertSpy = jest.fn();
type Handler = (init?: { method?: string; body?: string }) => unknown;
let handlers: { save: Handler; ai: Handler; title: Handler; createTag: Handler };

const analysis = (over = {}) => ({ title: 'AI title', description: 'AI note', suggestedTags: [], suggestedFolder: null, ...over });
const calls = (path: string, method?: string) =>
  api.mock.calls.filter(([p, init]) => p.startsWith(path) && (!method || init?.method === method));
const body = (call: unknown[]) => JSON.parse((call[1] as { body: string }).body);
const urlInput = () => screen.getByPlaceholderText('https://example.com');
const titleInput = () => screen.getByPlaceholderText('Link Title');
const noteInput = () => screen.getByPlaceholderText('Add a personal note or key takeaway...');
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const toastText = () => useToastStore.getState().toasts.map((toast) => toast.message).join('\n');
const isOpen = () => useUIStore.getState().saveLinkDialogOpen;
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}

async function openDialog() {
  renderWithIntl(<QueryProvider><SaveLinkDialog /><Toaster /></QueryProvider>);
  await screen.findByText('Work');
}

beforeEach(() => {
  jest.clearAllMocks();
  window.alert = alertSpy;
  handlers = {
    save: () => ({ bookmarkId: 1, created: true, resolvedFolderId: 1 }),
    ai: () => analysis(),
    title: () => 'Fetched title',
    createTag: () => ({}),
  };
  api.mockImplementation(async (path: string, init?: { method?: string; body?: string }) => {
    if (path.startsWith('/api/bookmarks/analyze')) return handlers.title(init);
    if (path === '/api/bookmarks') return handlers.save(init);
    if (path === '/api/link-analysis/analyze') return handlers.ai(init);
    if (path.includes('/root')) {
      return [{ memberFolderId: 1, ownerMemberId: 1, parentFolderId: null, folderName: 'Work', description: null, folderType: FOLDER_TYPE.CUSTOM, bookmarkCount: 0, pinned: false }];
    }
    if (path.includes('/tags')) return init?.method === 'POST' ? handlers.createTag(init) : [{ memberTagId: 1, ownerMemberId: 1, tagName: 'docs' }];
    return [];
  });
  useAuthStore.setState({ member: { memberId: 1 } as NonNullable<ReturnType<typeof useAuthStore.getState>['member']>, isInitializing: false, isAuthenticated: true });
  useToastStore.setState({ toasts: [] });
  useUIStore.setState({ saveLinkDialogOpen: true, saveLinkDefaultUrl: undefined });
});

describe('늦게 도착한 AI 분석 결과', () => {
  test('주소를 바꾼 뒤 도착하면 넣지 않는다', async () => {
    const first = deferred<unknown>();
    handlers.ai = () => first.promise;
    await openDialog();
    type(urlInput(), 'https://a.example');
    fireEvent.click(screen.getByText('Request AI Analysis'));
    await waitFor(() => expect(calls('/api/link-analysis')).toHaveLength(1));
    type(urlInput(), 'https://b.example');
    await act(async () => { first.resolve(analysis()); });
    expect(titleInput()).not.toHaveValue('AI title');
    expect(noteInput()).toHaveValue('');
  });

  test('창을 닫았다 연 뒤 도착하면 새 창에 넣지 않는다', async () => {
    const first = deferred<unknown>();
    handlers.ai = () => first.promise;
    await openDialog();
    type(urlInput(), 'https://a.example');
    fireEvent.click(screen.getByText('Request AI Analysis'));
    await waitFor(() => expect(calls('/api/link-analysis')).toHaveLength(1));
    act(() => useUIStore.getState().toggleSaveLinkDialog(false));
    act(() => useUIStore.getState().toggleSaveLinkDialog(true));
    await act(async () => { first.resolve(analysis({ suggestedTags: [{ tagName: 'late', isExisting: false }] })); });
    expect(titleInput()).toHaveValue('');
    expect(noteInput()).toHaveValue('');
    expect(screen.queryByText('late')).toBeNull();
    expect(screen.getByText('Request AI Analysis')).toBeInTheDocument();
  });
});

describe('제목', () => {
  test('직접 고친 제목은 자동 제목과 AI 제목이 덮지 않는다', async () => {
    await openDialog();
    type(urlInput(), 'https://a.example');
    type(titleInput(), 'My title');
    fireEvent.click(screen.getByText('Request AI Analysis'));
    await waitFor(() => expect(noteInput()).toHaveValue('AI note'));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 700)); });
    expect(titleInput()).toHaveValue('My title');
  });

  test('앞뒤 공백이 있는 주소도 제목을 가져오고 공백 없이 저장한다', async () => {
    await openDialog();
    type(urlInput(), '  https://a.example  ');
    await waitFor(() => expect(titleInput()).toHaveValue('Fetched title'), { timeout: 2000 });
    fireEvent.click(screen.getByText('Save Link', { selector: 'button' }));
    await waitFor(() => expect(isOpen()).toBe(false));
    expect(body(calls('/api/bookmarks', 'POST')[0])).toMatchObject({ url: 'https://a.example', displayTitle: 'Fetched title' });
  });
});

describe('저장 결과', () => {
  test('성공하면 알리고 닫는다', async () => {
    await openDialog();
    type(urlInput(), 'https://a.example');
    fireEvent.click(screen.getByText('Save Link', { selector: 'button' }));
    await waitFor(() => expect(isOpen()).toBe(false));
    expect(toastText()).toContain('링크를 저장했습니다.');
  });

  test('저장 버튼을 빠르게 두 번 눌러도 요청은 한 번만 가고 성공으로 끝난다', async () => {
    let count = 0;
    handlers.save = () => ({ bookmarkId: 1, created: ++count === 1, resolvedFolderId: 1 });
    await openDialog();
    type(urlInput(), 'https://a.example');
    const save = screen.getByText('Save Link', { selector: 'button' });
    // 두 클릭 사이에 화면이 다시 그려지지 않게 한 번에 누른다
    act(() => { save.click(); save.click(); });
    await waitFor(() => expect(isOpen()).toBe(false));
    expect(calls('/api/bookmarks', 'POST')).toHaveLength(1);
    expect(useToastStore.getState().toasts.map((toast) => toast.message)).toEqual(['링크를 저장했습니다.']);
  });

  test('저장에 실패한 뒤에는 다시 저장할 수 있다', async () => {
    handlers.save = () => { throw new TypeError('Failed to fetch'); };
    await openDialog();
    type(urlInput(), 'https://a.example');
    fireEvent.click(screen.getByText('Save Link', { selector: 'button' }));
    await waitFor(() => expect(toastText()).toContain('링크를 저장하지 못했습니다'));
    handlers.save = () => ({ bookmarkId: 1, created: true, resolvedFolderId: 1 });
    fireEvent.click(await screen.findByText('Save Link', { selector: 'button' }));
    await waitFor(() => expect(isOpen()).toBe(false));
    expect(calls('/api/bookmarks', 'POST')).toHaveLength(2);
  });

  test('이미 있는 링크면 알리고 창과 입력을 그대로 둔다', async () => {
    handlers.save = () => ({ bookmarkId: 1, created: false, resolvedFolderId: 1 });
    await openDialog();
    type(urlInput(), 'https://a.example');
    type(noteInput(), 'my note');
    fireEvent.click(screen.getByText('Save Link', { selector: 'button' }));
    await waitFor(() => expect(toastText()).toContain('이미 있는 링크'));
    expect(isOpen()).toBe(true);
    expect(noteInput()).toHaveValue('my note');
  });

  test.each([
    ['서버 오류', new ApiError({ status: 500, code: 'C006', message: 'internal' }), '링크를 저장하지 못했습니다'],
    ['연결 끊김', new TypeError('Failed to fetch'), '링크를 저장하지 못했습니다'],
    ['입력 오류', new ApiError({ status: 400, code: 'B005', message: '제목이 너무 깁니다.' }), '제목이 너무 깁니다.'],
  ])('%s: 이유를 토스트로만 알리고 입력을 남긴다', async (_name, error, message) => {
    handlers.save = () => { throw error; };
    await openDialog();
    type(urlInput(), 'https://a.example');
    type(noteInput(), 'my note');
    fireEvent.click(screen.getByText('Save Link', { selector: 'button' }));
    await waitFor(() => expect(toastText()).toContain(message));
    expect(isOpen()).toBe(true);
    expect(noteInput()).toHaveValue('my note');
    expect(alertSpy).not.toHaveBeenCalled();
  });

  test('AI 분석이 실패하면 알리고 다시 요청할 수 있다', async () => {
    handlers.ai = () => { throw new TypeError('Failed to fetch'); };
    await openDialog();
    type(urlInput(), 'https://a.example');
    fireEvent.click(screen.getByText('Request AI Analysis'));
    await waitFor(() => expect(toastText()).toContain('AI 분석에 실패했습니다'));
    expect(screen.getByText('Request AI Analysis')).toBeInTheDocument();
    expect(alertSpy).not.toHaveBeenCalled();
  });

  test('알림을 눌러 닫아도 저장 창은 열려 있다', async () => {
    handlers.save = () => { throw new TypeError('Failed to fetch'); };
    await openDialog();
    type(urlInput(), 'https://a.example');
    fireEvent.click(screen.getByText('Save Link', { selector: 'button' }));
    await waitFor(() => expect(toastText()).not.toBe(''));
    const close = document.querySelector('[data-toaster] button')!;
    fireEvent(close, new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    fireEvent.click(close);
    expect(toastText()).toBe('');
    expect(isOpen()).toBe(true);
  });
});

describe('태그', () => {
  const openSearch = async () => {
    fireEvent.click(screen.getByText('Add tag...', { exact: false }));
    return screen.findByPlaceholderText('Search or create...');
  };
  const savedTags = async () => {
    fireEvent.click(screen.getByText('Save Link', { selector: 'button', exact: true }));
    await waitFor(() => expect(calls('/api/bookmarks', 'POST')).toHaveLength(1));
    return body(calls('/api/bookmarks', 'POST')[0]).tags;
  };

  test('Enter로 만들고 고른다. 공백이 있어도 태그 하나다', async () => {
    await openDialog();
    type(urlInput(), 'https://a.example');
    const input = await openSearch();
    type(input, 'machine learning');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(await screen.findByText('machine learning')).toBeInTheDocument();
    expect(calls('/api/members', 'POST').concat(calls('/api/tags', 'POST')).map((call) => body(call).tagName)).toEqual(['machine learning']);
    expect(await savedTags()).toBe('machine learning');
  });

  test('이미 있는 이름이면 새로 만들지 않고 고른다', async () => {
    await openDialog();
    type(urlInput(), 'https://a.example');
    const input = await openSearch();
    type(input, 'docs');
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(screen.queryByPlaceholderText('Search or create...')).toBeNull());
    expect(await savedTags()).toBe('docs');
    expect(api.mock.calls.filter(([p, init]) => p.includes('/tags') && init?.method === 'POST')).toHaveLength(0);
  });

  test('한글 조합 중의 Enter는 무시하고, 만들지 못하면 입력을 남긴다', async () => {
    handlers.createTag = () => { throw new TypeError('Failed to fetch'); };
    await openDialog();
    const input = await openSearch();
    type(input, '개발');
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
    expect(toastText()).toBe('');
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(toastText()).toContain('태그를 만들지 못했습니다'));
    expect(input).toHaveValue('개발');
  });
});

test('AI 추천 표시는 추천 폴더를 골랐을 때만 보이고, 창을 닫으면 사라진다', async () => {
  handlers.ai = () => analysis({ suggestedFolder: { memberFolderId: 1, folderName: 'Work', isExisting: true } });
  await openDialog();
  const tile = () => screen.getAllByText('Work')[0].closest('button')!;
  fireEvent.click(tile());
  expect(screen.queryByText('AI Recommended')).toBeNull();
  fireEvent.click(tile());
  type(urlInput(), 'https://a.example');
  fireEvent.click(screen.getByText('Request AI Analysis'));
  expect(await screen.findByText('AI Recommended')).toBeInTheDocument();
  fireEvent.click(tile());
  expect(screen.queryByText('AI Recommended')).toBeNull();
  fireEvent.click(tile());
  expect(screen.getByText('AI Recommended')).toBeInTheDocument();
  act(() => useUIStore.getState().toggleSaveLinkDialog(false));
  act(() => useUIStore.getState().toggleSaveLinkDialog(true));
  expect(screen.queryByText('AI Recommended')).toBeNull();
});

describe('AI 분석과 직접 입력한 값', () => {
  const analyze = async () => {
    const before = calls('/api/link-analysis').length;
    fireEvent.click(screen.getByText(before ? 'Regenerate AI Summary' : 'Request AI Analysis'));
    await waitFor(() => expect(calls('/api/link-analysis')).toHaveLength(before + 1));
    await act(async () => {});
  };
  const savedBody = async () => {
    fireEvent.click(screen.getByText('Save Link', { selector: 'button', exact: true }));
    await waitFor(() => expect(calls('/api/bookmarks', 'POST')).toHaveLength(1));
    return body(calls('/api/bookmarks', 'POST')[0]);
  };
  const suggest = (memberFolderId: number) => ({ suggestedFolder: { memberFolderId, folderName: 'Work', isExisting: true } });

  test('직접 쓴 메모는 덮지 않고, 분석을 기다리는 동안 쓴 메모도 남긴다', async () => {
    const answer = deferred<unknown>();
    handlers.ai = () => answer.promise;
    await openDialog();
    type(urlInput(), 'https://a.example');
    fireEvent.click(screen.getByText('Request AI Analysis'));
    type(noteInput(), 'my note');
    await act(async () => { answer.resolve(analysis()); });
    expect(titleInput()).toHaveValue('AI title');
    expect(noteInput()).toHaveValue('my note');
  });

  test('빈 메모는 채우고, 고치지 않은 AI 메모만 다시 분석할 때 바꾼다', async () => {
    let round = 0;
    handlers.ai = () => analysis({ description: `AI note ${++round}` });
    await openDialog();
    type(urlInput(), 'https://a.example');
    await analyze();
    expect(noteInput()).toHaveValue('AI note 1');
    await analyze();
    expect(noteInput()).toHaveValue('AI note 2');
    type(noteInput(), 'AI note 2 edited');
    await analyze();
    expect(noteInput()).toHaveValue('AI note 2 edited');
  });

  test('폴더 추천이 없으면 직접 고른 폴더에 저장한다', async () => {
    handlers.ai = () => analysis();
    await openDialog();
    type(urlInput(), 'https://a.example');
    fireEvent.click(screen.getAllByText('Work')[0].closest('button')!);
    await analyze();
    expect((await savedBody()).folderTarget).toEqual({ type: 'EXISTING', memberFolderId: 1 });
  });

  test('직접 고른 폴더를 AI가 추천했다가 다시 추천하지 않아도 그대로 둔다', async () => {
    handlers.ai = () => analysis(suggest(1));
    await openDialog();
    type(urlInput(), 'https://a.example');
    fireEvent.click(screen.getAllByText('Work')[0].closest('button')!);
    await analyze();
    handlers.ai = () => analysis();
    await analyze();
    expect((await savedBody()).folderTarget).toEqual({ type: 'EXISTING', memberFolderId: 1 });
  });

  test('AI가 골랐던 폴더는 다음 분석에서 추천하지 않으면 해제한다', async () => {
    handlers.ai = () => analysis(suggest(1));
    await openDialog();
    type(urlInput(), 'https://a.example');
    await analyze();
    handlers.ai = () => analysis();
    await analyze();
    expect((await savedBody()).folderTarget).toEqual({ type: 'UNORGANIZED' });
  });
});

test('태그를 만드는 동안 새로 입력한 내용은 지우지 않는다', async () => {
  const created = deferred<unknown>();
  handlers.createTag = () => created.promise;
  await openDialog();
  fireEvent.click(screen.getByText('Add tag...', { exact: false }));
  const input = await screen.findByPlaceholderText('Search or create...');
  type(input, 'first');
  fireEvent.keyDown(input, { key: 'Enter' });
  type(input, 'second');
  await act(async () => { created.resolve(9); });
  expect(input).toHaveValue('second');
  expect(screen.getByText('first')).toBeInTheDocument();
});
