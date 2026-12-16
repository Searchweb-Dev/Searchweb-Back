import { renderSocialImage, SOCIAL_IMAGE_SIZE } from "@/lib/seo/socialImage";
import { SEO_COPY } from "@/i18n/seo";

export const alt = SEO_COPY.en.ogImage.alt;
export const dynamic = "force-static";
export const size = SOCIAL_IMAGE_SIZE;
export const contentType = "image/png";

/** 영어 랜딩 OG 이미지 (/en/opengraph-image-<해시>) */
export default async function EnOpenGraphImage() {
  return renderSocialImage([SEO_COPY.en.ogImage.line1, SEO_COPY.en.ogImage.line2]);
}
