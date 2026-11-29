import { create } from 'zustand';

/**
 * 달력 세션 세대(epoch). 로그아웃·계정 교체·같은 회원 재로그인 때 증가시켜
 * 이전 세대 요청의 응답을 캐시·화면·알림에 쓰지 않게 한다(설계 4.4절). accessToken 갱신은 증가 사유가 아니다.
 */
interface CalendarSessionState {
  epoch: number;
  blocked: boolean;
  bump: () => void;
  block: () => void;
  unblock: () => void;
}

export const useCalendarSession = create<CalendarSessionState>((set) => ({
  epoch: 0,
  blocked: false,
  bump: () => set((s) => ({ epoch: s.epoch + 1 })),
  block: () => set({ blocked: true }),
  unblock: () => set({ blocked: false }),
}));

export class StaleCalendarResponseError extends Error {
  constructor() {
    super('stale calendar response');
    this.name = 'StaleCalendarResponseError';
  }
}

/** 요청 시작 때 캡처한 세대와 응답 처리 때 세대가 다르면 폐기. */
export async function withEpoch<T>(run: () => Promise<T>): Promise<T> {
  const started = useCalendarSession.getState().epoch;
  const result = await run();
  if (useCalendarSession.getState().epoch !== started || useCalendarSession.getState().blocked) {
    throw new StaleCalendarResponseError();
  }
  return result;
}
