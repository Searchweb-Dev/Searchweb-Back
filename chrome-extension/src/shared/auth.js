import { apiRequest } from "./api.js";
import { browserApi, getRedirectURL, launchWebAuthFlow } from "./browserApi.js";
import { clearTokens, getSettings, getTokens, setTokens } from "./storage.js";
import { localizedError } from "./i18n.js";

function buildOAuthUrl(apiBaseUrl, provider, redirectUri) {
  const base = apiBaseUrl.replace(/\/+$/, "");
  const url = new URL(`${base}/oauth2/authorization/${provider}`);
  url.searchParams.set("redirect_uri", redirectUri);
  return url.toString();
}

// 서버(LoginFailureReason.java)가 확장 주소로 보내는 실패 이유 → 문구 키
const LOGIN_ERROR_KEYS = Object.freeze({
  cancelled: "error_login_denied",
  email_in_use: "error_login_email_in_use",
  server_error: "error_login_server"
});

async function openLoginWindow(loginUrl) {
  try {
    return await launchWebAuthFlow(loginUrl, true);
  } catch (error) {
    // 크롬이 주는 영어 문구 대신 안내 문구를 쓴다
    throw localizedError(/could not be loaded/i.test(error.message) ? "error_server_unavailable" : "error_login_cancelled");
  }
}

// 로그인 창이 닫힐 때 팝업도 함께 닫힐 수 있으므로 토큰 저장까지 백그라운드에서 끝낸다(service-worker.js)
export async function loginWithProvider(provider) {
  const settings = await getSettings();
  const redirectUri = getRedirectURL("callback");
  const loginUrl = buildOAuthUrl(settings.apiBaseUrl, provider, redirectUri);
  const responseUrl = await openLoginWindow(loginUrl);
  const callbackUrl = new URL(responseUrl);
  const error = callbackUrl.searchParams.get("error");

  if (error) {
    throw localizedError(LOGIN_ERROR_KEYS[error] ?? "error_login_failed");
  }

  const code = callbackUrl.searchParams.get("code");
  if (!code) {
    throw localizedError("error_auth_code_missing");
  }

  const tokenPair = await apiRequest("/api/auth/extension/exchange", {
    method: "POST",
    body: { code },
    auth: false
  });
  await setTokens(tokenPair);
}

export const LOGIN_PORT = "login";

// 팝업에서 백그라운드에 로그인을 맡기고 결과를 기다린다
export function requestLogin(provider) {
  return new Promise((resolve, reject) => {
    const port = browserApi.runtime.connect({ name: LOGIN_PORT });
    port.onMessage.addListener(({ error }) => {
      port.disconnect();
      if (error) reject(Object.assign(new Error(error.message), error));
      else resolve();
    });
    port.onDisconnect.addListener(() => reject(localizedError("error_login_failed")));
    port.postMessage({ provider });
  });
}

export async function logout() {
  const tokens = await getTokens();
  try {
    if (tokens?.refreshToken) {
      await apiRequest("/api/auth/extension/logout", {
        method: "POST",
        body: { refreshToken: tokens.refreshToken },
        auth: false
      });
    }
  } catch {
    // Local token cleanup should still succeed when the server is unreachable.
  } finally {
    await clearTokens();
  }
}