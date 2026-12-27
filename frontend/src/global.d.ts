import type { AppLocale } from '@/i18n/config';
import type { Messages } from '@/i18n/messages';

// next-intl 타입: 없는 키로 t('...')하면 타입 오류
declare module 'next-intl' {
  interface AppConfig {
    Locale: AppLocale;
    Messages: Messages;
  }
}
