import { browserApi } from "./browserApi.js";

// 화면 문구: 브라우저 UI 언어에 맞춰 크롬이 고른 _locales 메시지(영어·한국어 외 언어는 기본 ko)
export function t(key, substitutions) {
  return browserApi.i18n?.getMessage(key, substitutions) ?? "";
}

// 표시 언어(ko|en) = 크롬이 실제로 고른 메시지 언어. AI 분석 요청 언어도 이 값
export function uiLocale() {
  return t("locale_code") === "en" ? "en" : "ko";
}

// HTML의 data-i18n* 속성을 채운다. 첫 그리기 전에 한국어가 보이지 않도록 HTML 기본 문구는 비워 둔다
export function applyI18n(root = document) {
  for (const el of root.querySelectorAll("[data-i18n]")) {
    el.textContent = t(el.getAttribute("data-i18n"));
  }
  for (const [attr, name] of [
    ["data-i18n-title", "title"],
    ["data-i18n-placeholder", "placeholder"],
    ["data-i18n-aria-label", "aria-label"]
  ]) {
    for (const el of root.querySelectorAll(`[${attr}]`)) {
      el.setAttribute(name, t(el.getAttribute(attr)));
    }
  }
  if (root.documentElement) {
    root.documentElement.lang = uiLocale();
  }
}

// 미분류 폴더 표시명: ko는 저장 이름 그대로, en은 Unsorted. 이름이 없으면 미분류 문구
export function folderDisplayName(folder) {
  if (!folder) return t("folder_unsorted");
  if (folder.folderType !== "UNORGANIZED") return folder.folderName;
  return uiLocale() === "en" ? t("folder_unsorted") : folder.folderName || t("folder_unsorted");
}

// 코드가 만든 오류 문구(키를 함께 기억해 영어 화면에서도 같은 키 문구로 보임)
export function localizedError(key, substitutions) {
  const error = new Error(t(key, substitutions));
  error.messageKey = key;
  return error;
}
