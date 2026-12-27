import { ApiError } from "./api.js";
import { t, uiLocale } from "./i18n.js";

const CODE_PATTERN = /^[A-Za-z0-9_]+$/;

// 오류 표시 문구 (명세 2.6절·부록 A)
// - ko: 지금처럼 서버 message, 없으면 호출처 기본 문구
// - en: code별 영어 문구 → 코드가 만든 문구 키 → 호출처 기본 문구(서버 한국어 문구는 쓰지 않음)
export function describeError(error, fallbackKey = "error_default") {
  if (error instanceof ApiError && error.status === 409 && error.code === "B001") {
    return t("status_already_saved");
  }
  if (uiLocale() === "en") {
    const code = typeof error?.code === "string" && CODE_PATTERN.test(error.code) ? error.code : null;
    const byCode = code ? t(`error_${code}`) : "";
    if (byCode) return byCode;
    if (error?.messageKey) return t(error.messageKey);
    return t(fallbackKey);
  }
  return error?.message || t(fallbackKey);
}
