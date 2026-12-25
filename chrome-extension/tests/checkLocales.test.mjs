// check-locales 규칙 시험 (설계 8절 대조 검사, 4.3절 S5, 4.4절 상한)
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkLocales, stripComments } from "../scripts/check-locales.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const web = {
  webErrorsFile: path.join(root, "..", "frontend", "src", "i18n", "api-errors.en.json"),
  webDefaultFile: path.join(root, "..", "frontend", "src", "i18n", "messages", "en", "errors.json")
};

function fixture(mutate) {
  const dir = mkdtempSync(path.join(process.env.TMPDIR || tmpdir(), "ext-locales-"));
  for (const name of ["_locales", "manifests", "src", "manifest.json"]) {
    cpSync(path.join(root, name), path.join(dir, name), { recursive: true });
  }
  const json = (rel) => JSON.parse(readFileSync(path.join(dir, rel), "utf8"));
  const write = (rel, value) => writeFileSync(path.join(dir, rel), typeof value === "string" ? value : JSON.stringify(value, null, 2));
  mutate({ dir, json, write });
  try {
    return checkLocales({ root: dir, ...web }).errors;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const en = "_locales/en/messages.json";
const ko = "_locales/ko/messages.json";

test("현재 저장소: 모든 규칙 통과", () => {
  const result = checkLocales({ root, ...web });
  assert.deepEqual(result.errors, []);
  assert.ok(result.summary.composites.every((c) => c.length <= 110));
});

test("ko/en 키 집합이 다르면 실패", () => {
  const errors = fixture(({ json, write }) => {
    const m = json(en);
    delete m.label_tags;
    write(en, m);
  });
  assert.ok(errors.some((e) => e.includes("label_tags")), errors.join("\n"));
});

test("manifest __MSG_*__ 키가 없거나 default_locale이 ko가 아니면 실패", () => {
  const errors = fixture(({ json, write }) => {
    const m = json("manifest.json");
    m.description = "__MSG_no_such_key__";
    write("manifest.json", m);
    const b = json("manifests/manifest.base.json");
    delete b.default_locale;
    write("manifests/manifest.base.json", b);
  });
  assert.ok(errors.some((e) => e.includes("no_such_key")), errors.join("\n"));
  assert.ok(errors.some((e) => e.includes("default_locale")), errors.join("\n"));
});

test("manifest 문자열 값·en 값에 한글이 있으면 실패", () => {
  const errors = fixture(({ json, write }) => {
    const m = json(en);
    m.status_saved.message = "저장됨";
    write(en, m);
    const man = json("manifest.json");
    man.action.default_title = "Relink에 저장";
    write("manifest.json", man);
  });
  assert.ok(errors.some((e) => e.includes("status_saved") && e.includes("한글")), errors.join("\n"));
  assert.ok(errors.some((e) => e.includes("manifest.json") && e.includes("한글")), errors.join("\n"));
});

test("en error_* 가 웹 영어 오류 표와 다르거나 빠지면 실패", () => {
  const errors = fixture(({ json, write }) => {
    const m = json(en);
    m.error_F002.message = "Duplicate.";
    delete m.error_LA005;
    m.error_default.message = "Oops.";
    write(en, m);
    const k = json(ko);
    delete k.error_LA005;
    write(ko, k);
  });
  assert.ok(errors.some((e) => e.includes("error_F002")), errors.join("\n"));
  assert.ok(errors.some((e) => e.includes("error_LA005")), errors.join("\n"));
  assert.ok(errors.some((e) => e.includes("error_default")), errors.join("\n"));
});

test("상한: label 7자·status/error 80자 초과 실패", () => {
  const errors = fixture(({ json, write }) => {
    const m = json(en);
    m.label_folder.message = "Folders!";
    m.status_deleted.message = "D".repeat(81);
    m.error_login_failed.message = "E".repeat(81);
    write(en, m);
  });
  assert.ok(errors.some((e) => e.includes("label_folder") && e.includes("7")), errors.join("\n"));
  assert.ok(errors.some((e) => e.includes("status_deleted") && e.includes("80")), errors.join("\n"));
  assert.ok(errors.some((e) => e.includes("error_login_failed") && e.includes("80")), errors.join("\n"));
});

test("합성 문구 110자 초과 실패(가장 긴 앞 문구 + 공백 + 덧붙임)", () => {
  const errors = fixture(({ json, write }) => {
    const m = json(en);
    m.status_suffix_keep_folder.message = "K".repeat(43); // F008 67 + 1 + 43 = 111
    m.status_already_saved.message = "S".repeat(71); // 71 + 1 + 39 = 111
    write(en, m);
  });
  assert.ok(errors.some((e) => e.includes("status_suffix_keep_folder") && e.includes("111")), errors.join("\n"));
  assert.ok(errors.some((e) => e.includes("status_suffix_folder_refresh") && e.includes("111")), errors.join("\n"));
});

test("소스 한글: 문자열·HTML 본문은 실패, 주석은 통과", () => {
  const errors = fixture(({ write, dir }) => {
    const js = readFileSync(path.join(dir, "src/popup/popup.js"), "utf8");
    write("src/popup/popup.js", `${js}\n// 주석은 허용\n/* 여러 줄\n 주석 */\nconst leaked = "새는 문구";\n`);
    const html = readFileSync(path.join(dir, "src/options/options.html"), "utf8");
    write("src/options/options.html", html.replace("</main>", "<!-- 주석 --><p>남은 한글</p></main>"));
  });
  const sourceErrors = errors.filter((e) => e.includes("소스 한글"));
  assert.equal(sourceErrors.length, 2, errors.join("\n"));
  assert.ok(sourceErrors.some((e) => e.includes("popup.js") && e.includes("새는 문구")));
  assert.ok(sourceErrors.some((e) => e.includes("options.html") && e.includes("남은 한글")));
});

test("stripComments: 문자열 안 // 와 정규식은 주석으로 보지 않는다", () => {
  const js = 'const a = "https://x.kr/한"; // 주석\nconst r = /^https?:\\/\\//i; const b = `템플릿 ${"// 아님"}`; /* 주석 */';
  const out = stripComments(js, "js");
  assert.match(out, /https:\/\/x\.kr\/한/);
  assert.match(out, /템플릿/);
  assert.match(out, /\/\/ 아님/);
  assert.doesNotMatch(out, /주석/);
  assert.equal(stripComments("<p>a</p><!-- 주석 -->", "html"), "<p>a</p>");
});
