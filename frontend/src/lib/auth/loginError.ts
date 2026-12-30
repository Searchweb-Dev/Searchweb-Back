/**
 * 로그인 화면에 보이는 실패 이유.
 * - 앞의 다섯 개는 서버(LoginFailureReason.java)가 /login?error=<코드>로 보낸다.
 * - server_error·network_error는 로그인 상태를 확인하지 못했을 때 authStore도 쓴다.
 * 문구는 login 메시지의 error.<코드>에 있다.
 */
export const LOGIN_ERROR_CODES = ['login_failed', 'request_expired', 'email_in_use', 'server_error', 'extension_not_allowed', 'network_error'] as const;
export type LoginErrorCode = (typeof LOGIN_ERROR_CODES)[number];

/** 주소의 error 값. 모르는 값은 그대로 보여 주지 않고 일반 실패로 처리한다. */
export function parseLoginError(value: string | null | undefined): LoginErrorCode | null {
  if (!value) return null;
  return LOGIN_ERROR_CODES.find((code) => code === value) ?? 'login_failed';
}
