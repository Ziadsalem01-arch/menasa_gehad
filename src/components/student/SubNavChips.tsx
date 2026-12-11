import React from 'react';

export interface SubNavItem<T extends string> {
  id: T;
  label: string;
  Icon?: React.ComponentType<{ className?: string }>;
}

interface SubNavChipsProps<T extends string> {
  items: SubNavItem<T>[];
  activeId: T;
  ariaLabel: string;
  onSelect: (id: T) => void;
}

export function SubNavChips<T extends string>({
  items,
  activeId,
  ariaLabel,
  onSelect,
}: SubNavChipsProps<T>) {
  return (
    <div className="relative md:sticky md:top-16 z-20 -mx-3.5 sm:-mx-6 lg:-mx-8 -mt-4 md:-mt-6 lg:-mt-8 px-3.5 sm:px-6 lg:px-8 py-2 bg-[#131314]/95 backdrop-blur-md border-b border-[#313337]">
      <div
        role="tablist"
        aria-label={ariaLabel}
        className="flex items-center gap-2 overflow-x-auto no-scrollbar flex-nowrap"
      >
        {items.map(({ id, label, Icon }) => {
          const active = activeId === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSelect(id)}
              className={`min-h-[44px] h-[44px] px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer transition-colors ${
                active
                  ? 'bg-[#2563EB] text-white'
                  : 'bg-transparent text-[#A6ABB2] hover:text-[#EAECEF] hover:bg-[#202124]/70'
              }`}
            >
              {Icon && <Icon className="w-4 h-4 shrink-0" />}
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
