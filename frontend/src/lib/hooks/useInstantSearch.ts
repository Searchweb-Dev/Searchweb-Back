import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * 입력 즉시 적용 검색 훅 (기술 설계 7.2·8.6절).
 * - 입력 변경 delayMs 뒤 적용(한글 조합 중에도), Enter 즉시 적용(applyOnEnter), 조합 중 Enter 무시.
 * - 앞뒤 공백 제거, 공백만 → '' (검색 없음), 직전 적용값과 같으면 적용하지 않음(재조회 없음).
 * 검색값을 저장소·주소·분석 도구로 보내지 않는다.
 */
export interface InstantSearchOptions {
  delayMs?: number;
  applyOnEnter?: boolean;
  ignoreEnterWhileComposing?: boolean;
  initial?: string;
  onApply: (applied: string) => void;
}

export function useInstantSearch({
  delayMs = 250,
  applyOnEnter = true,
  ignoreEnterWhileComposing = true,
  initial = '',
  onApply,
}: InstantSearchOptions) {
  const [input, setInputState] = useState(initial);
  const applied = useRef(initial.trim());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const composing = useRef(false);
  const onApplyRef = useRef(onApply);
  useLayoutEffect(() => {
    onApplyRef.current = onApply;
  });

  const cancel = () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  };

  const apply = useCallback((raw: string) => {
    cancel();
    const next = raw.trim();
    if (next === applied.current) return;
    applied.current = next;
    onApplyRef.current(next);
  }, []);

  const setInput = useCallback((value: string) => {
    setInputState(value);
    cancel();
    timer.current = setTimeout(() => apply(value), delayMs);
  }, [apply, delayMs]);

  /** 입력·적용값을 비운다(지우기 버튼). 적용값이 있었으면 '' 로 적용. */
  const clear = useCallback(() => {
    setInputState('');
    apply('');
  }, [apply]);

  /** 외부에서 검색어를 비웠을 때(모두 지우기) 입력창도 맞춘다. 적용 콜백은 부르지 않는다. */
  const resetSilently = useCallback(() => {
    cancel();
    setInputState('');
    applied.current = '';
  }, []);

  const onKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || !applyOnEnter) return;
    const native = e.nativeEvent as KeyboardEvent;
    if (ignoreEnterWhileComposing && (composing.current || native.isComposing || native.keyCode === 229)) return;
    e.preventDefault();
    apply((e.target as HTMLInputElement).value);
  }, [apply, applyOnEnter, ignoreEnterWhileComposing]);

  const onCompositionStart = useCallback(() => {
    composing.current = true;
  }, []);
  const onCompositionEnd = useCallback(() => {
    composing.current = false;
  }, []);

  useEffect(() => () => cancel(), []);

  return { input, setInput, clear, resetSilently, onKeyDown, onCompositionStart, onCompositionEnd, applyNow: apply };
}
