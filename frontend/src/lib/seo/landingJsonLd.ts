import { absoluteUrl } from "@/lib/config/site";
import type { AppLocale } from "@/i18n/config";
import { homePath } from "@/i18n/config";
import { SEO_COPY } from "@/i18n/seo";

const IN_LANGUAGE: Record<AppLocale, string> = { ko: "ko-KR", en: "en" };

/**
 * 공개 랜딩 JSON-LD (설계 3.10절)
 * - ko는 기준선 그대로(inLanguage ko-KR, 주소 /), en은 inLanguage en·영어 설명·주소 /en
 */
export function buildLandingJsonLd(locale: AppLocale): Record<string, unknown> {
  const url = absoluteUrl(homePath(locale));
  const copy = SEO_COPY[locale].landing;

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${url}#website`,
        name: "ReLink",
        url,
        inLanguage: IN_LANGUAGE[locale],
        description: copy.websiteDescription,
      },
      {
        "@type": "SoftwareApplication",
        "@id": `${url}#application`,
        name: "ReLink",
        url,
        applicationCategory: "ProductivityApplication",
        operatingSystem: "Web",
        inLanguage: IN_LANGUAGE[locale],
        description: copy.appDescription,
      },
    ],
  };
}
