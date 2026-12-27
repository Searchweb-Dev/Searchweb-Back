'use client';

import { useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useAuthStore } from '@/lib/store/authStore';
import { isPublicPath } from '@/lib/config/publicRoutes';
import { useLocaleControl } from '@/i18n/I18nProvider';
import { getTargetLocale } from '@/i18n/localeStore';
import { loginPath } from '@/i18n/config';

/**
 * 인증 초기화 및 라우트 가드를 담당하는 Provider
 * - 앱 최초 진입 시 initialize()를 호출해 로그인 상태를 복구
 * - 초기화 완료 후 미인증 상태이면 보호된 경로에서 현재 언어의 로그인 주소로 리디렉션
 * - 화면 언어 메시지가 준비될 때까지 문구 없는 스피너만 표시 (언어 결정 전 한국어 노출 방지)
 */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const initialize = useAuthStore((s) => s.initialize);
  const isInitializing = useAuthStore((s) => s.isInitializing);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const authError = useAuthStore((s) => s.authError);
  const router = useRouter();
  const pathname = usePathname();
  const { isLocaleReady } = useLocaleControl();

  // 1. 현재 경로가 공개 경로인지 판별 (렌더링 시점과 useEffect 양쪽에서 활용)
  const isCurrentPathPublic = isPublicPath(pathname);

  // 앱 마운트 시 단 한 번 실행 — 로그인 상태 복구
  useEffect(() => {
    initialize();
  }, [initialize]);

  // 초기화 완료 후 미인증 + 보호 라우트 접근 시 로그인 페이지로 이동
  // - 메시지 준비를 기다리지 않고 결정된 목표 언어의 로그인 주소로 바로 이동
  useEffect(() => {
    if (isInitializing) return;

    if (!isAuthenticated && !isCurrentPathPublic) {
      if (authError) {
        sessionStorage.setItem('authError', authError);
      }
      router.replace(loginPath(getTargetLocale()));
    }
  }, [isInitializing, isAuthenticated, pathname, authError, router, isCurrentPathPublic]);

  // 2. 초기화 중, 언어 메시지 준비 중, 미인증 사용자가 보호된 경로에 있는 동안은 스피너만 표시 (콘텐츠·문구 노출 방지)
  if (isInitializing || !isLocaleReady || (!isAuthenticated && !isCurrentPathPublic)) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-background-light dark:bg-background-dark">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  // 인증된 사용자만 실제 콘텐츠를 볼 수 있음
  return <>{children}</>;
}
