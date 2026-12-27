import type { Metadata } from "next";
import { RootDocument } from "@/components/layout/RootDocument";
import { SITE_URL } from "@/lib/config/site";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "ReLink - 북마크의 진화, AI 지능형 관리",
  description: "AI를 통해 북마크를 지능적으로 관리하세요. ReLink.",
};

/**
 * 한국어 루트 레이아웃 (기존 모든 화면)
 * - 로그인 후 화면은 브라우저 저장값·언어로 화면 언어를 정한다.
 */
export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return <RootDocument lang="ko">{children}</RootDocument>;
}
