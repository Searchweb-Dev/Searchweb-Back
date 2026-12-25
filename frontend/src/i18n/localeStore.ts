/**
 * React 밖에서 쓰는 언어 상태 (설계 3.3절)
 * - 목표 언어(getTargetLocale): 로그인·홈 이동 주소용. 메시지 조각 준비와 무관하게 결정된 언어
 * - 적용 언어(getActiveLocale): 오류 문구 등 화면에 실제 적용된 언어
 */
import {
  LOCALE_STORAGE_KEY,
  localeFromPublicPath,
  resolveClientLocale,
  type AppLocale,
} from './config';

let memoryLocale: AppLocale | null = null; // 이 탭에서 확정한 언어(저장소 차단이어도 유지)
let activeLocale: AppLocale = 'ko';
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((listener) => listener());
}

export function subscribeLocale(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 로그인 후 화면의 목표 언어(이 탭에서 고른 값 → 저장값 → 브라우저 언어) */
export function getClientLocaleSnapshot(): AppLocale {
  return memoryLocale ?? resolveClientLocale();
}

/** 이동 주소용 목표 언어: 공개 주소면 주소 언어, 그 밖은 로그인 후 화면 규칙 */
export function getTargetLocale(): AppLocale {
  if (typeof window === 'undefined') return 'ko';
  return localeFromPublicPath(window.location.pathname) ?? getClientLocaleSnapshot();
}

/** 화면에 적용된 언어(오류 문구용) */
export function getActiveLocale(): AppLocale {
  return activeLocale;
}

export function setActiveLocale(locale: AppLocale) {
  activeLocale = locale;
}

/** 언어 저장(저장 실패 시 현재 탭 메모리에만 반영) */
export function setStoredLocale(locale: AppLocale) {
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // 저장소 차단: 현재 화면에만 적용
  }
  memoryLocale = locale;
  notify();
}

/** 공개 화면에서 로그인·앱으로 들어가는 버튼용: 영어 공개 화면에서만 en 저장 */
export function rememberPublicLocale(screenLocale: AppLocale) {
  if (screenLocale === 'en') setStoredLocale('en');
}

// 공개 화면 언어 전환: 다른 언어 주소로 이동을 시작했고 아직 이 문서가 떠 있음 — 시작 전 저장 상태를 보관
let publicSwitchPending: { stored: string | null; memory: AppLocale | null } | null = null;

if (typeof window !== 'undefined') {
  // 뒤로 가기 캐시로 되살아난 문서는 이동이 끝난 뒤이므로 대기 없음
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) publicSwitchPending = null;
  });
}

function readStoredRaw(): string | null {
  try {
    return window.localStorage.getItem(LOCALE_STORAGE_KEY);
  } catch {
    return null;
  }
}

/** 공개 화면 전환 시작: 저장 전 상태를 기억한 뒤 저장(이동은 호출한 쪽). 이미 대기 중이면 처음 누르기 전 값을 그대로 둔다 */
export function startPublicSwitch(next: AppLocale) {
  if (!publicSwitchPending) publicSwitchPending = { stored: readStoredRaw(), memory: memoryLocale };
  setStoredLocale(next);
}

/** 대기 중인 공개 화면 전환이 있으면 저장 상태를 시작 전으로 되돌리고 true. 없으면 false */
export function cancelPublicSwitch(): boolean {
  const previous = publicSwitchPending;
  if (!previous) return false;
  publicSwitchPending = null;
  try {
    if (previous.stored === null) window.localStorage.removeItem(LOCALE_STORAGE_KEY);
    else window.localStorage.setItem(LOCALE_STORAGE_KEY, previous.stored);
  } catch {
    // 저장소 차단: 메모리 값만 되돌림
  }
  memoryLocale = previous.memory;
  notify();
  return true;
}

/** 시험 전용 초기화 */
export function resetLocaleStoreForTest() {
  memoryLocale = null;
  activeLocale = 'ko';
  publicSwitchPending = null;
  listeners.clear();
}
