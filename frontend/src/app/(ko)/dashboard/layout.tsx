import type { Metadata } from "next";
import { createPageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = createPageMetadata({
  title: "Dashboard",
  description: "저장한 링크를 날짜별 달력으로 확인하는 대시보드입니다.",
  path: "/dashboard",
  noIndex: true,
  follow: false,
});

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
