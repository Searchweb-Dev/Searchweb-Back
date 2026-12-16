/**
 * 언어 설정·결정 규칙 (명세 2.1절, 설계 3.3절)
 * - 우선순위: 브라우저 저장값 → 공개 주소 언어 → 브라우저 첫 언어(en으로 시작하면 영어)
 * - head 인라인 스크립트(bootScript.ts)와 같은 규칙을 쓴다.
 */

export const LOCALES = ['ko', 'en'] as const;
export type AppLocale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: AppLocale = 'ko';
export const LOCALE_STORAGE_KEY = 'relink-locale';
export const TIME_ZONE = 'Asia/Seoul';

/** 공개 주소 짝: [한국어, 영어] */
export const PUBLIC_PATH_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['/', '/en'],
  ['/login', '/en/login'],
];

function normalizePath(pathname: string): string {
  return pathname.replace(/\/+$/, '') || '/';
}

export function parseLocale(value: unknown): AppLocale | null {
  return value === 'ko' || value === 'en' ? value : null;
}

/** 브라우저 선호 언어 첫 항목이 en으로 시작하면 영어, 그 외(값 없음 포함)는 한국어 */
export function browserLocale(languages: readonly string[] | undefined | null): AppLocale {
  const first = languages && languages.length > 0 ? languages[0] : '';
  return typeof first === 'string' && first.toLowerCase().startsWith('en') ? 'en' : 'ko';
}

/** 저장값(차단·잘못된 값이면 null) */
export function readStoredLocale(): AppLocale | null {
  try {
    if (typeof window === 'undefined') return null;
    return parseLocale(window.localStorage.getItem(LOCALE_STORAGE_KEY));
  } catch {
    return null;
  }
}

function navigatorLanguages(): readonly string[] | undefined {
  if (typeof navigator === 'undefined') return undefined;
  if (navigator.languages && navigator.languages.length > 0) return navigator.languages;
  return navigator.language ? [navigator.language] : undefined;
}

/** 로그인 후 화면 언어: 저장값 → 브라우저 언어 */
export function resolveClientLocale(): AppLocale {
  return readStoredLocale() ?? browserLocale(navigatorLanguages());
}

/** 공개 주소의 언어(공개 주소가 아니면 null) */
export function localeFromPublicPath(pathname: string): AppLocale | null {
  const path = normalizePath(pathname);
  for (const [ko, en] of PUBLIC_PATH_PAIRS) {
    if (path === ko) return 'ko';
    if (path === en) return 'en';
  }
  return null;
}

/** 공개 주소의 대응 주소(공개 주소가 아니면 그 언어의 홈) */
export function publicPathFor(pathname: string, locale: AppLocale): string {
  const path = normalizePath(pathname);
  for (const pair of PUBLIC_PATH_PAIRS) {
    if (pair.includes(path)) return locale === 'en' ? pair[1] : pair[0];
  }
  return homePath(locale);
}

export function loginPath(locale: AppLocale): string {
  return locale === 'en' ? '/en/login' : '/login';
}

export function homePath(locale: AppLocale): string {
  return locale === 'en' ? '/en' : '/';
}

export function isLoginPath(pathname: string): boolean {
  const path = normalizePath(pathname);
  return path === '/login' || path === '/en/login';
}

export function isLandingPath(pathname: string): boolean {
  const path = normalizePath(pathname);
  return path === '/' || path === '/en';
}
