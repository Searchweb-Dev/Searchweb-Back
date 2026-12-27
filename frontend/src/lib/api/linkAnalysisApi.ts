import { useMutation } from '@tanstack/react-query';
import { fetchClient } from './fetchClient';
import { HANDLES_OWN_ERROR } from './failureToast';
import type { LinkAnalysisResponse } from '@/lib/types/linkAnalysis';
import type { AppLocale } from '@/i18n/config';
import { getActiveLocale } from '@/i18n/localeStore';

/**
 * AI 링크 분석 (POST /api/link-analysis/analyze)
 * - language: 요청 시점에 화면에 적용된 언어(ko|en). 서버는 없거나 모르는 값이면 ko로 처리한다.
 */
export async function analyzeLink(url: string, language: AppLocale = getActiveLocale()): Promise<LinkAnalysisResponse> {
  return fetchClient<LinkAnalysisResponse>('/api/link-analysis/analyze', {
    method: 'POST',
    body: JSON.stringify({ url, language }),
  });
}

/**
 * [분석 Hook] AI로 링크를 분석하여 제목/설명/태그/폴더를 추천받습니다.
 */
export function useAnalyzeLink() {
  return useMutation({
    mutationFn: (url: string) => analyzeLink(url),
    meta: HANDLES_OWN_ERROR,
  });
}
