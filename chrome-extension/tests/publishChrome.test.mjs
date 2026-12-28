// 크롬 웹 스토어 제출 스크립트 시험. 실제 구글 대신 로컬 가짜 서버를 쓴다.
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { createVerify, generateKeyPairSync } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { compareVersions, main } from "../scripts/publish-chrome.mjs";

const TOKEN = "fake-access-token-never-log";
const PUBLISHER = "11111111-2222-3333-4444-555555555555";
const ITEM = "abcdefghijklmnopabcdefghijklmnop";
const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" }
});
const account = JSON.stringify({ client_email: "up@test.iam.gserviceaccount.com", private_key: privateKey, private_key_id: "kid1" });
const revision = (crxVersion, state = "PUBLISHED") => ({ state, distributionChannels: [{ crxVersion, deployPercentage: 100 }] });

let server;
let options;
let dir;
let calls; // 스토어가 받은 요청
let replies; // 요청 종류별 응답. 배열이면 차례로 쓰고 마지막 것을 되풀이한다.

before(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "publish-chrome-"));
  server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const kind = req.url === "/token" ? "token" : /:(\w+)(\?|$)/.exec(req.url)?.[1];
    calls.push({ kind, method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(chunks) });
    // 제출한 뒤의 상태 조회에는 confirm 응답을 쓴다.
    const queue = replies[kind === "fetchStatus" && calls.some((call) => call.kind === "publish") ? "confirm" : kind];
    const [status, body] = Array.isArray(queue[0]) ? (queue.length > 1 ? queue.shift() : queue[0]) : queue;
    if (status === 0) return req.socket.destroy();
    res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  options = { apiBase: base, tokenUrl: `${base}/token`, pollIntervalMs: 1, pollTimeoutMs: 200, retryDelayMs: 1, requestTimeoutMs: 5_000 };
});

after(() => {
  server.close();
  server.closeAllConnections();
  rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
  calls = [];
  replies = {
    token: [200, { access_token: TOKEN }],
    fetchStatus: [200, { publishedItemRevisionStatus: revision("1.0.0") }],
    upload: [200, { uploadState: "SUCCEEDED", crxVersion: "1.1.0" }],
    publish: [200, { state: "PENDING_REVIEW" }],
    confirm: [200, { publishedItemRevisionStatus: revision("1.0.0"), submittedItemRevisionStatus: revision("1.1.0", "PENDING_REVIEW") }]
  };
});

async function run(t, { version = "1.1.0", env = {} } = {}) {
  const zip = path.join(dir, "ext.zip");
  const manifest = path.join(dir, "manifest.json");
  const summary = path.join(dir, "summary.md");
  writeFileSync(zip, "ZIP-BYTES");
  writeFileSync(manifest, JSON.stringify({ version }));
  writeFileSync(summary, "");
  const lines = [];
  const mocks = ["log", "error", "warn"].map((name) => t.mock.method(console, name, (...args) => lines.push(args.join(" "))));
  const code = await main({
    argv: [zip, manifest],
    env: { CWS_SERVICE_ACCOUNT_JSON: account, CWS_PUBLISHER_ID: PUBLISHER, CWS_EXTENSION_ID: ITEM, GITHUB_STEP_SUMMARY: summary, ...env },
    options
  });
  mocks.forEach((mock) => mock.mock.restore());
  const output = `${lines.join("\n")}\n${readFileSync(summary, "utf8")}`;
  // 어떤 결과에서도 비밀값이 출력되면 안 된다.
  for (const secret of [TOKEN, "PRIVATE KEY", privateKey.split("\n")[1], "up@test.iam"]) {
    assert.ok(!output.includes(secret), "비밀값이 출력됐다");
  }
  return { code, output, kinds: calls.map((call) => call.kind) };
}

const NO_WRITE = ["token", "fetchStatus"];

test("버전 비교는 숫자로 하고 뒤의 0은 무시한다", () => {
  assert.equal(compareVersions("1.10.0", "1.9.9"), 1);
  assert.equal(compareVersions("1.1", "1.1.0"), 0);
  assert.equal(compareVersions("1.0.9", "1.1"), -1);
  assert.throws(() => compareVersions("1.x", "1.1"));
});

test("공개된 버전보다 높으면 업로드하고 심사에 한 번씩 제출한다", async (t) => {
  const { code, output, kinds } = await run(t);
  assert.equal(code, 0);
  assert.deepEqual(kinds, ["token", "fetchStatus", "upload", "publish", "fetchStatus"]);
  assert.match(output, /심사에 제출했습니다/);

  const [token, status, upload, publish] = calls;
  const assertion = new URLSearchParams(token.body.toString()).get("assertion");
  const [header, claims, signature] = assertion.split(".");
  assert.ok(createVerify("RSA-SHA256").update(`${header}.${claims}`).verify(publicKey, signature, "base64url"));
  const decoded = JSON.parse(Buffer.from(claims, "base64url"));
  assert.equal(decoded.scope, "https://www.googleapis.com/auth/chromewebstore");
  assert.equal(decoded.aud, "https://oauth2.googleapis.com/token");

  const item = `v2/publishers/${PUBLISHER}/items/${ITEM}`;
  assert.equal(status.url, `/${item}:fetchStatus`);
  assert.equal(upload.method, "POST");
  assert.equal(upload.url, `/upload/${item}:upload?uploadType=media`);
  assert.equal(upload.body.toString(), "ZIP-BYTES");
  assert.equal(publish.method, "POST");
  assert.equal(publish.url, `/${item}:publish`);
  assert.deepEqual(JSON.parse(publish.body), { publishType: "DEFAULT_PUBLISH", skipReview: false });
  for (const call of [status, upload, publish]) assert.equal(call.headers.authorization, `Bearer ${TOKEN}`);
});

for (const state of ["REJECTED", "CANCELLED"]) {
  test(`이전 버전이 ${state}여도 더 높은 버전은 올린다`, async (t) => {
    replies.fetchStatus[1].submittedItemRevisionStatus = revision("1.0.5", state);
    const { code, kinds } = await run(t);
    assert.equal(code, 0);
    assert.deepEqual(kinds, ["token", "fetchStatus", "upload", "publish", "fetchStatus"]);
  });
}

const noUploadCases = [
  ["공개된 버전과 같음", { publishedItemRevisionStatus: revision("1.1.0") }, 0, /버전이 그대로/],
  ["공개된 버전보다 낮음", { publishedItemRevisionStatus: revision("1.2.0") }, 1, /1\.2\.0\)보다 낮아/],
  ["같은 버전이 심사 중", { publishedItemRevisionStatus: revision("1.0.0"), submittedItemRevisionStatus: revision("1.1.0", "PENDING_REVIEW") }, 0, /이미 심사 중/],
  ["다른 버전이 심사 중", { publishedItemRevisionStatus: revision("1.0.0"), submittedItemRevisionStatus: revision("1.0.5", "PENDING_REVIEW") }, 1, /1\.0\.5\)이 심사 중/],
  ["번호를 모르는 버전이 심사 중", { publishedItemRevisionStatus: revision("1.0.0"), submittedItemRevisionStatus: { state: "PENDING_REVIEW" } }, 1, /심사 중/],
  ["승인됐지만 게시 전", { publishedItemRevisionStatus: revision("1.0.0"), submittedItemRevisionStatus: revision("1.1.0", "STAGED") }, 1, /게시하지 않은 버전/],
  ["같은 버전이 거절됨", { publishedItemRevisionStatus: revision("1.0.0"), submittedItemRevisionStatus: revision("1.1.0", "REJECTED") }, 1, /거절됐거나/],
  ["같은 버전이 취소됨", { publishedItemRevisionStatus: revision("1.0.0"), submittedItemRevisionStatus: revision("1.1.0", "CANCELLED") }, 1, /취소된 버전/],
  ["번호를 모르는 버전이 거절됨", { publishedItemRevisionStatus: revision("1.0.0"), submittedItemRevisionStatus: { state: "REJECTED" } }, 1, /번호를 알 수 없어/],
  ["번호를 모르는 버전이 취소됨", { publishedItemRevisionStatus: revision("1.0.0"), submittedItemRevisionStatus: { state: "CANCELLED" } }, 1, /번호를 알 수 없어/],
  ["모르는 제출 상태", { publishedItemRevisionStatus: revision("1.0.0"), submittedItemRevisionStatus: revision("1.1.0", "SOMETHING_NEW") }, 1, /알 수 없어/],
  ["정책 위반 경고", { publishedItemRevisionStatus: revision("1.0.0"), warned: true }, 1, /정책 위반/],
  ["스토어에서 내려감", { publishedItemRevisionStatus: revision("1.0.0"), takenDown: true }, 1, /정책 위반/],
  ["공개된 버전이 없음", {}, 1, /공개된 버전을 찾지 못해/]
];
for (const [name, status, expected, message] of noUploadCases) {
  test(`올리지 않음: ${name}`, async (t) => {
    replies.fetchStatus = [200, status];
    const { code, output, kinds } = await run(t);
    assert.equal(code, expected);
    assert.match(output, message);
    assert.deepEqual(kinds, NO_WRITE);
  });
}

const badSettings = [
  ["값이 없음", { CWS_SERVICE_ACCOUNT_JSON: "", CWS_PUBLISHER_ID: undefined }, /CWS_SERVICE_ACCOUNT_JSON, CWS_PUBLISHER_ID/],
  ["JSON이 아님", { CWS_SERVICE_ACCOUNT_JSON: privateKey }, /키 파일의 내용이 아닙니다/],
  ["키가 깨짐", { CWS_SERVICE_ACCOUNT_JSON: JSON.stringify({ client_email: "up@test.iam", private_key: "broken" }) }, /private_key를 읽지 못했습니다/],
  ["항목 ID 형식이 다름", { CWS_EXTENSION_ID: "../x" }, /CWS_EXTENSION_ID 형식/],
  ["게시자 ID 형식이 다름", { CWS_PUBLISHER_ID: "a/b" }, /CWS_PUBLISHER_ID 형식/]
];
for (const [name, env, message] of badSettings) {
  test(`설정 오류면 아무 요청도 보내지 않는다: ${name}`, async (t) => {
    const { code, output, kinds } = await run(t, { env });
    assert.equal(code, 1);
    assert.match(output, message);
    assert.deepEqual(kinds, []);
  });
}

test("키가 만료되거나 폐기되면 아무것도 올리지 않는다", async (t) => {
  replies.token = [400, { error: "invalid_grant", error_description: `Invalid JWT ${TOKEN}` }];
  const { code, output, kinds } = await run(t);
  assert.equal(code, 1);
  assert.match(output, /구글 인증에 실패/);
  assert.deepEqual(kinds, ["token"]);
});

for (const status of [503, 429]) {
  test(`구글 인증의 일시 장애(${status})는 키를 바꾸라고 안내하지 않는다`, async (t) => {
    replies.token = [status, {}];
    const { code, output, kinds } = await run(t);
    assert.equal(code, 1);
    assert.match(output, /키 문제가 아니니 잠시 뒤 다시 실행/);
    assert.doesNotMatch(output, /새 키/);
    assert.deepEqual(kinds, ["token", "token", "token"]);
  });
}

test("서비스 계정이 스토어에 추가되지 않았으면 확인할 곳을 안내한다", async (t) => {
  replies.fetchStatus = [403, { error: { status: "PERMISSION_DENIED", message: "denied" } }];
  const { code, output, kinds } = await run(t);
  assert.equal(code, 1);
  assert.match(output, /서비스 계정 이메일이 추가돼 있는지/);
  assert.deepEqual(kinds, NO_WRITE);
});

test("상태 조회의 일시 오류는 다시 시도한다", async (t) => {
  replies.fetchStatus = [[503, {}], [0], [200, { publishedItemRevisionStatus: revision("1.0.0") }]];
  const { code, kinds } = await run(t);
  assert.equal(code, 0);
  assert.equal(kinds.filter((kind) => kind === "upload").length, 1);
});

test("업로드가 처리 중이면 끝난 뒤에 제출한다", async (t) => {
  replies.upload = [200, { uploadState: "IN_PROGRESS" }];
  const published = { publishedItemRevisionStatus: revision("1.0.0") };
  replies.fetchStatus = [[200, published], [200, { ...published, lastAsyncUploadState: "IN_PROGRESS" }], [200, { ...published, lastAsyncUploadState: "SUCCEEDED" }]];
  const { code, kinds } = await run(t);
  assert.equal(code, 0);
  assert.deepEqual(kinds, ["token", "fetchStatus", "upload", "fetchStatus", "fetchStatus", "publish", "fetchStatus"]);
});

for (const empty of [undefined, "UPLOAD_STATE_UNSPECIFIED", "NOT_FOUND"]) {
  const status = (lastAsyncUploadState) => [200, { publishedItemRevisionStatus: revision("1.0.0"), lastAsyncUploadState }];

  test(`업로드 기록이 아직 없으면(${empty}) 기다렸다가 제출한다`, async (t) => {
    replies.upload = [200, { uploadState: "IN_PROGRESS" }];
    replies.fetchStatus = [status(undefined), status(empty), status(empty), status("SUCCEEDED")];
    const { code, kinds } = await run(t);
    assert.equal(code, 0);
    assert.deepEqual(kinds, ["token", "fetchStatus", "upload", "fetchStatus", "fetchStatus", "fetchStatus", "publish", "fetchStatus"]);
  });

  test(`업로드 기록이 끝까지 없으면(${empty}) 제출하지 않고 멈춘다`, async (t) => {
    replies.upload = [200, { uploadState: "IN_PROGRESS" }];
    replies.fetchStatus = status(empty);
    const { code, output, kinds } = await run(t);
    assert.equal(code, 1);
    assert.match(output, /제한 시간/);
    assert.ok(!kinds.includes("publish"));
  });
}

test("같은 버전의 재업로드가 거절되면 대시보드에서 제출할 수 있다고 안내한다", async (t) => {
  replies.upload = [400, { error: { status: "INVALID_ARGUMENT", message: "version" } }];
  const { code, output, kinds } = await run(t);
  assert.equal(code, 1);
  assert.match(output, /이미 올라갔다면 대시보드에서 "검토를 위해 제출"/);
  assert.deepEqual(kinds, [...NO_WRITE, "upload"]);
});

test("업로드 처리가 끝나지 않으면 제출하지 않고 멈춘다", async (t) => {
  replies.upload = [200, { uploadState: "IN_PROGRESS" }];
  replies.fetchStatus = [200, { publishedItemRevisionStatus: revision("1.0.0"), lastAsyncUploadState: "IN_PROGRESS" }];
  const { code, output, kinds } = await run(t);
  assert.equal(code, 1);
  assert.match(output, /제한 시간/);
  assert.ok(!kinds.includes("publish"));
});

test("업로드 뒤 처리 결과를 조회하지 못하면 업로드했다고 알리고 멈춘다", async (t) => {
  replies.upload = [200, { uploadState: "IN_PROGRESS" }];
  replies.fetchStatus = [[200, { publishedItemRevisionStatus: revision("1.0.0") }], [503, {}]];
  const { code, output, kinds } = await run(t);
  assert.equal(code, 1);
  assert.match(output, /업로드는 했지만/);
  assert.ok(!kinds.includes("publish"));
});

for (const old of ["SUCCEEDED", "FAILED"]) {
  test(`이전 업로드의 ${old}만 계속 보이면 제출하지 않는다`, async (t) => {
    replies.upload = [200, { uploadState: "IN_PROGRESS" }];
    replies.fetchStatus = [200, { publishedItemRevisionStatus: revision("1.0.0"), lastAsyncUploadState: old }];
    const { code, output, kinds } = await run(t);
    assert.equal(code, 1);
    assert.match(output, /제한 시간/);
    assert.ok(!kinds.includes("publish"));
  });

  test(`이전 업로드의 ${old} 뒤에 이번 처리가 끝나면 제출한다`, async (t) => {
    const status = (lastAsyncUploadState) => [200, { publishedItemRevisionStatus: revision("1.0.0"), lastAsyncUploadState }];
    replies.upload = [200, { uploadState: "IN_PROGRESS" }];
    replies.fetchStatus = [status(old), status(old), status("IN_PROGRESS"), status("SUCCEEDED")];
    const { code, kinds } = await run(t);
    assert.equal(code, 0);
    assert.equal(kinds.filter((kind) => kind === "publish").length, 1);
  });
}

test("바로 끝난 업로드는 이전 업로드 기록이 있어도 기다리지 않는다", async (t) => {
  replies.fetchStatus[1].lastAsyncUploadState = "SUCCEEDED";
  const { code, kinds } = await run(t);
  assert.equal(code, 0);
  assert.deepEqual(kinds, [...NO_WRITE, "upload", "publish", "fetchStatus"]);
});

const pending = (version) => [200, { publishedItemRevisionStatus: revision("1.0.0"), submittedItemRevisionStatus: revision(version, "PENDING_REVIEW") }];
const confirmCases = [
  ["다른 버전이 제출됨", pending("1.0.5"), 1, /다른 버전\(1\.0\.5\)이 심사에 제출/],
  ["제출된 버전이 보이지 않음", [200, { publishedItemRevisionStatus: revision("1.0.0") }], 1, /제출을 확인하지 못했습니다/],
  ["조회 실패", [503, {}], 1, /제출을 확인하지 못했습니다/],
  ["늦게 반영됨", [[200, { publishedItemRevisionStatus: revision("1.0.0") }], pending("1.1.0")], 0, /심사에 제출했습니다/],
  ["이미 공개됨", [200, { publishedItemRevisionStatus: revision("1.1.0") }], 0, /심사에 제출했습니다/]
];
for (const [name, reply, expected, message] of confirmCases) {
  test(`제출 뒤 버전을 다시 확인한다: ${name}`, async (t) => {
    replies.confirm = reply;
    const { code, output, kinds } = await run(t);
    assert.equal(code, expected);
    assert.match(output, message);
    assert.equal(kinds.filter((kind) => kind === "publish").length, 1);
    if (expected === 1) assert.doesNotMatch(output, /심사에 제출했습니다/);
  });
}

const uploadFailures = [
  ["거부됨", [400, { error: { status: "FAILED_PRECONDITION", message: "in review\n::error::100%" } }], /FAILED_PRECONDITION/],
  ["서버 오류", [500, {}], /HTTP 500/],
  ["연결 끊김", [0], /연결이 끊겨/],
  ["처리 실패", [200, { uploadState: "FAILED" }], /받아들이지 않아/],
  ["다른 버전", [200, { uploadState: "SUCCEEDED", crxVersion: "1.0.9" }], /예상한 버전/]
];
for (const [name, reply, message] of uploadFailures) {
  test(`업로드 실패면 제출하지 않고 다시 올리지도 않는다: ${name}`, async (t) => {
    replies.upload = reply;
    const { code, output, kinds } = await run(t);
    assert.equal(code, 1);
    assert.match(output, message);
    assert.deepEqual(kinds, [...NO_WRITE, "upload"]);
    assert.equal(output.split("\n").filter((line) => line.startsWith("::") && line.includes("title=")).length, 1);
  });
}

for (const [name, reply] of [["거부됨", [400, { error: { message: "no" } }]], ["연결 끊김", [0]], ["모르는 상태", [200, {}]]]) {
  test(`제출 실패면 대시보드에서 제출하라고 안내한다: ${name}`, async (t) => {
    replies.publish = reply;
    const { code, output, kinds } = await run(t);
    assert.equal(code, 1);
    assert.match(output, /검토를 위해 제출/);
    assert.deepEqual(kinds, [...NO_WRITE, "upload", "publish"]);
  });
}
