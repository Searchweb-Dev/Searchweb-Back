// 토큰 갱신 실패 때 로그인을 유지하는지 시험(401·403만 로그아웃)
import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { installChrome } from "./helpers/chromeMock.mjs";

const env = installChrome();
const TOKENS = { accessToken: "old", refreshToken: "refresh" };
let api;

before(async () => {
  api = await import("../src/shared/api.js");
});

beforeEach(() => {
  env.useLocale("ko");
  env.store.tokens = TOKENS;
});

const json = (status, body) => new Response(JSON.stringify(body), { status });

// 회원 조회는 401, 토큰 갱신은 refresh()의 응답
function stubFetch(refresh) {
  globalThis.fetch = async (url) => (String(url).endsWith("/refresh") ? refresh() : json(401, { success: false }));
}

for (const [name, refresh] of [
  ["서버 오류(500)", () => json(500, { success: false, error: { code: "C006", message: "서버에 오류가 발생했습니다." } })],
  ["서버가 꺼져 nginx가 보낸 404", () => new Response("<h1>404 Not Found</h1>", { status: 404 })],
  ["200이지만 토큰이 없는 응답", () => new Response("<h1>점검 중</h1>", { status: 200 })],
  ["연결 실패", () => { throw new TypeError("Failed to fetch"); }]
]) {
  test(`갱신 실패 - ${name}: 토큰을 지우지 않는다`, async () => {
    stubFetch(refresh);
    await assert.rejects(api.getMember(), (error) => {
      assert.equal(api.isLoginRejected(error), false);
      assert.doesNotMatch(error.message, /Failed to fetch|404/);
      return true;
    });
    assert.deepEqual(env.store.tokens, TOKENS);
  });
}

for (const status of [401, 403]) {
  test(`갱신 거절(${status}): 토큰을 지운다`, async () => {
    stubFetch(() => json(status, { success: false, error: { code: "A003", message: "유효하지 않은 토큰입니다." } }));
    await assert.rejects(api.getMember(), (error) => api.isLoginRejected(error));
    assert.equal(env.store.tokens, undefined);
  });
}

test("갱신하는 사이 로그아웃하면 새 토큰을 저장하지 않는다", async () => {
  stubFetch(() => {
    delete env.store.tokens;
    return json(200, { success: true, data: { accessToken: "new", refreshToken: "refresh2" } });
  });
  await assert.rejects(api.getMember(), (error) => api.isLoginRejected(error));
  assert.equal(env.store.tokens, undefined);
});

test("갱신에 성공하면 새 토큰으로 이어서 요청한다", async () => {
  const fresh = { accessToken: "new", refreshToken: "refresh2" };
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith("/refresh")) return json(200, { success: true, data: fresh });
    return init.headers.Authorization === "Bearer new"
      ? json(200, { success: true, data: { memberId: 1 } })
      : json(401, { success: false });
  };
  assert.deepEqual(await api.getMember(), { memberId: 1 });
  assert.deepEqual(env.store.tokens, fresh);
});
