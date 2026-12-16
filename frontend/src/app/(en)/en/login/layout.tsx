import type { Metadata } from "next";
import { createPageMetadata } from "@/lib/seo/metadata";
import { SEO_COPY } from "@/i18n/seo";

// hreflang은 두지 않는다(/login은 무변경이라 짝이 없고 둘 다 noindex — 설계 3.10절, 기획 R-03)
export const metadata: Metadata = createPageMetadata({
  title: SEO_COPY.en.login.title,
  description: SEO_COPY.en.login.description,
  path: "/en/login",
  noIndex: true,
  follow: true,
  locale: "en",
});

export default function EnLoginLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
