// 확장 문구 대조 검사 (기술 설계 8절·4.3절 S5·4.4절) — 노드 기본 모듈만 사용
// 실행: node scripts/check-locales.mjs  (실패 항목이 있으면 종료 코드 1)
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HANGUL = /[\u1100-\u11FF\u3130-\u318F\uA960-\uA97F\uAC00-\uD7A3\uD7B0-\uD7FF]/;
const LIMITS = { label: 7, status: 80, error: 80, composite: 110 };
const LOCALES = ["ko", "en"];
const MANIFESTS = ["manifest.json", "manifests/manifest.base.json", "manifests/manifest.chrome.json", "manifests/manifest.edge.json"];
// 화면이 만드는 code(웹 전용)라 확장 문구에는 두지 않는다
const WEB_ONLY_CODES = new Set(["AUTH_EXPIRED"]);

const length = (text) => [...text].length;
const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));

// 주석만 지운다. 문자열·템플릿·정규식 안의 // 와 /* 는 그대로 둔다
export function stripComments(source, kind) {
  if (kind === "html") return source.replace(/<!--[\s\S]*?-->/g, "");
  let out = "";
  let i = 0;
  const n = source.length;
  const braceStack = []; // 템플릿 ${ } 깊이
  let lastSignificant = "";
  const regexAllowedAfter = new Set(["", "(", ",", "=", ":", "[", "!", "&", "|", "?", "{", "}", ";", "+", "-", "*", "%", "<", ">", "~", "^"]);

  const readQuoted = (quote) => {
    let j = i + 1;
    while (j < n && source[j] !== quote) {
      if (source[j] === "\\") j += 1;
      else if (source[j] === "\n" && quote !== "`") break;
      j += 1;
    }
    return j + 1;
  };

  while (i < n) {
    const c = source[i];
    const next = source[i + 1];
    if (c === "/" && next === "/") {
      while (i < n && source[i] !== "\n") i += 1;
      continue;
    }
    if (c === "/" && next === "*") {
      const close = source.indexOf("*/", i + 2);
      i = close < 0 ? n : close + 2;
      continue;
    }
    if (c === "'" || c === '"') {
      const end = readQuoted(c);
      out += source.slice(i, end);
      i = end;
      lastSignificant = "a";
      continue;
    }
    if (c === "`" || (c === "}" && braceStack.length && braceStack[braceStack.length - 1] === 0)) {
      // 템플릿 글자 구간: ` 또는 ${...} 끝의 } 에서 다음 ${ 또는 ` 까지
      if (c === "}") braceStack.pop();
      let j = i + 1;
      while (j < n) {
        if (source[j] === "\\") {
          j += 2;
          continue;
        }
        if (source[j] === "`") {
          j += 1;
          break;
        }
        if (source[j] === "$" && source[j + 1] === "{") {
          braceStack.push(0);
          j += 2;
          break;
        }
        j += 1;
      }
      out += source.slice(i, j);
      i = j;
      lastSignificant = "a";
      continue;
    }
    if (c === "/" && regexAllowedAfter.has(lastSignificant)) {
      let j = i + 1;
      let inClass = false;
      while (j < n && source[j] !== "\n") {
        if (source[j] === "\\") {
          j += 2;
          continue;
        }
        if (source[j] === "[") inClass = true;
        else if (source[j] === "]") inClass = false;
        else if (source[j] === "/" && !inClass) break;
        j += 1;
      }
      j += 1;
      while (j < n && /[a-z]/i.test(source[j])) j += 1;
      out += source.slice(i, j);
      i = j;
      lastSignificant = "a";
      continue;
    }
    if (c === "{" && braceStack.length) braceStack[braceStack.length - 1] += 1;
    if (c === "}" && braceStack.length) braceStack[braceStack.length - 1] -= 1;
    if (!/\s/.test(c)) lastSignificant = /[A-Za-z0-9_$\])]/.test(c) ? "a" : c;
    out += c;
    i += 1;
  }
  return out;
}

function listFiles(dir, extensions) {
  const result = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) result.push(...listFiles(full, extensions));
    else if (extensions.some((ext) => name.endsWith(ext))) result.push(full);
  }
  return result.sort();
}

function collectStrings(value, at, out) {
  if (typeof value === "string") out.push([at, value]);
  else if (Array.isArray(value)) value.forEach((v, i) => collectStrings(v, `${at}[${i}]`, out));
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) collectStrings(v, at ? `${at}.${k}` : k, out);
  return out;
}

export function checkLocales({ root, webErrorsFile, webDefaultFile }) {
  const errors = [];
  const fail = (message) => errors.push(message);
  const messages = {};
  for (const lang of LOCALES) {
    messages[lang] = readJson(path.join(root, "_locales", lang, "messages.json"));
  }

  // 1. 키 이름 규칙·ko/en 키 집합 일치(크롬은 이름 대소문자를 구분하지 않음)
  const lowerKeys = {};
  for (const lang of LOCALES) {
    lowerKeys[lang] = new Set();
    for (const [key, entry] of Object.entries(messages[lang])) {
      if (!/^[A-Za-z0-9_]+$/.test(key)) fail(`[${lang}] 키 이름 규칙 위반: ${key}`);
      if (lowerKeys[lang].has(key.toLowerCase())) fail(`[${lang}] 대소문자만 다른 중복 키: ${key}`);
      lowerKeys[lang].add(key.toLowerCase());
      if (typeof entry?.message !== "string" || entry.message === "") fail(`[${lang}] ${key}: message 없음`);
    }
  }
  for (const [a, b] of [["ko", "en"], ["en", "ko"]]) {
    for (const key of Object.keys(messages[a])) {
      if (!lowerKeys[b].has(key.toLowerCase())) fail(`키 불일치: ${key} 가 ${a}에만 있음`);
    }
  }
  if (messages.ko.locale_code?.message !== "ko") fail("ko locale_code 는 ko 여야 함");
  if (messages.en.locale_code?.message !== "en") fail("en locale_code 는 en 이어야 함");

  // 2. manifest: __MSG_*__ 키 존재, default_locale ko, 문자열 값 한글 0
  for (const rel of MANIFESTS) {
    const manifest = readJson(path.join(root, rel));
    if ((rel === "manifest.json" || rel === "manifests/manifest.base.json") && manifest.default_locale !== "ko") {
      fail(`${rel}: default_locale 이 ko 가 아님`);
    }
    for (const [at, value] of collectStrings(manifest, "", [])) {
      for (const match of value.matchAll(/__MSG_([A-Za-z0-9_@]+)__/g)) {
        for (const lang of LOCALES) {
          if (!lowerKeys[lang].has(match[1].toLowerCase())) fail(`${rel} ${at}: ${lang}에 키 없음 ${match[1]}`);
        }
      }
      if (HANGUL.test(value)) fail(`${rel} ${at}: manifest 값에 한글 "${value}"`);
    }
  }

  // 3. en 값 한글 0건
  for (const [key, entry] of Object.entries(messages.en)) {
    for (const [at, value] of collectStrings(entry, key, [])) {
      if (HANGUL.test(value)) fail(`[en] ${at}: 한글 포함 "${value}"`);
    }
  }

  // 4. en error_<code> = 웹 영어 오류 표, error_default = 웹 영어 기본 문구
  const webErrors = readJson(webErrorsFile);
  for (const [code, text] of Object.entries(webErrors)) {
    if (WEB_ONLY_CODES.has(code)) continue;
    const key = `error_${code}`;
    if (!messages.en[key]) fail(`[en] ${key} 없음(웹 영어 오류 표에 있음)`);
    else if (messages.en[key].message !== text) fail(`[en] ${key} 가 웹 영어 오류 표와 다름: "${messages.en[key].message}" ≠ "${text}"`);
  }
  for (const key of Object.keys(messages.en)) {
    const code = key.match(/^error_([A-Z0-9]+)$/)?.[1];
    if (code && !(code in webErrors)) fail(`[en] ${key}: 웹 영어 오류 표에 없는 code`);
  }
  const webDefault = readJson(webDefaultFile).default;
  if (messages.en.error_default?.message !== webDefault) fail(`[en] error_default 가 웹 영어 기본 문구와 다름: "${messages.en.error_default?.message}" ≠ "${webDefault}"`);

  // 5. 문구 상한(명세 3.1절): label 7자, status·error 80자
  const en = Object.fromEntries(Object.entries(messages.en).map(([k, v]) => [k, v.message]));
  for (const [key, text] of Object.entries(en)) {
    const kind = key.startsWith("label_") ? "label" : key.startsWith("status_") ? "status" : key.startsWith("error_") ? "error" : null;
    if (kind && length(text) > LIMITS[kind]) fail(`[en] ${key}: ${length(text)}자 > ${LIMITS[kind]}자 "${text}"`);
  }

  // 6. 합성 문구 2종(설계 8절): 가장 긴 앞 문구 + 공백 + 덧붙임 ≤ 110자
  const longest = (keys) => keys.filter((k) => en[k] !== undefined).sort((a, b) => length(en[b]) - length(en[a]))[0];
  const composites = [];
  for (const [suffixKey, headKeys] of [
    ["status_suffix_keep_folder", Object.keys(en).filter((k) => k.startsWith("error_"))],
    ["status_suffix_folder_refresh", ["status_saved", "status_already_saved"]]
  ]) {
    const head = longest(headKeys);
    if (!head || en[suffixKey] === undefined) {
      fail(`합성 문구 키 없음: ${suffixKey}`);
      continue;
    }
    const text = `${en[head]} ${en[suffixKey]}`;
    composites.push({ head, suffix: suffixKey, length: length(text), text });
    if (length(text) > LIMITS.composite) fail(`[en] 합성 ${head} + ${suffixKey}: ${length(text)}자 > ${LIMITS.composite}자`);
  }

  // 7. 확장 소스 한글 0건(주석 제외, CSS 제외 — 설계 4.3절 S5)
  const sourceFiles = listFiles(path.join(root, "src"), [".js", ".html"]);
  for (const file of sourceFiles) {
    const kind = file.endsWith(".html") ? "html" : "js";
    const stripped = stripComments(readFileSync(file, "utf8"), kind);
    stripped.split("\n").forEach((line, index) => {
      if (HANGUL.test(line)) fail(`소스 한글: ${path.relative(root, file)} (주석 제외 후 ${index + 1}번째 줄) ${line.trim()}`);
    });
  }

  return {
    errors,
    summary: {
      keys: Object.keys(messages.en).length,
      sourceFiles: sourceFiles.map((f) => path.relative(root, f)),
      longestStatus: longest(Object.keys(en).filter((k) => k.startsWith("status_"))),
      longestError: longest(Object.keys(en).filter((k) => k.startsWith("error_"))),
      composites
    }
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const frontend = path.join(root, "..", "frontend", "src", "i18n");
  const { errors, summary } = checkLocales({
    root,
    webErrorsFile: path.join(frontend, "api-errors.en.json"),
    webDefaultFile: path.join(frontend, "messages", "en", "errors.json")
  });
  const en = readJson(path.join(root, "_locales", "en", "messages.json"));
  console.log(`키 ${summary.keys}개(ko/en 같음), 소스 검사 파일 ${summary.sourceFiles.length}개: ${summary.sourceFiles.join(", ")}`);
  console.log(`가장 긴 en status: ${summary.longestStatus} ${length(en[summary.longestStatus].message)}자 / error: ${summary.longestError} ${length(en[summary.longestError].message)}자`);
  for (const c of summary.composites) console.log(`합성 ${c.head} + ${c.suffix} = ${c.length}자: ${c.text}`);
  if (errors.length) {
    console.error(`실패 ${errors.length}건`);
    for (const e of errors) console.error(`- ${e}`);
    process.exit(1);
  }
  console.log("check-locales 통과");
}
