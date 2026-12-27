/**
 * 영어 문구 상한 시험 (명세 3.1절, 설계 4.4절, AC-12a·12b)
 * - 상한을 넘는 영어 문구를 넣으면 실패한다. 실제 폭 실측은 디자인 리뷰(11.4절).
 */
import { enMessages } from './messages/en';

describe('로그인 화면 (단위 ②)', () => {
  test('혜택 라벨 11자 이하, 고정 표기 AI sorting · Auto sync · Fast search', () => {
    const { sorting, sync, search } = enMessages.login.benefit;
    expect([sorting, sync, search]).toEqual(['AI sorting', 'Auto sync', 'Fast search']);
    for (const label of [sorting, sync, search]) expect(label.length).toBeLessThanOrEqual(11);
  });

  test('제목 둘째 줄 22자 이하', () => {
    expect(enMessages.login.titleLine2.length).toBeLessThanOrEqual(22);
  });
});

describe('언어 전환 버튼 (단위 ①·②)', () => {
  test('대상 언어 자기 표기 고정', () => {
    expect(enMessages.common.switchTo).toBe('한국어');
  });
});

describe('토스트 45자 이하 (단위 ③)', () => {
  const toastMessages: Record<string, string> = {
    'pin.saveFailed': enMessages.pin.saveFailed,
    'pin.uncertainRechecked': enMessages.pin.uncertainRechecked,
    'pin.recheckFailed': enMessages.pin.recheckFailed,
    'pin.retryFailed': enMessages.pin.retryFailed,
    'folder.createFailed': enMessages.folder.createFailed,
    'folder.createUncertain': enMessages.folder.createUncertain,
    'folder.createUnverified': enMessages.folder.createUnverified,
    'linkPanel.alreadySaved': enMessages.linkPanel.alreadySaved,
    'linkPanel.saveFailed': enMessages.linkPanel.saveFailed,
    'linkPanel.analyzeFailed': enMessages.linkPanel.analyzeFailed,
    'linkPanel.titleFetchFailed': enMessages.linkPanel.titleFetchFailed,
    'linkPanel.tagFailed': enMessages.linkPanel.tagFailed,
    'linkPanel.updateFailed': enMessages.linkPanel.updateFailed,
    'linkPanel.deleteFailed': enMessages.linkPanel.deleteFailed,
  };

  test.each(Object.entries(toastMessages))('%s', (_key, message) => {
    expect(message.length).toBeLessThanOrEqual(45);
  });
});

describe('작은 버튼 20자 이하 (단위 ③ — 내 링크 재시도)', () => {
  test('common.retry = Try again', () => {
    expect(enMessages.common.retry).toBe('Try again');
    expect(enMessages.common.retry.length).toBeLessThanOrEqual(20);
  });
});

describe('대시보드 (단위 ④)', () => {
  const c = enMessages.calendar;

  test('작은 버튼 20자 이하, 고정 표기 Back to My Links · Clear search · Show all', () => {
    expect([c.backToMyLinks, c.clearSearch, c.showAll]).toEqual(['Back to My Links', 'Clear search', 'Show all']);
    for (const label of [c.backToMyLinks, c.clearSearch, c.showAll, c.retryMore, c.showLess, enMessages.common.retry]) {
      expect(label.length).toBeLessThanOrEqual(20);
    }
  });

  test('달력 배지·툴바 고정 Today · Month · Week', () => {
    expect([c.today, c.view.month, c.view.week]).toEqual(['Today', 'Month', 'Week']);
  });

  test('주간 요약 라벨 16자 이하', () => {
    const { total, average, busiest, activeDays } = c.weekSummary;
    expect([total, average, busiest, activeDays]).toEqual(['Saved this week', 'Daily average', 'Busiest day', 'Active days']);
    for (const label of [total, average, busiest, activeDays]) expect(label.length).toBeLessThanOrEqual(16);
  });

  test('폴더 칩 전체 표기', () => {
    expect(c.allFolders).toBe('All');
  });
});
