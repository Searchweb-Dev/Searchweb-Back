/**
 * 시험 도우미: 언어 전환 지구본 버튼을 눌러 목록을 열고 항목을 고른다(공개·로그인 후 공통)
 */
import { fireEvent, screen } from '@testing-library/react';

export const LOCALE_BUTTON_NAME = /^(Language|언어)$/;

/** 지구본 버튼(이름 Language/언어) */
export function getLocaleButton(options: { hidden?: boolean } = {}) {
  return screen.getByRole('button', { name: LOCALE_BUTTON_NAME, hidden: options.hidden });
}

/** 지구본 버튼 → 목록 항목(English/한국어) 선택 */
export function pickLocale(name: 'English' | '한국어', options: { hidden?: boolean } = {}) {
  fireEvent.click(getLocaleButton(options));
  fireEvent.click(screen.getByRole('menuitemradio', { name, hidden: options.hidden }));
}
