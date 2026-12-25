import React, { useState, useRef, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';

export interface SortOption {
  id: string;
  label: string;
  icon: string;
}

/** 메뉴 의미 속성이 켜졌을 때 트리거에 붙일 속성(renderTrigger 사용처가 펼쳐 쓴다). */
export interface SortTriggerAria {
  'aria-haspopup'?: 'menu';
  'aria-expanded'?: boolean;
}

interface SortDropdownProps {
  value: string;
  onChange: (value: string) => void;
  options: SortOption[];
  className?: string;
  panelClassName?: string;
  align?: 'left' | 'right';
  renderTrigger?: (props: { 
    selectedOption: SortOption | null; 
    isOpen: boolean; 
    toggle: () => void;
    /** menuSemantics 일 때만 값이 있다. 기본값에서는 빈 객체. */
    triggerAria: SortTriggerAria;
  }) => React.ReactNode;
  /** 크기. 기본 'sm' = 기존 사용처 모양 그대로. 'md' = 관리자 화면 한 단계 큰 모양(인계서 v1.2 §3.6). */
  size?: 'sm' | 'md';
  /** 트리거 aria-haspopup/expanded, 메뉴 role=menu, 항목 menuitemradio/aria-checked. 기본 false(속성 없음). */
  menuSemantics?: boolean;
  /** Esc 로 닫고 트리거로 초점 복귀. 기본 false. */
  closeOnEscape?: boolean;
  /** 트리거 접근 이름(기본 트리거에만). */
  triggerLabel?: string;
}

const MD = {
  trigger:
    'group flex items-center gap-[5px] px-2.5 py-1.5 border border-gray-200/60 dark:border-white/8 rounded-sm text-[12px] leading-4 font-medium transition-all duration-200 bg-white/50 dark:bg-slate-900/50 text-gray-600 dark:text-white focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-purple-500',
  triggerIcon:
    'material-symbols-outlined grid h-4 w-4 place-items-center !text-[16px] text-gray-400 dark:text-gray-500 group-hover:text-purple-500 dark:group-hover:text-purple-400 transition-colors',
  chevron:
    'material-symbols-outlined grid h-4 w-4 place-items-center !text-[16px] text-gray-400 dark:text-gray-500 transition-all duration-200 group-hover:text-purple-500 dark:group-hover:text-purple-400',
  panel:
    'absolute top-full mt-1 w-[188px] bg-white/95 dark:bg-slate-950/95 backdrop-blur-md rounded-lg shadow-[0_8px_30px_rgb(0,0,0,0.08)] dark:shadow-[0_8px_30px_rgb(0,0,0,0.4)] border border-gray-100/50 dark:border-white/8 py-1.5 z-popover flex flex-col animate-in fade-in slide-in-from-top-1 duration-200',
  item:
    'group/item flex h-8 items-center gap-2.5 px-3 py-2 mx-1 rounded-sm text-[12px] leading-4 font-medium hover:bg-purple-100/60 dark:hover:bg-purple-900/30 transition-all text-left relative focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-purple-500',
  itemIcon: 'material-symbols-outlined grid h-4 w-4 place-items-center !text-[16px] transition-colors duration-200',
  bar: 'absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-[18px] bg-purple-500 dark:bg-purple-400 rounded-r-full',
};

/**
 * 프로젝트 전반에서 사용되는 통일된 스타일의 정렬 드롭다운 컴포넌트.
 * RightPanel과 MyLinksPage의 스타일을 계승하며, backdrop-blur와 애니메이션을 포함합니다.
 * size·menuSemantics·closeOnEscape 를 지정하지 않으면 출력·동작이 기존과 같다(SortDropdown.regression.test.tsx).
 */
export function SortDropdown({
  value,
  onChange,
  options,
  className = "",
  panelClassName = "",
  align = 'left',
  renderTrigger,
  size = 'sm',
  menuSemantics = false,
  closeOnEscape = false,
  triggerLabel,
}: SortDropdownProps) {
  const t = useTranslations('ui');
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const md = size === 'md';

  const hasOptions = options && options.length > 0;
  const selectedOption = hasOptions 
    ? (options.find(opt => opt.id === value) || options[0]) 
    : null;

  // 외부 클릭 시 드롭다운 닫기
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  // Esc 닫기(옵션) — 트리거(컨테이너의 첫 버튼)로 초점 복귀
  useEffect(() => {
    if (!closeOnEscape || !isOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setIsOpen(false);
      containerRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [closeOnEscape, isOpen]);

  const handleOptionClick = (id: string) => {
    onChange(id);
    setIsOpen(false);
  };

  const triggerAria: SortTriggerAria = menuSemantics
    ? { 'aria-haspopup': 'menu', 'aria-expanded': isOpen }
    : {};

  return (
    <div ref={containerRef} className={cn("relative", className)}>
      {/* Trigger Button */}
      {renderTrigger ? (
        renderTrigger({ 
          selectedOption, 
          isOpen, 
          toggle: () => hasOptions && setIsOpen(!isOpen),
          triggerAria,
        })
      ) : md ? (
        <button
          type="button"
          disabled={!hasOptions}
          aria-label={triggerLabel}
          {...triggerAria}
          onClick={() => hasOptions && setIsOpen(!isOpen)}
          className={cn(
            MD.trigger,
            hasOptions
              ? "hover:bg-purple-50/50 dark:hover:bg-purple-900/20 hover:border-purple-200/50 dark:hover:border-purple-500/30"
              : "opacity-50 cursor-not-allowed grayscale-[0.5]"
          )}
        >
          <span aria-hidden="true" className={MD.triggerIcon}>{selectedOption?.icon || 'filter_list'}</span>
          <span>{selectedOption?.label || (hasOptions ? '' : t('sortUnavailable'))}</span>
          <span aria-hidden="true" className={cn(MD.chevron, isOpen && "rotate-180 text-purple-500 dark:text-purple-400")}>expand_more</span>
        </button>
      ) : (
        <button
          type="button"
          disabled={!hasOptions}
          onClick={() => hasOptions && setIsOpen(!isOpen)}
          {...triggerAria}
          className={cn(
            "group flex items-center gap-1 px-2 py-1 border border-gray-200/60 dark:border-white/8 rounded-md text-[10px] font-medium transition-all duration-200 bg-white/50 dark:bg-slate-900/50 text-gray-600 dark:text-white",
            hasOptions 
              ? "hover:bg-purple-50/50 dark:hover:bg-purple-900/20 hover:border-purple-200/50 dark:hover:border-purple-500/30" 
              : "opacity-50 cursor-not-allowed grayscale-[0.5]"
          )}
        >
          <span className="material-symbols-outlined !text-[12px] text-gray-400 dark:text-gray-500 group-hover:text-purple-500 dark:group-hover:text-purple-400 transition-colors">
            {selectedOption?.icon || 'filter_list'}
          </span>
          <span>{selectedOption?.label || (hasOptions ? '' : t('sortUnavailable'))}</span>
          <span className={cn(
            "material-symbols-outlined !text-[12px] text-gray-400 dark:text-gray-500 transition-all duration-200 group-hover:text-purple-500 dark:group-hover:text-purple-400",
            isOpen && "rotate-180 text-purple-500 dark:text-purple-400"
          )}>expand_more</span>
        </button>
      )}

      {/* Dropdown Menu */}
      {hasOptions && isOpen && (
        <div
          role={menuSemantics ? 'menu' : undefined}
          className={cn(
            md
              ? MD.panel
              : "absolute top-full mt-1 w-36 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md rounded-xl shadow-[0_8px_30px_rgb(0,0,0,0.08)] dark:shadow-[0_8px_30px_rgb(0,0,0,0.4)] border border-gray-100/50 dark:border-white/8 py-1.5 z-30 flex flex-col animate-in fade-in slide-in-from-top-1 duration-200",
            align === 'right' ? "right-0 origin-top-right" : "left-0 origin-top-left",
            panelClassName
          )}
        >
          {options.map((option) => {
            const isSelected = option.id === value;
            const itemAria = menuSemantics ? { role: 'menuitemradio', 'aria-checked': isSelected } : {};
            return (
              <button
                key={option.id}
                type="button"
                {...itemAria}
                onClick={() => handleOptionClick(option.id)}
                className={md ? MD.item : "group/item flex items-center gap-2.5 px-3 py-1.5 mx-1 rounded-lg text-[10px] font-medium hover:bg-purple-100/60 dark:hover:bg-purple-900/30 transition-all text-left relative"}
              >
                <span
                  aria-hidden={md ? true : undefined}
                  className={md
                    ? cn(MD.itemIcon, isSelected ? 'text-purple-500' : 'text-gray-400 group-hover/item:text-purple-400 dark:text-gray-500 dark:group-hover/item:text-purple-400')
                    : `material-symbols-outlined !text-[14px] transition-colors duration-200 ${isSelected ? 'text-purple-500' : 'text-gray-400 group-hover/item:text-purple-400 dark:text-gray-500 dark:group-hover/item:text-purple-400'}`}
                >
                  {option.icon}
                </span>
                <span className={`transition-colors duration-200 ${isSelected ? 'text-purple-600 dark:text-purple-400 font-semibold' : 'text-gray-600 dark:text-white group-hover/item:text-gray-900 dark:group-hover/item:text-white'}`}>
                  {option.label}
                </span>
                {isSelected && (
                  <div className={md ? MD.bar : "absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-4 bg-purple-500 rounded-r-full"} />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
