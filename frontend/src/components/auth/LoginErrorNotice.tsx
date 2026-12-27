"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { parseLoginError } from "@/lib/auth/loginError";
import { useAuthStore } from "@/lib/store/authStore";

/**
 * 로그인 화면의 실패 안내.
 * 로그인 상태를 확인하지 못한 경우(authError)는 쿠키가 남아 있으므로, 다시 확인해 성공하면 이어서 쓸 수 있다.
 */
export function LoginErrorNotice() {
  const t = useTranslations("login.error");
  const tCommon = useTranslations("common");
  const searchParams = useSearchParams();
  const authError = useAuthStore((s) => s.authError);
  const initialize = useAuthStore((s) => s.initialize);
  const code = authError ?? parseLoginError(searchParams.get("error"));

  if (!code) return null;

  return (
    <div
      role="alert"
      className="relative z-10 mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[13px] font-medium leading-relaxed text-rose-700 break-keep dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200"
    >
      <p>{t(code)}</p>
      {authError && (
        <button type="button" onClick={() => void initialize()} className="mt-1 font-bold underline underline-offset-2">
          {tCommon("retry")}
        </button>
      )}
    </div>
  );
}
