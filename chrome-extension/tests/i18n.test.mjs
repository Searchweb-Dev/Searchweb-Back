// 확장 다국어 동작 시험 (설계 8절, 명세 2.9절·AC-09a·AC-11a·AC-11d)
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { installChrome, readMessages } from "./helpers/chromeMock.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const webEnglishErrors = JSON.parse(
  readFileSync(path.join(root, "..", "frontend", "src", "i18n", "api-errors.en.json"), "utf8")
);
const SERVER_CODES = Object.keys(webEnglishErrors).filter((code) => code !== "AUTH_EXPIRED");
const HANGUL = /[\u1100-\u11FF\u3130-\u318F\uAC00-\uD7A3]/;

const env = installChrome();
let i18n;
let api;

before(async () => {
  i18n = await import("../src/shared/i18n.js");
  api = await import("../src/shared/api.js");
});

test("locale_code: 크롬이 고른 메시지 언어를 그대로 쓴다(en/ko)", () => {
  env.useLocale("en");
  assert.equal(i18n.uiLocale(), "en");
  assert.equal(i18n.t("locale_code"), "en");
  env.useLocale("ko");
  assert.equal(i18n.uiLocale(), "ko");
});

test("ko 메시지는 b2d07fe 화면의 한국어 문구 그대로", () => {
  env.useLocale("ko");
  const expected = {
    status_saving: "저장 중...",
    status_saving_auto: "저장 중",
    status_saved: "저장되었습니다.",
    status_already_saved: "이미 저장된 링크입니다.",
    status_suffix_folder_refresh: "폴더 목록은 다음에 새로고침됩니다.",
    status_analyzing: "분석 중...",
    status_analysis_applied: "분석 결과를 반영했습니다.",
    status_suffix_keep_folder: "이전 추천 폴더를 유지합니다.",
    status_deleting: "삭제 중...",
    status_deleted: "삭제되었습니다.",
    status_logging_in: "로그인 중...",
    status_logged_in: "로그인되었습니다.",
    status_login_required: "로그인이 필요합니다.",
    status_settings_saving: "설정 저장 중...",
    status_settings_saved: "설정이 저장되었습니다.",
    status_logging_out: "로그아웃 중...",
    status_logged_out: "로그아웃되었습니다.",
    status_unsupported: "저장 불가",
    unsupported_reason: "http 또는 https 페이지에서만 저장할 수 있습니다.",
    error_default: "처리 중 오류가 발생했습니다.",
    error_login_failed: "로그인에 실패했습니다.",
    error_settings_save_failed: "설정 저장에 실패했습니다.",
    error_logout_failed: "로그아웃에 실패했습니다.",
    error_init_failed: "초기화에 실패했습니다.",
    error_request_failed: "요청에 실패했습니다.",
    error_login_required: "로그인이 필요합니다.",
    error_token_refresh_failed: "토큰 갱신에 실패했습니다.",
    error_auth_code_missing: "로그인 응답에 인증 코드가 없습니다.",
    folder_unsorted: "미분류",
    folder_suggested_fallback: "추천 폴더",
    label_title: "제목",
    label_folder: "폴더",
    label_note: "메모",
    label_tags: "태그",
    button_analyze: "AI 분석",
    button_analyzing: "분석 중...",
    settings_title: "설정",
    ext_description: "현재 페이지를 Relink에 저장합니다.",
    ext_action_title: "Relink에 저장"
  };
  for (const [key, value] of Object.entries(expected)) assert.equal(i18n.t(key), value, key);
  assert.equal(i18n.t("aria_new_folder_option", ["여행"]), "여행, 새 폴더");
});

test("applyI18n: data-i18n·title·placeholder를 채우고 html lang을 정한다", () => {
  env.useLocale("en");
  const make = (attrs) => ({
    textContent: "",
    attrs: { ...attrs },
    getAttribute(name) {
      return this.attrs[name] ?? null;
    },
    setAttribute(name, value) {
      this.attrs[name] = String(value);
    }
  });
  const label = make({ "data-i18n": "label_folder" });
  const button = make({ "data-i18n-title": "button_close_title" });
  const input = make({ "data-i18n-placeholder": "tags_placeholder" });
  const aria = make({ "data-i18n-aria-label": "aria_new_folder" });
  const documentElement = { lang: "ko" };
  const fakeDocument = {
    documentElement,
    querySelectorAll(selector) {
      return { "[data-i18n]": [label], "[data-i18n-title]": [button], "[data-i18n-placeholder]": [input], "[data-i18n-aria-label]": [aria] }[selector] ?? [];
    }
  };
  i18n.applyI18n(fakeDocument);
  assert.equal(label.textContent, "Folder");
  assert.equal(button.attrs.title, "Close");
  assert.equal(input.attrs.placeholder, "Separate with commas");
  assert.equal(aria.attrs["aria-label"], "New folder");
  assert.equal(documentElement.lang, "en");
});

test("folderDisplayName: 미분류는 en Unsorted, ko 저장 이름, 일반 폴더는 이름 그대로(AC-11d)", () => {
  const unsorted = { folderType: "UNORGANIZED", folderName: "미분류", memberFolderId: 1 };
  const custom = { folderType: "CUSTOM", folderName: "Unsorted", memberFolderId: 2 };
  env.useLocale("en");
  assert.equal(i18n.folderDisplayName(unsorted), "Unsorted");
  assert.equal(i18n.folderDisplayName(custom), "Unsorted");
  assert.equal(i18n.folderDisplayName({ folderType: "CUSTOM", folderName: "여행" }), "여행");
  assert.equal(i18n.folderDisplayName(null), "Unsorted");
  env.useLocale("ko");
  assert.equal(i18n.folderDisplayName(unsorted), "미분류");
  assert.equal(i18n.folderDisplayName({ folderType: "UNORGANIZED", folderName: "Unorganized" }), "Unorganized");
  assert.equal(i18n.folderDisplayName({ folderType: "UNORGANIZED", folderName: "" }), "미분류");
  assert.equal(i18n.folderDisplayName(null), "미분류");
});

test("describeError en: 부록 A 34개 code → 웹과 같은 영어 문구, 한글 0(AC-11d·AC-07a)", async () => {
  const { describeError } = await import("../src/shared/errors.js");
  env.useLocale("en");
  assert.equal(SERVER_CODES.length, 34);
  for (const code of SERVER_CODES) {
    const error = new api.ApiError(400, "서버 한국어 문구", code);
    const text = describeError(error);
    if (code === "B001") continue; // 409 B001은 아래 별도 규칙, 다른 status면 code 문구
    assert.equal(text, webEnglishErrors[code], code);
    assert.doesNotMatch(text, HANGUL, code);
  }
  assert.equal(describeError(new api.ApiError(400, "서버", "B001")), webEnglishErrors.B001);
});

test("describeError en: 모르는 code·code 없음·일반 Error → 대체 키, 서버 한국어 노출 없음", async () => {
  const { describeError } = await import("../src/shared/errors.js");
  env.useLocale("en");
  const en = readMessages("en");
  assert.equal(describeError(new api.ApiError(400, "유효하지 않은 조회 기간입니다.", "ADM001")), en.error_default.message);
  assert.equal(describeError(new api.ApiError(500, "서버 문구", undefined)), en.error_default.message);
  assert.equal(describeError(new Error("access_denied"), "error_login_failed"), en.error_login_failed.message);
  assert.equal(describeError(undefined, "error_init_failed"), en.error_init_failed.message);
  assert.equal(describeError(new api.ApiError(500, "서버 문구", "ZZZ9"), "error_logout_failed"), en.error_logout_failed.message);
  // 코드가 만든 문구(키 표시)는 그 키의 영어 문구
  const keyed = new api.ApiError(401, "로그인이 필요합니다.", undefined, undefined, "error_login_required");
  assert.equal(describeError(keyed), en.error_login_required.message);
  assert.equal(describeError(i18n.localizedError("error_auth_code_missing"), "error_login_failed"), en.error_auth_code_missing.message);
  // 409 B001 → 이미 저장됨
  assert.equal(describeError(new api.ApiError(409, "이미 존재하는 북마크입니다.", "B001")), en.status_already_saved.message);
});

test("describeError ko: 지금처럼 서버 문구, 없으면 기존 한국어 기본 문구(AC-07c·AC-11a)", async () => {
  const { describeError } = await import("../src/shared/errors.js");
  env.useLocale("ko");
  assert.equal(describeError(new api.ApiError(400, "이미 존재하는 폴더명입니다.", "F002")), "이미 존재하는 폴더명입니다.");
  assert.equal(describeError(new api.ApiError(409, "이미 존재하는 북마크입니다.", "B001")), "이미 저장된 링크입니다.");
  assert.equal(describeError(new Error("access_denied"), "error_login_failed"), "access_denied");
  assert.equal(describeError(new Error(""), "error_login_failed"), "로그인에 실패했습니다.");
  assert.equal(describeError(undefined), "처리 중 오류가 발생했습니다.");
  assert.equal(describeError(null, "error_settings_save_failed"), "설정 저장에 실패했습니다.");
  assert.equal(describeError(undefined, "error_logout_failed"), "로그아웃에 실패했습니다.");
  assert.equal(describeError(undefined, "error_init_failed"), "초기화에 실패했습니다.");
});

test("api.js: 응답 문구가 없으면 키 문구(ko 기존 문구 그대로)", async () => {
  env.useLocale("ko");
  globalThis.fetch = async () => new Response("", { status: 500 });
  await assert.rejects(api.getFolders(), (error) => error.message === "요청에 실패했습니다." && error.messageKey === "error_request_failed");
  globalThis.fetch = async () => new Response(JSON.stringify({ success: false, error: {} }), { status: 200 });
  await assert.rejects(api.getFolders(), (error) => error.message === "요청에 실패했습니다.");
  globalThis.fetch = async () => new Response(JSON.stringify({ success: false, error: { code: "F001", message: "폴더를 찾을 수 없습니다." } }), { status: 404 });
  await assert.rejects(api.getFolders(), (error) => error.message === "폴더를 찾을 수 없습니다." && error.code === "F001" && error.messageKey === undefined);
  env.useLocale("en");
  globalThis.fetch = async () => new Response("", { status: 500 });
  await assert.rejects(api.getFolders(), (error) => error.message === "Request failed. Please try again." && !HANGUL.test(error.message));
});

test("analyzeLink: 요청 본문 language = 확장 표시 언어(AC-09a, 명세 Q-07)", async () => {
  const bodies = [];
  globalThis.fetch = async (_url, init) => {
    bodies.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ success: true, data: { title: "t" } }), { status: 200 });
  };
  env.useLocale("en");
  await api.analyzeLink("https://example.com/a");
  env.useLocale("ko");
  await api.analyzeLink("https://example.com/b");
  assert.deepEqual(bodies, [
    { url: "https://example.com/a", language: "en" },
    { url: "https://example.com/b", language: "ko" }
  ]);
});

test("영어·한국어 외 브라우저(기본 ko 메시지) → ko", () => {
  // 크롬은 지원하지 않는 UI 언어면 default_locale(ko) 메시지를 준다 → locale_code ko
  env.useLocale("ko");
  assert.equal(i18n.uiLocale(), "ko");
  env.chrome.i18n.getMessage = () => "";
  assert.equal(i18n.uiLocale(), "ko");
});
