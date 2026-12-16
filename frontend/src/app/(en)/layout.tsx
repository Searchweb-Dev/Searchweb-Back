import type { Metadata } from "next";
import { RootDocument } from "@/components/layout/RootDocument";
import { SITE_URL } from "@/lib/config/site";
import { enMessages } from "@/i18n/messages/en";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
};

/**
 * 영어 루트 레이아웃 (/en, /en/login 공개 영어 주소 전용)
 * - html lang=en이 정적 HTML에 들어가고 화면 언어는 영어로 고정한다.
 */
export default function EnRootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <RootDocument lang="en" fixedLocale="en" fixedMessages={enMessages}>
      {children}
    </RootDocument>
  );
}
