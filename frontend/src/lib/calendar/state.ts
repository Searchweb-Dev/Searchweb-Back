import type { CalendarRange } from '@/lib/types/calendar';
import { type DateKey, firstOfMonth, sameMonth } from './kstDate';
import { adjacentPeriod, type CalendarView, containsDate, firstValidDate, inRange, type Period, periodOf } from './period';

/**
 * 대시보드 로컬 상태 전이 (설계 4.2절 표). 영속화하지 않는다.
 * listEpoch 는 "폴더·페이지·태그 펼침 초기화" 신호: 값이 바뀌면 목록 루트를 새 조건으로 교체한다.
 */
export interface CalendarState {
  view: CalendarView;
  period: Period;
  selectedDate: DateKey;
  pendingQuery: string;
  appliedQuery: string;
  folderId: number | null;
  listEpoch: number;
}

export type CalendarAction =
  | { type: 'selectDate'; date: DateKey }
  | { type: 'move'; dir: -1 | 1 }
  | { type: 'today' }
  | { type: 'monthChosen'; month: DateKey }
  | { type: 'setView'; view: CalendarView }
  | { type: 'typeQuery'; value: string }
  | { type: 'applyQuery' }
  | { type: 'clearQuery' }
  | { type: 'selectFolder'; folderId: number | null }
  | { type: 'rangeChanged'; range: CalendarRange };

export function initialState(range: CalendarRange): CalendarState {
  return {
    view: 'month',
    period: periodOf('month', range.today),
    selectedDate: range.today,
    pendingQuery: '',
    appliedQuery: '',
    folderId: null,
    listEpoch: 0,
  };
}

function resetList(s: CalendarState): CalendarState {
  return { ...s, folderId: null, listEpoch: s.listEpoch + 1 };
}

export function calendarReducer(range: CalendarRange) {
  return (state: CalendarState, action: CalendarAction): CalendarState => {
    switch (action.type) {
      case 'selectDate': {
        // 같은 날짜 재선택 포함 항상 전체 초기화. 범위 밖·미래 달은 선택 불가.
        if (!inRange(action.date, range) || !containsDate(state.period, action.date)) return state;
        return resetList({ ...state, selectedDate: action.date });
      }
      case 'move': {
        const next = adjacentPeriod(state.period, action.dir, range);
        if (!next) return state;
        const selected = containsDate(next, state.selectedDate) && inRange(state.selectedDate, range)
          ? state.selectedDate
          : firstValidDate(next, range)!;
        return resetList({ ...state, period: next, selectedDate: selected });
      }
      case 'today':
        return resetList({ ...state, period: periodOf(state.view, range.today), selectedDate: range.today });
      case 'monthChosen': {
        const first = firstOfMonth(action.month);
        let period: Period;
        let selected: DateKey;
        if (state.view === 'month') {
          period = periodOf('month', first);
          selected = sameMonth(state.selectedDate, first) ? state.selectedDate : first;
        } else {
          period = periodOf('week', first);
          selected = first;
        }
        if (!inRange(selected, range)) selected = firstValidDate(period, range) ?? state.selectedDate;
        const changed = period.start !== state.period.start || period.view !== state.period.view
          || selected !== state.selectedDate;
        if (!changed) return state;
        return resetList({ ...state, period, selectedDate: selected });
      }
      case 'setView': {
        if (action.view === state.view) return state;
        // 선택 날짜 포함 기간, 날짜 유지면 폴더 유지
        return { ...state, view: action.view, period: periodOf(action.view, state.selectedDate) };
      }
      case 'typeQuery':
        return { ...state, pendingQuery: action.value };
      case 'applyQuery': {
        const q = state.pendingQuery;
        if (q === state.appliedQuery) return state;
        return resetList({ ...state, appliedQuery: q });
      }
      case 'clearQuery':
        if (state.appliedQuery === '' && state.pendingQuery === '') return state;
        return resetList({ ...state, pendingQuery: '', appliedQuery: '' });
      case 'selectFolder': {
        // 선택된 칩을 다시 누르면 전체로 복귀
        const folderId = action.folderId !== null && action.folderId === state.folderId ? null : action.folderId;
        return { ...state, folderId, listEpoch: state.listEpoch + 1 };
      }
      case 'rangeChanged': {
        // 자정·월 변경: 검색·보기·유효 선택 유지, 범위 밖이 된 선택만 보정
        if (inRange(state.selectedDate, range)) return state;
        const valid = firstValidDate(state.period, range);
        const selected = valid ?? range.today;
        return resetList({ ...state, period: valid ? state.period : periodOf(state.view, range.today), selectedDate: selected });
      }
      default:
        return state;
    }
  };
}
