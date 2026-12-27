'use client';

/**
 * 화면 언어 provider (설계 3.3~3.5절)
 * - 목표 언어: 고정 언어((en) 루트) → 공개 주소 언어 → 이 탭에서 고른 값·저장값 → 브라우저 언어
 * - 목표 언어 메시지가 준비될 때까지 isLocaleReady=false (AuthProvider가 스피너 유지)
 * - 첫 진입 메시지 받기가 실패하면 번들된 한국어로 준비 완료 처리(화면을 막지 않음, 저장값 유지 — 다시 고르거나 다음 방문에 재시도)
 * - 전환은 provider를 다시 만들지 않고(key 없음) 새 메시지가 준비된 뒤 한 번에 교체, 마지막 선택만 적용
 */
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { usePathname } from 'next/navigation';
import { localeFromPublicPath, TIME_ZONE, type AppLocale } from './config';
import { koMessages, loadMessages as defaultLoadMessages, type Messages } from './messages';
import { getClientLocaleSnapshot, setActiveLocale, setStoredLocale, subscribeLocale } from './localeStore';
import { registerEnglishApiErrors } from './apiErrors';

type LocaleControl = {
  locale: AppLocale;
  isLocaleReady: boolean;
  switchLocale: (next: AppLocale) => Promise<void>;
  /** 받는 중인 전환이 있으면 취소(현재 언어 유지, 저장 안 함). 반환: 취소했으면 true */
  cancelPendingSwitch: () => boolean;
};

const LocaleControlContext = createContext<LocaleControl>({
  locale: 'ko',
  isLocaleReady: true,
  switchLocale: async () => {},
  cancelPendingSwitch: () => false,
});

export function useLocaleControl(): LocaleControl {
  return useContext(LocaleControlContext);
}

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

function serverSnapshot(): AppLocale {
  return 'ko';
}

/** 누락 키는 한국어 대신 키 경로를 보여 잔존 검사에서 드러나게 한다 */
function getMessageFallback({ namespace, key }: { namespace?: string; key: string }) {
  return namespace ? `${namespace}.${key}` : key;
}

function onError(error: Error) {
  if (process.env.NODE_ENV !== 'production') {
    console.error(error);
  } else {
    console.warn(error.message);
  }
}

interface I18nProviderProps {
  children: React.ReactNode;
  /** (en) 루트처럼 주소로 언어가 고정된 경우 */
  fixedLocale?: AppLocale;
  fixedMessages?: Messages;
  /** 고정 영어 루트의 서버 오류 영어 문구 표(서버 레이아웃이 넘김 — 브라우저는 영어 조각을 받지 않으므로) */
  fixedApiErrors?: Readonly<Record<string, string>>;
  /** 시험용 메시지 받기 함수 주입 */
  loadMessages?: (locale: AppLocale) => Promise<Messages>;
}

export function I18nProvider({ children, fixedLocale, fixedMessages, fixedApiErrors, loadMessages = defaultLoadMessages }: I18nProviderProps) {
  const pathname = usePathname();
  const clientLocale = useSyncExternalStore(subscribeLocale, getClientLocaleSnapshot, serverSnapshot);
  const target: AppLocale = fixedLocale ?? localeFromPublicPath(pathname ?? '/') ?? clientLocale;

  // fallbackFor: 메시지 받기에 실패해 이 언어(locale)로 대신 보여 주는 목표 언어 — 다음 적용 때 함께 지워진다
  const [applied, setApplied] = useState<{ locale: AppLocale; messages: Messages; fallbackFor?: AppLocale }>(() =>
    fixedLocale && fixedMessages ? { locale: fixedLocale, messages: fixedMessages } : { locale: 'ko', messages: koMessages },
  );
  const appliedRef = useRef(applied.locale);
  const latestRef = useRef(0);
  // 마지막 요청이 메시지를 받는 중인지(현재 언어 재선택을 취소로 처리할지 판단)
  const pendingRef = useRef(false);
  const loaderRef = useRef(loadMessages);

  /** 반환: 이 요청이 마지막 요청인데 메시지 조각을 받지 못했으면 true */
  const applyLocale = useCallback(async (next: AppLocale, persist: boolean): Promise<boolean> => {
    const seq = ++latestRef.current;
    // [핵심] 이미 적용된 언어면 받지 않고 끝 — 앞서 걸린 다른 언어 요청은 순번이 낡아 버려진다
    if (next === appliedRef.current) {
      pendingRef.current = false;
      return false;
    }
    pendingRef.current = true;
    let messages: Messages;
    try {
      messages = await loaderRef.current(next);
    } catch (error) {
      console.warn('[i18n] 메시지 조각을 받지 못해 이전 언어를 유지합니다.', error);
      if (seq !== latestRef.current) return false;
      pendingRef.current = false;
      return true;
    }
    if (seq !== latestRef.current) return false;
    pendingRef.current = false;
    appliedRef.current = next;
    setActiveLocale(next);
    if (persist) setStoredLocale(next);
    setApplied({ locale: next, messages });
    return false;
  }, []);

  // 목표 언어가 바뀌면(첫 진입·공개↔앱 이동) 그 언어 메시지를 준비한다
  useEffect(() => {
    if (fixedLocale) return;
    if (target !== appliedRef.current) {
      // 받기 실패: 스피너에 막히지 않게 지금 언어(번들된 한국어)로 준비 완료 처리, 저장값은 그대로(다시 고르거나 다음 방문에 재시도)
      void applyLocale(target, false).then((failed) => {
        if (failed) setApplied((prev) => ({ ...prev, fallbackFor: target }));
      });
    } else {
      // 목표가 적용 언어로 돌아오면 걸려 있던 요청을 무효화
      latestRef.current += 1;
      pendingRef.current = false;
    }
  }, [target, fixedLocale, applyLocale]);

  // 고정 영어 루트: 서버 오류 영어 문구 표를 영어 적용 전에 등록(조각을 받지 않아 loadMessages 등록을 거치지 않는다)
  useIsomorphicLayoutEffect(() => {
    if (fixedLocale === 'en' && fixedApiErrors && fixedMessages) {
      registerEnglishApiErrors(fixedApiErrors, fixedMessages.errors.default);
    }
  }, [fixedLocale, fixedApiErrors, fixedMessages]);

  // 적용 언어를 html lang·React 밖 상태에 반영
  useIsomorphicLayoutEffect(() => {
    setActiveLocale(applied.locale);
    document.documentElement.lang = applied.locale;
  }, [applied.locale]);

  const switchLocale = useCallback(async (next: AppLocale) => {
    await applyLocale(next, true);
  }, [applyLocale]);

  // 받는 중인 전환이 있을 때 현재 언어를 다시 고르면: 순번을 올려 그 요청을 버린다(마지막 선택 = 현재 언어)
  const cancelPendingSwitch = useCallback(() => {
    if (!pendingRef.current) return false;
    latestRef.current += 1;
    pendingRef.current = false;
    return true;
  }, []);

  const control = useMemo<LocaleControl>(
    () => ({
      locale: applied.locale,
      isLocaleReady: applied.locale === target || applied.fallbackFor === target,
      switchLocale,
      cancelPendingSwitch,
    }),
    [applied.locale, applied.fallbackFor, target, switchLocale, cancelPendingSwitch],
  );

  return (
    <LocaleControlContext.Provider value={control}>
      <NextIntlClientProvider
        locale={applied.locale}
        messages={applied.messages}
        timeZone={TIME_ZONE}
        onError={onError}
        getMessageFallback={getMessageFallback}
      >
        {children}
      </NextIntlClientProvider>
    </LocaleControlContext.Provider>
  );
}
