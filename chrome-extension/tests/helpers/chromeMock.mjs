// 시험용 확장 API 대역: chrome.i18n.getMessage는 _locales/<lang>/messages.json을 크롬 규칙대로 읽는다.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

export function readMessages(lang) {
  return JSON.parse(readFileSync(path.join(root, "_locales", lang, "messages.json"), "utf8"));
}

// 크롬 getMessage 규칙: 이름 대소문자 무시, 자리표시자 $name$ → placeholders.content($1…), 없는 이름은 ""
export function makeGetMessage(messages) {
  const byLower = new Map(Object.entries(messages).map(([key, value]) => [key.toLowerCase(), value]));
  return (name, substitutions) => {
    const entry = byLower.get(String(name).toLowerCase());
    if (!entry) return "";
    const subs = substitutions === undefined ? [] : Array.isArray(substitutions) ? substitutions : [substitutions];
    const fillPositional = (text) => text.replace(/\$(\d)/g, (_, n) => String(subs[Number(n) - 1] ?? ""));
    const placeholders = Object.fromEntries(
      Object.entries(entry.placeholders ?? {}).map(([key, value]) => [key.toLowerCase(), fillPositional(value.content)])
    );
    return entry.message
      .replace(/\$([A-Za-z0-9_@]+)\$/g, (whole, key) => placeholders[key.toLowerCase()] ?? whole)
      .replace(/\$\$/g, "$");
  };
}

export function installChrome() {
  const store = {};
  const chrome = {
    runtime: { lastError: undefined },
    i18n: { getMessage: () => "" },
    storage: {
      local: {
        get(defaults, callback) {
          const result = {};
          for (const [key, value] of Object.entries(defaults ?? {})) result[key] = key in store ? store[key] : value;
          callback(result);
        },
        set(values, callback) {
          Object.assign(store, values);
          callback?.();
        },
        remove(keys, callback) {
          for (const key of [].concat(keys)) delete store[key];
          callback?.();
        }
      }
    },
    identity: { getRedirectURL: (p) => `https://ext.example/${p}` },
    tabs: { query: (_q, callback) => callback([]) }
  };
  globalThis.chrome = chrome;
  return {
    chrome,
    store,
    useLocale(lang) {
      chrome.i18n.getMessage = makeGetMessage(readMessages(lang));
    }
  };
}
