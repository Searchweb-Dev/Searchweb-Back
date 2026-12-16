/**
 * 언어 결정 규칙 시험 (명세 2.1절, 설계 3.3절)
 * - 저장값 × 브라우저 언어 × 주소 표, 주소 함수
 */
import {
  browserLocale,
  homePath,
  isLandingPath,
  isLoginPath,
  localeFromPublicPath,
  loginPath,
  parseLocale,
  publicPathFor,
  readStoredLocale,
  resolveClientLocale,
  LOCALE_STORAGE_KEY,
} from './config';

function setBrowserLanguages(languages: string[] | undefined, language = languages?.[0] ?? '') {
  Object.defineProperty(window.navigator, 'languages', { value: languages, configurable: true });
  Object.defineProperty(window.navigator, 'language', { value: language, configurable: true });
}

afterEach(() => {
  window.localStorage.clear();
  jest.restoreAllMocks();
  setBrowserLanguages(['ko-KR'], 'ko-KR');
});

describe('browserLocale', () => {
  test.each([
    [['en-US', 'ko'], 'en'],
    [['en-GB'], 'en'],
    [['EN'], 'en'],
    [['ko-KR', 'en-US'], 'ko'],
    [['ja-JP', 'en-US'], 'ko'],
    [[], 'ko'],
    [undefined, 'ko'],
  ])('%j → %s', (languages, expected) => {
    expect(browserLocale(languages as string[] | undefined)).toBe(expected);
  });
});

describe('parseLocale / readStoredLocale', () => {
  test('ko·en 외 값은 null', () => {
    expect(parseLocale('ko')).toBe('ko');
    expect(parseLocale('en')).toBe('en');
    expect(parseLocale('EN')).toBeNull();
    expect(parseLocale('fr')).toBeNull();
    expect(parseLocale(null)).toBeNull();
  });

  test('저장소 차단(예외) → null', () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(readStoredLocale()).toBeNull();
  });
});

describe('resolveClientLocale: 저장값 → 브라우저 언어', () => {
  const stored = [null, 'ko', 'en', 'xx', 'blocked'] as const;
  const browsers: Array<[string[] | undefined, 'ko' | 'en']> = [
    [['en-US'], 'en'],
    [['en-GB'], 'en'],
    [['ko-KR'], 'ko'],
    [['ja-JP'], 'ko'],
    [undefined, 'ko'],
  ];

  for (const s of stored) {
    for (const [langs, browserResult] of browsers) {
      const expected = s === 'ko' || s === 'en' ? s : browserResult;
      test(`저장값 ${s} × 브라우저 ${JSON.stringify(langs)} → ${expected}`, () => {
        setBrowserLanguages(langs);
        if (s === 'blocked') {
          jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
            throw new Error('blocked');
          });
        } else if (s !== null) {
          window.localStorage.setItem(LOCALE_STORAGE_KEY, s);
        }
        expect(resolveClientLocale()).toBe(expected);
      });
    }
  }
});

describe('공개 주소', () => {
  test.each([
    ['/', 'ko'],
    ['/login', 'ko'],
    ['/login/', 'ko'],
    ['/en', 'en'],
    ['/en/', 'en'],
    ['/en/login', 'en'],
    ['/my-links', null],
    ['/auth/callback', null],
    ['/en/unknown', null],
  ])('localeFromPublicPath(%s) = %s', (path, expected) => {
    expect(localeFromPublicPath(path)).toBe(expected);
  });

  test('대응 주소', () => {
    expect(publicPathFor('/', 'en')).toBe('/en');
    expect(publicPathFor('/en', 'ko')).toBe('/');
    expect(publicPathFor('/login', 'en')).toBe('/en/login');
    expect(publicPathFor('/en/login', 'ko')).toBe('/login');
    expect(publicPathFor('/en/login', 'en')).toBe('/en/login');
    expect(publicPathFor('/my-links', 'en')).toBe('/en');
  });

  test('로그인·홈 주소와 화면 판정', () => {
    expect(loginPath('ko')).toBe('/login');
    expect(loginPath('en')).toBe('/en/login');
    expect(homePath('ko')).toBe('/');
    expect(homePath('en')).toBe('/en');
    expect(isLoginPath('/login')).toBe(true);
    expect(isLoginPath('/en/login')).toBe(true);
    expect(isLoginPath('/en')).toBe(false);
    expect(isLandingPath('/')).toBe(true);
    expect(isLandingPath('/en')).toBe(true);
    expect(isLandingPath('/en/login')).toBe(false);
  });
});
