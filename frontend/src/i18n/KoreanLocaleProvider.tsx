'use client';

/**
 * 한국어 고정 메시지 provider (관리자 본문용, 설계 Q-11)
 * - 바깥 provider(사용자 언어)와 무관하게 공용 부품 문구를 한국어로 둔다.
 */
import { NextIntlClientProvider } from 'next-intl';
import { TIME_ZONE } from './config';
import { koMessages } from './messages';

export function KoreanLocaleProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextIntlClientProvider locale="ko" messages={koMessages} timeZone={TIME_ZONE}>
      {children}
    </NextIntlClientProvider>
  );
}
