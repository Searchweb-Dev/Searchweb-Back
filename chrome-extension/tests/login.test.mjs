// 로그인을 백그라운드에서 끝까지 처리하는지 시험(팝업이 먼저 닫히는 경우 포함)
import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { installChrome } from "./helpers/chromeMock.mjs";

const env = installChrome();
const TOKENS = { accessToken: "a", refreshToken: "r" };
const CALLBACK = "https://ext.example/callback";
let connect;
let requests;
let popupOpened;
let finishLogin;

// 로그인 창: finishLogin(주소)로 끝내고, finishLogin(null, 오류)로 실패시킨다
env.chrome.identity.launchWebAuthFlow = (details, callback) => {
  requests.push(details.url);
  finishLogin = (url, error) => {
    env.chrome.runtime.lastError = error ? { message: error } : undefined;
    callback(url);
    env.chrome.runtime.lastError = undefined;
  };
};
env.chrome.runtime.onInstalled = { addListener() {} };
env.chrome.runtime.onConnect = { addListener: (listener) => { connect = listener; } };
env.chrome.action = { openPopup: async () => { popupOpened += 1; } };

before(async () => {
  await import("../src/background/service-worker.js");
});

beforeEach(() => {
  env.useLocale("ko");
  for (const key of Object.keys(env.store)) delete env.store[key];
  env.store.settings = { apiBaseUrl: "https://api.example" };
  requests = [];
  popupOpened = 0;
  globalThis.fetch = async (url, init) => {
    requests.push(`${new URL(url).pathname} ${init.body}`);
    return new Response(JSON.stringify({ success: true, data: TOKENS }));
  };
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 350)); // 팝업이 닫히는지 기다리는 시간(300ms)보다 길게

async function start() {
  const replies = [];
  const on = {};
  connect({
    name: "login",
    onMessage: { addListener: (listener) => { on.message = listener; } },
    onDisconnect: { addListener: (listener) => { on.disconnect = listener; } },
    postMessage: (message) => replies.push(message)
  });
  on.message({ provider: "google" });
  await settle();
  return { replies, closePopup: () => on.disconnect() };
}

test("팝업이 열려 있으면 토큰을 저장하고 결과를 알린다", async () => {
  const { replies } = await start();
  assert.match(requests[0], /\/oauth2\/authorization\/google\?redirect_uri=https%3A%2F%2Fext\.example%2Fcallback$/);
  finishLogin(`${CALLBACK}?code=c1`);
  await settle();
  assert.deepEqual(env.store.tokens, TOKENS);
  assert.deepEqual(replies, [{ error: null }]);
  assert.equal(popupOpened, 0);
});

test("로그인 창과 함께 팝업이 닫혀도 토큰을 저장하고 팝업을 다시 연다", async () => {
  const { replies, closePopup } = await start();
  closePopup();
  finishLogin(`${CALLBACK}?code=c1`);
  await settle();
  assert.equal(requests[1], '/api/auth/extension/exchange {"code":"c1"}');
  assert.deepEqual(env.store.tokens, TOKENS);
  assert.deepEqual(replies, []);
  assert.equal(popupOpened, 1);
});

test("실패 직후에 팝업이 닫혀도 이유를 잃지 않는다", async () => {
  const { replies, closePopup } = await start();
  finishLogin(`${CALLBACK}?error=login_failed`);
  setTimeout(closePopup, 50);
  await settle();
  assert.deepEqual(replies, []);
  assert.equal(env.store.loginError.messageKey, "error_login_failed");
  assert.equal(popupOpened, 1);
});

for (const [code, key] of [
  ["login_failed", "error_login_failed"],
  ["email_in_use", "error_login_email_in_use"],
  ["server_error", "error_login_server"],
  ["cancelled", "error_login_denied"],
  ["모르는 값", "error_login_failed"]
]) {
  test(`서버가 보낸 실패 이유 ${code} → ${key}`, async () => {
    const { replies } = await start();
    finishLogin(`${CALLBACK}?error=${encodeURIComponent(code)}`);
    await settle();
    assert.equal(replies[0].error.messageKey, key);
    assert.equal(replies[0].error.message, env.chrome.i18n.getMessage(key));
    assert.equal(env.store.tokens, undefined);
  });
}

test("팝업이 닫힌 사이 실패하면 이유를 남겨 다음에 한 번만 보여 준다", async () => {
  const { takeLoginError } = await import("../src/shared/storage.js");
  const { closePopup } = await start();
  closePopup();
  finishLogin(`${CALLBACK}?error=email_in_use`);
  await settle();
  assert.equal(popupOpened, 1);
  assert.equal((await takeLoginError()).messageKey, "error_login_email_in_use");
  assert.equal(await takeLoginError(), null);
});

test("제공자 화면에서 취소하면 팝업을 다시 열어 이유를 보여 준다", async () => {
  const { closePopup } = await start();
  closePopup();
  finishLogin(`${CALLBACK}?error=cancelled`);
  await settle();
  assert.equal(popupOpened, 1);
  assert.equal(env.store.loginError.messageKey, "error_login_denied");
});

test("사용자가 로그인 창을 닫으면 팝업을 다시 띄우지 않는다", async () => {
  const { closePopup } = await start();
  closePopup();
  finishLogin(undefined, "The user did not approve access.");
  await settle();
  assert.equal(popupOpened, 0);
  assert.equal(env.store.loginError, undefined);
});
