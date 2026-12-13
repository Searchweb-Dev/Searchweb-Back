import { ApiError } from '@/lib/api/fetchClient';
import { protectedRetry } from '@/lib/query/protectedSession';
import { axisLabelIndexes, niceMax, recordStartX } from './DailyChart';
import { clockText } from './PageHeader';
import { showRealNameHint } from './MemberSection';
import { dateWithWeekday, formatDateTime, formatMinute, formatPercent, latestIso } from './format';
import { tidyTipText } from '@/components/ui/HelpTip';

describe('adminRetry (protectedRetry, 설계 8.3절)', () => {
  it.each([400, 401, 403, 404, 409, 422])('%i → 재시도 없음', (status) => {
    expect(protectedRetry(0, new ApiError({ message: 'x', status }))).toBe(false);
  });
  it('네트워크·5xx → 1회', () => {
    expect(protectedRetry(0, new ApiError({ message: 'x', status: 500 }))).toBe(true);
    expect(protectedRetry(1, new ApiError({ message: 'x', status: 503 }))).toBe(false);
    expect(protectedRetry(0, new TypeError('Failed to fetch'))).toBe(true);
    expect(protectedRetry(1, new TypeError('Failed to fetch'))).toBe(false);
  });
});

describe('기준 시각 선택·문구 (설계 8.8절)', () => {
  it('성공한 영역 중 가장 최근 시각', () => {
    expect(latestIso(['2027-01-08T14:32:05+09:00', null, '2027-01-08T14:32:09+09:00', undefined])).toBe('2027-01-08T14:32:09+09:00');
    expect(latestIso([null, null])).toBeNull();
  });
  it('시계 문구 3종', () => {
    expect(clockText({ kind: 'asOf', asOf: '2027-01-08T14:32:05+09:00' })).toBe('2027-01-08 14:32:05 KST 기준');
    expect(clockText({ kind: 'loading', previous: null })).toBe('조회 중');
    expect(clockText({ kind: 'loading', previous: '2027-01-08T14:32:05+09:00' })).toBe('조회 중\n이전 조회 2027-01-08 14:32:05 KST');
    expect(clockText({ kind: 'failed' })).toBe('조회하지 못했습니다');
  });
});

describe('0건 실명 안내 조건 (M-01)', () => {
  it('검색어 있음 + 전체·닉네임 → 안내, 이메일 → 없음, 검색어 없음 → 없음', () => {
    expect(showRealNameHint({ query: 'kim', scope: 'ALL' })).toBe(true);
    expect(showRealNameHint({ query: 'kim', scope: 'NICKNAME' })).toBe(true);
    expect(showRealNameHint({ query: 'kim', scope: 'EMAIL' })).toBe(false);
    expect(showRealNameHint({ query: '', scope: 'ALL' })).toBe(false);
  });
});

describe('차트 계산 (D2-01, 인계서 §3.5)', () => {
  it('"기록 시작" 점선 x = 마지막 NOT_COLLECTED 칸 오른쪽 끝', () => {
    const states = ['NOT_COLLECTED', 'NOT_COLLECTED', 'PARTIAL', 'NORMAL'] as const;
    expect(recordStartX([...states], 26, 10)).toBe(26 + 10 * 2);
  });
  it('전부 미수집·미수집 없음 → 선 없음', () => {
    expect(recordStartX(['NOT_COLLECTED', 'NOT_COLLECTED'], 26, 10)).toBeNull();
    expect(recordStartX(['NORMAL', 'ZERO'], 26, 10)).toBeNull();
  });
  it('30일 R=2026-12-22 15:40 → 점선은 12-21 칸과 12-22 칸 사이', () => {
    // 2026-12-10 ~ 2027-01-08: 12-10..12-21 (12칸) NOT_COLLECTED, 12-22 PARTIAL
    const states = Array.from({ length: 30 }, (_, i) => (i < 12 ? 'NOT_COLLECTED' : i === 12 ? 'PARTIAL' : 'NORMAL')) as Array<'NOT_COLLECTED' | 'PARTIAL' | 'NORMAL'>;
    const slot = 412 / 30;
    expect(recordStartX(states, 26, slot)).toBeCloseTo(26 + slot * 12);
  });
  it('최대값 올림(1·2·5×10ⁿ, 4 이하는 4)과 x축 날짜 위치', () => {
    expect([niceMax(0), niceMax(3), niceMax(5), niceMax(11), niceMax(31), niceMax(361), niceMax(1000)]).toEqual([4, 4, 5, 20, 50, 500, 1000]);
    expect(axisLabelIndexes(7)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(axisLabelIndexes(30)).toEqual([0, 7, 14, 21, 29]);
    expect(axisLabelIndexes(90)).toEqual([0, 15, 30, 45, 60, 75, 89]);
  });
});

describe('서식 — 서버 문자열만 사용(브라우저 시간대 무관)', () => {
  it('날짜·시각·비율', () => {
    expect(formatDateTime('2027-01-08T14:32:05+09:00')).toBe('2027-01-08 14:32:05');
    expect(formatMinute('2026-12-22T15:40:00+09:00')).toBe('2026-12-22 15:40');
    expect(dateWithWeekday('2027-01-08')).toBe('2027-01-08 (금)');
    expect(formatPercent(71.4)).toBe('71.4%');
    expect(formatPercent(40)).toBe('40.0%');
    expect(formatPercent(0)).toBe('0.0%'); // AC-04c 분모 양수·분자 0
  });
  it('도움말 글자 다듬기: 날짜 하이픈 U+2011, 구분자 앞 붙는 공백', () => {
    expect(tidyTipText('2027-01-02 ~ 2027-01-08 · 관리자 제외')).toBe('2027\u201101\u201102\u00a0~ 2027\u201101\u201108\u00a0· 관리자 제외');
  });
});
