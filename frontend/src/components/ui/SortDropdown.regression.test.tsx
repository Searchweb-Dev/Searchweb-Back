import { act, fireEvent, screen } from '@testing-library/react';
import { renderWithIntl as render } from '@/test/renderWithIntl';
import { SortDropdown, type SortOption } from './SortDropdown';

/**
 * 기존 사용처 모양·동작 불변 회귀 시험 (기술 설계 7.5절 (1)(2), AC-09b).
 * 스냅샷은 SortDropdown 변경 전 코드(기준 커밋 8e1129d)에서 처음 기록했고, 이후에는 --ci 로만 대조한다.
 * 이 시험은 DOM·클래스 문자열 비교이며 브라우저 계산값 비교를 대신하지 않는다.
 */
const options: SortOption[] = [
  { id: 'latest', label: 'Latest', icon: 'schedule' },
  { id: 'name', label: 'Name', icon: 'sort_by_alpha' },
];

describe('SortDropdown 기본값(기존 사용처) 렌더 불변', () => {
  it('기본 트리거 닫힘·열림 DOM 이 변경 전과 같다 (폴더 정렬·RightPanel 정렬 형태)', () => {
    const onChange = jest.fn();
    const { container } = render(
      <SortDropdown value="name" onChange={onChange} options={options} className="ml-2" panelClassName="w-40" align="right" />,
    );
    expect(container.innerHTML).toMatchSnapshot('closed');
    fireEvent.click(screen.getByRole('button'));
    expect(container.innerHTML).toMatchSnapshot('open');
  });

  it('renderTrigger 형태(My Links 검색 범위 메뉴) DOM 이 변경 전과 같다', () => {
    const { container } = render(
      <SortDropdown
        value="latest"
        onChange={() => undefined}
        options={options}
        className="shrink-0 mr-1 ml-1"
        panelClassName="w-28 right-[-12px]"
        align="right"
        renderTrigger={({ selectedOption, isOpen, toggle }) => (
          <button type="button" onClick={toggle} title="Search Filter" data-open={isOpen}>
            {selectedOption?.icon}
          </button>
        )}
      />,
    );
    expect(container.innerHTML).toMatchSnapshot('render-trigger-closed');
    fireEvent.click(screen.getByTitle('Search Filter'));
    expect(container.innerHTML).toMatchSnapshot('render-trigger-open');
  });

  it('옵션 없음(비활성) DOM 이 변경 전과 같다', () => {
    const { container } = render(<SortDropdown value="" onChange={() => undefined} options={[]} />);
    expect(container.innerHTML).toMatchSnapshot('no-options');
  });

  it('선택 후 닫히고 onChange 가 불린다', () => {
    const onChange = jest.fn();
    render(<SortDropdown value="latest" onChange={onChange} options={options} />);
    fireEvent.click(screen.getByRole('button'));
    fireEvent.click(screen.getByText('Name'));
    expect(onChange).toHaveBeenCalledWith('name');
    expect(screen.queryByText('Name')).toBeNull();
  });

  it('바깥 클릭으로 닫힌다', () => {
    render(
      <div>
        <span data-testid="outside">outside</span>
        <SortDropdown value="latest" onChange={() => undefined} options={options} />
      </div>,
    );
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByText('Name')).toBeTruthy();
    act(() => {
      fireEvent.mouseDown(screen.getByTestId('outside'));
    });
    expect(screen.queryByText('Name')).toBeNull();
  });

  it('기본값에서는 Esc 로 닫히지 않고 메뉴 역할 속성도 없다(기존 동작 유지)', () => {
    const { container } = render(<SortDropdown value="latest" onChange={() => undefined} options={options} />);
    fireEvent.click(screen.getByRole('button'));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByText('Name')).toBeTruthy();
    expect(container.querySelector('[role]')).toBeNull();
    expect(container.querySelector('[aria-haspopup]')).toBeNull();
    expect(container.querySelector('[aria-checked]')).toBeNull();
  });
});
