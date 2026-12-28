import Image from "next/image";
import { homePath, type AppLocale } from "@/i18n/config";
import enErrors from "@/i18n/messages/en/errors.json";
import koErrors from "@/i18n/messages/ko/errors.json";

const TEXTS = { ko: koErrors.notFound, en: enErrors.notFound };

/**
 * 404 안내. 정적 HTML 하나로 두 언어를 처리하려고 문구를 모두 넣고,
 * head 스크립트가 첫 그리기 전에 정한 html lang에 맞는 쪽만 보인다.
 */
export function NotFoundView() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 px-6 text-center">
      <Image src="/relink_logo.png" alt="ReLink" width={48} height={48} className="object-contain" />
      <LocaleText locale="ko" className="[html[lang=en]_&]:hidden" />
      <LocaleText locale="en" className="hidden [html[lang=en]_&]:flex" />
    </main>
  );
}

function LocaleText({ locale, className }: { locale: AppLocale; className: string }) {
  const text = TEXTS[locale];
  // 다른 문서에서 시작해야 하므로(404 화면에는 앱 provider가 없음) next/link 대신 일반 링크를 쓴다
  return (
    <div lang={locale} className={`flex flex-col items-center gap-3 ${className}`}>
      <h1 className="text-2xl font-bold tracking-tight break-keep">{text.title}</h1>
      <p className="text-sm text-text-sub break-keep">{text.description}</p>
      <a
        href={homePath(locale)}
        className="mt-3 inline-flex h-11 items-center rounded-lg bg-primary px-6 text-sm font-bold text-white transition hover:brightness-110"
      >
        {text.home}
      </a>
    </div>
  );
}
