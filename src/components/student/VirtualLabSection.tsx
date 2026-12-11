import React, { useState } from 'react';
import { Atom, FlaskConical, TestTubes } from 'lucide-react';
import { ELEMENTS_DATA, PRECIPITATES_DATA } from '../../data/defaults';

export const VirtualLabSection: React.FC = () => {
  const [selectedIdx, setSelectedIdx] = useState<number>(13); // Iron (Fe) default
  const selectedEl = ELEMENTS_DATA[selectedIdx] || ELEMENTS_DATA[0];

  return (
    <div className="space-y-8">
      <div className="pb-4 border-b border-[#313337]">
        <p className="text-xs font-semibold text-[#8AB4F8] mb-1">
          أداة كيميائية تفاعلية · التوزيع الإلكتروني والتحليل الكيفي
        </p>
        <h2 className="text-xl sm:text-2xl font-extrabold text-[#EAECEF]">
          المعمل الافتراضي والجدول الدوري
        </h2>
        <p className="text-sm text-[#A6ABB2] mt-1">
          اختر أي عنصر كيميائي لعرض توزيعه الإلكتروني وكتلته المولية وحالات تأكسده الشائعة.
        </p>
      </div>

      {/* Selected Element Detail Card */}
      <div className="bg-[#1A1B1D] border border-[#8AB4F8]/50 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <div className="w-20 h-20 rounded-2xl bg-[#282A2D] border border-[#8AB4F8]/60 flex flex-col items-center justify-center shrink-0">
              <span className="text-[11px] font-mono-tech text-[#8AB4F8] tabular-nums">
                {selectedEl.num}
              </span>
              <span
                className="text-2xl font-extrabold text-[#EAECEF] leading-tight"
                dir="ltr"
              >
                {selectedEl.sym}
              </span>
              <span className="text-[11px] text-[#A6ABB2] font-semibold">
                {selectedEl.name}
              </span>
            </div>

            <div>
              <p className="text-xs font-semibold text-[#8AB4F8]">
                بطاقة العنصر الكيميائي · {selectedEl.category || 'عنصر'}
              </p>
              <h3 className="text-xl sm:text-2xl font-extrabold text-[#EAECEF] mt-1">
                {selectedEl.name}{' '}
                <span className="text-[#8AB4F8] font-mono-tech" dir="ltr">
                  ({selectedEl.sym})
                </span>
              </h3>
              <p className="text-xs text-[#A6ABB2] mt-1 tabular-nums">
                العدد الذري: <strong className="text-[#EAECEF]">{selectedEl.num}</strong>
              </p>
            </div>
          </div>

          <div className="w-full lg:flex-1 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-[#202124] border border-[#313337] rounded-xl p-3.5">
              <p className="text-xs text-[#787D85] mb-1">الكتلة المولية</p>
              <p
                className="text-sm font-bold text-[#EAECEF] font-mono-tech tabular-nums"
                dir="ltr"
                style={{ textAlign: 'right' }}
              >
                {selectedEl.mass} g/mol
              </p>
            </div>

            <div className="bg-[#202124] border border-[#313337] rounded-xl p-3.5">
              <p className="text-xs text-[#787D85] mb-1">التوزيع الإلكتروني</p>
              <p
                className="text-sm font-bold text-[#8AB4F8] font-mono-tech"
                dir="ltr"
                style={{ textAlign: 'right' }}
              >
                {selectedEl.config}
              </p>
            </div>

            <div className="bg-[#202124] border border-[#313337] rounded-xl p-3.5">
              <p className="text-xs text-[#787D85] mb-1">حالات التأكسد الشائعة</p>
              <p
                className="text-sm font-bold text-[#34D399] font-mono-tech"
                dir="ltr"
                style={{ textAlign: 'right' }}
              >
                {selectedEl.ox}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Periodic Elements Grid (Responsive grid across phones, iPads, and laptops) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between text-xs text-[#A6ABB2]">
          <span className="inline-flex items-center gap-2 font-bold text-[#EAECEF] text-sm">
            <Atom className="w-4 h-4 text-[#8AB4F8]" />
            <span>العناصر الأساسية والسلسلة الانتقالية الأولى</span>
          </span>
        </div>

        <div>
          <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-9 gap-2 sm:gap-2.5">
            {ELEMENTS_DATA.map((el, idx) => {
              const isActive = idx === selectedIdx;
              return (
                <button
                  key={el.num}
                  type="button"
                  onClick={() => setSelectedIdx(idx)}
                  className={`p-2.5 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center justify-center min-h-[78px] ${
                    isActive
                      ? 'bg-[#282A2D] border-[#8AB4F8] text-[#EAECEF] shadow-md'
                      : 'bg-[#202124] border-[#313337] text-[#A6ABB2] hover:border-[#8AB4F8]/50 hover:text-[#EAECEF]'
                  }`}
                >
                  <span className="text-[11px] font-mono-tech tabular-nums opacity-80">
                    {el.num}
                  </span>
                  <span
                    className={`text-lg font-extrabold leading-tight my-0.5 ${
                      isActive ? 'text-[#8AB4F8]' : 'text-[#EAECEF]'
                    }`}
                    dir="ltr"
                  >
                    {el.sym}
                  </span>
                  <span className="text-[11px] font-semibold truncate w-full">
                    {el.name}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Analytical Chemistry Precipitates & Solutions Guide */}
      <div className="space-y-4 pt-2 border-t border-[#313337]">
        <div className="flex items-center gap-2">
          <TestTubes className="w-4 h-4 text-[#8AB4F8]" />
          <h3 className="text-base sm:text-lg font-bold text-[#EAECEF]">
            دليل ألوان الرواسب والمحاليل الشهيرة (الكيمياء التحليلية)
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {PRECIPITATES_DATA.map((p) => (
            <div
              key={p.formula}
              className="bg-[#202124] border border-[#313337] rounded-xl p-4 flex items-center gap-4"
            >
              <div className="flex flex-col items-center shrink-0">
                <div className="w-7 h-14 rounded-t-sm rounded-b-full border-2 border-[#787D85] bg-[#131314] p-0.5 flex flex-col justify-end overflow-hidden">
                  <div
                    className="w-full h-9 rounded-b-full"
                    style={{ backgroundColor: p.color }}
                  />
                </div>
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h4 className="text-sm font-bold text-[#EAECEF]">{p.name}</h4>
                  <span
                    className="text-xs font-mono-tech font-semibold text-[#8AB4F8]"
                    dir="ltr"
                  >
                    {p.formula}
                  </span>
                </div>
                <p className="text-xs text-[#A6ABB2] mt-1 leading-relaxed">{p.desc}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="bg-[#1A1B1D] border border-[#313337] rounded-xl p-4 flex items-center gap-3 text-xs text-[#A6ABB2]">
          <FlaskConical className="w-4 h-4 text-[#8AB4F8] shrink-0" />
          <span>
            تلميح: راجع ألوان رواسب الكاتيونات والأنيونات بانتظام قبل حل امتحانات الباب الثاني للثانوية العامة.
          </span>
        </div>
      </div>
    </div>
  );
};
