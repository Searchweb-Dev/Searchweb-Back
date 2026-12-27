/**
 * head 인라인 스크립트 시험 (설계 3.4절 1번, 명세 2.1절, D-09)
 * - 스크립트 문자열을 jsdom에서 실행하고 location.replace 이동 주소·횟수와 html lang을 확인한다.
 */
import { buildBootScript } from './bootScript';
import { LOCALE_STORAGE_KEY } from './config';

type Loc = { pathname: string; search: string; hash: string };

function run(loc: Loc, opts: { stored?: string | null; blocked?: boolean; languages?: string[] } = {}) {
  const replace = jest.fn();
  const storage = {
    getItem: (key: string) => {
      if (opts.blocked) throw new Error('blocked');
      return key === LOCALE_STORAGE_KEY ? opts.stored ?? null : null;
    },
  };
  const navigatorLike = { languages: opts.languages ?? ['ko-KR'], language: (opts.languages ?? ['ko-KR'])[0] };
  const html = { lang: 'ko' };
  const documentLike = { documentElement: html };
  const locationLike = { ...loc, replace };
  // 스크립트는 전역 이름(location·localStorage·navigator·document)만 쓴다
  const fn = new Function('location', 'localStorage', 'navigator', 'document', buildBootScript());
  fn(locationLike, storage, navigatorLike, documentLike);
  return { replace, lang: html.lang };
}

describe('저장값과 공개 주소 언어가 다르면 대응 주소로 이동(쿼리·# 유지)', () => {
  test('저장값 en + /#features → /en#features', () => {
    const r = run({ pathname: '/', search: '', hash: '#features' }, { stored: 'en' });
    expect(r.replace).toHaveBeenCalledTimes(1);
    expect(r.replace).toHaveBeenCalledWith('/en#features');
  });

  test('저장값 en + 로그인 실패 복귀 쿼리 유지', () => {
    const r = run({ pathname: '/login', search: '?error=true&message=%EC%8B%A4', hash: '' }, { stored: 'en' });
    expect(r.replace).toHaveBeenCalledWith('/en/login?error=true&message=%EC%8B%A4');
  });

  test('저장값 ko + /en/login → /login', () => {
    const r = run({ pathname: '/en/login', search: '', hash: '' }, { stored: 'ko' });
    expect(r.replace).toHaveBeenCalledWith('/login');
  });

  test('저장값 ko + /en/ (끝 슬래시) → /', () => {
    const r = run({ pathname: '/en/', search: '?a=1', hash: '' }, { stored: 'ko' });
    expect(r.replace).toHaveBeenCalledWith('/?a=1');
  });
});

describe('이동이 없을 때 html lang', () => {
  test.each([
    // [주소, 저장값, 브라우저, lang]
    ['/', null, ['en-US'], 'ko'],
    ['/login', 'ko', ['en-US'], 'ko'],
    ['/en', null, ['ko-KR'], 'en'],
    ['/en/login', 'en', ['ko-KR'], 'en'],
    ['/my-links', null, ['en-US'], 'en'],
    ['/my-links', null, ['ja-JP'], 'ko'],
    ['/my-links', 'ko', ['en-US'], 'ko'],
    ['/dashboard', 'en', ['ko-KR'], 'en'],
    ['/auth/callback', 'xx', ['en-GB'], 'en'],
  ] as Array<[string, string | null, string[], string]>)('%s 저장값 %s 브라우저 %j → %s', (pathname, stored, languages, lang) => {
    const r = run({ pathname, search: '', hash: '' }, { stored, languages });
    expect(r.replace).not.toHaveBeenCalled();
    expect(r.lang).toBe(lang);
  });

  test('저장소 차단이면 브라우저 언어로 정하고 오류 없이 끝', () => {
    const r = run({ pathname: '/my-links', search: '', hash: '' }, { blocked: true, languages: ['en-US'] });
    expect(r.replace).not.toHaveBeenCalled();
    expect(r.lang).toBe('en');
  });

  test('단순 방문은 이동 없음(저장값 없음 + 영어 브라우저 + /)', () => {
    const r = run({ pathname: '/', search: '', hash: '' }, { languages: ['en-US'] });
    expect(r.replace).not.toHaveBeenCalled();
  });
});
