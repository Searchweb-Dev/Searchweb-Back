/**
 * 공개 화면 SEO 문구 (설계 3.10절)
 * - 서버 메타·JSON-LD·OG 이미지에서만 쓰므로 화면 메시지(클라이언트 번들)와 분리한다.
 * - 한국어 값은 기준선(b2d07fe) 문구 그대로. 두 언어 구조는 SeoCopy 타입으로 맞춘다.
 */
import type { AppLocale } from './config';

export interface SeoCopy {
  landing: {
    title: string;
    absoluteTitle: string;
    description: string;
    keywords: string[];
    websiteDescription: string;
    appDescription: string;
  };
  login: {
    title: string;
    description: string;
  };
  ogImage: {
    alt: string;
    line1: string;
    line2: string;
  };
}

export const SEO_COPY: Record<AppLocale, SeoCopy> = {
  ko: {
    landing: {
      title: 'AI 링크 관리 서비스',
      absoluteTitle: 'ReLink - AI 링크 관리 서비스',
      description: '흩어진 링크를 AI로 분류하고, 폴더·태그 검색으로 원하는 링크를 빠르게 다시 찾으세요.',
      keywords: ['링크 관리', '링크 관리 도구', 'AI 링크 관리', '북마크 관리', '북마크 정리'],
      websiteDescription: '폴더, 태그, 검색과 AI 분류를 제공하는 링크 관리 서비스',
      appDescription: '흩어진 업무자료와 링크를 저장하고 폴더, 태그, 검색으로 관리하는 AI 링크 관리 웹 애플리케이션',
    },
    login: {
      title: '로그인',
      description: 'ReLink에 로그인하고 AI 링크 관리 서비스를 시작하세요.',
    },
    ogImage: {
      alt: 'ReLink AI 북마크 관리 서비스',
      line1: '흩어진 링크를 한곳에,',
      line2: 'AI 링크 관리 서비스 ReLink',
    },
  },
  en: {
    landing: {
      title: 'AI Link Management Service',
      absoluteTitle: 'ReLink - AI Link Management Service',
      description: 'Sort scattered links with AI and quickly find them again with folder and tag search.',
      keywords: ['link management', 'link management tool', 'AI link management', 'bookmark manager', 'bookmark organizer'],
      websiteDescription: 'Link management service with folders, tags, search, and AI sorting',
      appDescription: 'AI link management web app for saving work resources and links and managing them with folders, tags, and search',
    },
    login: {
      title: 'Log in',
      description: 'Log in to ReLink and start managing your links with AI.',
    },
    ogImage: {
      alt: 'ReLink AI bookmark management service',
      line1: 'All your links in one place,',
      line2: 'ReLink, AI link management',
    },
  },
};
