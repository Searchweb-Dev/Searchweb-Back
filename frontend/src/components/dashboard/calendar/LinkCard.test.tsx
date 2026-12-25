import React from 'react';
import { fireEvent, screen } from '@testing-library/react';
import { renderWithIntl as render } from '@/test/renderWithIntl';
import { LinkCard } from './DayList';

// 작업99: 사용자 QA 피드백 1번 — 카드 전체 클릭(stretched-link) 회귀 방지.
// jsdom 은 배치·히트 테스트가 없어 "카드 빈 곳 클릭이 덮개(::after)로 링크에 닿는다"는 구조 계약으로 확인한다.
const item = {
  bookmarkId: 7, title: 'Spring Guide', url: 'https://spring.test/a', domain: 'spring.test', host: 'spring.test', faviconUrl: null,
  createdAt: '2026-11-22T09:05:00+09:00', folder: { folderId: 3, folderName: 'Work', folderType: 'CUSTOM' as const }, tags: ['a', 'b', 'c', 'd', 'e'],
};

function setup() {
  const onOpen = jest.fn();
  render(<ul><LinkCard item={item} onOpen={onOpen} /></ul>);
  return { onOpen, card: screen.getByTestId('link-card'), link: screen.getByTestId('card-link') };
}

test('one link per card stretched over the whole card; card shows pointer', () => {
  const { card, link } = setup();
  expect(card.querySelectorAll('a')).toHaveLength(1);
  expect(card.className.split(' ')).toEqual(expect.arrayContaining(['relative', 'cursor-pointer', 'group']));
  expect(link.className.split(' ')).toEqual(expect.arrayContaining(['after:absolute', 'after:inset-0', "after:content-['']"]));
  // 덮개 기준(가장 가까운 positioned 조상)은 카드 li 여야 한다: 링크 자신·링크와 카드 사이에 relative 요소 없음(초점 시 포함)
  expect(link.className).not.toMatch(/(^|\s)(focus-visible:)?relative\b/);
  let el = link.parentElement;
  while (el && el !== card) { expect(el.className).not.toMatch(/\brelative\b/); el = el.parentElement; }
  // 인계서 v1.3 §0.3: 초점선은 카드 둘레 3px·간격 2, 제목 hover 는 카드 전체(group)에 반응
  expect(card.className.split(' ')).toEqual(expect.arrayContaining([
    'has-[a:focus-visible]:outline-3', 'has-[a:focus-visible]:outline-offset-2', 'has-[a:focus-visible]:outline-violet-700', 'rounded-lg',
  ]));
  expect(screen.getByText('Spring Guide').className).toContain('group-hover:underline');
  expect(link).toHaveAttribute('href', 'https://spring.test/a');
  expect(link).toHaveAttribute('target', '_blank');
  expect(link.getAttribute('rel')).toContain('noopener');
  // 폴더·시각은 링크 밖 형제 요소지만 덮개 아래(z 지정 없음) → 클릭이 링크로 간다
  expect(screen.getByTestId('card-folder').closest('a')).toBeNull();
  expect(screen.getByTestId('card-folder').className).not.toMatch(/\bz-/);
});

test('clicking the link records the view once; tag toggle sits above the overlay and does not open', () => {
  const { onOpen, link } = setup();
  fireEvent.click(link);
  expect(onOpen).toHaveBeenCalledTimes(1);
  expect(onOpen).toHaveBeenCalledWith(7);
  const toggle = screen.getByTestId('tag-toggle');
  expect(toggle.className.split(' ')).toEqual(expect.arrayContaining(['relative', 'z-[1]']));
  expect(toggle.closest('a')).toBeNull();
  fireEvent.click(toggle);
  expect(toggle).toHaveTextContent('접기');
  expect(screen.getByText('#e')).toBeInTheDocument();
  expect(onOpen).toHaveBeenCalledTimes(1);
});

test('keyboard: tab stops unchanged — the link and the tag toggle only', () => {
  const { card } = setup();
  const focusables = [...card.querySelectorAll<HTMLElement>('a[href], button, [tabindex]')].filter((e) => e.tabIndex >= 0);
  expect(focusables.map((e) => e.tagName)).toEqual(['A', 'BUTTON']);
});
