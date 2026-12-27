'use client';

/**
 * 달력 문구 묶음 (설계 3.8·3.9절, 단위 ④)
 * - 화면 부품은 useCalendarI18n()으로 현재 언어 번역 함수·언어를 받는다.
 * - 낭독 이름 등 순수 함수는 인자로 받고, 없으면 한국어(기존 출력 그대로)를 쓴다.
 */
import { useMemo } from 'react';
import { createTranslator, useLocale, useTranslations } from 'next-intl';
import type { AppLocale } from '@/i18n/config';
import { koMessages } from '@/i18n/messages';

export type CalendarT = ReturnType<typeof useTranslations<'calendar'>>;

export interface CalendarI18n {
  t: CalendarT;
  locale: AppLocale;
}

let koDefault: CalendarI18n | null = null;

/** 한국어 기본 묶음(기존 호출부·시험용) */
export function koCalendarI18n(): CalendarI18n {
  koDefault ??= {
    t: createTranslator({ locale: 'ko', messages: koMessages, namespace: 'calendar' }) as unknown as CalendarT,
    locale: 'ko',
  };
  return koDefault;
}

export function useCalendarI18n(): CalendarI18n {
  const t = useTranslations('calendar');
  const locale = useLocale();
  return useMemo(() => ({ t, locale }), [t, locale]);
}
