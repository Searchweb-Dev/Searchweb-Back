import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Toaster } from './Toaster';
import { showToast, useToastStore } from '@/lib/store/toastStore';
import { useUIStore } from '@/lib/store/uiStore';

beforeEach(() => {
  jest.useFakeTimers();
  useToastStore.setState({ toasts: [] });
  useUIStore.setState({ rightPanelOpen: false, saveLinkDialogOpen: false, createFolderDialogOpen: false });
});
afterEach(() => {
  act(() => { jest.runOnlyPendingTimers(); });
  jest.useRealTimers();
});

test('failure toast is announced and can be dismissed independently of a folder card', () => {
  render(<Toaster />);
  act(() => { showToast('고정 상태 저장에 실패했습니다.', 'error'); });
  expect(screen.getByRole('alert')).toHaveTextContent('고정 상태 저장에 실패했습니다.');
  fireEvent.click(screen.getByRole('button', { name: 'Close notification' }));
  expect(screen.queryByRole('alert')).toBeNull();
});

test('container does not override each toast role with an assertive live region', () => {
  render(<Toaster />);
  act(() => { showToast('서버 상태를 다시 확인했습니다.', 'info'); });
  const status = screen.getByRole('status');
  expect(status.parentElement).not.toHaveAttribute('aria-live');
  expect(status.closest('[aria-live="assertive"]')).toBeNull();
});

test('informational toast expires after five seconds', () => {
  render(<Toaster />);
  act(() => { showToast('서버 상태를 다시 확인했습니다.', 'info'); });
  expect(screen.getByRole('status')).toHaveTextContent('서버 상태를 다시 확인했습니다.');
  act(() => { jest.advanceTimersByTime(5000); });
  expect(screen.queryByRole('status')).toBeNull();
});

test('링크 패널만 열려 있으면 아래쪽에, 저장 창이나 폴더 창이 열려 있으면 위쪽에 띄운다', () => {
  const { container } = render(<Toaster />);
  const toaster = container.querySelector('[data-toaster]')!;
  expect(toaster).toHaveClass('top-4');
  act(() => useUIStore.setState({ rightPanelOpen: true }));
  expect(toaster).toHaveClass('bottom-20');
  expect(toaster).not.toHaveClass('top-4');
  act(() => useUIStore.setState({ saveLinkDialogOpen: true }));
  expect(toaster).toHaveClass('top-4');
  act(() => useUIStore.setState({ saveLinkDialogOpen: false, createFolderDialogOpen: true }));
  expect(toaster).toHaveClass('top-4');
});
