import { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/config/site";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  // 공개 랜딩 두 언어: 각 항목에 언어 대체 주소(hreflang)
  const languages = { ko: absoluteUrl("/"), en: absoluteUrl("/en") };

  return [
    {
      url: absoluteUrl("/"),
      lastModified,
      changeFrequency: "weekly",
      priority: 1,
      alternates: { languages },
    },
    {
      url: absoluteUrl("/en"),
      lastModified,
      changeFrequency: "weekly",
      priority: 1,
      alternates: { languages },
    },
  ];
}
