import type { MemberSort, SearchScope } from '@/lib/types/admin';

/** 관리자 화면 문구 (인계서 v1.2 §5 표 그대로). 표 머리 ⓘ 와 카드 목록 "표시 안내" 는 같은 상수를 쓴다. */
export const T = {
  pageTitle: '이용자 현황',
  refresh: '새로고침',
  clockLabel: '조회 기준 시각',
  clockLoading: '조회 중',
  clockFailed: '조회하지 못했습니다',
  forbiddenTitle: '관리자만 접근할 수 있습니다.',
  forbiddenSub: '권한을 최근에 받았다면 다시 로그인해 주세요.',
  backToLinks: '내 링크로 돌아가기',
  allFail: '관리자 정보를 불러오지 못했습니다.',
  retry: '다시 시도',
  noData: '해당 기간 데이터가 없습니다.',
  overviewSection: '현재 현황',
  overviewHelp: '선택 기간과 무관 · 조회 시점 기준',
  periodSection: '기간 분석',
  periodGroup: '기간 지표',
  activationGroup: '활성화 지표',
  activationGroupHelp: '이 기간 가입자(코호트) 기준 · 저장은 기간 밖도 인정',
  memberSection: '회원 목록',
  memberHelp: '전체 회원 · 기간 선택과 무관 · 탈퇴 회원 제외',
  totalMembers: '전체 가입자',
  totalMembersHelp: '탈퇴 회원 제외 · 관리자 포함',
  keptLinks: '보관 중인 링크',
  keptLinksHelp: '현재 보관량(삭제한 링크 제외)',
  today: '오늘 접속자',
  last7: '최근 7일 접속자',
  last30: '최근 30일 접속자',
  newMembers: '기간 내 신규 가입',
  newMembersHelp: '탈퇴 회원 제외',
  saves: '기간 내 저장 횟수(삭제 포함)',
  savesHelp: '이후 삭제된 저장도 셉니다. 현재 보관량과 합계 관계가 아닙니다.',
  firstSave: '첫 링크 저장 완료율',
  firstSaveHelp: '가입 후 지금까지 저장 1회 이상 한 회원 비율',
  sevenDay: '가입 후 7일 내 저장 비율',
  sevenDayHelp: '가입 후 7일이 지난 회원만 계산(7일 미경과 회원은 관찰 대기)',
  noSignups: '기간 내 가입자 없음',
  waitingBadgeTitle: '가입 후 7일이 지나지 않아 분자·분모에서 제외',
  chartSignups: '일별 신규 가입',
  chartSignupsHelp: '탈퇴 회원 제외 · 막대 1개 = 하루(KST)',
  chartAccess: '일별 접속자',
  chartSaves: '일별 저장 횟수(삭제 포함)',
  chartSavesHelp: '이후 삭제된 저장 포함 · 막대 1개 = 하루(KST)',
  areaFail: {
    overview: '현재 현황을 불러오지 못했습니다.',
    period: '기간 지표를 불러오지 못했습니다.',
    activation: '활성화 지표를 불러오지 못했습니다.',
    members: '회원 목록을 불러오지 못했습니다.',
  },
  emptyTitle: '조건에 맞는 회원이 없습니다.',
  emptyRealName: '이름(실명)은 검색되지 않습니다. ',
  clearAllLong: '검색·필터 모두 지우기',
  clearAll: '모두 지우기',
  searchDescription: '이메일·닉네임 일부로 찾습니다. 이름(실명)은 검색되지 않습니다. 입력하면 바로 적용됩니다.',
  legendAccess: '접속 — 접속 기록의 최근 날짜',
  legendSave: '저장 — 접속 기록이 없어 최근 저장 날짜',
  legendNone: '— 활동 기록 없음',
  legendSort: '정렬은 출처와 무관하게 표시 날짜 기준',
  statusHelp: '상태 표시는 계정 상태 값이며 로그인 차단 작동을 보장하지 않습니다.',
  cardLegendButton: '표시 안내',
  cardLegendAria: '표시 안내: 마지막 활동일 출처와 상태',
} as const;

export const PLACEHOLDER: Record<SearchScope, string> = {
  ALL: '이메일 또는 닉네임 검색',
  EMAIL: '이메일 검색',
  NICKNAME: '닉네임 검색',
};
export const SCOPE_NAME: Record<SearchScope, string> = { ALL: '전체', EMAIL: '이메일', NICKNAME: '닉네임' };
export const SCOPE_OPTIONS = [
  { id: 'ALL', label: '전체', icon: 'filter_alt' },
  { id: 'EMAIL', label: '이메일', icon: 'mail' },
  { id: 'NICKNAME', label: '닉네임', icon: 'badge' },
];

export const SORT_OPTIONS: Array<{ id: MemberSort; label: string; icon: string }> = [
  { id: 'JOINED_DESC', label: '가입일 최신순', icon: 'calendar_today' },
  { id: 'JOINED_ASC', label: '가입일 오래된순', icon: 'calendar_today' },
  { id: 'LAST_ACTIVITY_DESC', label: '마지막 활동 최근순', icon: 'history' },
  { id: 'LAST_ACTIVITY_ASC', label: '마지막 활동 오래된순', icon: 'history' },
  { id: 'KEPT_LINKS_DESC', label: '보관 링크 많은순', icon: 'bookmark' },
  { id: 'KEPT_LINKS_ASC', label: '보관 링크 적은순', icon: 'bookmark' },
  { id: 'FOLDERS_DESC', label: '폴더 많은순', icon: 'folder' },
  { id: 'FOLDERS_ASC', label: '폴더 적은순', icon: 'folder' },
];

export const FILTER_NAMES = { blocked: '차단 회원', recentAccess: '최근 7일 접속', recentSignup: '최근 7일 가입' } as const;

/** 접속자 카드·일별 접속자 ⓘ (R 있음 / 없음, 기술 설계 8.8절 R-01). */
export function accessHelp(range: string, r: string | null, suffix = ''): string {
  if (!r) return `${range} · 관리자 제외 · 접속 기록이 아직 시작되지 않았습니다`;
  return `${range} · 관리자 제외 · 접속 기록은 ${r} KST부터 집계${suffix}`;
}
