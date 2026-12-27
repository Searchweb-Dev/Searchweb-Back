import { useEffect, useRef, useState } from 'react';
import { useUpdateBookmark } from '@/lib/api/bookmarkApi';
import { showFailureToast } from '@/lib/api/failureToast';
import type { BookmarkResponse } from '@/lib/types/bookmark';

/** 링크 편집 값. 편집이 끝나면 한 번에 저장한다. */
export interface LinkDraft {
  title: string;
  note: string;
  tags: string; // 쉼표로 구분한 입력값
  folderId: number;
}

function toDraft(data: BookmarkResponse): LinkDraft {
  return {
    title: data.displayTitle ?? '',
    note: data.note ?? '',
    tags: data.tags?.join(', ') ?? '',
    folderId: data.memberFolderId,
  };
}

export function parseTags(input: string): string[] {
  return [...new Set(input.split(',').map((tag) => tag.trim()).filter(Boolean))];
}

/** 태그는 순서와 상관없이 비교한다 */
function isSameTags(a: string, b: string): boolean {
  return parseTags(a).sort().join() === parseTags(b).sort().join();
}

function isSameDraft(a: LinkDraft, b: LinkDraft): boolean {
  return a.title === b.title && a.note === b.note && a.folderId === b.folderId && isSameTags(a.tags, b.tags);
}

/** 진행 중인 편집. 기록이 없으면 편집 중이 아니다. */
interface LinkEdit {
  draft: LinkDraft;
  isSaving: boolean; // false: 편집 칸이 열려 있음, true: 저장 결과를 기다리는 중
}

/** 저장에 성공한 값. 목록이 새로 조회되기 전까지 옛 값 대신 쓴다. */
interface SavedLink {
  draft: LinkDraft;
  staleUpdatedAts: (string | null | undefined)[]; // 이 저장이 반영되기 전 목록의 updatedAt
}

export interface LinkEditView {
  shown: LinkDraft;        // 편집 칸이 닫혀 있을 때 보여 줄 값
  draft: LinkDraft | null; // 편집 칸의 값 (null이면 편집 중이 아님)
  isSaving: boolean;
}

/**
 * 링크 편집 상태를 링크마다 한 기록으로 관리한다.
 * 목록 항목은 패널을 닫거나 검색하면 사라지므로, 항목이 아니라 패널이 이 기록을 갖는다.
 *
 * - 편집 시작: 지금 보이는 값으로 기록을 만든다. 저장 중이면 시작하지 않는다.
 * - 저장: 같은 기록을 저장 중으로 바꾼다. 다시 저장하면 새 내용이 앞서 실패한 내용을 대신한다.
 * - 성공, 취소, 바뀐 것 없음: 기록을 지운다.
 * - 실패: 같은 기록을 편집 중으로 되돌려 입력한 내용을 남긴다.
 */
export function useLinkEdits(bookmarks: BookmarkResponse[], updateFailedMessage: () => string) {
  const { mutateAsync } = useUpdateBookmark();
  const [edits, setEdits] = useState<Record<number, LinkEdit>>({});
  const [savedLinks, setSavedLinks] = useState<Record<number, SavedLink>>({});
  const savingIdsRef = useRef(new Set<number>()); // 화면이 다시 그려지기 전에 겹쳐 온 저장(바깥 클릭과 포커스 이동)을 막는다
  const bookmarksRef = useRef(bookmarks);
  useEffect(() => { bookmarksRef.current = bookmarks; });

  const setEdit = (id: number, edit: LinkEdit) => setEdits((prev) => ({ ...prev, [id]: edit }));
  const removeEdit = (id: number) => setEdits((prev) => {
    const next = { ...prev };
    delete next[id];
    return next;
  });

  /** 서버에 저장된 것으로 확인된 값 */
  const confirmedOf = (data: BookmarkResponse): LinkDraft => {
    const saved = savedLinks[data.bookmarkId];
    return saved?.staleUpdatedAts.includes(data.updatedAt) ? saved.draft : toDraft(data);
  };

  const viewOf = (data: BookmarkResponse): LinkEditView => {
    const edit = edits[data.bookmarkId];
    return {
      shown: edit?.isSaving ? edit.draft : confirmedOf(data),
      draft: edit && !edit.isSaving ? edit.draft : null,
      isSaving: edit?.isSaving ?? false,
    };
  };

  const start = (data: BookmarkResponse) => {
    if (!edits[data.bookmarkId]) setEdit(data.bookmarkId, { draft: confirmedOf(data), isSaving: false });
  };

  const change = (id: number, patch: Partial<LinkDraft>) => setEdits((prev) => {
    const edit = prev[id];
    return edit && !edit.isSaving ? { ...prev, [id]: { ...edit, draft: { ...edit.draft, ...patch } } } : prev;
  });

  /** 편집 완료: 바뀐 값이 있으면 제목, 메모, 폴더, 태그를 모아 한 번만 저장한다 */
  const finish = async (data: BookmarkResponse) => {
    const id = data.bookmarkId;
    const edit = edits[id];
    if (!edit || edit.isSaving || savingIdsRef.current.has(id)) return;

    const confirmed = confirmedOf(data);
    // 제목을 비우면 기존 제목을 유지한다
    const draft = { ...edit.draft, title: edit.draft.title.trim() || confirmed.title, tags: parseTags(edit.draft.tags).join(', ') };
    if (isSameDraft(draft, confirmed)) {
      removeEdit(id);
      return;
    }

    savingIdsRef.current.add(id);
    setEdit(id, { draft, isSaving: true });
    try {
      await mutateAsync({
        bookmarkId: id,
        displayTitle: draft.title,
        note: draft.note,
        memberFolderId: draft.folderId,
        ...(!isSameTags(draft.tags, confirmed.tags) && { tags: draft.tags }), // 바꾸지 않은 태그는 보내지 않아 서버의 값을 그대로 둔다
      });
      const latest = bookmarksRef.current.find((bookmark) => bookmark.bookmarkId === id);
      setSavedLinks((prev) => ({ ...prev, [id]: { draft, staleUpdatedAts: [data.updatedAt, latest?.updatedAt] } }));
      removeEdit(id);
    } catch (error) {
      setEdit(id, { draft, isSaving: false });
      showFailureToast(error, updateFailedMessage());
    } finally {
      savingIdsRef.current.delete(id);
    }
  };

  return { viewOf, start, change, finish, cancel: removeEdit };
}
