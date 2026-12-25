/**
 * 시험 도우미: next-intl provider로 감싸 렌더 (기존 시험은 한국어로 감싸고 단언은 그대로 둔다)
 */
import { render, type RenderOptions } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import { TIME_ZONE, type AppLocale } from '@/i18n/config';
import { koMessages } from '@/i18n/messages';
import { enMessages } from '@/i18n/messages/en';

export function IntlWrapper({ locale = 'ko', children }: { locale?: AppLocale; children: React.ReactNode }) {
  return (
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : koMessages} timeZone={TIME_ZONE}>
      {children}
    </NextIntlClientProvider>
  );
}

export function renderWithIntl(ui: ReactElement, options: { locale?: AppLocale } & Omit<RenderOptions, 'wrapper'> = {}) {
  const { locale = 'ko', ...rest } = options;
  return render(ui, {
    wrapper: ({ children }) => <IntlWrapper locale={locale}>{children}</IntlWrapper>,
    ...rest,
  });
}
