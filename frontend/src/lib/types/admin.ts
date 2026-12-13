/** 관리자 이용자 현황 API 응답 타입 (기술 설계 5절). 날짜는 'YYYY-MM-DD'(KST), 시각은 +09:00 ISO. */

export type PeriodDays = 7 | 30 | 90;

export interface ActiveRange {
  from: string;
  to: string;
  count: number | null;
}

export interface AdminOverview {
  asOf: string;
  today: string;
  collectionStartedAt: string | null;
  totalMembers: number;
  keptLinks: number;
  activeMembers: { today: ActiveRange; last7Days: ActiveRange; last30Days: ActiveRange };
}

/** 접속 날짜 상태 4개 (사용자 승인 2026-12-12). */
export type AccessState = 'NORMAL' | 'ZERO' | 'PARTIAL' | 'NOT_COLLECTED';

export interface DailyPoint {
  date: string;
  newMembers: number;
  saves: number;
  access: { state: AccessState; count: number | null };
}

export interface AdminPeriod {
  asOf: string;
  days: PeriodDays;
  from: string;
  to: string;
  collectionStartedAt: string | null;
  fullCollectionFrom: string | null;
  newMembers: number;
  saves: number;
  noData: boolean;
  daily: DailyPoint[];
}

export interface Rate {
  numerator: number;
  denominator: number;
  ratePercent: number | null;
  emptyReason: 'NO_SIGNUPS' | 'WAITING' | null;
}

export interface SevenDayRate extends Rate {
  waiting: number;
}

export interface AdminActivation {
  asOf: string;
  days: PeriodDays;
  from: string;
  to: string;
  cohortSize: number;
  firstSave: Rate;
  sevenDaySave: SevenDayRate;
}

export type SearchScope = 'ALL' | 'EMAIL' | 'NICKNAME';

export type MemberSort =
  | 'JOINED_DESC' | 'JOINED_ASC'
  | 'LAST_ACTIVITY_DESC' | 'LAST_ACTIVITY_ASC'
  | 'KEPT_LINKS_DESC' | 'KEPT_LINKS_ASC'
  | 'FOLDERS_DESC' | 'FOLDERS_ASC';

export interface MemberFilters {
  blocked: boolean;
  recentAccess: boolean;
  recentSignup: boolean;
}

/** 회원 목록 조회 조건 (적용 검색어만 들어간다 — 입력 중 문자열은 없음). */
export interface MemberQuery {
  query: string;
  scope: SearchScope;
  filters: MemberFilters;
  sort: MemberSort;
  page: number;
}

export interface MemberItem {
  no: number;
  memberId: number;
  email: string | null;
  maskedName: string | null;
  nickname: string | null;
  joinedDate: string;
  lastActivity: { date: string; source: 'ACCESS' | 'SAVE' } | null;
  keptLinks: number;
  folders: number;
  status: 'ACTIVE' | 'BLOCKED';
}

export interface AdminMemberPage {
  asOf: string;
  today: string;
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  pageAdjusted: boolean;
  items: MemberItem[];
}
