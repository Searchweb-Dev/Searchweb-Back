/**
 * 화면 문구 메시지 (설계 3.8절)
 * - 한국어는 첫 번들에 포함, 영어는 별도 조각(import())으로 영어일 때만 받는다.
 */
import type { AppLocale } from '../config';
import { registerEnglishApiErrors } from '../apiErrors';
import common from './ko/common.json';
import layout from './ko/layout.json';
import authCallback from './ko/authCallback.json';
import meta from './ko/meta.json';
import landing from './ko/landing.json';
import landingHeader from './ko/landingHeader.json';
import footer from './ko/footer.json';
import login from './ko/login.json';
import myLinks from './ko/myLinks.json';
import linkPanel from './ko/linkPanel.json';
import pin from './ko/pin.json';
import folder from './ko/folder.json';
import ui from './ko/ui.json';
import dashboard from './ko/dashboard.json';
import calendar from './ko/calendar.json';
import errors from './ko/errors.json';

export const koMessages = {
  common,
  meta,
  authCallback,
  layout,
  landing,
  landingHeader,
  footer,
  login,
  myLinks,
  linkPanel,
  pin,
  folder,
  ui,
  dashboard,
  calendar,
  errors,
};

export type Messages = typeof koMessages;

/** 언어별 메시지 받기 (영어 조각은 한 번만 받고 모듈 캐시에 남는다) */
export async function loadMessages(locale: AppLocale): Promise<Messages> {
  if (locale === 'en') {
    const mod = await import('./en');
    // 서버 오류 영어 문구 표 등록(설계 5절) — 영어 메시지를 적용하기 전에 함께 준비한다
    registerEnglishApiErrors(mod.enApiErrors, mod.enMessages.errors.default);
    return mod.enMessages;
  }
  return koMessages;
}
