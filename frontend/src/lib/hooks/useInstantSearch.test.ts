import { act, renderHook } from '@testing-library/react';
import { useInstantSearch } from './useInstantSearch';

/** 설계 8.6·11.1절: 250ms 적용 · Enter 즉시 · 조합 중 Enter 무시 · 같은 값 생략 · 공백만 → 검색 없음. */
describe('useInstantSearch', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  function setup() {
    const onApply = jest.fn();
    const hook = renderHook(() => useInstantSearch({ delayMs: 250, onApply }));
    return { onApply, hook };
  }
  const enter = (value: string, isComposing = false) => ({
    key: 'Enter',
    target: { value },
    nativeEvent: { isComposing, keyCode: isComposing ? 229 : 13 },
    preventDefault: jest.fn(),
  }) as unknown as React.KeyboardEvent<HTMLInputElement>;

  it('입력 249ms 에는 적용하지 않고 250ms 에 앞뒤 공백을 지워 적용한다', () => {
    const { onApply, hook } = setup();
    act(() => hook.result.current.setInput('  kim '));
    act(() => jest.advanceTimersByTime(249));
    expect(onApply).not.toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(1));
    expect(onApply).toHaveBeenCalledWith('kim');
  });

  it('연속 입력은 마지막 값만 적용한다(한글 조합 중 값 변경도 같은 규칙)', () => {
    const { onApply, hook } = setup();
    act(() => hook.result.current.onCompositionStart());
    act(() => hook.result.current.setInput('ㄱ'));
    act(() => jest.advanceTimersByTime(100));
    act(() => hook.result.current.setInput('가'));
    act(() => jest.advanceTimersByTime(250));
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledWith('가');
  });

  it('Enter 는 즉시 적용하고, 조합 중 Enter 는 무시한다', () => {
    const { onApply, hook } = setup();
    act(() => hook.result.current.setInput('lee'));
    act(() => hook.result.current.onKeyDown(enter('lee')));
    expect(onApply).toHaveBeenCalledWith('lee');
    act(() => jest.advanceTimersByTime(300));
    expect(onApply).toHaveBeenCalledTimes(1);

    act(() => hook.result.current.onCompositionStart());
    act(() => hook.result.current.onKeyDown(enter('이', true)));
    expect(onApply).toHaveBeenCalledTimes(1);
  });

  it('직전 적용값과 같으면 다시 적용하지 않는다(재조회 없음)', () => {
    const { onApply, hook } = setup();
    act(() => hook.result.current.setInput('park'));
    act(() => jest.advanceTimersByTime(250));
    act(() => hook.result.current.setInput(' park  '));
    act(() => jest.advanceTimersByTime(250));
    expect(onApply).toHaveBeenCalledTimes(1);
  });

  it('공백만 입력하면 검색 없음(빈 값)으로 적용, 처음부터 빈 값이면 적용하지 않는다', () => {
    const { onApply, hook } = setup();
    act(() => hook.result.current.setInput('   '));
    act(() => jest.advanceTimersByTime(250));
    expect(onApply).not.toHaveBeenCalled();
    act(() => hook.result.current.setInput('a'));
    act(() => jest.advanceTimersByTime(250));
    act(() => hook.result.current.setInput('   '));
    act(() => jest.advanceTimersByTime(250));
    expect(onApply).toHaveBeenLastCalledWith('');
  });

  it('지우기는 입력·적용값을 비우고, resetSilently 는 적용 콜백 없이 비운다', () => {
    const { onApply, hook } = setup();
    act(() => hook.result.current.setInput('x'));
    act(() => jest.advanceTimersByTime(250));
    act(() => hook.result.current.clear());
    expect(hook.result.current.input).toBe('');
    expect(onApply).toHaveBeenLastCalledWith('');
    act(() => hook.result.current.setInput('y'));
    act(() => hook.result.current.resetSilently());
    act(() => jest.advanceTimersByTime(300));
    expect(onApply).toHaveBeenCalledTimes(2);
    expect(hook.result.current.input).toBe('');
  });
});
