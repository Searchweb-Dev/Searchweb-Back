/**
 * 링크 목록 패널: 한 번에 저장하는 편집, 실패 시 입력 유지, 삭제 실패 안내, 일괄 이동과 삭제 결과
 */
import React from 'react';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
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

/** 목록 끝을 지켜보는 관찰자. 시험에서 scrollToEnd로 끝까지 내린다. */
const watchers = new Set<() => void>();
const scrollToEnd = () => act(async () => { [...watchers].forEach((reach) => reach()); });

beforeAll(() => {
  (globalThis as unknown as { IntersectionObserver: unknown }).IntersectionObserver = class {
    reach: () => void;
    constructor(callback: (entries: { isIntersecting: boolean }[]) => void) { this.reach = () => callback([{ isIntersecting: true }]); }
    observe() { watchers.add(this.reach); }
    unobserve() {}
    disconnect() { watchers.delete(this.reach); }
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

describe('링크 편집: 저장을 기다리는 동안과 그 뒤', () => {
  type Pending = { id: number; body: Record<string, unknown>; succeed: () => Promise<void>; fail: () => Promise<void> };
  let pending: Pending[];

  /** 수정 요청을 붙잡아 두고 시험에서 성공이나 실패로 끝낸다 */
  beforeEach(() => {
    pending = [];
    const respond = api.getMockImplementation()!;
    api.mockImplementation((path: string, init?: { method?: string; body?: string }) => {
      if (init?.method !== 'PUT') return respond(path, init);
      return new Promise((resolve, reject) => {
        pending.push({
          id: Number(path.split('/').pop()),
          body: JSON.parse(init.body!),
          succeed: () => act(async () => { resolve(await respond(path, init)); }),
          fail: () => act(async () => { reject(new TypeError('Failed to fetch')); }),
        });
      });
    });
  });

  const clickOutside = () => fireEvent.mouseDown(document.body);
  const reopenPanel = () => {
    act(() => useUIStore.setState({ rightPanelOpen: false }));
    act(() => useUIStore.setState({ rightPanelOpen: true }));
  };
  const saveNote = async (from: string, to: string) => {
    const count = pending.length;
    type(screen.getByDisplayValue(from), to);
    clickOutside();
    await waitFor(() => expect(pending).toHaveLength(count + 1));
  };
  const expectLocked = (index = 0) => {
    fireEvent.click(screen.getAllByTitle('More actions')[index]);
    expect(screen.getByText('Edit').closest('button')).toBeDisabled();
    fireEvent.click(screen.getAllByTitle('More actions')[index]);
  };
  const editors = () => screen.queryAllByTitle('Cancel editing');

  /** 첫 저장(N2)이 실패한 뒤 N3로 고쳐 다시 저장하고 결과를 기다리는 상태 */
  async function retryAfterFailure() {
    await openPanel();
    startEdit();
    await saveNote('note 1', 'N2');
    await pending[0].fail();
    await saveNote('N2', 'N3');
  }

  test.each([['그대로 두면', false], ['패널을 닫았다 열면', true]])(
    '실패 뒤 다시 저장하는 동안 %s 예전 내용이 열리지 않고, 성공 뒤 바깥을 눌러도 되돌아가지 않는다', async (_name, reopen) => {
      await retryAfterFailure();
      if (reopen) reopenPanel();
      expect(editors()).toHaveLength(0);
      expect(screen.getByText('N3')).toBeInTheDocument();
      expect(screen.queryByText('N2')).toBeNull();
      expectLocked();

      await pending[1].succeed();
      clickOutside();
      if (reopen) reopenPanel();
      clickOutside();
      await act(async () => {});
      expect(editors()).toHaveLength(0);
      expect(pending).toHaveLength(2);
      expect(bookmarks[0].note).toBe('N3');
      expect(await screen.findByText('N3')).toBeInTheDocument();
    });

  test.each([['그대로 두면', false], ['패널을 닫았다 열면', true]])(
    '다시 저장한 것도 실패했을 때 %s 마지막 내용이 남고, 취소하면 서버의 값으로 돌아간다', async (_name, reopen) => {
      await retryAfterFailure();
      if (reopen) reopenPanel();
      await pending[1].fail();
      expect(editors()).toHaveLength(1);
      fireEvent.keyDown(screen.getByDisplayValue('N3'), { key: 'Escape' });

      reopenPanel();
      expect(editors()).toHaveLength(0);
      expect(screen.getByText('note 1')).toBeInTheDocument();
      startEdit();
      expect(screen.getByDisplayValue('note 1')).toHaveFocus();
      clickOutside();
      expect(pending).toHaveLength(2);
    });

  test('첫 저장 중 패널을 다시 열고 실패하면 바꾼 태그까지 남아 함께 저장된다', async () => {
    await openPanel();
    startEdit();
    fireEvent.click(screen.getAllByText('#b tag')[0]);
    type(screen.getByPlaceholderText('tags (comma separated)...'), 'new tag');
    clickOutside();
    await waitFor(() => expect(pending).toHaveLength(1));
    reopenPanel();
    expectLocked();
    await pending[0].fail();
    await saveNote('note 1', 'fixed note');
    expect(pending[1].body).toMatchObject({ note: 'fixed note', tags: 'new tag' });
  });

  test('패널을 닫은 사이에 성공하거나 실패해도 다시 열면 그 결과가 보인다', async () => {
    await openPanel();
    startEdit();
    await saveNote('note 1', 'A');
    act(() => useUIStore.setState({ rightPanelOpen: false }));
    await pending[0].succeed();
    act(() => useUIStore.setState({ rightPanelOpen: true }));
    expect(await screen.findByText('A')).toBeInTheDocument();
    expect(editors()).toHaveLength(0);

    startEdit();
    await saveNote('A', 'B');
    act(() => useUIStore.setState({ rightPanelOpen: false }));
    await pending[1].fail();
    act(() => useUIStore.setState({ rightPanelOpen: true }));
    expect(screen.getByDisplayValue('B')).toBeInTheDocument();
  });

  test('목록이 새로 조회되기 전에 다시 편집하면 방금 저장한 값에서 시작하고, 원래 값으로 되돌려도 저장한다', async () => {
    await openPanel();
    const respond = api.getMockImplementation()!;
    api.mockImplementation((path: string, init?: { method?: string }) =>
      path.startsWith('/api/bookmarks') && !init?.method ? new Promise(() => {}) : respond(path, init));
    startEdit();
    fireEvent.click(screen.getAllByText('#b tag')[0]);
    type(screen.getByPlaceholderText('tags (comma separated)...'), 'x');
    await saveNote('note 1', 'A');
    await pending[0].succeed();
    reopenPanel();
    startEdit();
    fireEvent.click(screen.getByText('#x'));
    type(screen.getByPlaceholderText('tags (comma separated)...'), 'b tag, a');
    await saveNote('A', 'note 1');
    expect(pending[1].body).toMatchObject({ note: 'note 1', tags: 'b tag, a' });
  });

  test('편집 칸이 둘 열려 있으면 바깥을 한 번 눌러 둘 다 저장한다', async () => {
    await openPanel();
    startEdit(0);
    await saveNote('note 1', 'first');
    startEdit(1);
    type(screen.getByDisplayValue('note 2'), 'second');
    await pending[0].fail();

    // 브라우저는 한 클릭을 처리하는 도중에도 화면을 다시 그리므로, 다시 그릴 때 바깥 클릭 리스너를 떼었다 붙이면 안 된다
    const added = jest.spyOn(document, 'addEventListener');
    const removed = jest.spyOn(document, 'removeEventListener');
    type(screen.getByDisplayValue('second'), 'second!');
    expect(added.mock.calls.filter(([name]) => name === 'mousedown')).toHaveLength(0);
    expect(removed.mock.calls.filter(([name]) => name === 'mousedown')).toHaveLength(0);
    added.mockRestore();
    removed.mockRestore();

    clickOutside();
    await waitFor(() => expect(pending).toHaveLength(3));
    expect(pending.slice(1).map(({ body }) => body.note).sort()).toEqual(['first', 'second!']);
  });

  test('저장 중 다른 링크를 편집하면 앞 저장이 실패해도 쓰던 칸의 커서와 내용이 그대로다', async () => {
    await openPanel();
    startEdit(0);
    await saveNote('note 1', 'first');
    startEdit(1);
    const second = screen.getByDisplayValue('note 2');
    expect(second).toHaveFocus();
    type(second, 'typing');
    await pending[0].fail();
    expect(second).toHaveFocus();
    expect(second).toHaveValue('typing');
    expect(screen.getByDisplayValue('first')).toBeInTheDocument();
    expect(pending).toHaveLength(1);

    // 바깥을 누르면 두 링크가 각자의 내용으로 한 번씩 저장된다
    clickOutside();
    await waitFor(() => expect(pending).toHaveLength(3));
    expect(pending.slice(1).map(({ id, body }) => `${id} ${body.note}`).sort()).toEqual(['1 first', '2 typing']);
    await pending[1].succeed();
    await pending[2].succeed();
    clickOutside();
    expect(editors()).toHaveLength(0);
    expect(bookmarks.slice(0, 2).map((b) => b.note)).toEqual(['first', 'typing']);
    expect(pending).toHaveLength(3);
  });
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
    expect(writes('PUT').every(({ body }) => JSON.stringify(body) === '{"memberFolderId":2}')).toBe(true); // 제목과 메모는 보내지 않는다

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

describe('목록 불러오기', () => {
  let all: BookmarkResponse[];
  let listFails: boolean;
  const queries = () => api.mock.calls.filter(([path, init]) => path.startsWith('/api/bookmarks?') && !init?.method)
    .map(([path]) => new URLSearchParams(path.split('?')[1]));
  const titles = () => screen.queryAllByText(/^Docs \d+$/).map((el) => el.textContent);
  const wait = () => act(async () => {});

  /** 서버처럼 조건에 맞는 링크를 offset부터 limit개 돌려준다 */
  beforeEach(() => {
    all = Array.from({ length: 136 }, (_, i) => ({ ...bookmark(i + 1), tags: i === 124 ? ['rare'] : [] }));
    listFails = false;
    const respond = api.getMockImplementation()!;
    api.mockImplementation(async (path: string, init?: { method?: string }) => {
      const read = path.match(/bookmarks\/(\d+)\/read$/);
      if (read) {
        const target = all.find((b) => b.bookmarkId === Number(read[1]))!;
        target.viewCount = 1;
        return { ...target };
      }
      if (path.includes('/tags')) return [{ memberTagId: 1, ownerMemberId: 1, tagName: 'rare' }];
      if (!path.startsWith('/api/bookmarks?') || init?.method) return respond(path, init);
      if (listFails) throw new ApiError({ status: 500, code: 'C006', message: 'internal' });
      const params = new URLSearchParams(path.split('?')[1]);
      const tags = params.getAll('tags');
      const matched = all.filter((b) => (!params.get('unreadOnly') || b.viewCount === 0)
        && (tags.length === 0 || b.tags.some((tag) => tags.includes(tag))));
      const offset = Number(params.get('offset') ?? 0);
      return { bookmarks: matched.slice(offset, offset + Number(params.get('limit'))).map((b) => ({ ...b })), totalCount: matched.length, matchingFolderIds: [] };
    });
  });

  test('패널을 닫은 채 시작해 처음 열어도 끝까지 내리면 136개가 모두 나온다', async () => {
    useUIStore.setState({ rightPanelOpen: false });
    renderWithIntl(<QueryProvider><RightPanel /></QueryProvider>);
    await wait();
    act(() => useUIStore.setState({ rightPanelOpen: true }));
    await screen.findByText('Docs 100');
    await scrollToEnd();
    await screen.findByText('Docs 136');
    expect(new Set(titles()).size).toBe(136);
    expect(watchers.size).toBe(0);
  });

  test('안 읽은 링크 150개 중 10개를 읽고 끝까지 내려도 빠지거나 겹치지 않는다', async () => {
    all = Array.from({ length: 150 }, (_, i) => ({ ...bookmark(i + 1), link: { originalUrl: `https://a${i}.example` } as BookmarkResponse['link'] }));
    window.open = jest.fn();
    useFolderStore.setState({ unreadFilter: true });
    await openPanel();
    for (let id = 1; id <= 10; id++) {
      fireEvent.click(screen.getByText(`Docs ${id}`));
      await waitFor(() => expect(screen.queryByText(`Docs ${id}`)).toBeNull());
    }
    expect(screen.getByText('140 Links')).toBeInTheDocument();
    await scrollToEnd();
    await screen.findByText('Docs 150');
    expect(titles()).toEqual(Array.from({ length: 140 }, (_, i) => `Docs ${i + 11}`));
  }, 20_000); // 링크 100여 개를 여러 번 다시 그려 느린 기계에서는 기본 5초를 넘는다

  test('태그 필터는 아직 불러오지 않은 링크까지 서버에서 찾고 개수가 결과와 같다', async () => {
    await openPanel();
    fireEvent.click(screen.getByText('Tags'));
    fireEvent.click(await screen.findByText('rare'));
    await screen.findByText('Docs 125');
    expect(titles()).toEqual(['Docs 125']);
    expect(screen.getByText('1 Links')).toBeInTheDocument();
    expect(queries().at(-1)!.getAll('tags')).toEqual(['rare']);

    // 화면을 떠났다 돌아오면 태그 조건이 남지 않는다
    cleanup();
    await openPanel();
    expect(screen.getByText('Showing all links')).toBeInTheDocument();
  });

  test('다음 쪽을 받지 못하면 되풀이하지 않고 다시 시도 버튼을 보여 준다', async () => {
    jest.useFakeTimers();
    try {
      renderWithIntl(<QueryProvider><RightPanel /></QueryProvider>);
      await act(async () => { await jest.advanceTimersByTimeAsync(0); });
      listFails = true;
      await scrollToEnd();
      await act(async () => { await jest.advanceTimersByTimeAsync(5000); });
      const sent = queries().length;
      await scrollToEnd();
      await act(async () => { await jest.advanceTimersByTimeAsync(5000); });
      expect(queries()).toHaveLength(sent);
      listFails = false;
      fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
      await act(async () => { await jest.advanceTimersByTimeAsync(0); });
      expect(screen.getByText('Docs 136')).toBeInTheDocument();
    } finally {
      jest.useRealTimers();
    }
  });

  test('처음부터 받지 못하면 링크가 없다고 하지 않고 실패를 알리고, 다시 시도하면 나온다', async () => {
    listFails = true;
    renderWithIntl(<QueryProvider><RightPanel /></QueryProvider>);
    expect(await screen.findByRole('alert', {}, { timeout: 4000 })).toHaveTextContent('링크 목록을 불러오지 못했습니다.');
    expect(screen.queryByText('No links saved yet')).toBeNull();
    listFails = false;
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(await screen.findByText('Docs 1')).toBeInTheDocument();
  });

  test('링크를 지우거나 옮기면 폴더 개수도 다시 조회한다', async () => {
    await openPanel();
    const rootCalls = () => api.mock.calls.filter(([path]) => path.includes('/root')).length;
    const before = rootCalls();
    fireEvent.click(screen.getAllByTitle('More actions')[0]);
    fireEvent.click(screen.getAllByText('Delete')[0]);
    await waitFor(() => expect(rootCalls()).toBe(before + 1));
    startEdit(1);
    fireEvent.click(screen.getByTitle('폴더 이동'));
    fireEvent.click(screen.getByText('Reading'));
    fireEvent.click(screen.getByTitle('Save changes'));
    await waitFor(() => expect(writes('PUT')).toHaveLength(1));
    await waitFor(() => expect(rootCalls()).toBe(before + 2));
  });
});

test('동작이 없는 Change View 메뉴는 보이지 않는다', async () => {
  await openPanel();
  fireEvent.click(screen.getByText('more_horiz'));
  expect(screen.getByText('Bulk Edit')).toBeInTheDocument();
  expect(screen.queryByText('Change View')).toBeNull();
});
