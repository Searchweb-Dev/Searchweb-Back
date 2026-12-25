import type { Metadata } from "next";
import { createPageMetadata } from "@/lib/seo/metadata";
import { SEO_COPY } from "@/i18n/seo";

export const metadata: Metadata = createPageMetadata({
  title: SEO_COPY.ko.login.title,
  description: SEO_COPY.ko.login.description,
  path: "/login",
  noIndex: true,
  follow: true,
});

export default function LoginLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
