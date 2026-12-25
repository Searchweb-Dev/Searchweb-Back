/**
 * 서버 오류 문구 (명세 2.6절·부록 A, 설계 5절)
 * - ko: 기존 getApiErrorMessage와 같은 결과(서버 message, 없으면 기존 한국어 기본 문구)
 * - en: code별 영어 문구(api-errors.en.json), 그 밖은 errors.default 영어 기본 문구 하나
 *
 * 영어 문구 표는 영어 메시지를 준비하는 쪽이 명시적으로 등록한다 — 영어 조각을 받을 때(loadMessages('en')),
 * 고정 영어 루트는 I18nProvider가 서버 레이아웃에서 받은 표로. 이 파일이 JSON을
 * 직접 불러오면 영어 문구가 모든 화면의 첫 번들(fetchClient)에 들어간다.
 * fetchClient와 서로 불러오지 않도록 ApiError는 이름·필드로 판별한다.
 */
import type { AppLocale } from './config';

export const KO_DEFAULT_API_ERROR_MESSAGE = '요청 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.';

type EnglishApiErrors = { byCode: Readonly<Record<string, string>>; fallback: string };
let english: EnglishApiErrors | null = null;

export function registerEnglishApiErrors(byCode: Readonly<Record<string, string>>, fallback: string) {
  english = { byCode, fallback };
}

type ApiErrorLike = Error & { code?: unknown };

function asApiError(error: unknown): ApiErrorLike | null {
  return error instanceof Error && error.name === 'ApiError' ? (error as ApiErrorLike) : null;
}

export function translateApiError(error: unknown, locale: AppLocale): string {
  const apiError = asApiError(error);
  // 적용 언어가 en이면 표는 이미 등록돼 있다(전환은 조각을 받은 뒤 적용, 설계 3.5절 / 고정 영어 루트는 첫 적용 때 등록).
  // 표가 없으면 한국어 결과로 둔다 — 영어 문구를 첫 번들에 넣지 않기 위함.
  if (locale === 'en' && english) {
    const code = typeof apiError?.code === 'string' ? apiError.code : undefined;
    return (code && Object.prototype.hasOwnProperty.call(english.byCode, code) ? english.byCode[code] : undefined) ?? english.fallback;
  }
  if (apiError && apiError.message) return apiError.message;
  return KO_DEFAULT_API_ERROR_MESSAGE;
}
