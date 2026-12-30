// 상태 표시 종류값 시험 (설계 8절 대응표, AC-11c)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { statusPresentation, STATUS_KINDS } from "../src/popup/statusView.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const popupSource = readFileSync(path.join(root, "src", "popup", "popup.js"), "utf8");

test("종류값별 아이콘·5초 숨김 — 문구와 무관(AC-11c)", () => {
  assert.deepEqual([...STATUS_KINDS], ["hidden", "loading", "success", "error", "info"]);
  for (const message of ["저장 중", "Saving", "끝이 중", "ends with ..."]) {
    assert.deepEqual(statusPresentation("hidden", message), { visible: false });
    assert.deepEqual(statusPresentation("loading", message), { visible: true, kind: "loading", autoHide: false });
    assert.deepEqual(statusPresentation("success", message), { visible: true, kind: "success", autoHide: true });
    assert.deepEqual(statusPresentation("error", message), { visible: true, kind: "error", autoHide: true });
    assert.deepEqual(statusPresentation("info", message), { visible: true, kind: "info", autoHide: true });
  }
  // 빈 문구는 지금처럼 숨김, 모르는 종류는 지금처럼 정보
  assert.deepEqual(statusPresentation("success", ""), { visible: false });
  assert.deepEqual(statusPresentation("unknown", "x"), { visible: true, kind: "info", autoHide: true });
});

test("popup.js: 문구 비교 규칙이 없다(설계 Q-14, 8절)", () => {
  assert.doesNotMatch(popupSource, /endsWith\(/);
  assert.doesNotMatch(popupSource, /준비 중|저장 준비 완료/);
});

// 설계 8절 대응표(호출처 → 종류값). 키 → 종류
const EXPECTED = {
  hidden: [null],
  loading: ["status_saving_auto", "status_saving", "status_analyzing", "status_deleting", "status_logging_in", "status_settings_saving", "status_logging_out"],
  success: ["status_analysis_applied", "status_deleted", "status_logged_in", "status_settings_saved", "status_logged_out"],
  error: ["status_unsupported"],
  info: ["status_login_required"]
};

test("popup.js: 모든 상태 호출이 대응표의 종류값을 쓴다", () => {
  const calls = [...popupSource.matchAll(/setStatus(Message)?\(\s*"([a-z]+)"(?:\s*,\s*([^;]*?))?\);/g)].map((m) => ({
    raw: m[0],
    message: Boolean(m[1]),
    kind: m[2],
    arg: m[3]?.trim() ?? null
  }));
  // 정의 2개(function setStatus…)와 setStatus → setStatusMessage(kind, …) 위임 1개 제외
  const allCalls = [...popupSource.matchAll(/(function )?setStatus(Message)?\((kind,)?/g)].filter((m) => !m[1] && !m[3]).length;
  assert.equal(calls.length, allCalls, "모든 호출이 종류값 문자열로 시작");
  for (const call of calls) assert.ok(STATUS_KINDS.includes(call.kind), call.raw);

  const keyCalls = calls.filter((c) => !c.message);
  const kindOfKey = new Map();
  for (const call of keyCalls) {
    for (const key of call.arg ? [...call.arg.matchAll(/"(status_[a-z_]+)"/g)].map((m) => m[1]) : [null]) {
      kindOfKey.set(key, call.kind);
    }
  }
  for (const [kind, keys] of Object.entries(EXPECTED)) {
    for (const key of keys) assert.equal(kindOfKey.get(key), kind, `${key} → ${kind}`);
  }
  // 문구를 직접 넘기는 호출: 저장 결과(합성) success 1, 오류 error 8(로그인 실패 이유 포함)
  const messageCalls = calls.filter((c) => c.message);
  assert.deepEqual(
    messageCalls.map((c) => c.kind).sort(),
    ["error", "error", "error", "error", "error", "error", "error", "error", "success"].sort()
  );
});
