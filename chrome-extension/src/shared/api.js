import { DEFAULT_API_BASE_URL } from "./config.js";
import { clearTokens, getSettings, getTokens, setTokens } from "./storage.js";
import { t, uiLocale } from "./i18n.js";

export class ApiError extends Error {
  // messageKey: 서버 문구가 없어 코드가 만든 문구의 키(영어 화면 표시용)
  constructor(status, message, code, payload, messageKey) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.payload = payload;
    this.messageKey = messageKey;
  }
}

// 서버 문구가 있으면 그대로, 없으면 키 문구(+키 기억)
function errorFromPayload(status, payload, fallbackKey) {
  const serverMessage = payload?.error?.message;
  return new ApiError(status, serverMessage || t(fallbackKey), payload?.error?.code, payload, serverMessage ? undefined : fallbackKey);
}

function normalizeBaseUrl(apiBaseUrl) {
  return (apiBaseUrl || DEFAULT_API_BASE_URL).replace(/\/+$/, "");
}

async function parseResponse(response) {
  const text = await response.text();
  if (!text) {
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function unwrap(payload) {
  if (payload && typeof payload === "object" && "success" in payload) {
    if (payload.success) {
      return payload.data;
    }
    throw errorFromPayload(400, payload, "error_request_failed");
  }
  return payload;
}

async function refreshTokens(settings, tokens) {
  if (!tokens?.refreshToken) {
    throw new ApiError(401, t("error_login_required"), undefined, undefined, "error_login_required");
  }

  const response = await fetch(`${normalizeBaseUrl(settings.apiBaseUrl)}/api/auth/extension/refresh`, {
    method: "POST",
    headers: {
      "Accept": "application/json",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ refreshToken: tokens.refreshToken })
  });
  const payload = await parseResponse(response);

  if (!response.ok) {
    await clearTokens();
    throw errorFromPayload(response.status, payload, "error_token_refresh_failed");
  }

  const tokenPair = unwrap(payload);
  await setTokens(tokenPair);
  return tokenPair;
}

export async function apiRequest(path, options = {}) {
  const settings = await getSettings();
  const tokens = await getTokens();
  const method = options.method ?? "GET";
  const hasBody = options.body !== undefined;
  const auth = options.auth !== false;
  const headers = {
    "Accept": "application/json",
    ...(hasBody ? { "Content-Type": "application/json" } : {}),
    ...(options.headers ?? {})
  };

  if (auth && tokens?.accessToken) {
    headers.Authorization = `Bearer ${tokens.accessToken}`;
  }

  const response = await fetch(`${normalizeBaseUrl(settings.apiBaseUrl)}${path}`, {
    method,
    headers,
    body: hasBody ? JSON.stringify(options.body) : undefined
  });

  if (response.status === 401 && auth && options.retry !== false && tokens?.refreshToken) {
    await refreshTokens(settings, tokens);
    return apiRequest(path, { ...options, retry: false });
  }

  const payload = await parseResponse(response);
  if (!response.ok) {
    throw errorFromPayload(response.status, payload, "error_request_failed");
  }

  return unwrap(payload);
}

export const getMember = () => apiRequest("/api/auth/extension/member");
export const getFolders = () => apiRequest("/api/folders/me/root");
export const checkBookmark = (url) => apiRequest(`/api/bookmarks/check?url=${encodeURIComponent(url)}`);
export const createBookmark = (payload) => apiRequest("/api/bookmarks", { method: "POST", body: payload });
export const deleteBookmark = (bookmarkId) => apiRequest(`/api/bookmarks/${bookmarkId}`, { method: "DELETE" });
export const analyzeLink = (url) => apiRequest("/api/link-analysis/analyze", { method: "POST", body: { url, language: uiLocale() } });