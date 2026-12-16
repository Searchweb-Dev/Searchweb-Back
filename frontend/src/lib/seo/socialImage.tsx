import { ImageResponse } from "next/og";
import fs from "fs";
import path from "path";

/**
 * 공개 랜딩 소셜 이미지(OG·Twitter) 그리기
 * - 영어 이미지(app/(en)/en/opengraph-image.tsx)가 쓴다. 한국어 이미지(app/opengraph-image.tsx)는
 *   기존 주소·해시 유지를 위해 원본을 바꾸지 않는다(설계 Q-04).
 * - 배치·색·글꼴은 한국어 이미지와 같다.
 */
export const SOCIAL_IMAGE_SIZE = {
  width: 1200,
  height: 630,
};

function readPublicFile(...segments: string[]): Buffer | null {
  try {
    const filePath = path.join(process.cwd(), "public", ...segments);
    return fs.existsSync(filePath) ? fs.readFileSync(filePath) : null;
  } catch (e) {
    console.warn("Failed to read public file:", segments.join("/"), e);
    return null;
  }
}

export async function renderSocialImage(lines: [string, string]) {
  const font = readPublicFile("fonts", "NotoSansKR-Bold.ttf");
  const logo = readPublicFile("relink_logo.png");
  const logoBase64 = logo ? `data:image/png;base64,${logo.toString("base64")}` : "";
  const fontData = font ? font.buffer.slice(font.byteOffset, font.byteOffset + font.byteLength) : null;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          background: "#09090b",
          color: "#ffffff",
          padding: "72px 84px",
          fontFamily: fontData ? "LocalFont, Arial, sans-serif" : "Arial, sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            maxWidth: logoBase64 ? "720px" : "100%",
            gap: "24px",
          }}
        >
          <div style={{ display: "flex", fontSize: "32px", fontWeight: 700, color: "#a78bfa" }}>ReLink</div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              fontSize: "58px",
              lineHeight: 1.25,
              fontWeight: 800,
              letterSpacing: "-1.5px",
            }}
          >
            <span>{lines[0]}</span>
            <span>{lines[1]}</span>
          </div>
        </div>
        {logoBase64 && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={logoBase64}
            alt="ReLink Logo"
            style={{
              width: "260px",
              height: "260px",
              objectFit: "cover",
              borderRadius: "56px",
              boxShadow: "0 30px 80px rgba(124, 58, 237, 0.45)",
            }}
          />
        )}
      </div>
    ),
    {
      ...SOCIAL_IMAGE_SIZE,
      fonts: fontData
        ? [{ name: "LocalFont", data: fontData as ArrayBuffer, style: "normal" as const, weight: 700 as const }]
        : [],
    },
  );
}
