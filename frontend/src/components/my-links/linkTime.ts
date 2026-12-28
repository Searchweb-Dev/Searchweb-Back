import type { AppLocale } from '@/i18n/config';
import { formatInstantDateEn } from '@/i18n/format';

/**
 * 날짜 문자열을 받아 현재 시간 기준 상대적인 시간(예: Just now, 5m ago)으로 변환합니다.
 * - 7일 이상: en은 KST 기준 `Nov 21, 2026`(명세 2.5절 D-10), ko는 기존 브라우저 형식 그대로
 */
export function formatRelativeTime(dateString: string, locale: AppLocale = 'ko'): string {
  const now = Date.now();
  const date = new Date(dateString).getTime();
  const diff = now - date;
  const seconds = Math.floor(diff / 1000);
  if (seconds < 60) return 'Just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  if (locale === 'en') return formatInstantDateEn(dateString);
  return new Date(dateString).toLocaleDateString();
}

/**
 * KPI: 저장 후 재사용 시점까지 걸린 일수를 범주형 버킷 문자열 변환 메서드
 */
export function getDaysSinceSaveBucket(createdAt: string): string {
  const savedAt = new Date(createdAt).getTime();
  if (!Number.isFinite(savedAt)) return 'unknown';

  // 저장일과 오늘 사이의 날짜 차이 계산
  const days = Math.floor((Date.now() - savedAt) / (1000 * 60 * 60 * 24));

  // 분석용 주기 버킷으로 변환하여 반환
  if (days <= 0) return '0d';        // 저장 당일
  if (days <= 7) return '1_7d';      // 2일~7일
  if (days <= 30) return '8_30d';    // 8일~30일
  return '31d_plus';                 // 31일 이상
}
