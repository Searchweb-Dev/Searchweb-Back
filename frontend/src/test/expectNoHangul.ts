/**
 * 시험 도우미: 렌더 결과 한국어 잔존 검사 (설계 4.3절 S3)
 * - 보이는 글자(textContent), placeholder, title, alt, 탭 제목(document.title)에서 한글을 찾는다.
 * - aria-label·낭독 전용 문구는 판정 대상이 아니다(명세 2.3절).
 */
const HANGUL = /[\u1100-\u11FF\u3130-\u318F\uAC00-\uD7A3]/;

export function findHangul(container: Element, options: { allow?: string[]; includeDocumentTitle?: boolean } = {}): string[] {
  const allow = options.allow ?? [];
  const strip = (text: string) => allow.reduce((acc, word) => acc.split(word).join(''), text);
  const found: string[] = [];

  const text = strip(container.textContent ?? '');
  if (HANGUL.test(text)) found.push(`text: ${text.trim().slice(0, 120)}`);

  container.querySelectorAll('[placeholder],[title],[alt]').forEach((el) => {
    for (const attr of ['placeholder', 'title', 'alt']) {
      const value = el.getAttribute(attr);
      if (value && HANGUL.test(strip(value))) found.push(`${attr}: ${value}`);
    }
  });

  if (options.includeDocumentTitle && HANGUL.test(strip(document.title))) {
    found.push(`document.title: ${document.title}`);
  }
  return found;
}

export function expectNoHangul(container: Element, options: { allow?: string[]; includeDocumentTitle?: boolean } = {}) {
  expect(findHangul(container, options)).toEqual([]);
}
