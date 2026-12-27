#!/usr/bin/env node
/**
 * 영어 공개 화면 정적 산출물 한국어 잔존 검사 (설계 4.3절 S2, AC-13a)
 * - 대상: out/en.html, out/en.txt, out/en/** 의 .html·.txt(RSC 데이터)
 * - 태그·메타·JSON-LD·RSC 데이터를 포함한 파일 전체에서 한글을 찾고, 허용 목록(전환 버튼 "한국어")은 뺀다.
 * 사용: node scripts/check-hangul-static.mjs [out 폴더, 기본 out]
 */
import fs from 'node:fs';
import path from 'node:path';

const HANGUL = /[\u1100-\u11FF\u3130-\u318F\uAC00-\uD7A3]+/g;
const ALLOW = ['한국어'];

const outDir = path.resolve(process.argv[2] ?? 'out');

function collect(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return collect(full);
    return /\.(html|txt)$/.test(entry.name) ? [full] : [];
  });
}

const targets = [path.join(outDir, 'en.html'), path.join(outDir, 'en.txt'), ...collect(path.join(outDir, 'en'))].filter(
  (file) => fs.existsSync(file),
);

if (!targets.some((file) => file.endsWith(`${path.sep}en.html`)) || !targets.some((file) => file.endsWith(path.join('en', 'login.html')))) {
  console.error('[S2] en.html 또는 en/login.html 이 없습니다:', outDir);
  process.exit(2);
}

let failures = 0;
for (const file of targets) {
  let text = fs.readFileSync(file, 'utf8');
  const allowed = ALLOW.reduce((count, word) => count + text.split(word).length - 1, 0);
  for (const word of ALLOW) text = text.split(word).join('');
  const found = text.match(HANGUL) ?? [];
  const rel = path.relative(outDir, file);
  if (found.length > 0) {
    failures += found.length;
    console.log(`FAIL ${rel}: 한글 ${found.length}건 ${JSON.stringify([...new Set(found)].slice(0, 10))}`);
  } else {
    console.log(`ok   ${rel}: 한글 0건 (허용 "${ALLOW.join(',')}" ${allowed}건)`);
  }
}

console.log(`[S2] 검사 파일 ${targets.length}개, 허용 목록 밖 한글 ${failures}건`);
process.exit(failures > 0 ? 1 : 0);
