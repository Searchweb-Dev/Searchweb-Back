import { fireEvent, screen } from '@testing-library/react';
import { renderWithIntl as render } from '@/test/renderWithIntl';
import { SortDropdown } from './SortDropdown';

const options = [
  { id: 'a', label: '가입일 최신순', icon: 'calendar_today' },
  { id: 'b', label: '폴더 많은순', icon: 'folder' },
];

describe('SortDropdown md 변형 (설계 7.2절 D-05, 인계서 §3.6·§6.3)', () => {
  it('menuSemantics: 트리거 aria-haspopup/expanded, 메뉴 role=menu, 항목 menuitemradio/aria-checked', () => {
    render(<SortDropdown size="md" menuSemantics closeOnEscape value="b" onChange={() => undefined} options={options} />);
    const trigger = screen.getByRole('button', { name: /폴더 많은순/ });
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('menu')).toBeInTheDocument();
    const items = screen.getAllByRole('menuitemradio');
    expect(items).toHaveLength(2);
    expect(items[1]).toHaveAttribute('aria-checked', 'true');
    expect(items[0]).toHaveAttribute('aria-checked', 'false');
  });

  it('md 크기 클래스: 트리거 12px·모서리 8·메뉴 폭 188·항목 높이 32', () => {
    render(<SortDropdown size="md" value="a" onChange={() => undefined} options={options} />);
    const trigger = screen.getByRole('button');
    expect(trigger.className).toContain('text-[12px]');
    expect(trigger.className).toContain('rounded-sm');
    fireEvent.click(trigger);
    const item = screen.getByText('폴더 많은순').closest('button')!;
    expect(item.className).toContain('h-8');
    expect(item.parentElement!.className).toContain('w-[188px]');
  });

  it('closeOnEscape: Esc 로 닫고 트리거로 초점 복귀', () => {
    render(<SortDropdown size="md" menuSemantics closeOnEscape value="a" onChange={() => undefined} options={options} />);
    const trigger = screen.getByRole('button');
    fireEvent.click(trigger);
    screen.getAllByRole('menuitemradio')[1].focus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('renderTrigger 에 triggerAria 를 넘긴다(검색 범위 버튼)', () => {
    render(
      <SortDropdown
        size="md"
        menuSemantics
        value="a"
        onChange={() => undefined}
        options={options}
        renderTrigger={({ toggle, triggerAria }) => <button type="button" onClick={toggle} {...triggerAria}>범위</button>}
      />,
    );
    expect(screen.getByText('범위')).toHaveAttribute('aria-haspopup', 'menu');
  });
});
