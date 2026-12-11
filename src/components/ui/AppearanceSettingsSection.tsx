import React from 'react';
import { CheckCircle2, Palette } from 'lucide-react';
import { THEME_LIST, ThemeDefinition, ThemeId } from '../../theme/themes';

interface AppearanceSettingsSectionProps {
  theme: ThemeId;
  onSelectTheme: (theme: ThemeId) => void;
}

const ThemeMiniPreview: React.FC<{ def: ThemeDefinition }> = ({ def }) => {
  const p = def.preview;
  return (
    <div
      aria-hidden="true"
      className="w-full h-28 rounded-xl p-2 flex flex-col justify-between overflow-hidden"
      style={{
        backgroundColor: p.canvas,
        border: `1px solid ${p.border}`,
      }}
    >
      {/* Mini Header + Body split */}
      <div className="flex items-stretch gap-1.5 flex-1 min-h-0">
        {/* Mini Sidebar */}
        <div
          className="w-7 rounded-lg p-1 flex flex-col gap-1 shrink-0"
          style={{
            backgroundColor: p.sidebar,
            border: `1px solid ${p.border}`,
          }}
        >
          <span
            className="w-full h-2 rounded-sm"
            style={{ backgroundColor: p.accent }}
          />
          <span
            className="w-4/5 h-1.5 rounded-sm opacity-45"
            style={{ backgroundColor: p.textMuted }}
          />
          <span
            className="w-4/5 h-1.5 rounded-sm opacity-30"
            style={{ backgroundColor: p.textMuted }}
          />
        </div>

        {/* Mini Main Panel */}
        <div className="flex-1 flex flex-col gap-1.5 min-w-0">
          <div
            className="rounded-lg p-1.5 flex items-center justify-between gap-1.5"
            style={{
              backgroundColor: p.card,
              border: `1px solid ${p.border}`,
            }}
          >
            <div className="space-y-1 flex-1 min-w-0">
              <span
                className="block w-14 h-1.5 rounded-full"
                style={{ backgroundColor: p.textPrimary }}
              />
              <span
                className="block w-9 h-1 rounded-full opacity-70"
                style={{ backgroundColor: p.textMuted }}
              />
            </div>
            <span
              className="w-6 h-3 rounded-md shrink-0"
              style={{ backgroundColor: p.accent }}
            />
          </div>

          <div className="grid grid-cols-2 gap-1.5 flex-1">
            <div
              className="rounded-lg p-1.5 space-y-1"
              style={{
                backgroundColor: p.card,
                border: `1px solid ${p.border}`,
              }}
            >
              <span
                className="block w-7 h-1.5 rounded-full"
                style={{ backgroundColor: p.textPrimary }}
              />
              <span
                className="block w-10 h-1 rounded-full opacity-60"
                style={{ backgroundColor: p.textMuted }}
              />
            </div>
            <div
              className="rounded-lg p-1.5 space-y-1"
              style={{
                backgroundColor: p.elevated,
                border: `1px solid ${p.border}`,
              }}
            >
              <span
                className="block w-6 h-1.5 rounded-full"
                style={{ backgroundColor: p.textPrimary }}
              />
              <span
                className="block w-9 h-1 rounded-full opacity-60"
                style={{ backgroundColor: p.textMuted }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Mini Bottom Capsule Dock */}
      <div className="pt-1.5 flex justify-center">
        <div
          className="px-2 py-1 rounded-full flex items-center gap-1.5"
          style={{
            backgroundColor: p.dockBg,
            border: `1px solid ${p.border}`,
          }}
        >
          <span
            className="w-4 h-2 rounded-full"
            style={{ backgroundColor: p.dockPill }}
          />
          <span
            className="w-1.5 h-1.5 rounded-full opacity-60"
            style={{ backgroundColor: p.textMuted }}
          />
          <span
            className="w-1.5 h-1.5 rounded-full opacity-60"
            style={{ backgroundColor: p.textMuted }}
          />
        </div>
      </div>
    </div>
  );
};

export const AppearanceSettingsSection: React.FC<AppearanceSettingsSectionProps> = ({
  theme,
  onSelectTheme,
}) => {
  return (
    <section
      id="account-appearance"
      className="scroll-mt-20 bg-[#1A1B1D] border border-[#313337] rounded-2xl p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#313337]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#202124] border border-[#313337] flex items-center justify-center shrink-0">
            <Palette className="w-4 h-4 text-[#8AB4F8]" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-extrabold text-[#EAECEF] truncate">
              المظهر
            </h2>
            <p className="text-[11px] text-[#A6ABB2] font-semibold" dir="ltr">
              Appearance / المظهر
            </p>
          </div>
        </div>

        <span className="text-xs font-bold text-[#8AB4F8] shrink-0">
          يُحفظ لحسابك تلقائياً
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        {THEME_LIST.map((def) => {
          const isActive = theme === def.id;
          return (
            <button
              key={def.id}
              type="button"
              onClick={() => onSelectTheme(def.id)}
              aria-pressed={isActive}
              className={`text-right rounded-2xl p-3.5 border transition-all duration-200 cursor-pointer flex flex-col gap-3 ${
                isActive
                  ? 'bg-[#282A2D] border-[#8AB4F8] shadow-sm'
                  : 'bg-[#202124] border-[#313337] hover:border-[#8AB4F8]/60'
              }`}
            >
              <ThemeMiniPreview def={def} />

              <div className="flex items-start justify-between gap-2 w-full">
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-extrabold text-[#EAECEF] truncate">
                    {def.nameAr}
                  </p>
                  <p className="text-[11px] font-semibold text-[#8AB4F8] truncate" dir="ltr">
                    {def.nameEn}
                  </p>
                </div>

                {isActive && (
                  <span
                    aria-label="الثيم المفعل"
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#2563EB] text-white text-[11px] font-bold shrink-0"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>مفعّل</span>
                  </span>
                )}
              </div>

              <p className="text-xs text-[#A6ABB2] leading-relaxed">
                {def.description}
              </p>
            </button>
          );
        })}
      </div>
    </section>
  );
};
