import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Clock, ExternalLink, Maximize2, X } from 'lucide-react';
import { isSafeHttpUrl, VODAFONE_PRIMARY } from '../../data/defaults';
import { ExamAttemptResult, StudentExamView, StudentProfile } from '../../types/platform';
import {
  clearExamSession,
  computeRemainingExamSeconds,
  loadExamSession,
  SavedExamSession,
  saveExamSession,
  setActiveRunningExamId,
} from '../../utils/sessionStorage';
import { useRunnerBackGuard } from '../../utils/useRunnerBackGuard';

interface ExamRunnerPanelProps {
  student: StudentProfile;
  exam: StudentExamView;
  onBack: () => void;
  onSubmitExam: (
    examId: string,
    answers: Record<number, number>,
    durationSec: number
  ) => Promise<{
    result: ExamAttemptResult;
    updatedPoints: number;
    updatedRank: number;
    totalStudentsInGrade: number;
  }>;
  onShowToast?: (msg: string, variant?: 'success' | 'warning' | 'error') => void;
  onSessionChanged?: () => void;
}

export const ExamRunnerPanel: React.FC<ExamRunnerPanelProps> = ({
  student,
  exam,
  onBack,
  onSubmitExam,
  onShowToast,
  onSessionChanged,
}) => {
  const initSession = (): SavedExamSession => {
    const existing = loadExamSession(student.id, exam.id);
    if (existing) {
      return existing;
    }
    const nowMs = Date.now();
    const durationSecTotal = Math.max(60, (exam.durationMin || 10) * 60);
    const created: SavedExamSession = {
      version: 1,
      studentId: student.id,
      examId: exam.id,
      examTitle: exam.title,
      scope: exam.scope,
      totalQuestions: exam.questions.length,
      questionIds: exam.questions.map((q, idx) => q.id || `${exam.id}_q_${idx}`),
      currentQuestionIndex: 0,
      answers: {},
      durationSecTotal,
      startedAtMs: nowMs,
      endsAtMs: nowMs + durationSecTotal * 1000,
      updatedAtMs: nowMs,
    };
    saveExamSession(created);
    return created;
  };

  const sessionMetaRef = useRef<SavedExamSession | null>(null);
  if (!sessionMetaRef.current || sessionMetaRef.current.examId !== exam.id || sessionMetaRef.current.studentId !== student.id) {
    sessionMetaRef.current = initSession();
  }

  const [examAnswers, setExamAnswers] = useState<Record<number, number>>(
    () => sessionMetaRef.current?.answers || {}
  );
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState<number>(() =>
    Math.min(
      Math.max(0, sessionMetaRef.current?.currentQuestionIndex || 0),
      Math.max(0, exam.questions.length - 1)
    )
  );
  const [remainingSeconds, setRemainingSeconds] = useState<number>(() =>
    sessionMetaRef.current ? computeRemainingExamSeconds(sessionMetaRef.current) : (exam.durationMin || 10) * 60
  );
  const [examOutcome, setExamOutcome] = useState<{
    result: ExamAttemptResult;
    updatedPoints: number;
    updatedRank: number;
    totalStudentsInGrade: number;
  } | null>(null);
  const [submittingExam, setSubmittingExam] = useState(false);
  const [examSubmitError, setExamSubmitError] = useState('');
  const [confirmExitOpen, setConfirmExitOpen] = useState(false);

  const answersRef = useRef(examAnswers);
  answersRef.current = examAnswers;
  const currentIdxRef = useRef(currentQuestionIndex);
  currentIdxRef.current = currentQuestionIndex;
  const questionCardRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const autoSubmitTriggeredRef = useRef(false);

  const persistExamProgress = useCallback(
    (nextAnswers: Record<number, number>, nextIndex: number) => {
      if (!sessionMetaRef.current || examOutcome) return;
      const updated: SavedExamSession = {
        ...sessionMetaRef.current,
        studentId: student.id,
        examId: exam.id,
        examTitle: exam.title,
        scope: exam.scope,
        totalQuestions: exam.questions.length,
        questionIds: exam.questions.map((q, idx) => q.id || `${exam.id}_q_${idx}`),
        currentQuestionIndex: nextIndex,
        answers: nextAnswers,
        updatedAtMs: Date.now(),
      };
      sessionMetaRef.current = updated;
      saveExamSession(updated);
      onSessionChanged?.();
    },
    [student.id, exam.id, exam.title, exam.scope, exam.questions, examOutcome, onSessionChanged]
  );

  // Sync when exam.id changes & notify parent session state initialized
  useEffect(() => {
    const session = initSession();
    sessionMetaRef.current = session;
    autoSubmitTriggeredRef.current = false;
    setExamOutcome(null);
    setExamSubmitError('');
    setConfirmExitOpen(false);
    setExamAnswers(session.answers || {});
    const restoredIdx = Math.min(
      Math.max(0, session.currentQuestionIndex || 0),
      Math.max(0, exam.questions.length - 1)
    );
    setCurrentQuestionIndex(restoredIdx);
    const rem = computeRemainingExamSeconds(session);
    setRemainingSeconds(rem);
    onSessionChanged?.();

    if (restoredIdx > 0 && rem > 0) {
      window.requestAnimationFrame(() => {
        questionCardRefs.current[restoredIdx]?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exam.id, student.id]);

  // Register active runner ID so background dashboard checks don't race
  useEffect(() => {
    if (examOutcome) {
      setActiveRunningExamId(null);
      return;
    }
    setActiveRunningExamId(exam.id);
    return () => {
      setActiveRunningExamId(null);
    };
  }, [exam.id, examOutcome]);

  const handleFinishExam = useCallback(async () => {
    if (examOutcome || submittingExam) return;
    setExamSubmitError('');
    setSubmittingExam(true);
    try {
      const meta = sessionMetaRef.current;
      const startedAt = meta ? meta.startedAtMs : Date.now();
      const durationSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
      const res = await onSubmitExam(exam.id, answersRef.current, durationSec);
      clearExamSession(student.id, exam.id);
      setActiveRunningExamId(null);
      setConfirmExitOpen(false);
      setExamOutcome(res);
      onSessionChanged?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر تسليم الامتحان. حاول مرة أخرى.';
      setExamSubmitError(msg);
      onShowToast?.(msg, 'error');
    } finally {
      setSubmittingExam(false);
    }
  }, [examOutcome, submittingExam, onSubmitExam, exam.id, student.id, onSessionChanged, onShowToast]);

  // Wall-clock timer based on endsAtMs (continues counting accurately during tab backgrounding or sleep)
  useEffect(() => {
    if (examOutcome) return;

    const syncClock = () => {
      const meta = sessionMetaRef.current;
      if (!meta) return;
      const rem = computeRemainingExamSeconds(meta);
      setRemainingSeconds(rem);
      if (rem <= 0 && !autoSubmitTriggeredRef.current) {
        autoSubmitTriggeredRef.current = true;
        handleFinishExam();
      }
    };

    syncClock();
    const timer = window.setInterval(syncClock, 500);
    window.addEventListener('focus', syncClock);
    document.addEventListener('visibilitychange', syncClock);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', syncClock);
      document.removeEventListener('visibilitychange', syncClock);
    };
  }, [exam.id, examOutcome, handleFinishExam]);

  // Flush progress on tab close / reload
  useEffect(() => {
    if (examOutcome) return;
    const handleBeforeUnload = () => {
      persistExamProgress(answersRef.current, currentIdxRef.current);
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [examOutcome, persistExamProgress]);

  // Intercept browser/mobile Back button to open exit confirmation instead of leaving the app
  useRunnerBackGuard({
    isInProgress: !examOutcome,
    onRequestExitConfirm: () => setConfirmExitOpen(true),
    onBackAfterFinish: onBack,
  });

  useEffect(() => {
    if (!confirmExitOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfirmExitOpen(false);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [confirmExitOpen]);

  const handleSelectOption = (qIdx: number, oIdx: number) => {
    if (examOutcome) return;
    const nextAnswers = { ...examAnswers, [qIdx]: oIdx };
    setExamAnswers(nextAnswers);
    setCurrentQuestionIndex(qIdx);
    persistExamProgress(nextAnswers, qIdx);
  };

  const handleFocusQuestion = (qIdx: number, scroll: boolean = false) => {
    if (examOutcome) return;
    setCurrentQuestionIndex(qIdx);
    persistExamProgress(answersRef.current, qIdx);
    if (scroll) {
      questionCardRefs.current[qIdx]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const mins = Math.floor(Math.max(0, remainingSeconds) / 60);
  const secs = Math.max(0, remainingSeconds) % 60;
  const answeredCount = Object.keys(examAnswers).length;

  return (
    <div className="space-y-5">
      <div className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-[#8AB4F8] tabular-nums">
            {exam.targetGrade} · {exam.questions.length} سؤال
            {!examOutcome && ` · تم حل ${answeredCount} من ${exam.questions.length}`}
          </p>
          <h2 className="text-base sm:text-xl font-extrabold text-[#EAECEF] truncate">
            {exam.title}
          </h2>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div
            className={`inline-flex items-center gap-2 min-h-[44px] px-3.5 rounded-xl border font-mono-tech tabular-nums text-sm font-bold ${
              remainingSeconds <= 60 && !examOutcome
                ? 'bg-[#F87171]/15 border-[#F87171]/50 text-[#F87171]'
                : 'bg-[#282A2D] border-[#313337] text-[#8AB4F8]'
            }`}
          >
            <Clock className="w-4 h-4" />
            <span dir="ltr">
              {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
            </span>
          </div>

          {examOutcome ? (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-[#282A2D] border border-[#313337] hover:border-[#8AB4F8] text-xs font-bold text-[#EAECEF] cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
              <span>رجوع</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmExitOpen(true)}
              aria-label="خروج من الامتحان"
              className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-[#282A2D] border border-[#313337] hover:border-[#F87171]/60 text-xs font-bold text-[#EAECEF] cursor-pointer"
            >
              <X className="w-4 h-4 text-[#F87171]" />
              <span>خروج</span>
            </button>
          )}
        </div>
      </div>

      {/* Centered Modal Exit Confirmation (always visible regardless of scroll position) */}
      {confirmExitOpen && !examOutcome && (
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
              هل تريد الخروج؟ تقدمك هيتحفظ، والعداد الزمني للامتحان سيستمر في الحساب حسب الوقت الفعلي.
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  persistExamProgress(answersRef.current, currentIdxRef.current);
                  setConfirmExitOpen(false);
                  onBack();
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
                استكمال الامتحان
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Question Navigation Chips (while in progress) */}
      {!examOutcome && exam.questions.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar flex-nowrap pb-0.5">
          {exam.questions.map((_, qIdx) => {
            const isAnswered = typeof examAnswers[qIdx] === 'number';
            const isCurrent = currentQuestionIndex === qIdx;
            return (
              <button
                key={qIdx}
                type="button"
                onClick={() => handleFocusQuestion(qIdx, true)}
                className={`min-w-[44px] min-h-[44px] h-[44px] px-3 rounded-xl border text-xs font-bold font-mono-tech tabular-nums shrink-0 cursor-pointer transition-colors ${
                  isCurrent
                    ? 'bg-[#2563EB] border-[#8AB4F8] text-white'
                    : isAnswered
                    ? 'bg-[#34D399]/15 border-[#34D399]/60 text-[#34D399]'
                    : 'bg-[#202124] border-[#313337] text-[#A6ABB2] hover:text-[#EAECEF]'
                }`}
              >
                {qIdx + 1}
              </button>
            );
          })}
        </div>
      )}

      {examOutcome && (
        <div className="bg-[#202124] border border-[#8AB4F8]/60 rounded-2xl p-6 text-center space-y-4">
          <p className="text-xs font-semibold text-[#8AB4F8]">
            النتيجة المعتمدة · {examOutcome.result.performanceLevel}
          </p>
          <h3 className="text-2xl sm:text-3xl font-extrabold text-[#EAECEF] tabular-nums">
            {examOutcome.result.score} من {examOutcome.result.total} ({examOutcome.result.percentage}%)
          </h3>
          <p className="text-xs sm:text-sm text-[#A6ABB2]">
            نقاط الامتحان:{' '}
            <strong className="text-[#34D399]">+{examOutcome.result.pointsEarned} نقطة</strong> ·
            إجمالي نقاطك الآن:{' '}
            <strong className="text-[#8AB4F8] font-mono-tech">{examOutcome.updatedPoints}</strong>
          </p>

          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <a
              href={`https://wa.me/2${VODAFONE_PRIMARY}?text=${encodeURIComponent(
                `أ/ جهاد المصري، أنهيت اختبار: ${exam.title}\nالطالب: ${student.name} (${student.grade})\nالنتيجة: ${examOutcome.result.score}/${examOutcome.result.total} (${examOutcome.result.percentage}%)`
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#34D399] text-[#131314] text-xs font-bold"
            >
              <span>إرسال النتيجة للمعلمة</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      )}

      <div className="space-y-4">
        {exam.questions.map((qObj, qIdx) => {
          const detail = examOutcome?.result.answersDetail[qIdx];
          const chosen = examAnswers[qIdx];

          return (
            <div
              key={qIdx}
              ref={(el) => {
                questionCardRefs.current[qIdx] = el;
              }}
              onClick={() => {
                if (!examOutcome && currentQuestionIndex !== qIdx) {
                  handleFocusQuestion(qIdx, false);
                }
              }}
              className={`bg-[#202124] border rounded-2xl p-5 space-y-4 transition-colors ${
                !examOutcome && currentQuestionIndex === qIdx
                  ? 'border-[#8AB4F8]/70'
                  : 'border-[#313337]'
              }`}
            >
              <h4 className="text-sm sm:text-base font-bold text-[#EAECEF] leading-relaxed">
                <span className="text-[#8AB4F8] ml-2 font-mono-tech tabular-nums">
                  {qIdx + 1}.
                </span>
                {qObj.q}
              </h4>

              {qObj.imageUrl && isSafeHttpUrl(qObj.imageUrl) && (
                <img
                  src={qObj.imageUrl}
                  alt="صورة السؤال"
                  className="rounded-xl border border-[#313337] max-h-64 object-contain"
                />
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {qObj.options.map((opt, oIdx) => {
                  const isSelected = chosen === oIdx;
                  let optStyle =
                    'bg-[#1A1B1D] border-[#313337] text-[#EAECEF] hover:border-[#8AB4F8]/60';
                  if (detail) {
                    if (oIdx === detail.correctIndex) {
                      optStyle = 'bg-[#34D399]/15 border-[#34D399] text-[#34D399]';
                    } else if (isSelected && !detail.isCorrect) {
                      optStyle = 'bg-[#F87171]/15 border-[#F87171] text-[#F87171]';
                    }
                  } else if (isSelected) {
                    optStyle = 'bg-[#282A2D] border-[#8AB4F8] text-[#8AB4F8]';
                  }

                  return (
                    <label
                      key={oIdx}
                      className={`flex items-center gap-3 min-h-[48px] p-3.5 rounded-xl border text-sm font-semibold transition-colors ${
                        examOutcome ? 'cursor-default' : 'cursor-pointer'
                      } ${optStyle}`}
                    >
                      <input
                        type="radio"
                        name={`ex_q_${qIdx}`}
                        checked={isSelected}
                        disabled={Boolean(examOutcome)}
                        onChange={() => handleSelectOption(qIdx, oIdx)}
                        className="w-4 h-4 accent-[#8AB4F8]"
                      />
                      <span className="flex-1">{opt}</span>
                    </label>
                  );
                })}
              </div>

              {detail && (
                <div className="p-3.5 rounded-xl bg-[#1A1B1D] border border-[#313337] text-xs sm:text-sm text-[#A6ABB2]">
                  <strong className="text-[#8AB4F8]">التفسير العلمي: </strong>
                  {detail.exp}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {!examOutcome && (
        <div className="space-y-3">
          {examSubmitError && (
            <div className="p-3.5 rounded-xl bg-[#F87171]/15 border border-[#F87171]/40 text-xs font-semibold text-[#F87171]">
              {examSubmitError}
            </div>
          )}
          <button
            type="button"
            disabled={submittingExam}
            onClick={handleFinishExam}
            className="w-full min-h-[48px] py-3.5 px-5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white font-bold text-sm sm:text-base cursor-pointer"
          >
            {submittingExam ? 'جاري التصحيح...' : 'تسليم الإجابات وعرض النتيجة'}
          </button>
        </div>
      )}
    </div>
  );
};

interface SandboxedHtmlViewerProps {
  title: string;
  htmlCode: string;
  onBack: () => void;
}

export const SandboxedHtmlViewer: React.FC<SandboxedHtmlViewerProps> = ({
  title,
  htmlCode,
  onBack,
}) => {
  const htmlFrameRef = useRef<HTMLIFrameElement>(null);

  useRunnerBackGuard({
    isInProgress: false,
    onRequestExitConfirm: onBack,
    onBackAfterFinish: onBack,
  });

  return (
    <div className="space-y-4">
      <div className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm sm:text-base font-bold text-[#EAECEF] truncate min-w-0 flex-1">{title}</h3>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => htmlFrameRef.current?.requestFullscreen?.().catch(() => {})}
            className="min-h-[44px] px-3.5 rounded-xl bg-[#282A2D] border border-[#313337] text-xs font-bold text-[#EAECEF] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Maximize2 className="w-4 h-4" />
            <span>ملء الشاشة</span>
          </button>
          <button
            type="button"
            onClick={onBack}
            className="min-h-[44px] px-3.5 rounded-xl bg-[#282A2D] border border-[#313337] text-xs font-bold text-[#EAECEF] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" />
            <span>رجوع</span>
          </button>
        </div>
      </div>
      <iframe
        ref={htmlFrameRef}
        srcDoc={htmlCode}
        sandbox="allow-scripts allow-forms allow-modals"
        title={title}
        className="w-full h-[65dvh] sm:h-[75dvh] min-h-[380px] sm:min-h-[520px] rounded-2xl border border-[#313337] bg-[#1A1B1D]"
      />
    </div>
  );
};
