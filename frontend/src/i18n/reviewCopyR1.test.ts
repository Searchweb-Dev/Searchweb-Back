/**
 * 구현 리뷰 1회차 영어 문구 반영 시험 (R1~R4)
 * - 영어 문구만 바뀌고 한국어 값은 그대로
 * - R1 월간 검색 요약: ICU 인자·복수형 유지, 1 link / 1 day 단수
 */
import { createTranslator } from 'next-intl';
import { enMessages } from './messages/en';
import { koMessages } from './messages';

function searchMonth(locale: 'en' | 'ko', total: number, days: number) {
  const t = createTranslator({ locale, messages: locale === 'en' ? enMessages : koMessages, namespace: 'calendar' });
  return t.markup('searchMonth', { query: '‘guide’', total, days, num: (chunks) => `[${chunks}]` });
}

describe('R1 calendar.searchMonth', () => {
  test('복수: {query}: N links on N days this month', () => {
    expect(searchMonth('en', 9, 8)).toBe('‘guide’: [9 links] on [8 days] this month');
  });
  test('단수: 1 link on 1 day', () => {
    expect(searchMonth('en', 1, 1)).toBe('‘guide’: [1 link] on [1 day] this month');
  });
  test('섞임: 3 links on 1 day / 천 단위 구분', () => {
    expect(searchMonth('en', 3, 1)).toBe('‘guide’: [3 links] on [1 day] this month');
    expect(searchMonth('en', 1234, 2)).toBe('‘guide’: [1,234 links] on [2 days] this month');
  });
  test('ko 무변경', () => {
    expect(koMessages.calendar.searchMonth).toBe('{query} 이 달 <num>{total, number}건</num> · <num>{days, number}일</num>');
    expect(searchMonth('ko', 9, 8)).toBe('‘guide’ 이 달 [9건] · [8일]');
  });
});

describe('R2~R4 고정 문구', () => {
  test('R2 dashboard.redirecting', () => {
    expect(enMessages.dashboard.redirecting).toBe('Taking you to the login page…');
    expect(koMessages.dashboard.redirecting).toBe('로그인 화면으로 이동합니다…');
  });
  test('R3 landing.badge', () => {
    expect(enMessages.landing.badge).toBe('ReLink beta: the smartest way to bookmark');
    expect(koMessages.landing.badge).toBe('지금 가장 스마트한 북마크, ReLink 베타서비스');
  });
  // 요청 문구 "Try loading more again"(22자)은 명세 3.1 작은 버튼 상한 20자를 넘어 가장 가까운 상한 안 문구로 함
  test('R4 calendar.retryMore (작은 버튼 20자 이하)', () => {
    expect(enMessages.calendar.retryMore).toBe('Try loading more');
    expect(enMessages.calendar.retryMore.length).toBeLessThanOrEqual(20);
    expect(koMessages.calendar.retryMore).toBe('추가 조회 다시 시도');
  });
});
