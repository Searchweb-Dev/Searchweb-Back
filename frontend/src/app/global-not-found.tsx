import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "@/app/globals.css";
import { ThemeProvider } from "@/components/providers/ThemeProvider";
import { NotFoundView } from "@/components/layout/NotFoundView";
import { SITE_URL } from "@/lib/config/site";
import { buildBootScript } from "@/i18n/bootScript";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "404 | ReLink",
  robots: { index: false, follow: false },
};

/**
 * 없는 주소의 화면. 정적 빌드에서는 404.html이 되고 nginx가 HTTP 404와 함께 보낸다.
 * - 루트 레이아웃이 (ko)·(en) 둘이라 not-found.tsx 대신 html 전체를 직접 그리는 파일을 쓴다.
 * - 로그인 여부와 상관없이 보여야 하므로 AuthProvider를 거치지 않는다.
 */
export default function GlobalNotFound() {
  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: buildBootScript() }} />
      </head>
      <body className={`${inter.variable} font-sans antialiased bg-background-light dark:bg-background-dark text-text-main`}>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <NotFoundView />
        </ThemeProvider>
      </body>
    </html>
  );
}
