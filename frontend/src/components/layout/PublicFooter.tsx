"use client";

import Image from "next/image";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { homePath } from "@/i18n/config";

// TODO: 향후 서비스 약관, 개인정보처리방침 등 추가 예정인 링크들을 이곳에 등록합니다.
const footerLinks: { label: string; href: string }[] = [
  // { label: "이용약관", href: "/terms" },
  // { label: "개인정보처리방침", href: "/privacy" },
];

export function PublicFooter({ className }: { className?: string }) {
  const t = useTranslations("footer");
  const locale = useLocale();

  return (
    <footer className={cn("border-t border-slate-200 bg-white px-6 py-10 dark:border-white/10 dark:bg-[#030712]", className)}>
      <div className="mx-auto flex max-w-6xl flex-col gap-8">
        <div className="flex flex-col justify-between gap-8 md:flex-row">
          <div className="max-w-sm">
            <Link href={homePath(locale)} className="inline-flex items-center gap-2">
              <Image
                src="/relink_logo.png"
                alt=""
                width={28}
                height={28}
                className="object-contain"
              />
              <span className="text-lg font-bold text-slate-950 dark:text-white">
                ReLink
              </span>
            </Link>
            <p className="mt-3 text-sm leading-6 text-slate-600 dark:text-slate-400">
              {t("description")}
            </p>
          </div>
          {footerLinks.length > 0 && (
            <nav
              aria-label={t("navLabel")}
              className="grid grid-cols-2 gap-x-8 gap-y-3 text-sm sm:grid-cols-3"
            >
              {footerLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="text-slate-600 transition-colors hover:text-violet-700 dark:text-slate-400 dark:hover:text-violet-300"
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          )}
        </div>
        <div className="flex flex-col justify-between gap-3 border-t border-slate-200 pt-6 text-xs text-slate-500 dark:border-white/10 dark:text-slate-500 sm:flex-row">
          <span>© 2026 ReLink. All rights reserved.</span>
          <a
            href="https://relink.featurebase.app/en"
            target="_blank"
            rel="noopener noreferrer"
            className="self-start transition-colors hover:text-violet-700 dark:hover:text-violet-300"
          >
            {t("feedback")}
          </a>
        </div>
      </div>
    </footer>
  );
}
