import React from 'react';
import { ChevronsUpDown } from 'lucide-react';

export interface StyledSelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

interface StyledSelectProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: StyledSelectOption[];
  placeholder?: string;
  disabled?: boolean;
  error?: string;
  className?: string;
  selectClassName?: string;
}

export const StyledSelect: React.FC<StyledSelectProps> = ({
  id,
  label,
  value,
  onChange,
  options,
  placeholder,
  disabled = false,
  error,
  className = '',
  selectClassName = '',
}) => {
  const isPlaceholderSelected = Boolean(placeholder && value === '');

  return (
    <div className={`space-y-2 ${className}`}>
      <label
        htmlFor={id}
        className="block text-xs sm:text-sm font-semibold text-[#A6ABB2] text-right"
      >
        {label}
      </label>

      <div className="relative">
        <select
          id={id}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          className={`w-full min-h-[48px] sm:min-h-[50px] pr-4 pl-10 rounded-2xl bg-[#202124] border ${
            error
              ? 'border-[#F87171]'
              : 'border-[#313337] hover:border-[#8AB4F8]/60 focus:border-[#8AB4F8]'
          } text-base sm:text-sm font-semibold ${
            isPlaceholderSelected ? 'text-[#787D85]' : 'text-[#EAECEF]'
          } focus:outline-none appearance-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors text-right ${selectClassName}`}
        >
          {placeholder && (
            <option value="" className="bg-[#1A1B1D] text-[#787D85]">
              {placeholder}
            </option>
          )}
          {options.map((opt) => (
            <option
              key={opt.value}
              value={opt.value}
              disabled={opt.disabled}
              className="bg-[#1A1B1D] text-[#EAECEF]"
            >
              {opt.label}
            </option>
          ))}
        </select>

        <ChevronsUpDown
          aria-hidden="true"
          className="w-4 h-4 text-[#A6ABB2] pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2"
        />
      </div>

      {error && <p className="text-xs text-[#F87171] font-medium">{error}</p>}
    </div>
  );
};
