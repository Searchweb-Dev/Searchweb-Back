import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  // 관리자 화면: 분석 전송(trackEvent) 금지 — 검색값이 분석 도구로 나가지 않게 (기술 설계 8.6절)
  {
    files: ["src/components/admin/**", "src/app/admin/**", "src/lib/api/adminApi.ts"],
    // 시험 파일은 "분석 전송이 없음"을 확인하려고 analytics 를 감시(spy)해야 하므로 제외
    ignores: ["**/*.test.ts", "**/*.test.tsx"],
    rules: {
      "no-restricted-imports": ["error", {
        paths: [{ name: "@/lib/analytics", message: "관리자 화면에서는 분석 이벤트를 보내지 않습니다." }],
        patterns: [{ group: ["**/analytics", "**/analytics/**"], message: "관리자 화면에서는 분석 이벤트를 보내지 않습니다." }],
      }],
      "no-restricted-syntax": ["error", {
        selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
        message: "관리자 화면은 React 텍스트로만 표시합니다.",
      }],
    },
  },
]);

export default eslintConfig;
