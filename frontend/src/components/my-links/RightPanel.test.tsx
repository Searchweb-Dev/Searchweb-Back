/**
 * 링크 목록 패널: 한 번에 저장하는 편집, 실패 시 입력 유지, 삭제 실패 안내, 일괄 이동과 삭제 결과
 */
import React from 'react';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { RightPanel } from './RightPanel';
import { QueryProvider } from '@/components/providers/QueryProvider';
import { renderWithIntl } from '@/test/renderWithIntl';
import { ApiError, fetchClient } from '@/lib/api/fetchClient';
import { useAuthStore } from '@/lib/store/authStore';
import { useFolderStore } from '@/lib/store/folderStore';
import { useToastStore } from '@/lib/store/toastStore';
import { useUIStore } from '@/lib/store/uiStore';
import { FOLDER_TYPE } from '@/lib/types/folder';
import type { BookmarkResponse } from '@/lib/types/bookmark';

jest.mock('@/lib/api/fetchClient', () => ({ ...jest.requireActual('@/lib/api/fetchClient'), fetchClient: jest.fn() }));
jest.mock('@/lib/analytics', () => ({ ANALYTICS_EVENTS: {}, trackEvent: jest.fn() }));

const api = fetchClient as jest.Mock;
const alertSpy = jest.fn();
let bookmarks: BookmarkResponse[];
let failWith: Record<number, Error>;
let version = 0;

const folder = (id: number, name: string) => ({
  memberFolderId: id, ownerMemberId: 1, parentFolderId: null, folderName: name, description: null,
  folderType: FOLDER_TYPE.CUSTOM, bookmarkCount: 0, pinned: false,
});
const bookmark = (id: number): BookmarkResponse => ({
  bookmarkId: id, linkId: id, memberFolderId: 1, displayTitle: `Docs ${id}`, note: `note ${id}`, primaryCategoryId: null,
  viewCount: 0, lastViewedAt: null, tags: ['b tag', 'a'], createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', link: null,
});
const writes = (method: string) => api.mock.calls
  .filter(([, init]) => init?.method === method)
  .map(([path, init]) => ({ id: Number(path.split('/').pop()), body: init.body ? JSON.parse(init.body) : undefined }));
const toastText = () => useToastStore.getState().toasts.map((toast) => toast.message).join('\n');
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });

async function openPanel() {
  renderWithIntl(<QueryProvider><RightPanel /></QueryProvider>);
  await screen.findByText('Docs 1');
}

function startEdit(index = 0) {
  fireEvent.click(screen.getAllByTitle('More actions')[index]);
  fireEvent.click(screen.getAllByText('Edit')[0]);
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
  window.alert = alertSpy;
  bookmarks = [bookmark(1), bookmark(2), bookmark(3)];
  failWith = {};
  api.mockImplementation(async (path: string, init?: { method?: string; body?: string }) => {
    const id = Number(path.split('/').pop());
    if (init?.method === 'PUT' || init?.method === 'DELETE') {
      if (failWith[id]) throw failWith[id];
      if (init.method === 'DELETE') {
        bookmarks = bookmarks.filter((b) => b.bookmarkId !== id);
      } else {
        const { tags, ...rest } = JSON.parse(init.body!);
        bookmarks = bookmarks.map((b) => b.bookmarkId === id
          ? { ...b, ...rest, ...(tags !== undefined && { tags: tags.split(', ').filter(Boolean) }), updatedAt: `v${++version}` } : b);
      }
      return id;
    }
    if (path.startsWith('/api/bookmarks')) return { bookmarks: bookmarks.map((b) => ({ ...b })), totalCount: bookmarks.length, matchingFolderIds: [] };
    if (path.includes('/root')) return [folder(1, 'Work'), folder(2, 'Reading')];
    return [];
  });
  useAuthStore.setState({ member: { memberId: 1 } as NonNullable<ReturnType<typeof useAuthStore.getState>['member']>, isInitializing: false, isAuthenticated: true });
  useFolderStore.setState({ searchQuery: '', searchScope: 'all', savedTodayFilter: false, unreadFilter: false, unorganizedFilter: false, selectedFolderId: null });
  useToastStore.setState({ toasts: [] });
  useUIStore.setState({ rightPanelOpen: true });
});

describe('링크 편집', () => {
  test('제목, 메모, 태그, 폴더를 고치고 바깥을 누르면 한 번에 저장한다', async () => {
    await openPanel();
    startEdit();
    type(screen.getByDisplayValue('Docs 1'), 'New title');
    type(screen.getByDisplayValue('note 1'), 'New note');
    fireEvent.click(screen.getAllByText('#b tag')[0]);
    type(screen.getByPlaceholderText('tags (comma separated)...'), 'machine learning, x');
    fireEvent.click(screen.getByTitle('폴더 이동'));
    fireEvent.click(screen.getByText('Reading'));
    expect(writes('PUT')).toHaveLength(0);

    fireEvent.mouseDown(document.body);
    await waitFor(() => expect(writes('PUT')).toHaveLength(1));
    expect(writes('PUT')[0]).toEqual({
      id: 1, body: { displayTitle: 'New title', note: 'New note', memberFolderId: 2, tags: 'machine learning, x' },
    });
    expect(await screen.findByText('New title')).toBeInTheDocument();
    expect(screen.getByText('#machine learning')).toBeInTheDocument();
    await act(async () => {});
    expect(writes('PUT')).toHaveLength(1);
  });

  test('메모만 고치면 태그를 보내지 않고, 메모를 지우면 빈 값을 보낸다', async () => {
    await openPanel();
    startEdit();
    const note = screen.getByDisplayValue('note 1');
    type(note, '');
    fireEvent.keyDown(note, { key: 'Enter', isComposing: true });
    expect(writes('PUT')).toHaveLength(0);
    fireEvent.keyDown(note, { key: 'Enter' });
    await waitFor(() => expect(writes('PUT')).toHaveLength(1));
    expect(writes('PUT')[0].body).toEqual({ displayTitle: 'Docs 1', note: '', memberFolderId: 1 });
  });

  test('바꾼 것이 없거나 Escape로 취소하면 저장하지 않는다', async () => {
    await openPanel();
    startEdit();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByDisplayValue('note 1')).toBeNull();
    startEdit();
    type(screen.getByDisplayValue('Docs 1'), 'Discarded');
    fireEvent.keyDown(screen.getByDisplayValue('Discarded'), { key: 'Escape' });
    expect(screen.getByText('Docs 1')).toBeInTheDocument();
    await act(async () => {});
    expect(writes('PUT')).toHaveLength(0);
  });

  test('저장에 실패하면 알리고 입력을 남긴다. 패널을 닫았다 열어도 이어서 저장할 수 있다', async () => {
    failWith[1] = new TypeError('Failed to fetch');
    await openPanel();
    startEdit();
    type(screen.getByDisplayValue('Docs 1'), 'Kept title');
    fireEvent.keyDown(screen.getByDisplayValue('Kept title'), { key: 'Enter' });
    await waitFor(() => expect(toastText()).toContain('수정한 내용을 저장하지 못했습니다'));
    expect(alertSpy).not.toHaveBeenCalled();
    expect(await screen.findByDisplayValue('Kept title')).toBeInTheDocument();

    act(() => useUIStore.setState({ rightPanelOpen: false }));
    act(() => useUIStore.setState({ rightPanelOpen: true }));
    failWith = {};
    fireEvent.keyDown(await screen.findByDisplayValue('Kept title'), { key: 'Enter' });
    await waitFor(() => expect(writes('PUT')).toHaveLength(2));
    expect(await screen.findByText('Kept title')).toBeInTheDocument();
    expect(screen.queryByDisplayValue('Kept title')).toBeNull();
  });
});

test('저장 중에는 다시 편집할 수 없고, 그 사이 패널을 다시 열어도 실패한 내용을 이어서 고칠 수 있다', async () => {
  let fail!: (error: Error) => void;
  const respond = api.getMockImplementation()!;
  api.mockImplementation((path: string, init?: { method?: string }) => init?.method === 'PUT'
    ? new Promise((_resolve, reject) => { fail = reject; }) : respond(path, init));
  await openPanel();
  startEdit();
  fireEvent.click(screen.getAllByText('#b tag')[0]);
  type(screen.getByPlaceholderText('tags (comma separated)...'), 'new tag');
  fireEvent.mouseDown(document.body);
  await waitFor(() => expect(writes('PUT')).toHaveLength(1));

  act(() => useUIStore.setState({ rightPanelOpen: false }));
  act(() => useUIStore.setState({ rightPanelOpen: true }));
  startEdit();
  expect(screen.getAllByText('Edit')[0].closest('button')).toBeDisabled();
  expect(screen.queryByDisplayValue('note 1')).toBeNull();

  await act(async () => { fail(new TypeError('Failed to fetch')); });
  await waitFor(() => expect(toastText()).toContain('수정한 내용을 저장하지 못했습니다'));
  api.mockImplementation(respond);
  fireEvent.click(screen.getAllByText('Edit')[0]);
  const note = screen.getByDisplayValue('note 1');
  type(note, 'fixed note');
  fireEvent.keyDown(note, { key: 'Enter' });
  await waitFor(() => expect(writes('PUT')).toHaveLength(2));
  expect(writes('PUT')[1].body).toMatchObject({ note: 'fixed note', tags: 'new tag' });
});

test('삭제에 실패하면 알리고 링크를 남긴다', async () => {
  failWith[1] = new ApiError({ status: 500, code: 'C006', message: 'internal' });
  await openPanel();
  fireEvent.click(screen.getAllByTitle('More actions')[0]);
  fireEvent.click(screen.getAllByText('Delete')[0]);
  await waitFor(() => expect(toastText()).toContain('링크를 삭제하지 못했습니다'));
  expect(screen.getByText('Docs 1')).toBeInTheDocument();
  expect(alertSpy).not.toHaveBeenCalled();
});

describe('일괄 편집', () => {
  async function selectAll() {
    await openPanel();
    fireEvent.click(screen.getByText('more_horiz'));
    fireEvent.click(screen.getByText('Bulk Edit'));
    ['Docs 1', 'Docs 2', 'Docs 3'].forEach((title) => fireEvent.click(screen.getByText(title)));
    expect(screen.getByText('selected').parentElement).toHaveTextContent('3 selected');
  }
  const moveToReading = () => {
    fireEvent.click(screen.getByText('Move'));
    const modal = screen.getByText('Move Links').closest('.fixed') as HTMLElement;
    fireEvent.click(within(modal).getByText('Reading'));
  };

  test('이동: 일부 실패하면 개수를 알리고 실패한 링크만 선택으로 남긴다', async () => {
    failWith[2] = new TypeError('Failed to fetch');
    await selectAll();
    moveToReading();
    await waitFor(() => expect(toastText()).toContain('2개는 옮겼고 1개는 옮기지 못했습니다.'));
    expect(screen.getByText('selected').parentElement).toHaveTextContent('1 selected');
    expect(screen.queryByText('Move Links')).toBeNull();
    expect(writes('PUT').every(({ body }) => body.memberFolderId === 2 && !('tags' in body))).toBe(true);

    failWith = {};
    moveToReading();
    await waitFor(() => expect(toastText()).toContain('링크 1개를 옮겼습니다.'));
    expect(writes('PUT').map(({ id }) => id)).toEqual([1, 2, 3, 2]);
    expect(screen.queryByText('selected')).toBeNull();
  });

  test('삭제: 일부 실패하면 개수를 알리고 실패한 링크만 선택으로 남긴다', async () => {
    failWith[3] = new TypeError('Failed to fetch');
    await selectAll();
    fireEvent.click(screen.getByText('Delete'));
    await waitFor(() => expect(toastText()).toContain('2개는 삭제했고 1개는 삭제하지 못했습니다.'));
    expect(screen.getByText('selected').parentElement).toHaveTextContent('1 selected');
    expect(alertSpy).not.toHaveBeenCalled();
  });
});
