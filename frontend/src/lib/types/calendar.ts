/** 대시보드 달력 API 타입 (백엔드 com.web.SearchWeb.dashboard.controller.dto.CalendarResponses). */

export interface CalendarRange {
  timezone: string;
  minDate: string;
  maxDate: string;
  today: string;
}

/** host=null 은 실제 파싱 불가 건(건별 기본 아이콘). */
export interface CalendarSite {
  host: string | null;
  faviconUrl: string | null;
}

/** sites/hasMoreSites=null 은 서버 호스트 파서 미설정(대표 아이콘 미확인). */
export interface CalendarDay {
  date: string;
  count: number;
  sites: CalendarSite[] | null;
  hasMoreSites: boolean | null;
}

export interface CalendarSummary {
  from: string;
  to: string;
  hostsAvailable: boolean;
  days: CalendarDay[];
}

export interface CalendarFolderRef {
  folderId: number;
  folderName: string;
  folderType: 'CUSTOM' | 'UNORGANIZED' | string;
}

export interface CalendarLinkItem {
  bookmarkId: number;
  title: string;
  url: string;
  domain: string | null;
  host: string | null;
  faviconUrl: string | null;
  createdAt: string;
  folder: CalendarFolderRef;
  tags: string[];
}

export interface CalendarDayLinks {
  date: string;
  totalCount: number;
  hostsAvailable: boolean;
  items: CalendarLinkItem[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface CalendarFolderCount extends CalendarFolderRef {
  count: number;
}

export interface CalendarDayFolders {
  date: string;
  totalCount: number;
  folders: CalendarFolderCount[];
}
