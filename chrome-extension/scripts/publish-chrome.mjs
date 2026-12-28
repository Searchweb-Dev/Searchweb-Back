// 빌드한 크롬 확장을 크롬 웹 스토어에 올리고 심사에 제출한다. (docs/specs/extension-auto-release.md)
// 사용: node scripts/publish-chrome.mjs <zip 경로> <빌드된 manifest.json 경로>
// 키, 토큰, 인증 응답 원문은 어떤 경우에도 출력하지 않는다.
import { createSign } from "node:crypto";
import { appendFileSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCOPE = "https://www.googleapis.com/auth/chromewebstore";
const DASHBOARD = "https://chrome.google.com/webstore/devconsole";
const DEFAULTS = {
  apiBase: "https://chromewebstore.googleapis.com",
  tokenUrl: "https://oauth2.googleapis.com/token",
  pollIntervalMs: 10_000,
  pollTimeoutMs: 5 * 60_000,
  retryDelayMs: 3_000,
  requestTimeoutMs: 60_000
};

/** 사람이 확인해야 해서 멈추는 경우. message는 그대로 실행 화면에 보인다. */
export class ReleaseError extends Error {}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function parseVersion(version) {
  if (typeof version !== "string" || !/^\d+(\.\d+){0,3}$/.test(version)) {
    throw new ReleaseError(`버전 번호를 읽지 못했습니다: ${version}`);
  }
  return version.split(".").map(Number);
}

/** 크롬 확장 버전 비교. 1.1과 1.1.0은 같다. */
export function compareVersions(a, b) {
  const left = parseVersion(a);
  const right = parseVersion(b);
  for (let i = 0; i < 4; i += 1) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return Math.sign(diff);
  }
  return 0;
}

function revisionVersion(revision) {
  const versions = (revision?.distributionChannels ?? []).map((channel) => channel.crxVersion).filter(Boolean);
  return versions.sort(compareVersions).at(-1) ?? null;
}

/** 스토어 상태를 보고 올릴지 정한다. upload: 올림, skip: 올릴 필요 없음(성공), stop: 사람이 확인해야 함(실패) */
export function decide(version, status) {
  if (status.takenDown || status.warned) {
    return {
      action: "stop",
      message: `스토어에서 정책 위반 경고를 받았거나 확장이 내려간 상태라 올리지 않았습니다. 대시보드에서 사유를 확인해 주세요: ${DASHBOARD}`
    };
  }

  const published = revisionVersion(status.publishedItemRevisionStatus);
  if (!published) {
    return {
      action: "stop",
      message: `스토어에서 공개된 버전을 찾지 못해 올리지 않았습니다. 항목 ID(CWS_EXTENSION_ID)와 공개 상태를 대시보드에서 확인해 주세요: ${DASHBOARD}`
    };
  }

  const order = compareVersions(version, published);
  if (order === 0) {
    return { action: "skip", message: `버전이 그대로(${version})라 올리지 않았습니다. 새로 내려면 manifests/manifest.base.json의 version을 올려 주세요.` };
  }
  if (order < 0) {
    return { action: "stop", message: `이 코드의 버전(${version})이 스토어에 공개된 버전(${published})보다 낮아 올리지 않았습니다. ${published}보다 높은 번호로 바꿔 주세요.` };
  }

  const submitted = status.submittedItemRevisionStatus;
  if (!submitted) return { action: "upload" };

  const submittedVersion = revisionVersion(submitted);
  const same = submittedVersion !== null && compareVersions(version, submittedVersion) === 0;
  const label = submittedVersion ?? "번호를 알 수 없는 버전";
  switch (submitted.state) {
    case "PENDING_REVIEW":
      return same
        ? { action: "skip", message: `${version}은 이미 심사 중이라 다시 올리지 않았습니다.` }
        : { action: "stop", message: `다른 버전(${label})이 심사 중이라 ${version}을 올리지 않았습니다. 기존 심사는 그대로 두었습니다. 심사가 끝난 뒤 이 workflow를 "Run workflow"로 다시 실행해 주세요.` };
    case "STAGED":
      return { action: "stop", message: `승인됐지만 아직 게시하지 않은 버전(${label})이 있어 올리지 않았습니다. 대시보드에서 게시하거나 취소해 주세요: ${DASHBOARD}` };
    case "REJECTED":
    case "CANCELLED":
      if (submittedVersion === null) {
        return { action: "stop", message: `심사에서 거절됐거나 취소된 제출이 있지만 그 버전 번호를 알 수 없어 올리지 않았습니다. 대시보드에서 확인해 주세요: ${DASHBOARD}` };
      }
      return same
        ? { action: "stop", message: `${version}은 심사에서 거절됐거나 제출이 취소된 버전이라 다시 올리지 않았습니다. 대시보드에서 사유를 확인하고, 고친 뒤 버전을 올려 다시 머지해 주세요: ${DASHBOARD}` }
        : { action: "upload" };
    default:
      return { action: "stop", message: `스토어의 제출 상태(${submitted.state ?? "없음"})를 알 수 없어 올리지 않았습니다. 대시보드에서 확인해 주세요: ${DASHBOARD}` };
  }
}

function readSettings(env) {
  const missing = ["CWS_SERVICE_ACCOUNT_JSON", "CWS_PUBLISHER_ID", "CWS_EXTENSION_ID"].filter((name) => !env[name]?.trim());
  if (missing.length > 0) {
    throw new ReleaseError(`GitHub의 chrome-web-store Environment에 다음 값이 없어 아무것도 올리지 않았습니다: ${missing.join(", ")}`);
  }
  const publisherId = env.CWS_PUBLISHER_ID.trim();
  const extensionId = env.CWS_EXTENSION_ID.trim();
  if (!/^[\w-]+$/.test(publisherId)) throw new ReleaseError("CWS_PUBLISHER_ID 형식이 올바르지 않습니다. 대시보드의 게시자 ID만 넣어 주세요.");
  if (!/^[a-p]{32}$/.test(extensionId)) throw new ReleaseError("CWS_EXTENSION_ID 형식이 올바르지 않습니다. 영문 소문자 32자인 항목 ID만 넣어 주세요.");

  let account;
  try {
    account = JSON.parse(env.CWS_SERVICE_ACCOUNT_JSON);
  } catch {
    account = null; // 파싱 오류 문구에는 키 일부가 들어갈 수 있어 버린다.
  }
  if (!account?.client_email || !account?.private_key) {
    throw new ReleaseError("CWS_SERVICE_ACCOUNT_JSON이 서비스 계정 키 파일의 내용이 아닙니다. 내려받은 JSON 파일 내용 전체를 다시 저장해 주세요.");
  }
  return { publisherId, extensionId, account };
}

const base64url = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

async function getAccessToken(account, options) {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "RS256", typ: "JWT", ...(account.private_key_id ? { kid: account.private_key_id } : {}) };
  const claims = { iss: account.client_email, scope: SCOPE, aud: DEFAULTS.tokenUrl, iat: now, exp: now + 3600 };
  const unsigned = `${base64url(header)}.${base64url(claims)}`;
  let signature;
  try {
    signature = createSign("RSA-SHA256").update(unsigned).sign(account.private_key, "base64url");
  } catch {
    throw new ReleaseError("CWS_SERVICE_ACCOUNT_JSON의 private_key를 읽지 못했습니다. 키 파일 내용 전체를 다시 저장해 주세요.");
  }

  const response = await requestWithRetry(options.tokenUrl, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${signature}` })
  }, options, "구글 인증");
  if (response.status >= 500 || response.status === 429) {
    throw new ReleaseError(`구글 인증 서버가 일시적으로 응답하지 않아(HTTP ${response.status}) 아무것도 올리지 않았습니다. 키 문제가 아니니 잠시 뒤 다시 실행해 주세요.`);
  }
  const token = response.ok ? (await readJson(response)).access_token : null;
  if (!token) {
    throw new ReleaseError(`구글 인증에 실패해(HTTP ${response.status}) 아무것도 올리지 않았습니다. 키가 만료됐거나 삭제됐을 수 있습니다. 새 키를 만들어 CWS_SERVICE_ACCOUNT_JSON에 다시 저장해 주세요.`);
  }
  return token;
}

const request = (url, init, options) => fetch(url, { ...init, signal: AbortSignal.timeout(options.requestTimeoutMs) });

/** 여러 번 보내도 결과가 같은 요청(인증, 상태 조회)에만 쓴다. 업로드와 제출은 다시 보내지 않는다. */
async function requestWithRetry(url, init, options, label) {
  for (let attempt = 1; ; attempt += 1) {
    let response = null;
    try {
      response = await request(url, init, options);
    } catch {
      // 연결 실패는 아래에서 다시 시도한다.
    }
    if (response && response.status < 500 && response.status !== 429) return response;
    if (attempt === 3) {
      if (response) return response;
      throw new ReleaseError(`${label} 서버에 연결하지 못했습니다. 잠시 뒤 다시 실행해 주세요.`);
    }
    await sleep(options.retryDelayMs);
  }
}

async function storeError(response, action) {
  const { error } = await readJson(response);
  const detail = [error?.status, error?.message].filter(Boolean).join(": ");
  const hints = {
    401: "서비스 계정 키를 확인해 주세요.",
    403: "대시보드의 계정 화면에 서비스 계정 이메일이 추가돼 있는지, 구글 클라우드에서 Chrome Web Store API를 켰는지 확인해 주세요.",
    404: "CWS_PUBLISHER_ID와 CWS_EXTENSION_ID를 확인해 주세요."
  };
  return `${action} 실패(HTTP ${response.status})${detail ? `, 구글 응답: ${detail}` : ""}. ${hints[response.status] ?? ""}`.trim();
}

/** 스토어 상태를 확인하고 필요하면 올려서 제출한다. 결과 안내 문구를 돌려주고, 실패하면 ReleaseError를 던진다. */
export async function release({ version, zip, env, options: overrides = {} }) {
  const options = { ...DEFAULTS, ...overrides };
  const { publisherId, extensionId, account } = readSettings(env);
  const token = await getAccessToken(account, options);
  const headers = { authorization: `Bearer ${token}` };
  const item = `v2/publishers/${publisherId}/items/${extensionId}`;

  const fetchStatus = async () => {
    const response = await requestWithRetry(`${options.apiBase}/${item}:fetchStatus`, { headers }, options, "크롬 웹 스토어");
    if (!response.ok) throw new ReleaseError(await storeError(response, "스토어 상태 조회"));
    return response.json();
  };

  const before = await fetchStatus();
  const decision = decide(version, before);
  if (decision.action === "stop") throw new ReleaseError(decision.message);
  if (decision.action === "skip") return decision.message;

  let uploadResponse;
  try {
    uploadResponse = await request(`${options.apiBase}/upload/${item}:upload?uploadType=media`, {
      method: "POST",
      headers: { ...headers, "content-type": "application/zip" },
      body: zip
    }, options);
  } catch {
    throw new ReleaseError(`업로드 중 연결이 끊겨 제출하지 않았습니다. 대시보드에서 ${version}이 올라갔는지 확인해 주세요: ${DASHBOARD}`);
  }
  if (!uploadResponse.ok) {
    throw new ReleaseError(`${await storeError(uploadResponse, "업로드")} 심사에는 제출하지 않았습니다. 앞선 실행에서 ${version}이 이미 올라갔다면 대시보드에서 "검토를 위해 제출"을 눌러 제출할 수 있습니다: ${DASHBOARD}`);
  }

  const upload = await readJson(uploadResponse);
  let uploadState = upload.uploadState;
  const deadline = Date.now() + options.pollTimeoutMs;
  // 스토어는 지난 24시간 안의 이전 업로드 결과를 돌려줄 수 있다.
  // 이전 결과가 있었다면 이번 업로드가 "처리 중"으로 바뀐 것을 본 뒤에만 끝났다고 믿는다.
  let stale = ["SUCCEEDED", "FAILED"].includes(before.lastAsyncUploadState);
  const processing = ["IN_PROGRESS", "UPLOAD_IN_PROGRESS"];
  const waiting = [...processing, "NOT_FOUND"];
  let polled = false;
  while (waiting.includes(uploadState) || (polled && stale)) {
    if (Date.now() >= deadline) {
      throw new ReleaseError(`업로드 처리가 제한 시간 안에 끝나지 않아 제출하지 않았습니다. 대시보드에서 ${version} 패키지를 확인하고 "검토를 위해 제출"을 눌러 주세요: ${DASHBOARD}`);
    }
    if (polled) await sleep(options.pollIntervalMs);
    polled = true;
    try {
      uploadState = (await fetchStatus()).lastAsyncUploadState;
      // 스토어에 아직 이번 업로드 기록이 없는 것이므로 실패로 보지 않고 기다린다.
      if (!uploadState || uploadState === "UPLOAD_STATE_UNSPECIFIED") uploadState = "NOT_FOUND";
    } catch (error) {
      if (!(error instanceof ReleaseError)) throw error;
      throw new ReleaseError(`업로드는 했지만 처리 결과를 확인하지 못해 제출하지 않았습니다. 대시보드에서 ${version} 패키지를 확인해 주세요: ${DASHBOARD} (${error.message})`);
    }
    if (processing.includes(uploadState)) stale = false;
  }
  if (uploadState !== "SUCCEEDED") {
    throw new ReleaseError(`업로드한 파일을 스토어가 받아들이지 않아(${uploadState ?? "상태 없음"}) 제출하지 않았습니다. 대시보드에서 이유를 확인해 주세요: ${DASHBOARD}`);
  }
  if (upload.crxVersion && compareVersions(upload.crxVersion, version) !== 0) {
    throw new ReleaseError(`올라간 버전(${upload.crxVersion})이 예상한 버전(${version})과 달라 제출하지 않았습니다. 대시보드에서 확인해 주세요: ${DASHBOARD}`);
  }

  const manual = `${version}은 업로드됐지만 심사 제출을 확인하지 못했습니다. 대시보드에서 상태를 보고, 제출되지 않았으면 "검토를 위해 제출"을 눌러 주세요: ${DASHBOARD}`;
  let publishResponse;
  try {
    publishResponse = await request(`${options.apiBase}/${item}:publish`, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({ publishType: "DEFAULT_PUBLISH", skipReview: false })
    }, options);
  } catch {
    throw new ReleaseError(manual);
  }
  if (!publishResponse.ok) throw new ReleaseError(`${manual} (${await storeError(publishResponse, "심사 제출")})`);

  const result = await readJson(publishResponse);
  if (!["PENDING_REVIEW", "PUBLISHED", "PUBLISHED_TO_TESTERS"].includes(result.state)) {
    throw new ReleaseError(`${manual} (응답 상태: ${result.state ?? "없음"})`);
  }

  // 제출된 것이 정말 이번 버전인지 스토어에서 다시 확인한다. 반영이 늦을 수 있어 몇 번 조회한다.
  let seen = null;
  let confirmed = false;
  for (let attempt = 1; attempt <= 6 && !confirmed; attempt += 1) {
    if (attempt > 1) await sleep(options.pollIntervalMs);
    let after;
    try {
      after = await fetchStatus();
    } catch (error) {
      if (!(error instanceof ReleaseError)) throw error;
      throw new ReleaseError(`${manual} (${error.message})`);
    }
    const submitted = after.submittedItemRevisionStatus;
    const candidates = [
      submitted?.state === "PENDING_REVIEW" ? revisionVersion(submitted) : null,
      revisionVersion(after.publishedItemRevisionStatus)
    ];
    seen = candidates[0];
    confirmed = candidates.some((candidate) => candidate !== null && compareVersions(candidate, version) === 0);
  }
  if (!confirmed) {
    throw new ReleaseError(seen
      ? `${version}이 아니라 다른 버전(${seen})이 심사에 제출됐습니다. 대시보드에서 그 심사를 취소하고 패키지를 확인해 주세요: ${DASHBOARD}`
      : manual);
  }

  const warnings = (result.warningInfo?.warnings ?? []).map((warning) => warning.description || warning.reason).filter(Boolean);
  const done = result.state === "PENDING_REVIEW"
    ? `${version}을 올리고 심사에 제출했습니다. 통과하면 사용자에게 자동으로 업데이트됩니다.`
    : `${version}을 올렸고 바로 공개됐습니다.`;
  return warnings.length > 0 ? `${done} 스토어 경고: ${warnings.join(" / ")}` : done;
}

function report(kind, message, env) {
  // 구글 응답의 줄바꿈이나 %가 GitHub 명령으로 해석되지 않게 바꾼다.
  const escaped = message.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
  console.log(`::${kind} title=크롬 웹 스토어::${escaped}`);
  if (env.GITHUB_STEP_SUMMARY) {
    appendFileSync(env.GITHUB_STEP_SUMMARY, `### 크롬 웹 스토어: ${kind === "error" ? "실패" : "성공"}\n\n${message}\n`);
  }
}

/** 종료 코드를 돌려준다. */
export async function main({ argv, env, options }) {
  try {
    const [zipPath, manifestPath] = argv;
    if (!zipPath || !manifestPath) throw new ReleaseError("사용: node scripts/publish-chrome.mjs <zip 경로> <manifest.json 경로>");
    const { version } = JSON.parse(readFileSync(manifestPath, "utf8"));
    report("notice", await release({ version, zip: readFileSync(zipPath), env, options }), env);
    return 0;
  } catch (error) {
    // 예상하지 못한 오류의 문구에는 요청 내용이 섞일 수 있어 종류만 남긴다.
    report("error", error instanceof ReleaseError ? error.message : `예상하지 못한 오류로 멈췄습니다(${error?.name}). 대시보드에서 상태를 확인해 주세요: ${DASHBOARD}`, env);
    return 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main({ argv: process.argv.slice(2), env: process.env });
}
