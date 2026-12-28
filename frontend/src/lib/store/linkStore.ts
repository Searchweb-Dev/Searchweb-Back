import { create } from 'zustand';

interface FilterState {
  searchQuery: string;
  selectedTags: string[];
  sortType: 'latest' | 'oldest' | 'alphabetical';
}

interface LinkStore {
  filters: FilterState;
  
  // Actions
  setSearchQuery: (query: string) => void;
  toggleTagFilter: (tag: string) => void;
  clearTagFilter: () => void;
  showSearchResults: (query: string) => void;
  setSortType: (type: FilterState['sortType']) => void;
  clearFilters: () => void;
}

export const useLinkStore = create<LinkStore>((set) => ({
  filters: {
    searchQuery: '',
    selectedTags: [],
    sortType: 'latest',
  },

  // 검색어 상태 업데이트 (다른 컴포넌트 자동 반영)
  setSearchQuery: (query) =>
    set((state) => ({ filters: { ...state.filters, searchQuery: query } })),

  toggleTagFilter: (tag) =>
    set((state) => {
      const isSelected = state.filters.selectedTags.includes(tag);
      return {
        filters: {
          ...state.filters,
          selectedTags: isSelected
            ? state.filters.selectedTags.filter((t) => t !== tag)
            : [...state.filters.selectedTags, tag],
        },
      };
    }),

  clearTagFilter: () =>
    set((state) => ({ filters: { ...state.filters, selectedTags: [] } })),

  // 다른 화면의 검색 결과를 그대로 보여 준다 (패널에 남아 있던 검색어와 태그 조건을 바꾼다)
  showSearchResults: (query) =>
    set((state) => ({ filters: { ...state.filters, searchQuery: query, selectedTags: [] } })),

  setSortType: (type) =>
    set((state) => ({ filters: { ...state.filters, sortType: type } })),

  clearFilters: () =>
    set(() => ({
      filters: { searchQuery: '', selectedTags: [], sortType: 'latest' },
    })),
}));
