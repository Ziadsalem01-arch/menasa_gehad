import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  RotateCcw,
  Trophy,
  X,
  XCircle,
} from 'lucide-react';
import { isSafeHttpUrl } from '../../data/defaults';
import {
  BankQuestion,
  DifficultyLevel,
  ExamAttemptResult,
  WrongQuestionRecord,
} from '../../types/platform';
import {
  clearPracticeSession,
  PracticeSessionMode,
  SavedPracticeAnswer,
  SavedPracticeSession,
  savePracticeSession,
} from '../../utils/sessionStorage';
import { useRunnerBackGuard } from '../../utils/useRunnerBackGuard';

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

export interface SubmitPracticeQuizPayload {
  mode: 'bank' | 'mistakes' | 'lesson';
  lessonKey?: string;
  title?: string;
  questionIds: string[];
  answers: Record<string, number>;
  durationSec: number;
}

interface PracticeQuizRunnerProps {
  studentId: string;
  sessionMode?: PracticeSessionMode;
  lessonKey?: string;
  quizTitle?: string;
  initialSession: SavedPracticeSession;
  questions: BankQuestion[];
  wrongQuestions?: WrongQuestionRecord[];
  bankQuestionIds?: Set<string>;
  savedIds: Set<string>;
  allowBookmark?: boolean;
  customBackLabel?: string;
  customSummaryTitle?: string;
  onSubmitPracticeQuiz: (payload: SubmitPracticeQuizPayload) => Promise<{
    result: ExamAttemptResult;
  }>;
  onToggleBookmark: (questionId: string) => Promise<void>;
  onResolveWrong?: (wrongId: string) => Promise<void>;
  onExit: () => void;
  onFinishedClearSession: () => void;
  onShowToast?: (msg: string, variant?: 'success' | 'warning' | 'error') => void;
}

export const PracticeQuizRunner: React.FC<PracticeQuizRunnerProps> = ({
  studentId,
  sessionMode = 'bank',
  lessonKey,
  quizTitle,
  initialSession,
  questions,
  wrongQuestions = [],
  bankQuestionIds,
  savedIds,
  allowBookmark = true,
  customBackLabel,
  customSummaryTitle,
  onSubmitPracticeQuiz,
  onToggleBookmark,
  onResolveWrong,
  onExit,
  onFinishedClearSession,
  onShowToast,
}) => {
  const isMistakesMode = sessionMode === 'mistakes';
  const isLessonMode = typeof sessionMode === 'string' && sessionMode.startsWith('lesson:');
  const resolvedLessonKey =
    lessonKey || (isLessonMode ? sessionMode.slice('lesson:'.length) : undefined);
  const submitMode: 'bank' | 'mistakes' | 'lesson' = isLessonMode
    ? 'lesson'
    : isMistakesMode
    ? 'mistakes'
    : 'bank';

  const itemsCount = isMistakesMode ? wrongQuestions.length : questions.length;

  const [currentIndex, setCurrentIndex] = useState<number>(() =>
    Math.min(Math.max(0, initialSession.currentIndex), Math.max(0, itemsCount - 1))
  );
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    Object.entries(initialSession.answers || {}).forEach(([qId, ans]) => {
      if (ans && typeof ans.selectedIndex === 'number' && ans.selectedIndex >= 0) {
        initial[qId] = ans.selectedIndex;
      }
    });
    return initial;
  });
  const [startedAtMs] = useState<number>(() => Date.now());
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [resolvedLocalIds, setResolvedLocalIds] = useState<Set<string>>(() => new Set());
  const [confirmExitOpen, setConfirmExitOpen] = useState(false);
  const [submittedResult, setSubmittedResult] = useState<ExamAttemptResult | null>(null);

  const itemIds = isMistakesMode
    ? wrongQuestions.map((w) => w.id)
    : questions.map((q) => q.id);

  const buildNeutralSavedAnswers = (
    selections: Record<string, number>
  ): Record<string, SavedPracticeAnswer> => {
    const map: Record<string, SavedPracticeAnswer> = {};
    Object.entries(selections).forEach(([qId, idx]) => {
      if (typeof idx === 'number' && idx >= 0) {
        map[qId] = {
          selectedIndex: idx,
          isCorrect: false,
          correctIndex: -1,
          exp: '',
        };
      }
    });
    return map;
  };

  const persistProgress = (nextIdx: number, nextSelections: Record<string, number>) => {
    savePracticeSession(
      {
        ...initialSession,
        studentId,
        questionIds: itemIds,
        currentIndex: nextIdx,
        answers: buildNeutralSavedAnswers(nextSelections),
        updatedAtMs: Date.now(),
      },
      sessionMode
    );
  };

  useEffect(() => {
    if (submittedResult) return;
    const handleBeforeUnload = () => {
      persistProgress(currentIndex, selectedAnswers);
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentIndex, selectedAnswers, submittedResult]);

  const currentQuestion = !isMistakesMode ? questions[currentIndex] : undefined;
  const currentWrong = isMistakesMode ? wrongQuestions[currentIndex] : undefined;
  const hasCurrentItem = Boolean(currentQuestion || currentWrong);

  // Intercept browser/mobile Back button to open exit confirmation instead of leaving the app
  useRunnerBackGuard({
    isInProgress: !submittedResult && hasCurrentItem,
    onRequestExitConfirm: () => setConfirmExitOpen(true),
    onBackAfterFinish: onExit,
  });

  useEffect(() => {
    if (!confirmExitOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfirmExitOpen(false);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [confirmExitOpen]);

  const handleSelectOption = (optIdx: number) => {
    if (submittedResult || submitting) return;
    const targetId = isMistakesMode ? currentWrong?.id : currentQuestion?.id;
    if (!targetId) return;
    setSubmitError('');
    const nextSelections: Record<string, number> = {
      ...selectedAnswers,
      [targetId]: optIdx,
    };
    setSelectedAnswers(nextSelections);
    persistProgress(currentIndex, nextSelections);
  };

  const handleNavigate = (targetIdx: number) => {
    const clamped = Math.min(Math.max(0, targetIdx), Math.max(0, itemsCount - 1));
    setSubmitError('');
    setCurrentIndex(clamped);
    persistProgress(clamped, selectedAnswers);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleFinish = async () => {
    if (submitting || submittedResult) return;
    setSubmitError('');
    setSubmitting(true);
    try {
      const durationSec = Math.max(1, Math.round((Date.now() - startedAtMs) / 1000));
      const response = await onSubmitPracticeQuiz({
        mode: submitMode,
        lessonKey: resolvedLessonKey,
        title: quizTitle,
        questionIds: itemIds,
        answers: selectedAnswers,
        durationSec,
      });
      clearPracticeSession(studentId, sessionMode);
      onFinishedClearSession();
      setSubmittedResult(response.result);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'تعذر حفظ النتيجة وتصحيح الإجابات. حاول مرة أخرى.';
      setSubmitError(msg);
      onShowToast?.(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const backButtonLabel =
    customBackLabel ||
    (sessionMode === 'saved'
      ? 'العودة لأسئلتي المحفوظة'
      : sessionMode === 'mistakes'
      ? 'العودة لمراجعة الأخطاء'
      : 'العودة لبنك الأسئلة');

  const summaryTitle =
    customSummaryTitle ||
    (sessionMode === 'saved'
      ? 'نتيجة مراجعة أسئلتي المحفوظة'
      : sessionMode === 'mistakes'
      ? 'نتيجة مراجعة الأخطاء'
      : 'نتيجة تدريب بنك الأسئلة');

  /* ==================== Result Summary View (Revealed ONLY After Submission) ==================== */
  if (submittedResult) {
    const listItems = isMistakesMode
      ? wrongQuestions.map((w, idx) => {
          const detail = submittedResult.answersDetail[idx];
          const selectedIdx =
            detail && typeof detail.selectedIndex === 'number' ? detail.selectedIndex : -1;
          const isAnswered = selectedIdx >= 0;
          const isCorrect = Boolean(detail?.isCorrect);
          return {
            id: w.id,
            bookmarkId: w.questionId,
            canSave:
              allowBookmark &&
              (Boolean(bankQuestionIds?.has(w.questionId)) || w.questionId.startsWith('lq_')),
            wrongRecord: w,
            q: detail?.questionText || w.q,
            imageUrl: w.imageUrl,
            chapter: w.chapter,
            lesson: w.lesson,
            isAnswered,
            isCorrect,
            selectedText:
              detail?.selectedText || (isAnswered ? w.options[selectedIdx] || '—' : 'لم تتم الإجابة'),
            correctText: detail?.correctText || w.options[w.correctIndex] || '—',
            exp: detail?.exp || w.exp || '',
          };
        })
      : questions.map((q, idx) => {
          const detail = submittedResult.answersDetail[idx];
          const selectedIdx =
            detail && typeof detail.selectedIndex === 'number' ? detail.selectedIndex : -1;
          const isAnswered = selectedIdx >= 0;
          const isCorrect = Boolean(detail?.isCorrect);
          const fallbackCorrect =
            typeof q.correct === 'number' && q.options[q.correct] ? q.options[q.correct] : '—';
          return {
            id: q.id,
            bookmarkId: q.id,
            canSave: allowBookmark,
            wrongRecord: undefined as WrongQuestionRecord | undefined,
            q: detail?.questionText || q.q,
            imageUrl: q.imageUrl,
            chapter: q.chapter,
            lesson: q.lesson,
            isAnswered,
            isCorrect,
            selectedText:
              detail?.selectedText || (isAnswered ? q.options[selectedIdx] || '—' : 'لم تتم الإجابة'),
            correctText: detail?.correctText || fallbackCorrect,
            exp: detail?.exp || q.exp || '',
          };
        });

    const total = submittedResult.total || listItems.length;
    const answeredCount = listItems.filter((item) => item.isAnswered).length;
    const correctCount = submittedResult.score;
    const wrongCount = listItems.filter((item) => item.isAnswered && !item.isCorrect).length;
    const unansweredCount = Math.max(0, total - answeredCount);
    const pct = submittedResult.percentage;

    return (
      <div className="space-y-5">
        <div className="bg-[#202124] border border-[#8AB4F8]/50 rounded-2xl p-6 text-center space-y-5">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-[#2563EB]/15 border border-[#8AB4F8]/45 flex items-center justify-center text-[#8AB4F8]">
            <Trophy className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-bold text-[#8AB4F8]">{summaryTitle}</p>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#EAECEF] tabular-nums">
              درجتك: {correctCount} من {total} ({pct}%)
            </h2>
            <p className="text-xs sm:text-sm text-[#A6ABB2]">
              التقدير: <strong className="text-[#EAECEF]">{submittedResult.performanceLevel}</strong> · أجبت عن{' '}
              {answeredCount} من أصل {total} سؤال
            </p>
            <p className="text-xs text-[#34D399] font-semibold">
              تم حفظ نتيجتك وتقرير إجاباتك في سجل النتائج.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5 max-w-md mx-auto">
            <div className="bg-[#1A1B1D] border border-[#34D399]/35 rounded-xl p-3">
              <p className="text-lg font-extrabold text-[#34D399] font-mono-tech tabular-nums">
                {correctCount}
              </p>
              <p className="text-[11px] font-bold text-[#A6ABB2] mt-0.5">إجابة صحيحة</p>
            </div>
            <div className="bg-[#1A1B1D] border border-[#F87171]/35 rounded-xl p-3">
              <p className="text-lg font-extrabold text-[#F87171] font-mono-tech tabular-nums">
                {wrongCount}
              </p>
              <p className="text-[11px] font-bold text-[#A6ABB2] mt-0.5">إجابة خاطئة</p>
            </div>
            <div className="bg-[#1A1B1D] border border-[#313337] rounded-xl p-3">
              <p className="text-lg font-extrabold text-[#EAECEF] font-mono-tech tabular-nums">
                {unansweredCount}
              </p>
              <p className="text-[11px] font-bold text-[#A6ABB2] mt-0.5">لم يُجب</p>
            </div>
          </div>

          {wrongCount > 0 && !isMistakesMode && (
            <p className="text-xs text-[#FBBF24] font-semibold">
              تم حفظ الأسئلة التي أخطأت فيها تلقائياً في تبويب «الأخطاء» لمراجعتها.
            </p>
          )}

          <button
            type="button"
            onClick={onExit}
            className="min-h-[44px] px-6 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>{backButtonLabel}</span>
          </button>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-sm sm:text-base font-extrabold text-[#EAECEF]">
              التقرير التفصيلي للإجابات
            </h3>
            <span className="text-xs text-[#A6ABB2] tabular-nums">{total} سؤال</span>
          </div>

          {listItems.map((item, idx) => {
            const itemSaved = item.canSave && savedIds.has(item.bookmarkId);
            const isWrongResolved = item.wrongRecord
              ? item.wrongRecord.resolved || resolvedLocalIds.has(item.wrongRecord.id)
              : false;

            return (
              <div
                key={item.id}
                className={`bg-[#1A1B1D] rounded-2xl p-4 sm:p-5 space-y-3 text-xs border ${
                  item.isAnswered
                    ? item.isCorrect
                      ? 'border-[#34D399]/35'
                      : 'border-[#F87171]/40'
                    : 'border-[#313337]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[#8AB4F8]">
                      سؤال {idx + 1} · الباب {item.chapter} · الدرس {item.lesson}
                    </span>
                    {item.isAnswered ? (
                      <span
                        className={`font-bold inline-flex items-center gap-1 ${
                          item.isCorrect ? 'text-[#34D399]' : 'text-[#F87171]'
                        }`}
                      >
                        {item.isCorrect ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>إجابة صحيحة</span>
                          </>
                        ) : (
                          <>
                            <XCircle className="w-3.5 h-3.5" />
                            <span>إجابة خاطئة</span>
                          </>
                        )}
                      </span>
                    ) : (
                      <span className="text-[#787D85] font-semibold">لم يُجب</span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {item.wrongRecord && onResolveWrong && (
                      isWrongResolved ? (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-[#34D399]">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>تم إتقان السؤال</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={resolvingId === item.wrongRecord.id}
                          onClick={async () => {
                            if (!item.wrongRecord) return;
                            setResolvingId(item.wrongRecord.id);
                            try {
                              await onResolveWrong(item.wrongRecord.id);
                              setResolvedLocalIds((prev) =>
                                new Set(prev).add(item.wrongRecord!.id)
                              );
                            } catch (err) {
                              onShowToast?.(
                                err instanceof Error ? err.message : 'تعذر تحديث حالة السؤال.',
                                'error'
                              );
                            } finally {
                              setResolvingId(null);
                            }
                          }}
                          className="min-h-[36px] px-3 rounded-xl bg-[#34D399] disabled:opacity-60 text-[#131314] text-xs font-bold cursor-pointer"
                        >
                          {resolvingId === item.wrongRecord.id ? 'جاري الحفظ...' : 'تم إتقان السؤال'}
                        </button>
                      )
                    )}

                    {item.canSave && (
                      <button
                        type="button"
                        onClick={() => onToggleBookmark(item.bookmarkId)}
                        className={`min-h-[36px] px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                          itemSaved
                            ? 'bg-[#282A2D] border-[#8AB4F8] text-[#8AB4F8]'
                            : 'bg-[#202124] border-[#313337] text-[#A6ABB2] hover:text-[#EAECEF]'
                        }`}
                      >
                        {itemSaved ? (
                          <BookmarkCheck className="w-3.5 h-3.5" />
                        ) : (
                          <Bookmark className="w-3.5 h-3.5" />
                        )}
                        <span>{itemSaved ? 'محفوظ في أسئلتي' : 'حفظ'}</span>
                      </button>
                    )}
                  </div>
                </div>

                <p className="text-sm font-bold text-[#EAECEF] leading-relaxed">{item.q}</p>

                {item.imageUrl && isSafeHttpUrl(item.imageUrl) && (
                  <div className="rounded-xl overflow-hidden border border-[#313337] bg-[#202124] max-w-md">
                    <img
                      src={item.imageUrl}
                      alt="صورة توضيحية للسؤال"
                      className="w-full max-h-56 object-contain"
                    />
                  </div>
                )}

                <div className="space-y-1.5 bg-[#202124] border border-[#313337] rounded-xl p-3">
                  <p
                    className={`font-semibold ${
                      !item.isAnswered
                        ? 'text-[#A6ABB2]'
                        : item.isCorrect
                        ? 'text-[#34D399]'
                        : 'text-[#F87171]'
                    }`}
                  >
                    إجابتك: <span className="font-bold">{item.selectedText}</span>
                  </p>
                  {(!item.isAnswered || !item.isCorrect) && (
                    <p className="font-semibold text-[#34D399]">
                      الإجابة الصحيحة: <span className="font-bold">{item.correctText}</span>
                    </p>
                  )}
                </div>

                {item.exp && (
                  <p className="text-[#A6ABB2] leading-relaxed">
                    <strong className="text-[#8AB4F8]">التفسير العلمي: </strong>
                    {item.exp}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (!hasCurrentItem) {
    return (
      <div className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-6 text-center space-y-3">
        <p className="text-sm font-bold text-[#EAECEF]">تعذر تحميل أسئلة الجلسة.</p>
        <button
          type="button"
          onClick={onExit}
          className="min-h-[44px] px-5 rounded-xl bg-[#2563EB] text-white text-xs font-bold cursor-pointer"
        >
          رجوع
        </button>
      </div>
    );
  }

  const activeId = currentWrong ? currentWrong.id : currentQuestion!.id;
  const selectedOpt = selectedAnswers[activeId];
  const hasSelectedCurrent = typeof selectedOpt === 'number' && selectedOpt >= 0;
  const answeredCount = itemIds.filter(
    (id) => typeof selectedAnswers[id] === 'number' && selectedAnswers[id] >= 0
  ).length;
  const bookmarkTargetId = currentWrong ? currentWrong.questionId : currentQuestion!.id;
  const canBookmark =
    allowBookmark &&
    (currentWrong
      ? Boolean(bankQuestionIds?.has(currentWrong.questionId)) ||
        currentWrong.questionId.startsWith('lq_')
      : true);
  const isSaved = canBookmark && savedIds.has(bookmarkTargetId);
  const isLast = currentIndex === itemsCount - 1;

  const displayQuestion = currentWrong
    ? {
        q: currentWrong.q,
        imageUrl: currentWrong.imageUrl,
        options: currentWrong.options,
        chapter: currentWrong.chapter,
        lesson: currentWrong.lesson,
      }
    : currentQuestion!;

  return (
    <div className="space-y-4">
      {/* Runner Header: Exit (with confirmation) + Progress Counter + Bookmark */}
      <div className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-3 sm:p-4 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setConfirmExitOpen(true)}
          className="min-h-[44px] px-3.5 rounded-xl bg-[#202124] border border-[#313337] hover:border-[#F87171]/60 text-xs font-bold text-[#EAECEF] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          aria-label="خروج من الاختبار"
        >
          <X className="w-4 h-4 text-[#F87171]" />
          <span>خروج</span>
        </button>

        <div className="text-center min-w-0">
          <p className="text-xs sm:text-sm font-extrabold text-[#8AB4F8] tabular-nums">
            سؤال {currentIndex + 1} من {itemsCount}
          </p>
          <p className="text-[11px] text-[#A6ABB2] tabular-nums">
            تم اختيار إجابة لـ {answeredCount} من {itemsCount}
          </p>
        </div>

        {canBookmark ? (
          <button
            type="button"
            onClick={() => onToggleBookmark(bookmarkTargetId)}
            className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors ${
              isSaved
                ? 'bg-[#282A2D] border-[#8AB4F8] text-[#8AB4F8]'
                : 'bg-[#202124] border-[#313337] text-[#A6ABB2] hover:text-[#EAECEF]'
            }`}
          >
            {isSaved ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
            <span>{isSaved ? 'محفوظ' : 'حفظ'}</span>
          </button>
        ) : (
          <div className="min-w-[68px] shrink-0" aria-hidden="true" />
        )}
      </div>

      {/* Centered Modal Exit Confirmation */}
      {confirmExitOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setConfirmExitOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#131314]/80 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#202124] border border-[#FBBF24]/60 rounded-2xl p-5 sm:p-6 shadow-2xl space-y-4"
          >
            <p className="text-sm sm:text-base font-bold text-[#EAECEF] leading-relaxed">
              هل تريد الخروج؟ تقدمك هيتحفظ تلقائياً لتكمل من نفس السؤال لاحقاً.
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  persistProgress(currentIndex, selectedAnswers);
                  setConfirmExitOpen(false);
                  onExit();
                }}
                className="min-h-[44px] px-4 rounded-xl bg-[#FBBF24] text-[#131314] text-xs font-bold cursor-pointer"
              >
                نعم، خروج وحفظ التقدم
              </button>
              <button
                type="button"
                onClick={() => setConfirmExitOpen(false)}
                className="min-h-[44px] px-4 rounded-xl bg-[#1A1B1D] border border-[#313337] hover:border-[#8AB4F8] text-xs font-bold text-[#EAECEF] cursor-pointer"
              >
                استكمال الاختبار
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Progress Track */}
      <div className="h-1.5 w-full rounded-full bg-[#202124] overflow-hidden">
        <div
          className="h-full rounded-full bg-[#2563EB] transition-all duration-300"
          style={{ width: `${((currentIndex + 1) / itemsCount) * 100}%` }}
        />
      </div>

      {/* Single Question Card (No right/wrong colors or explanations during solving) */}
      <article className="bg-[#202124] border border-[#313337] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 text-xs text-[#A6ABB2]">
          <span>
            الباب {displayQuestion.chapter} · الدرس {displayQuestion.lesson}
          </span>
          {currentWrong ? (
            <span className="font-bold text-[#8AB4F8] truncate max-w-[60%]">
              {currentWrong.sourceTitle}
            </span>
          ) : currentQuestion ? (
            <span className={`font-bold ${DIFF_TEXT_COLORS[currentQuestion.difficulty]}`}>
              {DIFF_LABELS[currentQuestion.difficulty]}
            </span>
          ) : null}
        </div>

        <h3 className="text-base sm:text-lg font-bold text-[#EAECEF] leading-relaxed">
          {displayQuestion.q}
        </h3>

        {displayQuestion.imageUrl && isSafeHttpUrl(displayQuestion.imageUrl) && (
          <div className="rounded-xl overflow-hidden border border-[#313337] bg-[#1A1B1D] max-w-md">
            <img
              src={displayQuestion.imageUrl}
              alt="صورة توضيحية للسؤال"
              className="w-full max-h-64 object-contain"
            />
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {displayQuestion.options.map((opt, idx) => {
            const isSelected = selectedOpt === idx;
            return (
              <button
                key={idx}
                type="button"
                disabled={submitting}
                onClick={() => handleSelectOption(idx)}
                className={`min-h-[48px] p-3.5 rounded-xl border text-right text-sm font-semibold transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                  isSelected
                    ? 'bg-[#2563EB]/20 border-[#8AB4F8] text-[#EAECEF]'
                    : 'bg-[#1A1B1D] border-[#313337] text-[#EAECEF] hover:border-[#8AB4F8]/60'
                }`}
              >
                <span>{opt}</span>
                {isSelected && (
                  <span className="w-2.5 h-2.5 rounded-full bg-[#8AB4F8] shrink-0" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>

        <p className="text-[11px] text-[#787D85]">
          ستظهر الإجابات الصحيحة والتفسير العلمي ودرجتك المحفوظة بعد الانتهاء من حل جميع الأسئلة.
        </p>

        {submitError && (
          <div className="p-3 rounded-xl bg-[#F87171]/15 border border-[#F87171]/40 text-xs font-semibold text-[#F87171]">
            {submitError}
          </div>
        )}
      </article>

      {/* Navigation Buttons (Previous / Next / Finish & Submit) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          {currentIndex > 0 && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleNavigate(currentIndex - 1)}
              className="min-h-[46px] px-5 rounded-xl bg-[#202124] border border-[#313337] hover:border-[#8AB4F8] text-[#EAECEF] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
              <span>السابق</span>
            </button>
          )}
        </div>

        <div className="flex-1 sm:flex-initial flex justify-end">
          {isLast ? (
            <button
              type="button"
              disabled={submitting || answeredCount === 0}
              onClick={handleFinish}
              className="w-full sm:w-auto min-h-[46px] px-6 rounded-xl bg-[#34D399] hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed text-[#131314] text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-opacity"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{submitting ? 'جاري الحفظ والتصحيح...' : 'إنهاء وعرض النتيجة'}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting || !hasSelectedCurrent}
              onClick={() => handleNavigate(currentIndex + 1)}
              className="w-full sm:w-auto min-h-[46px] px-6 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-opacity"
            >
              <span>التالي</span>
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
