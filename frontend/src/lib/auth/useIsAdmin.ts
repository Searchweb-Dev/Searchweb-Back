import { useAuthStore } from '@/lib/store/authStore';
import { adminSession } from '@/lib/query/protectedSession';

/**
 * 관리자 여부 (화면 표시용, 보안 수단 아님 — 서버가 최종 판단).
 * 화면 role 이 ROLE_ADMIN 이어도 서버가 403 을 주면(denied) false (설계 8.2절 3번, D-01).
 */
export function useIsAdmin(): boolean {
  const role = useAuthStore((s) => s.member?.role);
  const denied = adminSession.useSession((s) => s.denied);
  return role === 'ROLE_ADMIN' && !denied;
}
