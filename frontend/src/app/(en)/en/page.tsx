import type { Metadata } from "next";
import { LandingPageClient } from "@/components/landing/LandingPageClient";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildLandingJsonLd } from "@/lib/seo/landingJsonLd";
import { createPageMetadata, LANDING_LANGUAGES } from "@/lib/seo/metadata";
import { SEO_COPY } from "@/i18n/seo";

const copy = SEO_COPY.en.landing;

// 영어 OG·Twitter 이미지는 같은 폴더의 opengraph-image.tsx·twitter-image.tsx가 자동 연결된다.
export const metadata: Metadata = createPageMetadata({
  title: copy.title,
  description: copy.description,
  path: "/en",
  keywords: copy.keywords,
  absoluteTitle: copy.absoluteTitle,
  locale: "en",
  alternateLocales: ["ko"],
  languages: LANDING_LANGUAGES,
});

/**
 * 영어 랜딩 (/en)
 * - 한국어 랜딩과 같은 화면 부품을 쓰고 문구·메타만 영어
 */
export default function EnHome() {
  return (
    <>
      <JsonLd data={buildLandingJsonLd("en")} />
      <LandingPageClient />
    </>
  );
}
