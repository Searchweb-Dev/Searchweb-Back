import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { Pager } from './Pager';

function Harness({ initial = 1, total = 3, busy = false, onPage = jest.fn() }) {
  const [page, setPage] = useState(initial);
  return (
    <Pager
      page={page}
      totalPages={total}
      totalLabel="총 48명"
      busy={busy}
      onPage={(n, s) => { onPage(n, s); setPage(n); }}
    />
  );
}

describe('Pager (설계 8.5절 초점 규칙, 인계서 §3.7.5)', () => {
  it('첫 쪽에서 이전 비활성, 끝 쪽에서 다음 비활성', () => {
    const { rerender } = render(<Harness initial={1} />);
    expect(screen.getByTestId('pager-prev')).toBeDisabled();
    expect(screen.getByTestId('pager-next')).not.toBeDisabled();
    expect(screen.getByTestId('pager-page')).toHaveTextContent('1 / 3');
    rerender(<Harness initial={1} total={1} />);
    expect(screen.getByText('총 48명')).toBeInTheDocument();
  });

  it('다음을 눌러 끝 쪽이 되면 초점이 이전 버튼으로 옮겨진다', () => {
    render(<Harness initial={2} />);
    const next = screen.getByTestId('pager-next');
    next.focus();
    fireEvent.click(next);
    expect(screen.getByTestId('pager-page')).toHaveTextContent('3 / 3');
    expect(next).toBeDisabled();
    expect(document.activeElement).toBe(screen.getByTestId('pager-prev'));
  });

  it('중간 쪽 이동이면 누른 버튼에 초점이 남는다', () => {
    render(<Harness initial={1} />);
    const next = screen.getByTestId('pager-next');
    next.focus();
    fireEvent.click(next);
    expect(document.activeElement).toBe(next);
  });

  it('이전을 눌러 첫 쪽이 되면 초점이 다음 버튼으로', () => {
    render(<Harness initial={2} />);
    const prev = screen.getByTestId('pager-prev');
    prev.focus();
    fireEvent.click(prev);
    expect(document.activeElement).toBe(screen.getByTestId('pager-next'));
  });

  it('로딩 중(busy)에는 disabled 대신 aria-disabled 이고 클릭을 무시한다', () => {
    const onPage = jest.fn();
    render(<Harness initial={2} busy onPage={onPage} />);
    const next = screen.getByTestId('pager-next');
    expect(next).not.toBeDisabled();
    expect(next).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(next);
    expect(onPage).not.toHaveBeenCalled();
  });
});
