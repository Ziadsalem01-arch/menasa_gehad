import React, { useEffect, useRef } from 'react';
import { motion, MotionConfig } from 'motion/react';

export interface FloatingGlassNavItem<T extends string = string> {
  id: T;
  label: string;
  Icon?: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  badgeCount?: number;
  className?: string;
}

export type FloatingGlassNavVariant = 'top' | 'dock' | 'subnav';

interface FloatingGlassNavProps<T extends string> {
  items: FloatingGlassNavItem<T>[];
  activeId: T | null;
  ariaLabel: string;
  layoutId: string;
  variant?: FloatingGlassNavVariant;
  onSelect: (id: T) => void;
  className?: string;
}

const SLIDE_TRANSITION = {
  duration: 0.32,
  ease: [0.22, 1, 0.36, 1] as const,
};

export function FloatingGlassNav<T extends string>({
  items,
  activeId,
  ariaLabel,
  layoutId,
  variant = 'top',
  onSelect,
  className = '',
}: FloatingGlassNavProps<T>) {
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    if (variant !== 'subnav' || !activeId) return;
    const el = itemRefs.current[activeId];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
    }
  }, [activeId, variant]);

  const containerClass =
    variant === 'top'
      ? 'glass-nav-track rounded-full p-1 inline-flex items-center gap-1'
      : variant === 'dock'
      ? 'glass-nav-surface rounded-[26px] md:rounded-full p-1.5 flex items-center gap-1 w-full md:w-auto'
      : 'glass-nav-surface rounded-2xl p-1.5 inline-flex max-w-full items-center gap-1 overflow-x-auto no-scrollbar';

  return (
    <MotionConfig reducedMotion="user">
      <nav aria-label={ariaLabel} className={`${containerClass} ${className}`}>
        {items.map(({ id, label, Icon, badgeCount, className: itemExtraClass = '' }) => {
          const isActive = activeId === id;

          const itemShapeClass =
            variant === 'top'
              ? 'min-h-[40px] px-3 xl:px-4 py-2 rounded-full flex-row gap-2'
              : variant === 'dock'
              ? 'flex-1 md:flex-none min-w-0 min-h-[52px] md:min-h-[44px] px-1.5 md:px-4 py-1.5 md:py-2 rounded-[20px] md:rounded-full flex-col md:flex-row gap-1 md:gap-2'
              : 'min-h-[40px] px-3.5 py-2 rounded-xl flex-row gap-1.5 shrink-0';

          const pillShapeClass =
            variant === 'top'
              ? 'rounded-full'
              : variant === 'dock'
              ? 'rounded-[20px] md:rounded-full'
              : 'rounded-xl';

          const iconSizeClass =
            variant === 'dock'
              ? 'w-5 h-5 md:w-4 md:h-4 shrink-0'
              : variant === 'subnav'
              ? 'w-3.5 h-3.5 shrink-0'
              : 'w-4 h-4 shrink-0';

          const labelSizeClass =
            variant === 'dock'
              ? 'text-[11px] md:text-xs leading-none whitespace-nowrap'
              : 'text-xs xl:text-[13px] leading-none whitespace-nowrap';

          return (
            <button
              key={id}
              ref={(el) => {
                itemRefs.current[id] = el;
              }}
              type="button"
              onClick={() => onSelect(id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative group inline-flex items-center justify-center cursor-pointer select-none glass-nav-item ${itemShapeClass} ${
                isActive ? 'glass-nav-active-fg' : 'glass-nav-item-inactive'
              } ${itemExtraClass}`}
            >
              {isActive && (
                <motion.span
                  aria-hidden="true"
                  layoutId={layoutId}
                  transition={SLIDE_TRANSITION}
                  className={`absolute inset-0 glass-nav-pill pointer-events-none ${pillShapeClass}`}
                />
              )}

              {Icon && (
                <span
                  className={`relative z-10 inline-flex items-center justify-center transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    isActive ? '-translate-y-0.5 scale-[1.06]' : 'group-hover:-translate-y-0.5'
                  }`}
                >
                  <Icon className={iconSizeClass} strokeWidth={isActive ? 2.3 : 1.8} />
                </span>
              )}

              <span
                className={`relative z-10 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${labelSizeClass} ${
                  isActive ? 'font-extrabold opacity-100' : 'font-semibold opacity-85 group-hover:opacity-100'
                }`}
              >
                {label}
              </span>

              {typeof badgeCount === 'number' && badgeCount > 0 && (
                <span
                  className={`relative z-10 px-1.5 py-0.5 rounded-md text-[10px] font-mono-tech tabular-nums transition-colors duration-200 ${
                    isActive
                      ? 'bg-[#2563EB]/20 glass-nav-active-fg'
                      : 'bg-[#FBBF24]/15 text-[#FBBF24]'
                  }`}
                >
                  {badgeCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </MotionConfig>
  );
}
