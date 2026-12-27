// 이미 저장된 링크와 지금 입력한 내용을 비교하는 규칙. 화면(DOM)과 무관하게 둔다.

export function parseTagNames(value) {
  return String(value ?? "")
    .split(",")
    .map((tagName) => tagName.trim())
    .filter(Boolean);
}

// 서버의 링크 → 입력 칸에 넣을 값
export function toFormValues(bookmark) {
  return {
    displayTitle: bookmark.displayTitle ?? "",
    note: bookmark.note ?? "",
    tags: (bookmark.tags ?? []).filter(Boolean).join(", "),
    memberFolderId: Number(bookmark.memberFolderId)
  };
}

const sameTags = (a, b) => {
  const names = (value) => [...new Set(parseTagNames(value))].sort().join(",");
  return names(a) === names(b);
};

// 저장된 값에서 바뀐 항목만 담은 수정 요청. 보내지 않은 항목은 서버가 그대로 둔다(메모는 null, 태그는 빈 문자열이 비우기)
export function changedFields(saved, form) {
  const changes = {};
  if (form.displayTitle && form.displayTitle !== saved.displayTitle) changes.displayTitle = form.displayTitle;
  if (form.note !== saved.note.trim()) changes.note = form.note || null;
  if (!sameTags(form.tags, saved.tags)) changes.tags = form.tags;
  if (form.memberFolderId !== saved.memberFolderId) changes.memberFolderId = form.memberFolderId;
  return changes;
}
