import React from 'react';
import { createEvent, fireEvent, screen } from '@testing-library/react';
import { renderWithIntl as render } from '@/test/renderWithIntl';
import { HelpTip } from './HelpTip';

/** 구현 리뷰 반영: 글자 트리거는 마우스 누르기 기본 동작(글자 끌어 선택)을 막지 않는다. */

function pointerDown(el: Element, pointerType: string) {
  const ev = createEvent.pointerDown(el, { pointerType, button: 0 });
  // jsdom 의 PointerEvent 는 pointerType 을 채우지 않을 수 있어 직접 정한다
  Object.defineProperty(ev, 'pointerType', { value: pointerType });
  fireEvent(el, ev);
  return ev;
}

test('글자 트리거: 마우스 누르기는 기본 동작을 막지 않음(끌어 선택 가능), 터치는 막고 토글', () => {
  render(<HelpTip content="전체 주소"><span tabIndex={0}>very.long@example.org</span></HelpTip>);
  const text = screen.getByText('very.long@example.org');
  expect(pointerDown(text, 'mouse').defaultPrevented).toBe(false);
  expect(pointerDown(text, 'touch').defaultPrevented).toBe(true);
});

test('ⓘ 버튼: 마우스 누르기도 기본 동작을 막고 토글(기존 동작 유지)', () => {
  render(<HelpTip content="설명" />);
  const btn = screen.getByRole('button', { name: '설명 보기' });
  expect(pointerDown(btn, 'mouse').defaultPrevented).toBe(true);
  fireEvent.click(btn);
  expect(screen.getByRole('tooltip')).toHaveTextContent('설명');
  fireEvent.click(btn);
  expect(screen.queryByRole('tooltip')).toBeNull();
});

test('글자 트리거: 누르기 → 열림, 다시 누르기 → 닫힘, 글자를 끌어 선택한 뒤의 click 은 열지 않음', () => {
  render(<HelpTip content="전체 주소"><span tabIndex={0}>very.long@example.org</span></HelpTip>);
  const text = screen.getByText('very.long@example.org');
  fireEvent.click(text);
  expect(screen.getByRole('tooltip')).toHaveTextContent('전체 주소');
  fireEvent.click(text);
  expect(screen.queryByRole('tooltip')).toBeNull();
  // 글자 일부가 선택된 상태의 click(끌어 선택 직후)
  const range = document.createRange();
  range.selectNodeContents(text.firstChild!);
  window.getSelection()!.removeAllRanges();
  window.getSelection()!.addRange(range);
  fireEvent.click(text);
  expect(screen.queryByRole('tooltip')).toBeNull();
  window.getSelection()!.removeAllRanges();
});

/** 구현 리뷰 반영(누르기 판단 범위): "끌어 선택 직후 누르기 무시"는 트리거(칸) 안 선택만 본다. 다른 곳에 남은 선택은 탭을 막지 않는다. */

function tap(el: Element) {
  pointerDown(el, 'touch');
  fireEvent.click(el);
}
function selectText(node: Node) {
  const range = document.createRange();
  range.selectNodeContents(node);
  window.getSelection()!.removeAllRanges();
  window.getSelection()!.addRange(range);
}

describe('D2-1 다른 곳 선택과 트리거 안 선택 구분', () => {
  afterEach(() => window.getSelection()!.removeAllRanges());

  function ui() {
    render(
      <div>
        <span data-testid="other">ian.cheon@example.com</span>
        <HelpTip content="범례 내용"><button type="button">표시 안내</button></HelpTip>
        <HelpTip content="조회 시각"><button type="button" aria-label="조회 시각">시계</button></HelpTip>
        <HelpTip content="전체 주소"><span tabIndex={0}>very.long@example.org</span></HelpTip>
      </div>,
    );
  }

  test('다른 곳(카드 이메일)에 선택이 남아 있어도 "표시 안내" 탭 → 열림, 다시 탭 → 닫힘', () => {
    ui();
    selectText(screen.getByTestId('other').firstChild!);
    expect(window.getSelection()!.toString()).toBe('ian.cheon@example.com');
    const btn = screen.getByRole('button', { name: '표시 안내' });
    tap(btn);
    expect(screen.getByRole('tooltip')).toHaveTextContent('범례 내용');
    tap(btn);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  test('다른 곳에 선택이 남아 있어도 시계 탭 → 열림', () => {
    ui();
    selectText(screen.getByTestId('other').firstChild!);
    tap(screen.getByRole('button', { name: '조회 시각' }));
    expect(screen.getByRole('tooltip')).toHaveTextContent('조회 시각');
  });

  test('다른 이메일 칸에 선택이 남아 있어도 이 이메일 칸 누르기 → 열림', () => {
    ui();
    selectText(screen.getByTestId('other').firstChild!);
    fireEvent.click(screen.getByText('very.long@example.org'));
    expect(screen.getByRole('tooltip')).toHaveTextContent('전체 주소');
  });

  test('이메일 칸 안 끌어 선택 직후의 click 은 여전히 무시(선택 보호 유지), 선택이 풀리면 다시 열림', () => {
    ui();
    const text = screen.getByText('very.long@example.org');
    selectText(text.firstChild!);
    fireEvent.click(text);
    expect(screen.queryByRole('tooltip')).toBeNull();
    // 칸 일부만 선택해도 같음
    const range = document.createRange();
    range.setStart(text.firstChild!, 0);
    range.setEnd(text.firstChild!, 4);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    fireEvent.click(text);
    expect(screen.queryByRole('tooltip')).toBeNull();
    window.getSelection()!.removeAllRanges();
    fireEvent.click(text);
    expect(screen.getByRole('tooltip')).toHaveTextContent('전체 주소');
  });
});

/** 외부 닫기 신호(목록 갱신 등)로 닫히면 누르기 고정도 풀린다. */
test('누르기로 고정한 상자가 외부 닫기 신호로 닫힌 뒤, 초점으로 다시 열면 초점 이탈로 닫힌다', () => {
  const { rerender } = render(<HelpTip content="설명" closeSignal={1} />);
  const btn = screen.getByRole('button', { name: '설명 보기' });
  fireEvent.click(btn);
  expect(screen.getByRole('tooltip')).toHaveTextContent('설명');
  rerender(<HelpTip content="설명" closeSignal={2} />);
  expect(screen.queryByRole('tooltip')).toBeNull();
  fireEvent.focus(btn);
  expect(screen.getByRole('tooltip')).toHaveTextContent('설명');
  fireEvent.blur(btn);
  expect(screen.queryByRole('tooltip')).toBeNull();
  // 누르기 고정은 그대로 동작한다
  fireEvent.click(btn);
  expect(screen.getByRole('tooltip')).toHaveTextContent('설명');
  fireEvent.click(btn);
  expect(screen.queryByRole('tooltip')).toBeNull();
});
