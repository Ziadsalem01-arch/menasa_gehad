import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronsUpDown,
  Loader2,
  MoreVertical,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';

export type BadgeTone = 'green' | 'yellow' | 'red' | 'gray';

const BADGE_CLASSES: Record<BadgeTone, string> = {
  green: 'bg-[#34D399]/12 border-[#34D399]/35 text-[#34D399]',
  yellow: 'bg-[#FBBF24]/12 border-[#FBBF24]/35 text-[#FBBF24]',
  red: 'bg-[#F87171]/12 border-[#F87171]/35 text-[#F87171]',
  gray: 'bg-[#282A2D] border-[#313337] text-[#A6ABB2]',
};

export const AdminStatusBadge: React.FC<{
  tone: BadgeTone;
  label: string;
}> = ({ tone, label }) => (
  <span
    className={`inline-flex items-center px-2.5 py-0.5 rounded-lg border text-[11px] font-bold whitespace-nowrap shrink-0 ${BADGE_CLASSES[tone]}`}
  >
    {label}
  </span>
);

export const AdminSectionHeader: React.FC<{
  title: string;
  count?: number;
  subtitle?: string;
  addLabel?: string;
  onAdd?: () => void;
  extraAction?: React.ReactNode;
}> = ({ title, count, subtitle, addLabel, onAdd, extraAction }) => (
  <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#313337]">
    <div className="min-w-0">
      <div className="flex items-center gap-2">
        <h2 className="text-lg sm:text-xl font-extrabold text-[#EAECEF] truncate">{title}</h2>
        {typeof count === 'number' && (
          <span className="px-2 py-0.5 rounded-lg bg-[#202124] border border-[#313337] text-xs font-mono-tech tabular-nums text-[#8AB4F8] shrink-0">
            {count}
          </span>
        )}
      </div>
      {subtitle && <p className="text-xs text-[#A6ABB2] mt-1">{subtitle}</p>}
    </div>

    <div className="flex flex-wrap items-center gap-2 shrink-0">
      {extraAction}
      {addLabel && onAdd && (
        <AdminButton variant="primary" onClick={onAdd}>
          <Plus className="w-4 h-4 shrink-0" />
          <span>{addLabel}</span>
        </AdminButton>
      )}
    </div>
  </div>
);

export interface HorizontalSubNavItem {
  id: string;
  label: string;
  Icon?: React.ComponentType<{ className?: string }>;
  badgeCount?: number;
}

export const AdminHorizontalSubNav: React.FC<{
  items: HorizontalSubNavItem[];
  activeId: string;
  ariaLabel: string;
  onSelect: (id: string) => void;
}> = ({ items, activeId, ariaLabel, onSelect }) => (
  <nav aria-label={ariaLabel} className="flex flex-wrap items-center gap-2">
    {items.map(({ id, label, Icon, badgeCount }) => {
      const isActive = activeId === id;
      return (
        <button
          key={id}
          type="button"
          onClick={() => onSelect(id)}
          aria-current={isActive ? 'page' : undefined}
          className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-bold whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
            isActive
              ? 'bg-[#2563EB] border-[#2563EB] text-white'
              : 'bg-[#1A1B1D] border-[#313337] text-[#A6ABB2] hover:text-[#EAECEF] hover:border-[#8AB4F8]/60'
          }`}
        >
          {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
          <span>{label}</span>
          {typeof badgeCount === 'number' && badgeCount > 0 && (
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono-tech tabular-nums ${
                isActive ? 'bg-white/20 text-white' : 'bg-[#FBBF24]/15 text-[#FBBF24]'
              }`}
            >
              {badgeCount}
            </span>
          )}
        </button>
      );
    })}
  </nav>
);

export interface ActiveFilterChip {
  key: string;
  label: string;
  onRemove: () => void;
}

export const AdminSearchFilterBar: React.FC<{
  searchValue: string;
  onSearchChange: (val: string) => void;
  searchPlaceholder?: string;
  activeFilters: ActiveFilterChip[];
  onOpenFilter: () => void;
  onClearAllFilters: () => void;
  trailingAction?: React.ReactNode;
}> = ({
  searchValue,
  onSearchChange,
  searchPlaceholder = 'بحث...',
  activeFilters,
  onOpenFilter,
  onClearAllFilters,
  trailingAction,
}) => {
  const activeCount = activeFilters.length;

  return (
    <div className="space-y-2.5">
      {/* Single row: Search Input + Filter Button (+ optional compact add/trailing actions) */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-[#787D85] pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchValue}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            className="w-full h-11 pr-10 pl-11 rounded-xl bg-[#1A1B1D] border border-[#313337] focus:border-[#8AB4F8] focus:outline-none text-sm text-[#EAECEF] placeholder-[#787D85]"
          />
          {searchValue && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="مسح البحث"
              className="w-10 h-10 rounded-xl text-[#A6ABB2] hover:text-[#EAECEF] flex items-center justify-center cursor-pointer absolute left-0.5 top-1/2 -translate-y-1/2"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenFilter}
          aria-label="تصفية النتائج"
          className={`min-h-[44px] h-11 px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-2 cursor-pointer shrink-0 transition-colors ${
            activeCount > 0
              ? 'bg-[#2563EB]/15 border-[#8AB4F8]/60 text-[#8AB4F8]'
              : 'bg-[#1A1B1D] border-[#313337] hover:border-[#8AB4F8] text-[#EAECEF]'
          }`}
        >
          <SlidersHorizontal className="w-4 h-4 shrink-0" />
          <span>تصفية</span>
          {activeCount > 0 && (
            <span className="w-5 h-5 rounded-full bg-[#2563EB] text-white text-[11px] font-mono-tech tabular-nums flex items-center justify-center leading-none">
              {activeCount}
            </span>
          )}
        </button>

        {trailingAction}
      </div>

      {/* Removable active filter chips (hidden when 0 filters active) */}
      {activeCount > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {activeFilters.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={f.onRemove}
              className="min-h-[40px] px-3 py-1.5 rounded-full bg-[#202124] border border-[#8AB4F8]/45 hover:border-[#F87171]/60 text-xs font-bold text-[#EAECEF] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <span>{f.label}</span>
              <X className="w-3.5 h-3.5 text-[#A6ABB2]" />
            </button>
          ))}

          <button
            type="button"
            onClick={onClearAllFilters}
            className="min-h-[40px] px-2.5 text-xs font-bold text-[#8AB4F8] hover:underline cursor-pointer"
          >
            مسح الكل
          </button>
        </div>
      )}
    </div>
  );
};

export interface FilterGroupOption {
  id: string;
  label: string;
}

export interface FilterGroupConfig {
  key: string;
  title: string;
  options: FilterGroupOption[];
  selectedId: string;
  onSelect: (id: string) => void;
}

export const AdminFilterSheet: React.FC<{
  isOpen: boolean;
  title?: string;
  groups: FilterGroupConfig[];
  liveCount: number;
  itemUnitLabel: string;
  onReset: () => void;
  onApply: () => void;
  onClose: () => void;
}> = ({
  isOpen,
  title = 'تصفية النتائج',
  groups,
  liveCount,
  itemUnitLabel,
  onReset,
  onApply,
  onClose,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-[#131314]/80 backdrop-blur-sm md:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full md:max-w-xl bg-[#202124] border border-[#313337] rounded-t-2xl md:rounded-2xl shadow-2xl flex flex-col max-h-[88dvh] overflow-hidden"
      >
        {/* Mobile grab bar */}
        <div className="md:hidden pt-2.5 pb-1 flex justify-center bg-[#1A1B1D]">
          <span className="w-10 h-1 rounded-full bg-[#313337]" aria-hidden="true" />
        </div>

        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 bg-[#1A1B1D] border-b border-[#313337] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <SlidersHorizontal className="w-4 h-4 text-[#8AB4F8] shrink-0" />
            <h3 className="text-base font-extrabold text-[#EAECEF] truncate">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-11 h-11 rounded-xl bg-[#202124] border border-[#313337] hover:border-[#8AB4F8] text-[#A6ABB2] hover:text-[#EAECEF] flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Wrapping Filter Groups (Zero horizontal scroll) */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-5">
          {groups.map((group) => (
            <div key={group.key} className="space-y-2.5">
              <p className="text-xs font-extrabold text-[#8AB4F8]">{group.title}</p>
              <div className="flex flex-wrap gap-2">
                {group.options.map((opt) => {
                  const isActive = group.selectedId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => group.onSelect(opt.id)}
                      className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-[#2563EB] border-[#2563EB] text-white'
                          : 'bg-[#1A1B1D] border-[#313337] text-[#A6ABB2] hover:text-[#EAECEF] hover:border-[#8AB4F8]/60'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Sticky Footer */}
        <div className="px-4 sm:px-6 pt-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] bg-[#1A1B1D] border-t border-[#313337] flex items-center gap-2.5 shrink-0">
          <AdminButton variant="secondary" onClick={onReset} className="text-[#A6ABB2]">
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>إعادة ضبط</span>
          </AdminButton>

          <AdminButton variant="primary" onClick={onApply} className="flex-1 tabular-nums">
            عرض ({liveCount}) {itemUnitLabel}
          </AdminButton>
        </div>
      </div>
    </div>
  );
};

export interface ActionMenuItem {
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  onClick: () => void;
  danger?: boolean;
}

export const AdminActionMenu: React.FC<{
  items: ActionMenuItem[];
  ariaLabel?: string;
}> = ({ items, ariaLabel = 'خيارات العنصر' }) => {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointer = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointer);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  return (
    <div ref={wrapperRef} className="relative shrink-0">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        aria-label={ariaLabel}
        aria-expanded={open}
        className="w-11 h-11 rounded-xl bg-[#1A1B1D] border border-[#313337] hover:border-[#8AB4F8] text-[#A6ABB2] hover:text-[#EAECEF] flex items-center justify-center cursor-pointer transition-colors"
      >
        <MoreVertical className="w-4 h-4" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute left-0 mt-1.5 w-44 rounded-xl bg-[#1A1B1D] border border-[#313337] shadow-2xl overflow-hidden z-40 divide-y divide-[#313337]/60"
        >
          {items.map((item, idx) => {
            const Icon = item.icon;
            return (
              <button
                key={idx}
                type="button"
                role="menuitem"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(false);
                  item.onClick();
                }}
                className={`w-full min-h-[44px] px-3.5 py-2.5 text-right text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors ${
                  item.danger
                    ? 'text-[#F87171] hover:bg-[#F87171]/10'
                    : 'text-[#EAECEF] hover:bg-[#282A2D]'
                }`}
              >
                {Icon && <Icon className="w-4 h-4 shrink-0" />}
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const AdminSheetModal: React.FC<{
  isOpen: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  submitLabel?: string;
  onSubmit?: () => void | Promise<void>;
  submitting?: boolean;
  submitDisabled?: boolean;
  extraFooter?: React.ReactNode;
  children: React.ReactNode;
}> = ({
  isOpen,
  title,
  subtitle,
  onClose,
  submitLabel = 'حفظ',
  onSubmit,
  submitting = false,
  submitDisabled = false,
  extraFooter,
  children,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose, submitting]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-[#131314]/80 backdrop-blur-sm md:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full md:max-w-2xl bg-[#202124] border border-[#313337] rounded-t-2xl md:rounded-2xl shadow-2xl flex flex-col max-h-[90dvh] md:max-h-[86dvh] overflow-hidden"
      >
        {/* Mobile grab bar */}
        <div className="md:hidden pt-2.5 pb-1 flex justify-center bg-[#1A1B1D]">
          <span className="w-10 h-1 rounded-full bg-[#313337]" aria-hidden="true" />
        </div>

        {/* Sheet Header */}
        <div className="px-4 sm:px-6 py-3.5 bg-[#1A1B1D] border-b border-[#313337] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-extrabold text-[#EAECEF] truncate">
              {title}
            </h3>
            {subtitle && (
              <p className="text-xs text-[#A6ABB2] mt-0.5 truncate">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="إغلاق"
            className="w-11 h-11 rounded-xl bg-[#202124] border border-[#313337] hover:border-[#8AB4F8] text-[#A6ABB2] hover:text-[#EAECEF] flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
          {children}
        </div>

        {/* Sticky Footer */}
        {(onSubmit || extraFooter) && (
          <div className="px-4 sm:px-6 pt-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] bg-[#1A1B1D] border-t border-[#313337] flex flex-wrap items-center justify-end gap-2.5 shrink-0">
            {extraFooter}
            {onSubmit && (
              <>
                <AdminButton
                  variant="secondary"
                  onClick={onClose}
                  disabled={submitting}
                  className="text-[#A6ABB2]"
                >
                  إلغاء
                </AdminButton>
                <AdminButton
                  variant="primary"
                  onClick={onSubmit}
                  loading={submitting}
                  disabled={submitDisabled}
                  className="flex-1 sm:flex-none px-6"
                >
                  <span>{submitting ? 'جاري الحفظ...' : submitLabel}</span>
                </AdminButton>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export const AdminConfirmDeleteModal: React.FC<{
  isOpen: boolean;
  itemName: string;
  description?: string;
  deleting?: boolean;
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
}> = ({
  isOpen,
  itemName,
  description = 'لا يمكن التراجع عن هذا الإجراء بعد تأكيد الحذف.',
  deleting = false,
  onCancel,
  onConfirm,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleting) onCancel();
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [isOpen, deleting, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-[#131314]/85 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="تأكيد الحذف"
      onClick={() => {
        if (!deleting) onCancel();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[#202124] border border-[#F87171]/45 rounded-2xl p-5 sm:p-6 space-y-4 shadow-2xl"
      >
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#F87171]/15 border border-[#F87171]/35 text-[#F87171] flex items-center justify-center shrink-0">
            <Trash2 className="w-5 h-5" />
          </div>
          <div className="min-w-0 space-y-1">
            <h3 className="text-base font-extrabold text-[#EAECEF]">تأكيد الحذف</h3>
            <p className="text-xs sm:text-sm text-[#A6ABB2] leading-relaxed">
              هل تريد حذف <strong className="text-[#EAECEF]">{itemName}</strong>؟
            </p>
            <p className="text-xs text-[#787D85]">{description}</p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <AdminButton variant="secondary" disabled={deleting} onClick={onCancel}>
            إلغاء
          </AdminButton>
          <AdminButton
            variant="danger"
            loading={deleting}
            onClick={onConfirm}
            className="px-5"
          >
            <span>{deleting ? 'جاري الحذف...' : 'تأكيد الحذف'}</span>
          </AdminButton>
        </div>
      </div>
    </div>
  );
};

export const AdminEmptyState: React.FC<{
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ icon: Icon, title, description, actionLabel, onAction }) => (
  <div className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-8 text-center space-y-3">
    <div className="w-12 h-12 rounded-2xl bg-[#202124] border border-[#313337] flex items-center justify-center mx-auto text-[#8AB4F8]">
      <Icon className="w-5 h-5" />
    </div>
    <div className="space-y-1">
      <p className="text-sm font-extrabold text-[#EAECEF]">{title}</p>
      {description && <p className="text-xs text-[#A6ABB2] max-w-md mx-auto">{description}</p>}
    </div>
    {actionLabel && onAction && (
      <AdminButton variant="primary" onClick={onAction} className="px-5">
        <Plus className="w-4 h-4 shrink-0" />
        <span>{actionLabel}</span>
      </AdminButton>
    )}
  </div>
);

export const AdminSkeletonList: React.FC<{ rows?: number }> = ({ rows = 4 }) => (
  <div className="space-y-3 animate-pulse" aria-label="جاري تحديث البيانات">
    <div className="h-11 rounded-xl bg-[#1A1B1D] border border-[#313337]" />
    <div className="space-y-2.5">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-[72px] rounded-2xl bg-[#202124] border border-[#313337]"
        />
      ))}
    </div>
  </div>
);

export const ADMIN_INPUT_CLASS =
  'w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#1A1B1D] border border-[#313337] focus:border-[#8AB4F8] focus:outline-none text-sm text-[#EAECEF] placeholder-[#787D85] disabled:opacity-55';

export const ADMIN_SELECT_CLASS =
  'w-full min-h-[48px] pr-4 pl-10 py-2.5 rounded-2xl bg-[#202124] border border-[#313337] hover:border-[#8AB4F8]/60 focus:border-[#8AB4F8] focus:outline-none text-base sm:text-sm font-semibold text-[#EAECEF] cursor-pointer appearance-none truncate disabled:opacity-55 transition-colors';

export interface AdminSelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  wrapperClassName?: string;
}

export const AdminSelect: React.FC<AdminSelectProps> = ({
  className = '',
  wrapperClassName = '',
  children,
  ...rest
}) => (
  <div className={`relative w-full min-w-0 ${wrapperClassName}`}>
    <select {...rest} className={`${ADMIN_SELECT_CLASS} ${className}`}>
      {children}
    </select>
    <ChevronsUpDown
      aria-hidden="true"
      className="w-4 h-4 text-[#A6ABB2] pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 shrink-0"
    />
  </div>
);

export type AdminButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

const BUTTON_VARIANT_CLASSES: Record<AdminButtonVariant, string> = {
  primary: 'bg-[#2563EB] hover:bg-[#1D4ED8] border-transparent text-white',
  secondary:
    'bg-[#1A1B1D] border-[#313337] hover:border-[#8AB4F8] text-[#EAECEF]',
  danger:
    'bg-[#F87171]/12 border-[#F87171]/40 hover:bg-[#F87171]/20 text-[#F87171]',
  ghost:
    'bg-transparent border-transparent hover:bg-[#282A2D] text-[#A6ABB2] hover:text-[#EAECEF]',
};

export interface AdminButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: AdminButtonVariant;
  loading?: boolean;
}

export const AdminButton: React.FC<AdminButtonProps> = ({
  variant = 'secondary',
  loading = false,
  disabled,
  className = '',
  children,
  ...rest
}) => (
  <button
    type="button"
    {...rest}
    disabled={disabled || loading}
    className={`min-h-[44px] px-4 rounded-xl border text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap disabled:opacity-55 disabled:cursor-not-allowed ${BUTTON_VARIANT_CLASSES[variant]} ${className}`}
  >
    {loading && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
    {children}
  </button>
);
