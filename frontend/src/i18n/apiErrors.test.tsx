/**
 * 서버 오류 문구 시험 (명세 2.6절·부록 A, 설계 5절, AC-07a~d — 단위 ⑤)
 * - en: code별 영어 문구, 모르는 code·code 없음·JSON 아님·네트워크 끊김은 영어 기본 문구 하나
 * - ko: 지금처럼 서버 message(없으면 기존 한국어 기본 문구)
 * - 백엔드 ErrorCode 목록(관리자 2개 제외)과 영어 문구 표의 code 집합이 같다
 */
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useMutation } from '@tanstack/react-query';
import { ApiError, fetchClient, getApiErrorMessage } from '@/lib/api/fetchClient';
import { QueryProvider } from '@/components/providers/QueryProvider';
import { resetLocaleStoreForTest, setActiveLocale } from './localeStore';
import { translateApiError } from './apiErrors';
import apiErrorsEn from './api-errors.en.json';
import { enMessages } from './messages/en';
import { koMessages, loadMessages } from './messages';

/** 명세 v0.2.1 부록 A 영어 문구(34개) + 화면이 만드는 AUTH_EXPIRED(설계 5절) */
const SPEC_EN: Record<string, string> = {
  C001: 'Please log in to continue.',
  C002: 'Please check your input and try again.',
  C003: "We couldn't find what you requested.",
  C004: "This request isn't supported.",
  C006: 'Something went wrong on our side. Please try again.',
  A001: 'Please log in to continue.',
  A002: 'Your session has expired. Please log in again.',
  A003: 'Your session is invalid. Please log in again.',
  A004: 'Your session has ended. Please log in again.',
  A005: "You don't have permission to do this.",
  A006: 'The login link is invalid. Please try again.',
  A007: "This login method isn't supported.",
  A008: 'This account has been restricted.',
  A500: "We couldn't log you in. Please try again.",
  M001: "We couldn't complete login. Please try again.",
  F001: 'Folder not found.',
  F002: 'A folder with this name already exists.',
  F003: "You can't access this folder.",
  F004: 'Please enter a valid folder name.',
  F005: "This folder can't be moved there.",
  F006: 'This folder still has folders or links in it.',
  F007: "The Unsorted folder can't be deleted or moved.",
  F008: "The Unsorted folder couldn't be created because of a name conflict.",
  F009: "This folder can't be pinned.",
  F010: 'Please check your input and try again.',
  B001: 'This link is already saved.',
  B002: 'Link not found.',
  B003: "You don't have permission to change this link.",
  B004: 'Please choose a valid folder.',
  B005: 'Titles can be up to 255 characters.',
  T001: 'Tag not found.',
  T002: "You don't have permission to access this tag.",
  T003: 'Tags can be up to 50 characters.',
  T004: 'This tag name is already in use.',
  LA001: 'Please enter a valid URL.',
  LA002: "We couldn't load this page.",
  LA003: 'AI analysis is unavailable right now.',
  LA004: "We couldn't read the AI result. Please try again.",
  LA005: "This address can't be analyzed.",
  D001: "This date range isn't available.",
  D002: "Couldn't load more links. Please try again.",
  D003: 'Please check your request and try again.',
  AUTH_EXPIRED: 'Your session has expired. Please log in again.',
};
const EN_DEFAULT = 'Something went wrong. Please try again in a moment.';
const KO_DEFAULT = '요청 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.';
const HANGUL = /[\u1100-\u11FF\u3130-\u318F\uAC00-\uD7A3]/;

// 영어 문구 표는 영어 조각을 받을 때 등록된다(모듈 부수 효과 아님)
beforeAll(async () => { await loadMessages('en'); });
beforeEach(() => resetLocaleStoreForTest());

describe('영어 문구 표 (AC-07a)', () => {
  test('부록 A 34개 + AUTH_EXPIRED, 문구가 명세와 같고 한글 없음·80자 이하(확장 상태 줄 상한, 설계 4.4절)', () => {
    expect(apiErrorsEn).toEqual(SPEC_EN);
    for (const message of Object.values(apiErrorsEn)) {
      expect(message).not.toMatch(HANGUL);
      expect(message.length).toBeLessThanOrEqual(80);
    }
  });

  test.each(Object.entries(SPEC_EN))('en %s → 영어 문구', (code, expected) => {
    expect(translateApiError(new ApiError({ message: '서버 한국어 문구', status: 400, code }), 'en')).toBe(expected);
  });

  test('errors.default: en 기본 문구·ko 기존 기본 문구', () => {
    expect(enMessages.errors.default).toBe(EN_DEFAULT);
    expect(koMessages.errors.default).toBe(KO_DEFAULT);
  });
});

describe('영어 기본 문구 (AC-07b)', () => {
  test.each([
    ['모르는 code', new ApiError({ message: '서버 한국어 문구', status: 400, code: 'ZZ999' })],
    ['관리자 code(번역 대상 아님)', new ApiError({ message: '유효하지 않은 조회 기간입니다.', status: 400, code: 'ADM001' })],
    ['code 없음', new ApiError({ message: '서버 한국어 문구', status: 500 })],
    ['네트워크 끊김(TypeError)', new TypeError('Failed to fetch')],
    ['알 수 없는 값', 'oops'],
  ])('%s → 영어 기본 문구', (_name, error) => {
    expect(translateApiError(error, 'en')).toBe(EN_DEFAULT);
  });

  test('JSON 아닌 오류 응답 → 영어 기본 문구', async () => {
    const realFetch = global.fetch;
    global.fetch = jest.fn(async () => ({ ok: false, status: 502, text: async () => '<html>Bad gateway</html>' })) as never;
    try {
      const error = await fetchClient('/api/x').catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ApiError);
      expect(translateApiError(error, 'en')).toBe(EN_DEFAULT);
      expect(translateApiError(error, 'ko')).toBe(KO_DEFAULT);
    } finally {
      global.fetch = realFetch;
    }
  });
});

describe('한국어는 서버 문구 그대로 (AC-07c)', () => {
  test.each(Object.keys(SPEC_EN))('ko %s → 서버 message', (code) => {
    expect(translateApiError(new ApiError({ message: '폴더를 찾을 수 없습니다.', status: 400, code }), 'ko')).toBe('폴더를 찾을 수 없습니다.');
  });

  test('ko 기본 문구·네트워크 오류는 기존과 같음', () => {
    expect(translateApiError(new TypeError('Failed to fetch'), 'ko')).toBe(KO_DEFAULT);
    expect(translateApiError(new ApiError({ message: '', status: 500 }), 'ko')).toBe(KO_DEFAULT);
  });

  test('getApiErrorMessage는 적용 언어를 따른다', () => {
    const error = new ApiError({ message: '이미 존재하는 폴더명입니다.', status: 400, code: 'F002' });
    expect(getApiErrorMessage(error)).toBe('이미 존재하는 폴더명입니다.');
    setActiveLocale('en');
    expect(getApiErrorMessage(error)).toBe('A folder with this name already exists.');
  });
});

describe('백엔드 ErrorCode 대조 (설계 Q-10)', () => {
  function backendCodes(): string[] {
    const root = path.resolve(__dirname, '../../../src/main/java');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/ErrorCode\.java$/.test(entry.name) && entry.name !== 'ErrorCode.java') files.push(full);
      }
    };
    walk(root);
    const codes: string[] = [];
    for (const file of files) {
      for (const match of fs.readFileSync(file, 'utf8').matchAll(/HttpStatus\.\w+\s*,\s*"([A-Z]+\d+)"/g)) codes.push(match[1]);
    }
    return codes;
  }

  test('관리자 code(ADM*) 2개를 뺀 서버 code 42개 = 영어 표의 code(AUTH_EXPIRED 제외)', () => {
    const codes = backendCodes();
    expect(codes).toHaveLength(44);
    const user = codes.filter((c) => !c.startsWith('ADM')).sort();
    expect(user).toHaveLength(42);
    const table = Object.keys(apiErrorsEn).filter((c) => c !== 'AUTH_EXPIRED').sort();
    expect(table).toEqual(user);
  });
});

describe('전역 알림창 (QueryProvider, 명세 2.3절 알림창)', () => {
  function Trigger({ error }: { error: unknown }) {
    const mutation = useMutation({ mutationFn: async () => { throw error; } });
    return <button type="button" onClick={() => mutation.mutate()}>go</button>;
  }

  test.each([
    ['en', new ApiError({ message: '폴더를 찾을 수 없습니다.', status: 404, code: 'F001' }), 'Folder not found.'],
    ['en', new TypeError('Failed to fetch'), EN_DEFAULT],
    ['ko', new ApiError({ message: '폴더를 찾을 수 없습니다.', status: 404, code: 'F001' }), '폴더를 찾을 수 없습니다.'],
  ] as const)('%s: alert 인자', async (locale, error, expected) => {
    setActiveLocale(locale);
    const alertSpy = jest.spyOn(window, 'alert').mockImplementation(() => undefined);
    render(<QueryProvider><Trigger error={error} /></QueryProvider>);
    await act(async () => { fireEvent.click(screen.getByText('go')); });
    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith(expected));
    alertSpy.mockRestore();
  });

  test('AUTH_EXPIRED는 알림창 없음(기존 그대로)', async () => {
    setActiveLocale('en');
    const alertSpy = jest.spyOn(window, 'alert').mockImplementation(() => undefined);
    render(<QueryProvider><Trigger error={new ApiError({ message: '인증이 만료되었습니다.', status: 401, code: 'AUTH_EXPIRED' })} /></QueryProvider>);
    await act(async () => { fireEvent.click(screen.getByText('go')); });
    await new Promise((r) => setTimeout(r, 20));
    expect(alertSpy).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });
});
