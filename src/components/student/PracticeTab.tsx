import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Play,
  RotateCcw,
} from 'lucide-react';
import { formatChapterLabel, LESSON_NAMES } from '../../data/defaults';
import {
  BankQuestion,
  DifficultyLevel,
  ExamAttemptResult,
  PracticeSubViewId,
  StudentChapterView,
  StudentProfile,
  StudentQuestionsHubPayload,
  WrongQuestionRecord,
} from '../../types/platform';
import {
  clearPracticeSession,
  loadPracticeSession,
  SavedPracticeSession,
  savePracticeSession,
} from '../../utils/sessionStorage';
import {
  buildContentOnlyChapterOptions,
  buildContentOnlyLessonOptions,
  filterPracticeBankQuestions,
  getMatchingSavedQuestions,
  shuffleQuizItems,
} from '../../utils/quizAndProgress';
import { StyledSelect } from '../ui/StyledSelect';
import { PracticeQuizRunner, type SubmitPracticeQuizPayload } from './PracticeQuizRunner';
import { SubNavChips } from './SubNavChips';

const DIFFICULTY_FILTER_OPTIONS = [
  { value: 'all', label: 'مختلط (جميع المستويات)' },
  { value: 'easy', label: 'سهل' },
  { value: 'medium', label: 'متوسط' },
  { value: 'hard', label: 'صعب' },
];

interface PracticeTabProps {
  student: StudentProfile;
  view: PracticeSubViewId;
  data: StudentQuestionsHubPayload;
  chapters?: StudentChapterView[];
  onSelectView: (view: PracticeSubViewId) => void;
  onSubmitPracticeQuiz: (payload: SubmitPracticeQuizPayload) => Promise<{
    result: ExamAttemptResult;
  }>;
  onToggleBookmark: (questionId: string) => Promise<void>;
  onResolveWrong: (wrongId: string) => Promise<void>;
  onGoToLessons: () => void;
  onShowToast?: (msg: string, variant?: 'success' | 'warning' | 'error') => void;
}

const SUB_TABS: {
  id: PracticeSubViewId;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'bank', label: 'بنك الأسئلة', Icon: BookOpen },
  { id: 'saved', label: 'أسئلتي', Icon: Bookmark },
  { id: 'mistakes', label: 'الأخطاء', Icon: RotateCcw },
];

const DIFF_LABELS: Record<'all' | DifficultyLevel, string> = {
  all: 'مختلط',
  easy: 'سهل',
  medium: 'متوسط',
  hard: 'صعب',
};

function formatArabicCount(count: number): string {
  if (count === 0) return '0 أسئلة';
  if (count === 1) return 'سؤال واحد';
  if (count === 2) return 'سؤالان';
  if (count >= 3 && count <= 10) return `${count} أسئلة`;
  return `${count} سؤالاً`;
}

type TabPracticeMode = 'bank' | 'mistakes';

type ActiveRunnerState =
  | {
      mode: 'bank';
      session: SavedPracticeSession;
      questions: BankQuestion[];
    }
  | {
      mode: 'mistakes';
      session: SavedPracticeSession;
      wrongQuestions: WrongQuestionRecord[];
    };

function matchesChapterFilter(itemChapter: number, filterVal: number): boolean {
  if (filterVal === 0) return true;
  if (filterVal === -1) return itemChapter === 0;
  return itemChapter === filterVal;
}

function matchesLessonFilter(
  itemLesson: number,
  chapterFilterVal: number,
  lessonFilterVal: number
): boolean {
  if (chapterFilterVal <= 0 || lessonFilterVal === 0) return true;
  if (lessonFilterVal === -1) return itemLesson === 0;
  return itemLesson === lessonFilterVal;
}

function formatChapterFilterSummary(val: number): string {
  if (val === 0) return 'جميع الأبواب';
  if (val === -1) return 'على المنهج كله';
  return formatChapterLabel(val);
}

function formatLessonFilterSummary(val: number): string {
  if (val === 0) return 'جميع الدروس';
  if (val === -1) return 'على الباب كاملاً';
  return LESSON_NAMES[val - 1] || `الدرس ${val}`;
}

function formatQuestionScopeBadge(ch: number, ls: number): string {
  if (ch === 0) return 'على المنهج كله';
  const chLabel = formatChapterLabel(ch);
  if (ls === 0) return `${chLabel} · الباب كاملاً`;
  return `${chLabel} · ${LESSON_NAMES[ls - 1] || `الدرس ${ls}`}`;
}

export const PracticeTab: React.FC<PracticeTabProps> = ({
  student,
  view,
  data,
  chapters = [],
  onSelectView,
  onSubmitPracticeQuiz,
  onToggleBookmark,
  onResolveWrong,
  onGoToLessons,
  onShowToast,
}) => {
  // Bank filters
  const [bankChapter, setBankChapter] = useState<number>(0); // 0 = all chapters
  const [bankLesson, setBankLesson] = useState<number>(0); // 0 = all lessons
  const [diffFilter, setDiffFilter] = useState<'all' | DifficultyLevel>('all');
  const [bankSavedOnly, setBankSavedOnly] = useState<boolean>(false);

  // Saved filters
  const [savedChapter, setSavedChapter] = useState<number>(0);
  const [savedLesson, setSavedLesson] = useState<number>(0);
  const [savedDiffFilter, setSavedDiffFilter] = useState<'all' | DifficultyLevel>('all');

  // Mistakes filters
  const [mistakesChapter, setMistakesChapter] = useState<number>(0);
  const [mistakesLesson, setMistakesLesson] = useState<number>(0);

  // Saved incomplete practice sessions per mode ('bank' | 'mistakes')
  const [savedSessions, setSavedSessions] = useState<
    Record<TabPracticeMode, SavedPracticeSession | null>
  >(() => ({
    bank: loadPracticeSession(student.id, 'bank'),
    mistakes: loadPracticeSession(student.id, 'mistakes'),
  }));

  const refreshPracticeSessions = useCallback(() => {
    setSavedSessions({
      bank: loadPracticeSession(student.id, 'bank'),
      mistakes: loadPracticeSession(student.id, 'mistakes'),
    });
  }, [student.id]);

  const [activeRunner, setActiveRunner] = useState<ActiveRunnerState | null>(null);
  const [confirmRestartMode, setConfirmRestartMode] = useState<TabPracticeMode | null>(null);
  const [expandedSavedAnswers, setExpandedSavedAnswers] = useState<Record<string, boolean>>({});

  useEffect(() => {
    refreshPracticeSessions();
  }, [refreshPracticeSessions, view]);

  useEffect(() => {
    setActiveRunner((prev) => (prev && prev.mode !== view ? null : prev));
    setConfirmRestartMode(null);
  }, [view]);

  const activeWrong = useMemo(
    () => data.wrongQuestions.filter((w) => !w.resolved),
    [data.wrongQuestions]
  );
  const resolvedWrong = useMemo(
    () => data.wrongQuestions.filter((w) => w.resolved),
    [data.wrongQuestions]
  );

  // Content-only chapter & lesson filter options per view (never show empty chapters/lessons)
  const bankChapterOptions = useMemo(
    () => buildContentOnlyChapterOptions(data.bankQuestions, chapters, 'جميع الأبواب'),
    [data.bankQuestions, chapters]
  );
  const bankLessonOptions = useMemo(
    () => buildContentOnlyLessonOptions(data.bankQuestions, bankChapter, chapters),
    [data.bankQuestions, bankChapter, chapters]
  );

  const savedChapterOptions = useMemo(
    () => buildContentOnlyChapterOptions(data.savedQuestions, chapters, 'جميع الأبواب'),
    [data.savedQuestions, chapters]
  );
  const savedLessonOptions = useMemo(
    () => buildContentOnlyLessonOptions(data.savedQuestions, savedChapter, chapters),
    [data.savedQuestions, savedChapter, chapters]
  );

  const mistakesChapterOptions = useMemo(
    () => buildContentOnlyChapterOptions(activeWrong, chapters, 'جميع الأبواب'),
    [activeWrong, chapters]
  );
  const mistakesLessonOptions = useMemo(
    () => buildContentOnlyLessonOptions(activeWrong, mistakesChapter, chapters),
    [activeWrong, mistakesChapter, chapters]
  );

  // Auto-reset chapter/lesson filters if content changed and current selection no longer exists
  useEffect(() => {
    if (
      bankChapter !== 0 &&
      !bankChapterOptions.some((opt) => Number(opt.value) === bankChapter)
    ) {
      setBankChapter(0);
      setBankLesson(0);
    }
  }, [bankChapter, bankChapterOptions]);

  useEffect(() => {
    if (
      bankChapter > 0 &&
      bankLesson !== 0 &&
      !bankLessonOptions.some((opt) => Number(opt.value) === bankLesson)
    ) {
      setBankLesson(0);
    }
  }, [bankChapter, bankLesson, bankLessonOptions]);

  useEffect(() => {
    if (
      savedChapter !== 0 &&
      !savedChapterOptions.some((opt) => Number(opt.value) === savedChapter)
    ) {
      setSavedChapter(0);
      setSavedLesson(0);
    }
  }, [savedChapter, savedChapterOptions]);

  useEffect(() => {
    if (
      savedChapter > 0 &&
      savedLesson !== 0 &&
      !savedLessonOptions.some((opt) => Number(opt.value) === savedLesson)
    ) {
      setSavedLesson(0);
    }
  }, [savedChapter, savedLesson, savedLessonOptions]);

  useEffect(() => {
    if (
      mistakesChapter !== 0 &&
      !mistakesChapterOptions.some((opt) => Number(opt.value) === mistakesChapter)
    ) {
      setMistakesChapter(0);
      setMistakesLesson(0);
    }
  }, [mistakesChapter, mistakesChapterOptions]);

  useEffect(() => {
    if (
      mistakesChapter > 0 &&
      mistakesLesson !== 0 &&
      !mistakesLessonOptions.some((opt) => Number(opt.value) === mistakesLesson)
    ) {
      setMistakesLesson(0);
    }
  }, [mistakesChapter, mistakesLesson, mistakesLessonOptions]);

  // Cascaded saved questions matching preceding filters (chapter, lesson, difficulty)
  const matchingSavedQuestions = useMemo(
    () =>
      getMatchingSavedQuestions(data.savedQuestions, {
        chapter: bankChapter,
        lesson: bankLesson,
        difficulty: diffFilter,
      }),
    [data.savedQuestions, bankChapter, bankLesson, diffFilter]
  );
  const hasMatchingSavedQuestions = matchingSavedQuestions.length > 0;

  useEffect(() => {
    if (!hasMatchingSavedQuestions && bankSavedOnly) {
      setBankSavedOnly(false);
    }
  }, [hasMatchingSavedQuestions, bankSavedOnly]);

  const savedIds = new Set(data.savedQuestions.map((s) => s.id));
  const bankQuestionIds = new Set(data.bankQuestions.map((q) => q.id));

  if (activeRunner) {
    const runnerQuizTitle =
      activeRunner.mode === 'mistakes'
        ? 'اختبار مراجعة الأخطاء'
        : `تدريب بنك الأسئلة (${formatChapterFilterSummary(
            activeRunner.session.filters.chapter
          )})`;
    return (
      <PracticeQuizRunner
        studentId={student.id}
        sessionMode={activeRunner.mode}
        quizTitle={runnerQuizTitle}
        initialSession={activeRunner.session}
        questions={activeRunner.mode === 'mistakes' ? [] : activeRunner.questions}
        wrongQuestions={activeRunner.mode === 'mistakes' ? activeRunner.wrongQuestions : []}
        bankQuestionIds={bankQuestionIds}
        savedIds={savedIds}
        onSubmitPracticeQuiz={onSubmitPracticeQuiz}
        onToggleBookmark={onToggleBookmark}
        onResolveWrong={onResolveWrong}
        onShowToast={onShowToast}
        onExit={() => {
          setActiveRunner(null);
          refreshPracticeSessions();
        }}
        onFinishedClearSession={() => {
          refreshPracticeSessions();
        }}
      />
    );
  }

  /* ==================== Filtered Lists & Summaries ==================== */
  // 1. Bank
  const effectiveSavedOnly = bankSavedOnly && hasMatchingSavedQuestions;
  const filteredBankQuestions = filterPracticeBankQuestions(
    data.bankQuestions,
    data.savedQuestions,
    {
      chapter: bankChapter,
      lesson: bankLesson,
      difficulty: diffFilter,
      savedOnly: effectiveSavedOnly,
    }
  );

  const bankSummaryParts: string[] = [formatChapterFilterSummary(bankChapter)];
  if (bankChapter > 0) {
    bankSummaryParts.push(formatLessonFilterSummary(bankLesson));
  }
  bankSummaryParts.push(DIFF_LABELS[diffFilter]);
  if (effectiveSavedOnly) {
    bankSummaryParts.push('الأسئلة المحفوظة فقط');
  }
  const bankFilterSummaryLine = `${bankSummaryParts.join(' · ')} — ${formatArabicCount(
    filteredBankQuestions.length
  )}`;

  // 2. Saved
  const filteredSavedQuestions = data.savedQuestions.filter((q) => {
    if (!matchesChapterFilter(q.chapter, savedChapter)) return false;
    if (!matchesLessonFilter(q.lesson, savedChapter, savedLesson)) return false;
    if (savedDiffFilter !== 'all' && q.difficulty !== savedDiffFilter) return false;
    return true;
  });

  const savedSummaryParts: string[] = [formatChapterFilterSummary(savedChapter)];
  if (savedChapter > 0) {
    savedSummaryParts.push(formatLessonFilterSummary(savedLesson));
  }
  savedSummaryParts.push(DIFF_LABELS[savedDiffFilter]);
  const savedFilterSummaryLine = `${savedSummaryParts.join(' · ')} — ${formatArabicCount(
    filteredSavedQuestions.length
  )}`;

  // 3. Mistakes
  const filteredMistakeQuestions = activeWrong.filter((w) => {
    if (!matchesChapterFilter(w.chapter, mistakesChapter)) return false;
    if (!matchesLessonFilter(w.lesson, mistakesChapter, mistakesLesson)) return false;
    return true;
  });

  const mistakesSummaryParts: string[] = [formatChapterFilterSummary(mistakesChapter)];
  if (mistakesChapter > 0) {
    mistakesSummaryParts.push(formatLessonFilterSummary(mistakesLesson));
  }
  const mistakesFilterSummaryLine = `${mistakesSummaryParts.join(' · ')} — ${formatArabicCount(
    filteredMistakeQuestions.length
  )}`;

  /* ==================== Saved Session Resolution per Mode ==================== */
  const savedBankSession = savedSessions.bank;
  const bankAndSavedById = new Map<string, BankQuestion>();
  data.bankQuestions.forEach((q) => bankAndSavedById.set(q.id, q));
  data.savedQuestions.forEach((q) => {
    if (!bankAndSavedById.has(q.id)) bankAndSavedById.set(q.id, q);
  });
  const validBankSavedQuestions: BankQuestion[] = savedBankSession
    ? savedBankSession.questionIds
        .map((id) => bankAndSavedById.get(id))
        .filter((q): q is BankQuestion => Boolean(q))
    : [];

  const savedMistakesSession = savedSessions.mistakes;
  const validSavedMistakeQuestions: WrongQuestionRecord[] = savedMistakesSession
    ? savedMistakesSession.questionIds
        .map((id) => data.wrongQuestions.find((w) => w.id === id))
        .filter((w): w is WrongQuestionRecord => Boolean(w))
    : [];
  const hasAnyUnresolvedSavedMistake = validSavedMistakeQuestions.some((w) => !w.resolved);

  /* ==================== Handlers ==================== */
  const handleStartNewSession = (
    mode: TabPracticeMode,
    questionsList: (BankQuestion | WrongQuestionRecord)[],
    filters: SavedPracticeSession['filters']
  ) => {
    if (questionsList.length === 0) return;
    const prevIds = savedSessions[mode]?.questionIds;
    const shuffledList = shuffleQuizItems(questionsList, prevIds);
    const newSession: SavedPracticeSession = {
      version: 1,
      studentId: student.id,
      filters,
      questionIds: shuffledList.map((q) => q.id),
      currentIndex: 0,
      answers: {},
      updatedAtMs: Date.now(),
    };
    savePracticeSession(newSession, mode);
    refreshPracticeSessions();
    setConfirmRestartMode(null);
    if (mode === 'mistakes') {
      setActiveRunner({
        mode: 'mistakes',
        session: newSession,
        wrongQuestions: shuffledList as WrongQuestionRecord[],
      });
    } else {
      setActiveRunner({
        mode,
        session: newSession,
        questions: shuffledList as BankQuestion[],
      });
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleResumeSession = (mode: TabPracticeMode) => {
    const session = savedSessions[mode];
    if (!session) return;
    setConfirmRestartMode(null);
    if (mode === 'bank') {
      if (validBankSavedQuestions.length === 0) return;
      setActiveRunner({ mode: 'bank', session, questions: validBankSavedQuestions });
    } else {
      if (validSavedMistakeQuestions.length === 0 || !hasAnyUnresolvedSavedMistake) return;
      setActiveRunner({ mode: 'mistakes', session, wrongQuestions: validSavedMistakeQuestions });
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleConfirmClearSavedSession = (mode: TabPracticeMode) => {
    clearPracticeSession(student.id, mode);
    refreshPracticeSessions();
    setConfirmRestartMode(null);
  };

  const renderResumeBanner = (
    mode: TabPracticeMode,
    session: SavedPracticeSession | null,
    totalItemsCount: number
  ) => {
    if (!session || totalItemsCount === 0) return null;
    const isConfirming = confirmRestartMode === mode;
    return (
      <div className="bg-[#202124] border border-[#8AB4F8]/60 rounded-2xl p-4 sm:p-5 space-y-3">
        <p className="text-sm font-bold text-[#EAECEF]">
          عندك جلسة سابقة لم تكتمل (سؤال{' '}
          {Math.min(session.currentIndex + 1, totalItemsCount)} من {totalItemsCount})
        </p>

        {isConfirming ? (
          <div className="bg-[#1A1B1D] border border-[#FBBF24]/50 rounded-xl p-3.5 space-y-2.5">
            <p className="text-xs font-bold text-[#FBBF24]">
              هل أنت متأكد؟ سيتم مسح تقدم الجلسة السابقة للبدء من جديد.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleConfirmClearSavedSession(mode)}
                className="min-h-[44px] px-4 rounded-xl bg-[#F87171] text-[#131314] text-xs font-bold cursor-pointer"
              >
                تأكيد المسح والبدء من البداية
              </button>
              <button
                type="button"
                onClick={() => setConfirmRestartMode(null)}
                className="min-h-[44px] px-4 rounded-xl bg-[#202124] border border-[#313337] text-xs font-bold text-[#EAECEF] cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => handleResumeSession(mode)}
              className="min-h-[44px] px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold cursor-pointer"
            >
              أكمل من حيث توقفت
            </button>
            <button
              type="button"
              onClick={() => setConfirmRestartMode(mode)}
              className="min-h-[44px] px-4 rounded-xl bg-[#1A1B1D] border border-[#313337] hover:border-[#8AB4F8] text-[#EAECEF] text-xs font-bold cursor-pointer"
            >
              ابدأ من البداية
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Sub-Navigation: بنك الأسئلة · أسئلتي · الأخطاء */}
      <SubNavChips
        items={SUB_TABS}
        activeId={view}
        ariaLabel="أقسام الأسئلة والتدريب"
        onSelect={onSelectView}
      />

      {/* 1. بنك الأسئلة (اختيار الباب والدرس دائماً حتى قبل النشر) */}
      {view === 'bank' && (
        <div className="space-y-4">
          {renderResumeBanner('bank', savedBankSession, validBankSavedQuestions.length)}

          <div className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-[#EAECEF]">
                بنك الأسئلة التدريبي ({data.grade})
              </h2>
              <span className="text-xs text-[#8AB4F8] font-semibold tabular-nums">
                {formatArabicCount(data.bankQuestions.length)} منشور
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <StyledSelect
                id="bankChapterSelect"
                label="الباب"
                value={String(bankChapter)}
                onChange={(val) => {
                  setBankChapter(Number(val));
                  setBankLesson(0);
                }}
                options={bankChapterOptions}
              />

              <StyledSelect
                id="bankLessonSelect"
                label="الدرس داخل الباب"
                value={bankChapter <= 0 ? '0' : String(bankLesson)}
                onChange={(val) => setBankLesson(Number(val))}
                disabled={bankChapter <= 0}
                options={bankLessonOptions}
              />

              <StyledSelect
                id="bankDiffSelect"
                label="مستوى الصعوبة"
                value={diffFilter}
                onChange={(val) => setDiffFilter(val as DifficultyLevel | 'all')}
                options={DIFFICULTY_FILTER_OPTIONS}
              />
            </div>

            {hasMatchingSavedQuestions && (
              <button
                type="button"
                role="switch"
                aria-checked={bankSavedOnly}
                onClick={() => setBankSavedOnly((prev) => !prev)}
                className={`w-full min-h-[46px] px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-bold flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                  bankSavedOnly
                    ? 'bg-[#2563EB]/15 border-[#8AB4F8] text-[#8AB4F8]'
                    : 'bg-[#202124] border-[#313337] hover:border-[#8AB4F8]/60 text-[#EAECEF]'
                }`}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <BookmarkCheck
                    className={`w-4 h-4 shrink-0 ${bankSavedOnly ? 'text-[#8AB4F8]' : 'text-[#A6ABB2]'}`}
                  />
                  <span className="truncate">الأسئلة المحفوظة فقط</span>
                  <span className="text-[11px] font-mono-tech tabular-nums text-[#A6ABB2]">
                    ({matchingSavedQuestions.length})
                  </span>
                </span>
                <span
                  dir="ltr"
                  aria-hidden="true"
                  className={`w-11 h-6 rounded-full p-0.5 transition-colors duration-200 flex items-center shrink-0 ${
                    bankSavedOnly ? 'bg-[#2563EB]' : 'switch-track-off'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                      bankSavedOnly ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </span>
              </button>
            )}

            <div className="pt-2 border-t border-[#313337] space-y-3">
              <p className="text-xs sm:text-sm font-bold text-[#8AB4F8]">{bankFilterSummaryLine}</p>

              <button
                type="button"
                disabled={filteredBankQuestions.length === 0}
                onClick={() =>
                  handleStartNewSession('bank', filteredBankQuestions, {
                    chapter: bankChapter,
                    lesson: bankChapter <= 0 ? 0 : bankLesson,
                    difficulty: diffFilter,
                  })
                }
                className={`w-full min-h-[48px] px-5 rounded-xl text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors ${
                  filteredBankQuestions.length > 0
                    ? 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white cursor-pointer'
                    : 'bg-[#202124] border border-[#313337] text-[#787D85] cursor-not-allowed'
                }`}
              >
                <Play className="w-4 h-4 fill-current" />
                <span>
                  {filteredBankQuestions.length > 0
                    ? `ابدأ الاختبار الآن (${filteredBankQuestions.length})`
                    : 'ابدأ الاختبار الآن'}
                </span>
              </button>

              {data.bankQuestions.length === 0 && !effectiveSavedOnly ? (
                <div className="bg-[#202124] border border-[#313337] rounded-xl p-5 text-center space-y-3">
                  <p className="text-xs sm:text-sm font-bold text-[#EAECEF]">
                    لم تُنشر أسئلة في بنك الأسئلة لصف {data.grade} بعد.
                  </p>
                  <p className="text-xs text-[#A6ABB2]">
                    يمكنك اختيار الباب والدرس من الأعلى، وستظهر الأسئلة هنا تلقائياً فور نشرها من المعلمة وسيتفعل زر «ابدأ الاختبار الآن».
                  </p>
                  <button
                    type="button"
                    onClick={onGoToLessons}
                    className="min-h-[44px] px-5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold cursor-pointer"
                  >
                    الانتقال إلى الدروس
                  </button>
                </div>
              ) : filteredBankQuestions.length === 0 ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#202124] border border-[#313337] rounded-xl p-4">
                  <p className="text-xs text-[#A6ABB2]">
                    {effectiveSavedOnly
                      ? 'لا توجد أسئلة محفوظة مطابقة للتصفية المختارة حالياً.'
                      : 'لا توجد أسئلة منشورة لهذا الباب والدرس حالياً.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setBankChapter(0);
                      setBankLesson(0);
                      setDiffFilter('all');
                      setBankSavedOnly(false);
                    }}
                    className="min-h-[44px] px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold cursor-pointer shrink-0"
                  >
                    عرض جميع الأسئلة
                  </button>
                </div>
              ) : (
                <p className="text-[11px] text-[#A6ABB2] text-center">
                  سيتم عرض الأسئلة سؤالاً بسؤال دون إظهار الإجابات أثناء الحل، ثم تُحفظ الدرجة ويُعرض التقرير التفصيلي في النهاية.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. أسئلتي المحفوظة */}
      {view === 'saved' && (
        <div className="space-y-4">
          {data.savedQuestions.length === 0 ? (
            <div className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-8 text-center space-y-3">
              <p className="text-sm font-bold text-[#EAECEF]">لم تقم بحفظ أي أسئلة بعد.</p>
              <p className="text-xs text-[#A6ABB2]">
                اضغط على «حفظ» بجانب أي سؤال في بنك الأسئلة للرجوع إليه ومراجعته بسهولة هنا.
              </p>
              <button
                type="button"
                onClick={() => onSelectView('bank')}
                className="min-h-[44px] px-5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold cursor-pointer"
              >
                الانتقال إلى بنك الأسئلة
              </button>
            </div>
          ) : (
            <div className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-extrabold text-[#EAECEF]">أسئلتي المحفوظة</h2>
                <span className="text-xs text-[#8AB4F8] font-semibold tabular-nums">
                  {data.savedQuestions.length} محفوظ
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <StyledSelect
                  id="savedChapterSelect"
                  label="الباب"
                  value={String(savedChapter)}
                  onChange={(val) => {
                    setSavedChapter(Number(val));
                    setSavedLesson(0);
                  }}
                  options={savedChapterOptions}
                />

                <StyledSelect
                  id="savedLessonSelect"
                  label="الدرس"
                  value={savedChapter <= 0 ? '0' : String(savedLesson)}
                  onChange={(val) => setSavedLesson(Number(val))}
                  disabled={savedChapter <= 0}
                  options={savedLessonOptions}
                />

                <StyledSelect
                  id="savedDiffSelect"
                  label="الصعوبة"
                  value={savedDiffFilter}
                  onChange={(val) => setSavedDiffFilter(val as DifficultyLevel | 'all')}
                  options={DIFFICULTY_FILTER_OPTIONS}
                />
              </div>

              <div className="pt-2 border-t border-[#313337] space-y-3">
                <p className="text-xs sm:text-sm font-bold text-[#8AB4F8]">
                  {savedFilterSummaryLine}
                </p>

                {filteredSavedQuestions.length === 0 && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#202124] border border-[#313337] rounded-xl p-4">
                    <p className="text-xs text-[#A6ABB2]">
                      لا توجد أسئلة محفوظة مطابقة للفلاتر المختارة حالياً.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSavedChapter(0);
                        setSavedLesson(0);
                        setSavedDiffFilter('all');
                      }}
                      className="min-h-[44px] px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold cursor-pointer shrink-0"
                    >
                      عرض جميع الأسئلة
                    </button>
                  </div>
                )}
              </div>

              {filteredSavedQuestions.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs sm:text-sm font-extrabold text-[#EAECEF]">
                      الأسئلة المحفوظة ({filteredSavedQuestions.length})
                    </h3>
                  </div>

                  <div className="space-y-3">
                    {filteredSavedQuestions.map((q, idx) => {
                      const isExpanded = Boolean(expandedSavedAnswers[q.id]);
                      const correctText =
                        typeof q.correct === 'number' && q.options[q.correct]
                          ? q.options[q.correct]
                          : '—';
                      return (
                        <article
                          key={q.id}
                          className="bg-[#202124] border border-[#313337] rounded-xl p-4 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#8AB4F8]">
                              سؤال {idx + 1} · {formatQuestionScopeBadge(q.chapter, q.lesson)} · {DIFF_LABELS[q.difficulty]}
                            </span>
                            <button
                              type="button"
                              onClick={() => onToggleBookmark(q.id)}
                              className="min-h-[36px] px-3 rounded-xl bg-[#282A2D] border border-[#8AB4F8] text-[#8AB4F8] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#313337]"
                            >
                              <BookmarkCheck className="w-3.5 h-3.5" />
                              <span>محفوظ · إزالة</span>
                            </button>
                          </div>

                          <p className="text-sm font-bold text-[#EAECEF] leading-relaxed">{q.q}</p>

                          {q.imageUrl && (
                            <div className="rounded-xl overflow-hidden border border-[#313337] bg-[#131314]">
                              <img
                                src={q.imageUrl}
                                alt="توضيح السؤال"
                                className="w-full max-h-60 object-contain mx-auto"
                              />
                            </div>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              setExpandedSavedAnswers((prev) => ({
                                ...prev,
                                [q.id]: !prev[q.id],
                              }))
                            }
                            className="min-h-[36px] px-3 rounded-xl bg-[#1A1B1D] border border-[#313337] hover:border-[#8AB4F8] text-xs font-bold text-[#EAECEF] inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            {isExpanded ? (
                              <>
                                <ChevronUp className="w-3.5 h-3.5 text-[#8AB4F8]" />
                                <span>إخفاء الإجابة والتفسير</span>
                              </>
                            ) : (
                              <>
                                <ChevronDown className="w-3.5 h-3.5 text-[#8AB4F8]" />
                                <span>عرض الإجابة والتفسير</span>
                              </>
                            )}
                          </button>

                          {isExpanded && (
                            <div className="bg-[#1A1B1D] border border-[#34D399]/35 rounded-xl p-3 space-y-1.5 text-xs">
                              <p className="font-bold text-[#34D399]">
                                الإجابة الصحيحة: {correctText}
                              </p>
                              {q.exp && (
                                <p className="text-[#A6ABB2] leading-relaxed">
                                  <strong className="text-[#8AB4F8]">التفسير العلمي: </strong>
                                  {q.exp}
                                </p>
                              )}
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 3. مراجعة الأخطاء */}
      {view === 'mistakes' && (
        <div className="space-y-4">
          {hasAnyUnresolvedSavedMistake &&
            renderResumeBanner(
              'mistakes',
              savedMistakesSession,
              validSavedMistakeQuestions.length
            )}

          {data.wrongQuestions.length === 0 ? (
            <div className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-8 text-center space-y-3">
              <p className="text-sm font-bold text-[#34D399]">
                ممتاز! لا توجد أخطاء مسجلة عليك حتى الآن.
              </p>
              <p className="text-xs text-[#A6ABB2]">
                استمر في التدريب اليومي على بنك الأسئلة لتثبيت المفاهيم والمعادلات.
              </p>
              <button
                type="button"
                onClick={() => onSelectView('bank')}
                className="min-h-[44px] px-5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold cursor-pointer"
              >
                التدرب في بنك الأسئلة
              </button>
            </div>
          ) : activeWrong.length === 0 ? (
            <div className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-6 text-center space-y-3">
              <p className="text-sm font-bold text-[#34D399]">
                أحسنت! تم إتقان جميع الأخطاء المسجلة ({resolvedWrong.length}).
              </p>
              <button
                type="button"
                onClick={() => onSelectView('bank')}
                className="min-h-[44px] px-5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold cursor-pointer"
              >
                حل أسئلة جديدة
              </button>
            </div>
          ) : (
            <div className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-extrabold text-[#EAECEF]">مراجعة الأخطاء</h2>
                <span className="text-xs text-[#FBBF24] font-semibold tabular-nums">
                  {activeWrong.length} تحتاج مراجعة
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <StyledSelect
                  id="mistakesChapterSelect"
                  label="الباب"
                  value={String(mistakesChapter)}
                  onChange={(val) => {
                    setMistakesChapter(Number(val));
                    setMistakesLesson(0);
                  }}
                  options={mistakesChapterOptions}
                />

                <StyledSelect
                  id="mistakesLessonSelect"
                  label="الدرس"
                  value={mistakesChapter <= 0 ? '0' : String(mistakesLesson)}
                  onChange={(val) => setMistakesLesson(Number(val))}
                  disabled={mistakesChapter <= 0}
                  options={mistakesLessonOptions}
                />
              </div>

              <div className="pt-2 border-t border-[#313337] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs sm:text-sm font-bold text-[#8AB4F8]">
                    {mistakesFilterSummaryLine}
                  </p>
                  {resolvedWrong.length > 0 && (
                    <span className="text-xs text-[#34D399] font-semibold tabular-nums">
                      تم إتقان {resolvedWrong.length} سابقاً
                    </span>
                  )}
                </div>

                {filteredMistakeQuestions.length === 0 ? (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#202124] border border-[#313337] rounded-xl p-4">
                    <p className="text-xs text-[#A6ABB2]">
                      لا توجد أخطاء مطابقة للفلاتر المختارة حالياً.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setMistakesChapter(0);
                        setMistakesLesson(0);
                      }}
                      className="min-h-[44px] px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold cursor-pointer shrink-0"
                    >
                      عرض جميع الأخطاء
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      handleStartNewSession('mistakes', filteredMistakeQuestions, {
                        chapter: mistakesChapter,
                        lesson: mistakesChapter <= 0 ? 0 : mistakesLesson,
                        difficulty: 'all',
                      })
                    }
                    className="w-full min-h-[48px] px-5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>ابدأ الاختبار الآن ({filteredMistakeQuestions.length})</span>
                  </button>
                )}
              </div>

              {filteredMistakeQuestions.length > 0 && (
                <div className="pt-3 border-t border-[#313337] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs sm:text-sm font-extrabold text-[#EAECEF]">
                      قائمة الأخطاء المسجلة ({filteredMistakeQuestions.length})
                    </h3>
                  </div>

                  <div className="space-y-3">
                    {filteredMistakeQuestions.map((w, idx) => {
                      const canSaveMistake =
                        bankQuestionIds.has(w.questionId) || w.questionId.startsWith('lq_');
                      const isMistakeSaved = canSaveMistake && savedIds.has(w.questionId);
                      const studentWrongAnswer = w.options[w.selectedIndex] || '—';
                      const rightAnswer = w.options[w.correctIndex] || '—';
                      return (
                        <article
                          key={w.id}
                          className="bg-[#202124] border border-[#F87171]/35 rounded-xl p-4 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#8AB4F8]">
                              خطأ {idx + 1} · {formatQuestionScopeBadge(w.chapter, w.lesson)}
                              {w.sourceTitle ? ` · ${w.sourceTitle}` : ''}
                            </span>
                            <div className="flex flex-wrap items-center gap-2">
                              {canSaveMistake && (
                                <button
                                  type="button"
                                  onClick={() => onToggleBookmark(w.questionId)}
                                  className={`min-h-[36px] px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                                    isMistakeSaved
                                      ? 'bg-[#282A2D] border-[#8AB4F8] text-[#8AB4F8]'
                                      : 'bg-[#1A1B1D] border-[#313337] text-[#A6ABB2] hover:text-[#EAECEF]'
                                  }`}
                                >
                                  {isMistakeSaved ? (
                                    <BookmarkCheck className="w-3.5 h-3.5" />
                                  ) : (
                                    <Bookmark className="w-3.5 h-3.5" />
                                  )}
                                  <span>{isMistakeSaved ? 'محفوظ' : 'حفظ'}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onResolveWrong(w.id)}
                                className="min-h-[36px] px-3 rounded-xl bg-[#34D399]/15 border border-[#34D399]/40 hover:bg-[#34D399]/25 text-xs font-bold text-[#34D399] inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>تم إتقان السؤال</span>
                              </button>
                            </div>
                          </div>

                          <p className="text-sm font-bold text-[#EAECEF] leading-relaxed">{w.q}</p>

                          {w.imageUrl && (
                            <div className="rounded-xl overflow-hidden border border-[#313337] bg-[#131314]">
                              <img
                                src={w.imageUrl}
                                alt="توضيح السؤال"
                                className="w-full max-h-60 object-contain mx-auto"
                              />
                            </div>
                          )}

                          <div className="bg-[#1A1B1D] border border-[#313337] rounded-xl p-3 space-y-1.5 text-xs">
                            <p className="font-semibold text-[#F87171]">
                              إجابتك السابقة: <span className="font-bold">{studentWrongAnswer}</span>
                            </p>
                            <p className="font-semibold text-[#34D399]">
                              الإجابة الصحيحة: <span className="font-bold">{rightAnswer}</span>
                            </p>
                            {w.exp && (
                              <p className="text-[#A6ABB2] leading-relaxed pt-1">
                                <strong className="text-[#8AB4F8]">التفسير العلمي: </strong>
                                {w.exp}
                              </p>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
