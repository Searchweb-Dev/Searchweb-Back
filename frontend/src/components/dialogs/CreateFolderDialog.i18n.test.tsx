/**
 * 폴더 생성 토스트 영어 지원 시험 (설계 4.4절, 단위 ③)
 * - 기존 CreateFolderDialog.test.tsx와 같은 모의 구성, 영어 화면 문구만 확인
 */
import React from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { CreateFolderDialog } from './CreateFolderDialog';
import { useToastStore } from '@/lib/store/toastStore';
import { useUIStore } from '@/lib/store/uiStore';
import { ApiError } from '@/lib/api/fetchClient';
import { renderWithIntl } from '@/test/renderWithIntl';
import { expectNoHangul } from '@/test/expectNoHangul';

const mutate = jest.fn();
const invalidateQueries = jest.fn();
jest.mock('@/lib/api/folderApi', () => ({ useCreateFolder: () => ({ mutate, isPending: false }) }));
jest.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries }) }));
jest.mock('@/lib/store/authStore', () => ({
  useAuthStore: (sel: (s: { member: { memberId: number } }) => unknown) => sel({ member: { memberId: 1 } }),
}));

function openAndSubmit() {
  useUIStore.setState({ createFolderDialogOpen: true });
  const result = renderWithIntl(<CreateFolderDialog />, { locale: 'en' });
  fireEvent.change(screen.getByLabelText('Folder Name'), { target: { value: 'New' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create Folder' }));
  return result;
}

beforeEach(() => {
  mutate.mockReset();
  invalidateQueries.mockReset();
  useToastStore.setState({ toasts: [] });
  useUIStore.setState({ createFolderDialogOpen: false });
});

test('확정 실패 → 영어 오류 토스트, 모달 한글 없음', async () => {
  mutate.mockImplementation((_v, opts) => opts.onError(new ApiError({ status: 500, message: '서버 오류' })));
  openAndSubmit();
  await waitFor(() => expect(useToastStore.getState().toasts.map(t => t.message)).toEqual(["Couldn't create the folder. Please try again."]));
  expectNoHangul(document.body);
});

test('결과 불명확 + 재조회 성공 → 영어 확인 요청 토스트', async () => {
  invalidateQueries.mockResolvedValue(undefined);
  mutate.mockImplementation((_v, opts) => { void opts.onError(new TypeError('network')); });
  openAndSubmit();
  await waitFor(() => expect(useToastStore.getState().toasts.map(t => t.message)).toEqual(['Result unclear. Check the refreshed list.']));
});

test('결과 불명확 + 재조회 실패 → 영어 재확인 토스트', async () => {
  invalidateQueries.mockRejectedValue(new TypeError('offline'));
  mutate.mockImplementation((_v, opts) => { void opts.onError(new TypeError('network')); });
  openAndSubmit();
  await waitFor(() => expect(useToastStore.getState().toasts.map(t => t.message)).toEqual(["Couldn't verify the result. Recheck later."]));
});
