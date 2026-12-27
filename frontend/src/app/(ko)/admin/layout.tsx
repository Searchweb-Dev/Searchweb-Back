import type { Metadata } from "next";
import { createPageMetadata } from "@/lib/seo/metadata";
import { KoreanLocaleProvider } from "@/i18n/KoreanLocaleProvider";

export const metadata: Metadata = createPageMetadata({
  title: "Admin",
  description: "관리자 이용자 현황",
  path: "/admin",
  noIndex: true,
  follow: false,
});

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // 관리자 본문은 사용자 언어와 무관하게 한국어 고정 (사이드바·머리글은 바깥 사용자 언어)
  return <KoreanLocaleProvider>{children}</KoreanLocaleProvider>;
}
