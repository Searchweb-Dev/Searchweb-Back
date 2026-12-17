/**
 * 미분류 폴더 표시명 (명세 2.7절, 설계 6절)
 * - en: folderType=UNORGANIZED 폴더는 저장 이름과 무관하게 folder.unsorted("Unsorted")
 * - ko·그 밖의 폴더: 저장 이름 그대로(DB 값 미분류) → 한국어 화면 무변경
 * - 검색은 저장 이름과 표시명 둘 다 비교(대소문자 무시). 정렬은 저장 이름 기준 유지.
 */
import { useCallback } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type { AppLocale } from './config';
import { FOLDER_TYPE, type FolderType } from '@/lib/types/folder';

type NamedFolder = { folderName: string; folderType?: FolderType | string | null };

export function folderDisplayName(folder: NamedFolder, locale: AppLocale, unsortedLabel: string): string {
  return locale === 'en' && folder.folderType === FOLDER_TYPE.UNORGANIZED ? unsortedLabel : folder.folderName;
}

export function folderMatchesQuery(folder: NamedFolder, displayName: string, query: string): boolean {
  const q = query.toLowerCase();
  return folder.folderName.toLowerCase().includes(q) || displayName.toLowerCase().includes(q);
}

/** 화면용: 현재 언어의 표시명 함수 */
export function useFolderDisplayName(): (folder: NamedFolder) => string {
  const locale = useLocale() as AppLocale;
  const t = useTranslations('folder');
  const unsorted = t('unsorted');
  return useCallback((folder: NamedFolder) => folderDisplayName(folder, locale, unsorted), [locale, unsorted]);
}
