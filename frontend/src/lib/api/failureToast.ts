import { ApiError, getApiErrorMessage } from './fetchClient';
import { showToast } from '@/lib/store/toastStore';

/**
 * 실패를 화면에서 직접 안내하는 mutation의 meta. QueryProvider의 공통 알림창(alert)을 띄우지 않는다.
 */
export const HANDLES_OWN_ERROR = { handlesOwnError: true } as const;

/** 로그인 만료는 로그인 화면으로 이동하므로 따로 안내하지 않는다 */
export function isAuthExpired(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'AUTH_EXPIRED';
}

/**
 * 실패 이유를 토스트로 안내한다.
 * 서버가 이유를 준 경우(입력 오류 등)는 그 문구를, 서버 오류(C006)나 연결 끊김은 화면이 정한 문구를 쓴다.
 */
export function showFailureToast(error: unknown, fallback: string) {
  if (isAuthExpired(error)) return;
  const hasReason = error instanceof ApiError && error.code != null && error.code !== 'C006';
  showToast(hasReason ? getApiErrorMessage(error) : fallback, 'error');
}
