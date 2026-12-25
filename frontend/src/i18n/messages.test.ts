/**
 * 메시지 ICU 인자 이름 일치 시험 (설계 3.8절, 11.1절 — 키 집합은 messages.check.ts 타입 단언으로만 검사)
 */
import { koMessages } from './messages';
import { enMessages } from './messages/en';

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') out[path] = v;
    else Object.assign(out, flatten(v, path));
  }
  return out;
}

/** ICU 메시지에서 인자 이름 집합 추출(plural/select 옵션 본문은 다시 텍스트로 해석) */
function icuArguments(message: string): Set<string> {
  const args = new Set<string>();
  let i = 0;

  function skipSpaces() {
    while (i < message.length && /\s/.test(message[i])) i += 1;
  }

  function readUntil(stop: RegExp): string {
    const start = i;
    while (i < message.length && !stop.test(message[i])) i += 1;
    return message.slice(start, i).trim();
  }

  function parseText(untilClose: boolean) {
    while (i < message.length) {
      const c = message[i];
      if (c === "'" && message[i + 1] === "'") {
        i += 2; // '' = 아포스트로피 글자
      } else if (c === "'" && /[{}#|]/.test(message[i + 1] ?? '')) {
        // ICU 규칙: 아포스트로피는 특수 문자({ } # |) 앞에서만 인용을 시작한다(그 밖은 글자 그대로, 예: Couldn't)
        const end = message.indexOf("'", i + 2);
        i = end === -1 ? message.length : end + 1;
      } else if (c === '{') {
        i += 1;
        parseArgument();
      } else if (c === '}' && untilClose) {
        i += 1;
        return;
      } else {
        i += 1;
      }
    }
  }

  function parseArgument() {
    skipSpaces();
    const name = readUntil(/[,}]/);
    args.add(name);
    if (message[i] === '}') {
      i += 1;
      return;
    }
    i += 1; // ','
    const type = readUntil(/[,}]/);
    if (message[i] === '}') {
      i += 1;
      return;
    }
    i += 1; // ','
    if (type === 'plural' || type === 'select' || type === 'selectordinal') {
      while (i < message.length) {
        skipSpaces();
        if (message[i] === '}') {
          i += 1;
          return;
        }
        readUntil(/[{\s]/); // 옵션 키(one, other, =0, offset:1 등)
        skipSpaces();
        if (message[i] === '{') {
          i += 1;
          parseText(true);
        }
      }
    } else {
      // number·date 스타일 인자: 닫는 괄호까지 건너뜀
      let depth = 1;
      while (i < message.length && depth > 0) {
        if (message[i] === '{') depth += 1;
        if (message[i] === '}') depth -= 1;
        i += 1;
      }
    }
  }

  parseText(false);
  return args;
}

test('icuArguments 파서 자체 확인', () => {
  expect([...icuArguments('{count, plural, one {# link} other {# links}}')]).toEqual(['count']);
  expect([...icuArguments('+{count, number} more {count, plural, one {day} other {days}}')]).toEqual(['count']);
  expect([...icuArguments('{weekday} · {count, plural, one {# link} other {# links}}')].sort()).toEqual(['count', 'weekday']);
  expect([...icuArguments('Hello')]).toEqual([]);
});

test('같은 키의 ko·en ICU 인자 이름 집합이 같다', () => {
  const ko = flatten(koMessages as unknown as Tree);
  const en = flatten(enMessages as unknown as Tree);
  const mismatches: string[] = [];
  for (const key of Object.keys(ko)) {
    if (!(key in en)) continue; // 키 집합은 타입 단언(messages.check.ts)이 검사
    const a = [...icuArguments(ko[key])].sort().join(',');
    const b = [...icuArguments(en[key])].sort().join(',');
    if (a !== b) mismatches.push(`${key}: ko[${a}] en[${b}]`);
  }
  expect(mismatches).toEqual([]);
});
