import { render } from '@testing-library/react';
import * as calendarUi from './ui';
import { FOCUS_RING, Notice, SMALL_BUTTON, TEXT_FAINT, TEXT_MUTED, TEXT_SUB } from './ui';

/**
 * 달력 안내 상자·상수 불변 회귀 시험 (기술 설계 7.5절 "Notice·상수 이동", AC-09b).
 * 스냅샷은 공용 위치 이동 전 코드(기준 커밋 8e1129d)에서 처음 기록했고, 이후에는 --ci 로만 대조한다.
 */
describe('calendar/ui Notice·상수 출력 불변', () => {
  it('세 tone 의 Notice 출력이 이동 전과 같다', () => {
    const { container } = render(
      <div>
        <Notice tone="info">데이터 없음</Notice>
        <Notice tone="error" action={<button type="button">다시 시도</button>} testId="err">불러오지 못했습니다</Notice>
        <Notice tone="forbidden" icon="lock">권한 없음</Notice>
      </div>,
    );
    expect(container.innerHTML).toMatchSnapshot('notices');
  });

  it('상수 값이 이동 전과 같다', () => {
    expect({ FOCUS_RING, TEXT_MUTED, TEXT_SUB, TEXT_FAINT, SMALL_BUTTON }).toMatchSnapshot('constants');
  });

  it('달력 모듈이 같은 이름을 계속 내보낸다', () => {
    expect(Object.keys(calendarUi).sort()).toEqual(
      ['FOCUS_RING', 'Notice', 'SMALL_BUTTON', 'TEXT_FAINT', 'TEXT_MUTED', 'TEXT_SUB'].sort(),
    );
  });
});
