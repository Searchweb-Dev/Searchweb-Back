import { Inter } from "next/font/google";
import { GoogleTagManager } from "@next/third-parties/google";
import "@/app/globals.css";
import { AppLayout } from "@/components/layout/AppLayout";
import { SaveLinkDialog } from "@/components/dialogs/SaveLinkDialog";
import { CreateFolderDialog } from "@/components/dialogs/CreateFolderDialog";
import { AuthProvider } from "@/components/providers/AuthProvider";
import { QueryProvider } from "@/components/providers/QueryProvider";
import { ThemeProvider } from "@/components/providers/ThemeProvider";

import { AgentationProvider } from "@/components/providers/AgentationProvider";
import { Toaster } from "@/components/ui/Toaster";
import { I18nProvider } from "@/i18n/I18nProvider";
import { buildBootScript } from "@/i18n/bootScript";
import type { AppLocale } from "@/i18n/config";
import type { Messages } from "@/i18n/messages";

const gtmId = process.env.NEXT_PUBLIC_GTM_ID?.trim();

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const bootScript = buildBootScript();

interface RootDocumentProps {
  lang: AppLocale;
  /** (en) 루트처럼 주소로 언어가 고정된 경우 */
  fixedLocale?: AppLocale;
  fixedMessages?: Messages;
  /** 고정 영어 루트의 서버 오류 영어 문구 표 */
  fixedApiErrors?: Readonly<Record<string, string>>;
  children: React.ReactNode;
}

/**
 * 두 루트 레이아웃((ko)·(en))이 함께 쓰는 html 문서 골격
 * - 기존 루트 레이아웃의 html·글꼴·GTM·provider 묶음을 그대로 옮기고 lang과 언어 모드만 받는다.
 * - head 인라인 스크립트가 첫 그리기 전에 언어 주소 이동·html lang을 처리한다.
 */
export function RootDocument({ lang, fixedLocale, fixedMessages, fixedApiErrors, children }: RootDocumentProps) {
  return (
    <html lang={lang} suppressHydrationWarning>
      {/* 루트 레이아웃 전용 문서 골격(app 루트 레이아웃 두 곳에서만 사용) */}
      {/* eslint-disable-next-line @next/next/no-head-element */}
      <head>
        <script dangerouslySetInnerHTML={{ __html: bootScript }} />
        {/* Material Symbols 아이콘 글꼴은 globals.css 의 자체 호스팅 @font-face 로 제공 (외부 CDN 런타임 의존 제거) */}
        <link rel="preload" as="font" type="font/woff2" href="/fonts/MaterialSymbolsOutlined.woff2" crossOrigin="anonymous" />
      </head>
      {gtmId ? <GoogleTagManager gtmId={gtmId} /> : null}
      <body className={`${inter.variable} font-sans antialiased bg-background-light dark:bg-background-dark text-text-main h-screen overflow-hidden flex transition-colors duration-200`}>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <I18nProvider fixedLocale={fixedLocale} fixedMessages={fixedMessages} fixedApiErrors={fixedApiErrors}>
            <QueryProvider>
              <AuthProvider>
                <AppLayout>
                  {children}
                </AppLayout>
              </AuthProvider>
              <SaveLinkDialog />
              <CreateFolderDialog />
              <Toaster />
              <AgentationProvider />
            </QueryProvider>
          </I18nProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
