/**
 * 언어별 날짜·시각 서식 (설계 3.9절)
 * - 영어 절대 날짜·시각은 모두 KST(Asia/Seoul)로 서식한다(명세 2.5절, D-10).
 * - 한국어 서식은 호출부의 기존 함수를 그대로 쓴다(출력 무변경). 대시보드 서식은 단위 ④에서 이 파일에 더한다.
 */
import { TIME_ZONE } from './config';

const EN_DATE = new Intl.DateTimeFormat('en-US', {
  timeZone: TIME_ZONE,
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

/** ISO 순간값 → 영어 KST 날짜 `Nov 21, 2026` */
export function formatInstantDateEn(iso: string): string {
  return EN_DATE.format(new Date(iso));
}
