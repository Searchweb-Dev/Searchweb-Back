'use client';

import { cn } from '@/lib/utils';

/** 골격 막대 1개 (기술 설계 7.2절). 색·모서리는 관리자 인계서 기본값, 모양은 className 으로. */
export function Skeleton({ className, testId }: { className?: string; testId?: string }) {
  return (
    <div
      aria-hidden="true"
      data-testid={testId}
      className={cn('animate-pulse rounded-[6px] bg-[#eceef2] motion-reduce:animate-none dark:bg-[#263247]', className)}
    />
  );
}
