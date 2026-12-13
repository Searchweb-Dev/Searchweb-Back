import { useCallback, useEffect, useState } from 'react';

/**
 * 요소의 콘텐츠 상자 폭(ResizeObserver contentRect, 여백 제외) — 측정 전 null (기술 설계 8.9절).
 * 콜백 ref 라 요소가 바뀌어도 다시 관찰한다.
 */
export function useElementWidth<T extends HTMLElement>() {
  const [el, setEl] = useState<T | null>(null);
  const [width, setWidth] = useState<number | null>(null);
  const ref = useCallback((node: T | null) => setEl(node), []);
  useEffect(() => {
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => setWidth(entries[0].contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [ref, width, el] as const;
}
