import type { Metadata } from "next";
import { SITE_NAME, SITE_URL, absoluteUrl } from "@/lib/config/site";
import type { AppLocale } from "@/i18n/config";
import { SEO_COPY } from "@/i18n/seo";

const OG_LOCALE: Record<AppLocale, string> = { ko: "ko_KR", en: "en_US" };

interface SocialImage {
  alt: string;
  type: string;
  url: string;
  width: number;
  height: number;
}

interface PageMetadataOptions {
  title: string;
  description: string;
  path: string;
  keywords?: string[];
  noIndex?: boolean;
  follow?: boolean;
  absoluteTitle?: boolean | string;
  /** og:locale 언어(기본 ko) */
  locale?: AppLocale;
  /** og:locale:alternate 언어 */
  alternateLocales?: AppLocale[];
  /** hreflang 대체 주소(언어 코드 → 경로) */
  languages?: Record<string, string>;
  /** 파일 규칙으로 자동 연결되지 않는 OG·Twitter 이미지 명시 참조 */
  images?: { openGraph: SocialImage[]; twitter: SocialImage[] };
}

/**
 * 한국어 랜딩 OG·Twitter 이미지 (설계 Q-04)
 * - 루트 레이아웃이 (ko)·(en) 그룹으로 나뉘어 app/opengraph-image.tsx가 자동 연결되지 않으므로 명시 참조한다.
 * - 주소·해시 쿼리·키 순서는 기준선(b2d07fe) 정적 HTML 메타 그대로. 이미지 원본을 바꾸면 seo.test.ts가 실패한다.
 */
const KO_IMAGE_BASE = {
  alt: SEO_COPY.ko.ogImage.alt,
  type: "image/png",
};

export const KO_LANDING_IMAGES = {
  openGraph: [{ ...KO_IMAGE_BASE, url: "/opengraph-image?a3bad8847b792b37", width: 1200, height: 630 }],
  twitter: [{ ...KO_IMAGE_BASE, url: "/twitter-image?e4f3dcb5b573885a", width: 1200, height: 630 }],
};

/** 공개 랜딩 hreflang 짝 (/ ↔ /en, x-default는 /) */
export const LANDING_LANGUAGES = { ko: "/", en: "/en", "x-default": "/" };

export function createPageMetadata({
  title,
  description,
  path,
  keywords,
  noIndex = false,
  follow = true,
  absoluteTitle = false,
  locale = "ko",
  alternateLocales,
  languages,
  images,
}: PageMetadataOptions): Metadata {
  const brandedTitle =
    typeof absoluteTitle === "string"
      ? absoluteTitle
      : `${title} | ${SITE_NAME}`;

  return {
    metadataBase: new URL(SITE_URL),
    title: absoluteTitle ? { absolute: brandedTitle } : title,
    description,
    keywords,
    alternates: {
      canonical: absoluteUrl(path),
      ...(languages && {
        languages: Object.fromEntries(
          Object.entries(languages).map(([lang, href]) => [lang, absoluteUrl(href)]),
        ),
      }),
    },
    openGraph: {
      type: "website",
      locale: OG_LOCALE[locale],
      ...(alternateLocales && { alternateLocale: alternateLocales.map((l) => OG_LOCALE[l]) }),
      url: absoluteUrl(path),
      siteName: SITE_NAME,
      title: brandedTitle,
      description,
      ...(images && { images: images.openGraph }),
    },
    twitter: {
      card: "summary_large_image",
      title: brandedTitle,
      description,
      ...(images && { images: images.twitter }),
    },
    robots: noIndex
      ? {
          index: false,
          follow,
        }
      : {
          index: true,
          follow: true,
        },
  };
}
