'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';

export type DocumentTitleKey = 'myLinksTitle' | 'dashboardTitle' | 'authCallbackTitle';

/**
 * 로그인 후 화면 탭 제목을 현재 언어로 설정 (설계 3.4절 6번)
 * - 정적 메타 title은 한국어 그대로 두고, 실행 후·언어 전환 시 document.title을 다시 쓴다.
 */
export function useDocumentTitle(key: DocumentTitleKey | null) {
  const t = useTranslations('meta');
  const title = key ? t(key) : null;

  useEffect(() => {
    if (title) document.title = title;
  }, [title]);
}

/** 주소별 탭 제목 키 */
export function documentTitleKeyFor(pathname: string): DocumentTitleKey | null {
  if (pathname.startsWith('/my-links')) return 'myLinksTitle';
  if (pathname.startsWith('/dashboard')) return 'dashboardTitle';
  if (pathname.startsWith('/auth/callback')) return 'authCallbackTitle';
  return null;
}
