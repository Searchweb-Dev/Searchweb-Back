import type { Metadata } from "next";
import { LandingPageClient } from "@/components/landing/LandingPageClient";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildLandingJsonLd } from "@/lib/seo/landingJsonLd";
import { createPageMetadata, KO_LANDING_IMAGES, LANDING_LANGUAGES } from "@/lib/seo/metadata";
import { SEO_COPY } from "@/i18n/seo";

const copy = SEO_COPY.ko.landing;

export const metadata: Metadata = createPageMetadata({
  title: copy.title,
  description: copy.description,
  path: "/",
  keywords: copy.keywords,
  absoluteTitle: copy.absoluteTitle,
  languages: LANDING_LANGUAGES,
  images: KO_LANDING_IMAGES,
});

export default function Home() {
  return (
    <>
      <JsonLd data={buildLandingJsonLd("ko")} />
      <LandingPageClient />
    </>
  );
}
