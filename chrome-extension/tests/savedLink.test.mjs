// 이미 저장된 링크를 고칠 때 바뀐 항목만 보내는지 시험
import { test } from "node:test";
import assert from "node:assert/strict";
import { changedFields, toFormValues } from "../src/popup/savedLink.js";

const saved = { displayTitle: "제목", note: "메모", tags: "여행, machine learning", memberFolderId: 7 };

test("바뀐 것이 없으면 보낼 것도 없다(태그 순서와 띄어쓰기는 무시)", () => {
  assert.deepEqual(changedFields(saved, { ...saved, tags: "machine learning,여행" }), {});
});

test("바뀐 항목만 보낸다", () => {
  assert.deepEqual(changedFields(saved, { ...saved, displayTitle: "새 제목" }), { displayTitle: "새 제목" });
  assert.deepEqual(changedFields(saved, { ...saved, note: "새 메모" }), { note: "새 메모" });
  assert.deepEqual(changedFields(saved, { ...saved, tags: "여행" }), { tags: "여행" });
  assert.deepEqual(changedFields(saved, { ...saved, memberFolderId: 9 }), { memberFolderId: 9 });
});

test("메모와 태그는 비울 수 있고, 제목은 비우면 저장된 제목을 유지한다", () => {
  assert.deepEqual(changedFields(saved, { ...saved, displayTitle: "", note: "", tags: "" }), { note: null, tags: "" });
});

test("서버의 빈 값은 빈 입력 칸이 되고, 그대로 두면 보내지 않는다", () => {
  const values = toFormValues({ displayTitle: "제목", note: null, tags: null, memberFolderId: 7 });
  assert.deepEqual(values, { displayTitle: "제목", note: "", tags: "", memberFolderId: 7 });
  assert.deepEqual(changedFields(values, { ...values }), {});
});
