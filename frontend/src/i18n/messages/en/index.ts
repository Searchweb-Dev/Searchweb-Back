/**
 * 영어 메시지 묶음 (영어일 때만 받는 별도 조각)
 * - 키 집합은 messages.check.ts 타입 단언이 한국어와 비교한다.
 */
import common from './common.json';
import layout from './layout.json';
import authCallback from './authCallback.json';
import meta from './meta.json';
import landing from './landing.json';
import landingHeader from './landingHeader.json';
import footer from './footer.json';
import login from './login.json';
import myLinks from './myLinks.json';
import linkPanel from './linkPanel.json';
import pin from './pin.json';
import folder from './folder.json';
import ui from './ui.json';
import dashboard from './dashboard.json';
import calendar from './calendar.json';
import errors from './errors.json';
import apiErrors from '../../api-errors.en.json';

export const enMessages = {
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

/**
 * 서버 오류 영어 문구 표 (설계 5절) — 영어 조각과 함께 받아 첫 번들에 넣지 않는다.
 * 등록은 부수 효과 없이 쓰는 쪽이 명시적으로 한다: 조각을 받는 loadMessages('en'),
 * 고정 영어 루트는 서버 레이아웃이 props로 넘겨 I18nProvider가 등록한다.
 */
export const enApiErrors: Readonly<Record<string, string>> = apiErrors;
