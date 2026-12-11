import React, { useState } from 'react';
import { Bookmark, BookmarkCheck, CheckCircle2, XCircle } from 'lucide-react';
import { isSafeHttpUrl } from '../../data/defaults';
import { BankQuestion, DifficultyLevel } from '../../types/platform';

const DIFF_LABELS: Record<DifficultyLevel, string> = {
  easy: 'سهل',
  medium: 'متوسط',
  hard: 'صعب',
};

const DIFF_TEXT_COLORS: Record<DifficultyLevel, string> = {
  easy: 'text-[#34D399]',
  medium: 'text-[#8AB4F8]',
  hard: 'text-[#FBBF24]',
};

interface PracticeQuestionCardProps {
  q: BankQuestion & { isSaved?: boolean };
  index: number;
  saved: boolean;
  onCheck: (questionId: string, selectedIndex: number) => Promise<{
    isCorrect: boolean;
    correctIndex: number;
    exp: string;
  }>;
  onToggleBookmark: (questionId: string) => Promise<void>;
}

export const PracticeQuestionCard: React.FC<PracticeQuestionCardProps> = ({
  q,
  index,
  saved,
  onCheck,
  onToggleBookmark,
}) => {
  const [selected, setSelected] = useState<number | null>(null);
  const [checked, setChecked] = useState<{
    isCorrect: boolean;
    correctIndex: number;
    exp: string;
  } | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState('');

  const handleSelectAndCheck = async (optIdx: number) => {
    if (checked || checking) return;
    setSelected(optIdx);
    setCheckError('');
    setChecking(true);
    try {
      const res = await onCheck(q.id, optIdx);
      setChecked(res);
    } catch (err) {
      setSelected(null);
      setCheckError(err instanceof Error ? err.message : 'تعذر التحقق من الإجابة.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <article className="bg-[#202124] border border-[#313337] rounded-2xl p-5 space-y-4">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-[#A6ABB2]">
          سؤال <strong className="font-mono-tech text-[#8AB4F8]">{index + 1}</strong> · الباب{' '}
          {q.chapter} · الدرس {q.lesson} ·{' '}
          <span className={`font-bold ${DIFF_TEXT_COLORS[q.difficulty]}`}>
            {DIFF_LABELS[q.difficulty]}
          </span>
        </span>
        <button
          type="button"
          onClick={() => onToggleBookmark(q.id)}
          className={`inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
            saved
              ? 'bg-[#282A2D] border-[#8AB4F8] text-[#8AB4F8]'
              : 'bg-[#1A1B1D] border-[#313337] text-[#A6ABB2] hover:text-[#EAECEF]'
          }`}
        >
          {saved ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
          <span>{saved ? 'محفوظ' : 'حفظ'}</span>
        </button>
      </div>

      <h4 className="text-sm sm:text-base font-bold text-[#EAECEF] leading-relaxed">{q.q}</h4>

      {q.imageUrl && isSafeHttpUrl(q.imageUrl) && (
        <div className="rounded-xl overflow-hidden border border-[#313337] bg-[#1A1B1D] max-w-md">
          <img
            src={q.imageUrl}
            alt="صورة توضيحية للسؤال"
            className="w-full max-h-64 object-contain"
          />
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {q.options.map((opt, idx) => {
          let style = 'bg-[#1A1B1D] border-[#313337] text-[#EAECEF] hover:border-[#8AB4F8]/60';
          if (checked) {
            if (idx === checked.correctIndex) {
              style = 'bg-[#34D399]/15 border-[#34D399] text-[#34D399]';
            } else if (selected === idx && !checked.isCorrect) {
              style = 'bg-[#F87171]/15 border-[#F87171] text-[#F87171]';
            }
          } else if (selected === idx) {
            style = 'bg-[#282A2D] border-[#8AB4F8] text-[#8AB4F8]';
          }

          return (
            <button
              key={idx}
              type="button"
              disabled={Boolean(checked)}
              onClick={() => handleSelectAndCheck(idx)}
              className={`min-h-[48px] p-3.5 rounded-xl border text-right text-sm font-semibold transition-colors flex items-center justify-between gap-2 ${
                checked ? 'cursor-default' : 'cursor-pointer'
              } ${style}`}
            >
              <span>{opt}</span>
              {checked && idx === checked.correctIndex && (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              )}
              {checked && selected === idx && !checked.isCorrect && (
                <XCircle className="w-4 h-4 shrink-0" />
              )}
            </button>
          );
        })}
      </div>

      {checkError && (
        <div className="p-3 rounded-xl bg-[#F87171]/15 border border-[#F87171]/40 text-xs font-semibold text-[#F87171]">
          {checkError}
        </div>
      )}

      {checked && (
        <div className="p-3.5 rounded-xl bg-[#1A1B1D] border border-[#313337] text-xs sm:text-sm text-[#A6ABB2] leading-relaxed">
          <strong className="text-[#8AB4F8]">التفسير العلمي: </strong>
          {checked.exp}
        </div>
      )}
    </article>
  );
};
