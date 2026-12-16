/**
 * 공개 화면 메타·SEO 시험 (설계 3.10절, Q-04, AC-05a~d — 단위 ②)
 * - createPageMetadata 기존 호출 출력 무변경, `/` 한국어 메타는 기준선 그대로 + hreflang 3개
 * - `/en`·`/en/login` 영어 메타, JSON-LD, sitemap
 * - 한국어 OG·Twitter 이미지 명시 참조(Q-04)와 이미지 원본 무변경 확인
 */
import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import path from 'path';
import type { Metadata } from 'next';
import { createPageMetadata, KO_LANDING_IMAGES } from './metadata';
import { buildLandingJsonLd } from './landingJsonLd';
import { metadata as koLandingMetadata } from '@/app/(ko)/page';
import { metadata as koLoginMetadata } from '@/app/(ko)/login/layout';
import { metadata as enLandingMetadata } from '@/app/(en)/en/page';
import { metadata as enLoginMetadata } from '@/app/(en)/en/login/layout';
import sitemap from '@/app/sitemap';

const HANGUL = /[\u1100-\u11FF\u3130-\u318F\uAC00-\uD7A3]/;
const SITE = 'https://relink.ai.kr';

describe('createPageMetadata 기존 호출은 출력 무변경', () => {
  test('locale·alternates·images 인자 없이 부르면 기존 객체 그대로', () => {
    const result = createPageMetadata({ title: 'T', description: 'D', path: '/x' });
    expect(result).toEqual({
      metadataBase: new URL(SITE),
      title: 'T',
      description: 'D',
      keywords: undefined,
      alternates: { canonical: `${SITE}/x` },
      openGraph: {
        type: 'website',
        locale: 'ko_KR',
        url: `${SITE}/x`,
        siteName: 'ReLink',
        title: 'T | ReLink',
        description: 'D',
      },
      twitter: { card: 'summary_large_image', title: 'T | ReLink', description: 'D' },
      robots: { index: true, follow: true },
    });
  });

  test('/login 한국어 메타는 기준선(b2d07fe) 값 그대로', () => {
    expect(koLoginMetadata).toEqual({
      metadataBase: new URL(SITE),
      title: '로그인',
      description: 'ReLink에 로그인하고 AI 링크 관리 서비스를 시작하세요.',
      keywords: undefined,
      alternates: { canonical: `${SITE}/login` },
      openGraph: {
        type: 'website',
        locale: 'ko_KR',
        url: `${SITE}/login`,
        siteName: 'ReLink',
        title: '로그인 | ReLink',
        description: 'ReLink에 로그인하고 AI 링크 관리 서비스를 시작하세요.',
      },
      twitter: {
        card: 'summary_large_image',
        title: '로그인 | ReLink',
        description: 'ReLink에 로그인하고 AI 링크 관리 서비스를 시작하세요.',
      },
      robots: { index: false, follow: true },
    });
  });
});

describe('/ 한국어 메타 (기준선 + hreflang 3개, Q-04 이미지 명시 참조)', () => {
  const m = koLandingMetadata as Metadata & { openGraph: Record<string, unknown>; twitter: Record<string, unknown> };

  test('제목·설명·키워드·canonical·og:locale은 기준선 값', () => {
    expect(m.title).toEqual({ absolute: 'ReLink - AI 링크 관리 서비스' });
    expect(m.description).toBe('흩어진 링크를 AI로 분류하고, 폴더·태그 검색으로 원하는 링크를 빠르게 다시 찾으세요.');
    expect(m.keywords).toEqual(['링크 관리', '링크 관리 도구', 'AI 링크 관리', '북마크 관리', '북마크 정리']);
    expect(m.alternates?.canonical).toBe(`${SITE}/`);
    expect(m.openGraph.locale).toBe('ko_KR');
    expect(m.openGraph).not.toHaveProperty('alternateLocale');
    expect(m.robots).toEqual({ index: true, follow: true });
  });

  test('hreflang ko→/, en→/en, x-default→/', () => {
    expect(m.alternates?.languages).toEqual({ ko: `${SITE}/`, en: `${SITE}/en`, 'x-default': `${SITE}/` });
  });

  test('OG·Twitter 이미지는 기존 주소(/opengraph-image·/twitter-image)와 기준선 해시 쿼리를 명시 참조', () => {
    expect(m.openGraph.images).toEqual([
      { alt: 'ReLink AI 북마크 관리 서비스', type: 'image/png', url: '/opengraph-image?a3bad8847b792b37', width: 1200, height: 630 },
    ]);
    expect(m.twitter.images).toEqual([
      { alt: 'ReLink AI 북마크 관리 서비스', type: 'image/png', url: '/twitter-image?e4f3dcb5b573885a', width: 1200, height: 630 },
    ]);
    // 기준선 HTML의 meta 순서(alt → type → url → width → height)와 같은 키 순서
    expect(Object.keys(KO_LANDING_IMAGES.openGraph[0])).toEqual(['alt', 'type', 'url', 'width', 'height']);
  });

  test('해시 쿼리는 이미지 원본이 b2d07fe와 같을 때만 유효 — 원본을 바꾸면 이 시험이 실패해 쿼리 갱신을 알린다', () => {
    const appDir = path.join(__dirname, '..', '..', 'app');
    const sha = (file: string) => createHash('sha256').update(readFileSync(path.join(appDir, file))).digest('hex');
    expect(sha('opengraph-image.tsx')).toBe('554f753bc7dc87bb7af273125b14eac55720c860bf3dad1efe45819f417512bf');
    expect(sha('twitter-image.tsx')).toBe('60e0626d90089e0685fe12b8daba92231ed63c57bd10b8d5f2346adf99136434');
    expect(readFileSync(path.join(appDir, 'opengraph-image.tsx'), 'utf8')).toContain(
      `export const alt = "${KO_LANDING_IMAGES.openGraph[0].alt}";`,
    );
  });

  test('JSON-LD 한국어는 기존 그대로(ko-KR)', () => {
    expect(buildLandingJsonLd('ko')).toEqual({
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebSite',
          '@id': `${SITE}/#website`,
          name: 'ReLink',
          url: `${SITE}/`,
          inLanguage: 'ko-KR',
          description: '폴더, 태그, 검색과 AI 분류를 제공하는 링크 관리 서비스',
        },
        {
          '@type': 'SoftwareApplication',
          '@id': `${SITE}/#application`,
          name: 'ReLink',
          url: `${SITE}/`,
          applicationCategory: 'ProductivityApplication',
          operatingSystem: 'Web',
          inLanguage: 'ko-KR',
          description: '흩어진 업무자료와 링크를 저장하고 폴더, 태그, 검색으로 관리하는 AI 링크 관리 웹 애플리케이션',
        },
      ],
    });
  });
});

describe('/en 영어 메타 (AC-05a~c)', () => {
  const m = enLandingMetadata as Metadata & { openGraph: Record<string, unknown>; twitter: Record<string, unknown> };

  test('한글 0건', () => {
    expect(JSON.stringify(m)).not.toMatch(HANGUL);
  });

  test('영어 제목·canonical·hreflang 3개·og:locale en_US + 대체 ko_KR', () => {
    expect(m.title).toEqual({ absolute: 'ReLink - AI Link Management Service' });
    expect(typeof m.description).toBe('string');
    expect(m.alternates?.canonical).toBe(`${SITE}/en`);
    expect(m.alternates?.languages).toEqual({ ko: `${SITE}/`, en: `${SITE}/en`, 'x-default': `${SITE}/` });
    expect(m.openGraph.locale).toBe('en_US');
    expect(m.openGraph.alternateLocale).toEqual(['ko_KR']);
    expect(m.openGraph.url).toBe(`${SITE}/en`);
    expect(m.robots).toEqual({ index: true, follow: true });
    // 영어 이미지는 app/(en)/en/opengraph-image.tsx 파일 규칙으로 자동 연결
    expect(m.openGraph).not.toHaveProperty('images');
  });

  test('JSON-LD 두 항목 inLanguage en, 영어 설명', () => {
    const ld = buildLandingJsonLd('en') as { '@graph': Array<Record<string, string>> };
    expect(ld['@graph'].map((g) => g.inLanguage)).toEqual(['en', 'en']);
    expect(ld['@graph'].map((g) => g.url)).toEqual([`${SITE}/en`, `${SITE}/en`]);
    expect(JSON.stringify(ld)).not.toMatch(HANGUL);
  });
});

describe('/en/login 영어 메타', () => {
  const m = enLoginMetadata as Metadata & { openGraph: Record<string, unknown> };

  test('한글 0건, noindex·follow, canonical /en/login, hreflang 없음(기획 R-03), og:locale en_US', () => {
    expect(JSON.stringify(m)).not.toMatch(HANGUL);
    expect(m.robots).toEqual({ index: false, follow: true });
    expect(m.alternates).toEqual({ canonical: `${SITE}/en/login` });
    expect(m.openGraph.locale).toBe('en_US');
    expect(m.openGraph).not.toHaveProperty('alternateLocale');
    expect(m.title).toBe('Log in');
  });
});

describe('sitemap (AC-05d)', () => {
  test('/ 와 /en 두 항목, 각 항목에 언어 대체 주소', () => {
    const entries = sitemap();
    expect(entries.map((e) => e.url)).toEqual([`${SITE}/`, `${SITE}/en`]);
    for (const entry of entries) {
      expect(entry.alternates).toEqual({ languages: { ko: `${SITE}/`, en: `${SITE}/en` } });
      expect(entry.changeFrequency).toBe('weekly');
      expect(entry.priority).toBe(1);
    }
  });
});
