import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Bell,
  BookOpen,
  CalendarClock,
  ClipboardList,
  Home,
  LogOut,
  Menu,
  Moon,
  Palette,
  Sun,
  User,
} from 'lucide-react';
import { isAnnouncementActive } from '../data/defaults';
import { getNextTheme, THEME_REGISTRY, ThemeId } from '../theme/themes';
import { FloatingGlassNav } from './ui/FloatingGlassNav';
import {
  AccountSectionTarget,
  BankQuestion,
  ExamAttemptResult,
  ExamsSubViewId,
  LearnSubViewId,
  MainTabId,
  PracticeSubViewId,
  StudentExamView,
  StudentHomePayload,
  StudentNotificationsConfig,
  StudentProfile,
  StudentQuestionsHubPayload,
  StudentSettingsPayload,
  StudentTeacherHubPayload,
} from '../types/platform';
import {
  clearExamSession,
  computeRemainingExamSeconds,
  getActiveRunningExamId,
  loadExamSessionsMap,
  SavedPracticeSession,
} from '../utils/sessionStorage';
import { ExamsTab } from './student/ExamsTab';
import { HomeTab } from './student/HomeTab';
import { LearnTab } from './student/LearnTab';
import { MyAccountTab } from './student/MyAccountTab';
import { PracticeQuizRunner, type SubmitPracticeQuizPayload } from './student/PracticeQuizRunner';
import { PracticeTab } from './student/PracticeTab';

interface StudentDashboardProps {
  student: StudentProfile;
  activeTab: MainTabId;
  learnView: LearnSubViewId;
  practiceView: PracticeSubViewId;
  examsView: ExamsSubViewId;
  highlightedNoteId: string | null;
  activeExamTrigger: StudentExamView | null;
  accountSectionTrigger: { target: AccountSectionTarget; nonce: number } | null;
  homeData: StudentHomePayload | null;
  questionsData: StudentQuestionsHubPayload | null;
  teacherData: StudentTeacherHubPayload | null;
  settingsData: StudentSettingsPayload | null;
  studentDataError?: string | null;
  onRetryStudentData?: () => void;
  theme: ThemeId;
  onToggleTheme: () => void;
  onSelectTheme: (theme: ThemeId) => void;
  onSelectTab: (tab: MainTabId) => void;
  onSelectLearnView: (view: LearnSubViewId) => void;
  onClearHighlightedNote: () => void;
  onSelectPracticeView: (view: PracticeSubViewId) => void;
  onSelectExamsView: (view: ExamsSubViewId) => void;
  onClearExamTrigger: () => void;
  onGoToAccount: () => void;
  onGoToAccountSecurity: () => void;
  onGoToLessons: () => void;
  onGoToLab: () => void;
  onGoToMistakes: () => void;
  onGoToExams: () => void;
  onGoToExamResults: () => void;
  onOpenAdminAuth: () => void;
  onOpenLesson: (lessonKey: string, title: string, url: string) => void;
  activeLessonQuiz?: {
    lessonKey: string;
    title: string;
    questions: BankQuestion[];
    session: SavedPracticeSession;
  } | null;
  onOpenLessonQuiz?: (lessonKey: string, title: string) => void;
  onCloseLessonQuiz?: () => void;
  onRequestCode: (label: string) => void;
  onOpenVodafone: (label: string) => void;
  onSubmitPracticeQuiz: (payload: SubmitPracticeQuizPayload) => Promise<{
    result: ExamAttemptResult;
  }>;
  onToggleBookmark: (questionId: string) => Promise<void>;
  onResolveWrong: (wrongId: string) => Promise<void>;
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
  onUpdateProfile: (payload: {
    name?: string;
    gov?: string;
    whatsapp?: string;
    notifications?: StudentNotificationsConfig;
  }) => Promise<void>;
  onRedeemCodeInline: (code: string) => Promise<void>;
  onLogout: () => void;
  onShowToast?: (msg: string, variant?: 'success' | 'warning' | 'error') => void;
}

const TAB_TITLES: Record<MainTabId, string> = {
  home: 'الرئيسية',
  learn: 'الدروس',
  practice: 'التدريب',
  exams: 'الامتحانات',
  account: 'حسابي',
};

const BOTTOM_TABS: {
  id: MainTabId;
  label: string;
  Icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}[] = [
  { id: 'home', label: 'الرئيسية', Icon: Home },
  { id: 'learn', label: 'الدروس', Icon: BookOpen },
  { id: 'practice', label: 'التدريب', Icon: ClipboardList },
  { id: 'exams', label: 'الامتحانات', Icon: Award },
  { id: 'account', label: 'حسابي', Icon: User },
];

export const StudentDashboard: React.FC<StudentDashboardProps> = ({
  student,
  activeTab,
  learnView,
  practiceView,
  examsView,
  highlightedNoteId,
  activeExamTrigger,
  accountSectionTrigger,
  homeData,
  questionsData,
  teacherData,
  settingsData,
  studentDataError,
  onRetryStudentData,
  theme,
  onToggleTheme,
  onSelectTheme,
  onSelectTab,
  onSelectLearnView,
  onClearHighlightedNote,
  onSelectPracticeView,
  onSelectExamsView,
  onClearExamTrigger,
  onGoToAccount,
  onGoToAccountSecurity,
  onGoToLessons,
  onGoToLab,
  onGoToMistakes,
  onGoToExams,
  onGoToExamResults,
  onOpenAdminAuth,
  onOpenLesson,
  activeLessonQuiz,
  onOpenLessonQuiz,
  onCloseLessonQuiz,
  onRequestCode,
  onOpenVodafone,
  onSubmitPracticeQuiz,
  onToggleBookmark,
  onResolveWrong,
  onSubmitExam,
  onUpdateProfile,
  onRedeemCodeInline,
  onLogout,
  onShowToast,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const bellWrapperRef = useRef<HTMLDivElement>(null);
  const lastLogoTapRef = useRef(0);
  const lastAdminTriggerRef = useRef(0);

  const triggerAdminAccess = () => {
    const now = Date.now();
    if (now - lastAdminTriggerRef.current < 450) return;
    lastAdminTriggerRef.current = now;
    lastLogoTapRef.current = 0;
    onOpenAdminAuth();
  };

  const handleLogoDoubleTap = () => {
    const now = Date.now();
    if (now - lastLogoTapRef.current <= 420) {
      triggerAdminAccess();
      return;
    }
    lastLogoTapRef.current = now;
  };
  const autoSubmittingExamIdsRef = useRef<Set<string>>(new Set());

  // Auto-submit expired timed exams whenever the student returns or time elapses while away
  useEffect(() => {
    if (!homeData && !questionsData) return;

    const allExamsMap = new Map<string, StudentExamView>();
    homeData?.upcomingExams.forEach((ex) => allExamsMap.set(ex.id, ex));
    questionsData?.comprehensiveExams.forEach((ex) => allExamsMap.set(ex.id, ex));

    const checkExpiredSessions = async () => {
      const savedMap = loadExamSessionsMap(student.id);
      const entries = Object.values(savedMap);
      if (entries.length === 0) return;

      const now = Date.now();
      for (const session of entries) {
        if (getActiveRunningExamId() === session.examId) continue;
        if (autoSubmittingExamIdsRef.current.has(session.examId)) continue;
        const rem = computeRemainingExamSeconds(session, now);
        if (rem > 0) continue;

        const targetExam = allExamsMap.get(session.examId);
        if (!targetExam || !targetExam.unlocked) {
          clearExamSession(student.id, session.examId);
          continue;
        }

        autoSubmittingExamIdsRef.current.add(session.examId);
        try {
          await onSubmitExam(
            session.examId,
            session.answers || {},
            Math.max(1, session.durationSecTotal)
          );
          clearExamSession(student.id, session.examId);
          onShowToast?.(
            `انتهى وقت "${session.examTitle}" أثناء غيابك وتم تسليم إجاباتك تلقائياً.`,
            'warning'
          );
        } catch {
          // Keep saved session so it can retry when connection returns
        } finally {
          window.setTimeout(() => {
            autoSubmittingExamIdsRef.current.delete(session.examId);
          }, 5000);
        }
      }
    };

    void checkExpiredSessions();
    const timer = window.setInterval(() => {
      void checkExpiredSessions();
    }, 2000);
    const handleSync = () => {
      void checkExpiredSessions();
    };
    window.addEventListener('focus', handleSync);
    window.addEventListener('online', handleSync);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', handleSync);
      window.removeEventListener('online', handleSync);
    };
  }, [student.id, homeData, questionsData, onSubmitExam, onShowToast]);

  useEffect(() => {
    if (!notifOpen) return;
    const handlePointer = (e: MouseEvent) => {
      if (bellWrapperRef.current && !bellWrapperRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNotifOpen(false);
    };
    document.addEventListener('mousedown', handlePointer);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [notifOpen]);

  useEffect(() => {
    if (!drawerOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [drawerOpen]);

  const notificationsList = useMemo(() => {
    const items: {
      id: string;
      kind: 'announcement' | 'exam';
      title: string;
      meta: string;
      onOpen: () => void;
    }[] = [];

    if (student.notifications.announcements && homeData) {
      homeData.announcements
        .filter((ann) => isAnnouncementActive(ann))
        .forEach((ann) => {
          items.push({
            id: `ann_${ann.id}`,
            kind: 'announcement',
            title: ann.title,
            meta: ann.publishedAt,
            onOpen: () => {
              onSelectTab('home');
              window.requestAnimationFrame(() => {
                document
                  .getElementById('home-announcements')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              });
            },
          });
        });
    }

    if (student.notifications.exams && homeData) {
      homeData.upcomingExams
        .filter((ex) => !ex.completedAttempt)
        .slice(0, 2)
        .forEach((ex) => {
          items.push({
            id: `ex_${ex.id}`,
            kind: 'exam',
            title: ex.title,
            meta: ex.scheduledAt || 'امتحان متاح الآن',
            onOpen: onGoToExams,
          });
        });
    }

    return items;
  }, [
    homeData,
    student.notifications,
    onSelectTab,
    onGoToExams,
  ]);

  const switchMainTab = (tab: MainTabId) => {
    setDrawerOpen(false);
    setNotifOpen(false);
    onClearExamTrigger();
    onCloseLessonQuiz?.();
    onSelectTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const isLoadingActiveTab =
    (activeTab === 'home' && !homeData) ||
    (activeTab === 'learn' && (!homeData || !teacherData)) ||
    (activeTab === 'practice' && !questionsData) ||
    (activeTab === 'exams' && (!homeData || !questionsData)) ||
    (activeTab === 'account' && !settingsData);

  const sidebarItemClass = (isActive: boolean) =>
    `w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-right text-sm font-bold flex items-center gap-3 cursor-pointer transition-colors ${
      isActive
        ? 'bg-[#2563EB] text-white'
        : 'text-[#A6ABB2] hover:text-[#EAECEF] hover:bg-[#202124]'
    }`;

  const renderDrawerOrSidebarNav = () => (
    <nav aria-label="توجيه الصفحات" className="space-y-1.5">
      {BOTTOM_TABS.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          onClick={() => switchMainTab(id)}
          className={sidebarItemClass(activeTab === id)}
        >
          <Icon className="w-4 h-4 shrink-0" />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  );

  const renderDrawerOrSidebarFooter = () => (
    <div className="pt-3 mt-auto border-t border-[#313337]">
      <button
        type="button"
        onClick={() => {
          setDrawerOpen(false);
          onLogout();
        }}
        className="w-full min-h-[44px] px-3.5 py-2 rounded-xl text-right text-xs font-bold text-[#F87171] bg-[#F87171]/10 border border-[#F87171]/30 hover:bg-[#F87171]/20 flex items-center gap-2.5 cursor-pointer"
      >
        <LogOut className="w-4 h-4 shrink-0" />
        <span>تسجيل الخروج</span>
      </button>
    </div>
  );

  return (
    <div className="min-h-dvh flex flex-col bg-[#131314] relative z-10">
      {/* Top Minimal Header */}
      <header className="sticky top-0 z-30 border-b border-[#313337] bg-[#1A1B1D]/95 backdrop-blur-md pt-safe">
        <div className="max-w-[1440px] mx-auto px-3.5 sm:px-5 h-16 flex items-center justify-between gap-2">
          {/* يمين (RTL): زر القائمة + عنوان الصفحة */}
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="فتح قائمة التنقل"
              className="lg:hidden w-11 h-11 rounded-xl bg-[#202124] border border-[#313337] hover:border-[#8AB4F8] text-[#EAECEF] flex items-center justify-center cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div
              className="min-w-0 select-none cursor-pointer"
              onClick={handleLogoDoubleTap}
              onDoubleClick={triggerAdminAccess}
              title={`${student.name} · ${student.grade}`}
            >
              <h1 className="text-base sm:text-lg font-extrabold text-[#EAECEF] truncate leading-tight">
                {TAB_TITLES[activeTab]}
              </h1>
              <p className="text-[11px] text-[#A6ABB2] truncate">{student.grade}</p>
            </div>
          </div>

          {/* يسار (RTL): جرس الإشعارات + زر الداكن/الفاتح */}
          <div className="flex items-center gap-2 shrink-0">
            <div ref={bellWrapperRef} className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                aria-label="الإشعارات"
                aria-expanded={notifOpen}
                className="relative w-11 h-11 rounded-xl bg-[#202124] border border-[#313337] hover:border-[#8AB4F8] text-[#EAECEF] flex items-center justify-center cursor-pointer transition-colors"
              >
                <Bell className="w-5 h-5" />
                {notificationsList.length > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#2563EB] text-white text-[10px] font-bold font-mono-tech flex items-center justify-center leading-none"
                  >
                    {notificationsList.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div
                  role="dialog"
                  aria-label="قائمة الإشعارات"
                  className="absolute left-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl bg-[#1A1B1D] border border-[#313337] shadow-2xl overflow-hidden z-50"
                >
                  <div className="px-4 py-3 bg-[#202124] border-b border-[#313337] flex items-center justify-between">
                    <span className="text-xs font-extrabold text-[#EAECEF]">الإشعارات</span>
                    <span className="text-[11px] text-[#8AB4F8] font-semibold tabular-nums">
                      {notificationsList.length} تنبيه
                    </span>
                  </div>

                  {notificationsList.length === 0 ? (
                    <div className="p-4 text-center space-y-1">
                      <p className="text-xs font-bold text-[#EAECEF]">لا توجد إشعارات جديدة</p>
                      <p className="text-[11px] text-[#A6ABB2]">
                        ستظهر هنا إعلانات المعلمة ومواعيد الامتحانات.
                      </p>
                    </div>
                  ) : (
                    <div className="max-h-72 overflow-y-auto divide-y divide-[#313337]">
                      {notificationsList.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setNotifOpen(false);
                            item.onOpen();
                          }}
                          className="w-full min-h-[48px] px-4 py-3 text-right hover:bg-[#202124] flex items-start gap-2.5 cursor-pointer transition-colors"
                        >
                          {item.kind === 'announcement' ? (
                            <Award className="w-4 h-4 text-[#8AB4F8] shrink-0 mt-0.5" />
                          ) : (
                            <CalendarClock className="w-4 h-4 text-[#FBBF24] shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#EAECEF] truncate">
                              {item.title}
                            </p>
                            <p className="text-[11px] text-[#A6ABB2] mt-0.5 truncate">
                              {item.meta}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="p-2.5 bg-[#202124] border-t border-[#313337]">
                    <button
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        onGoToAccountSecurity();
                      }}
                      className="w-full min-h-[44px] rounded-xl bg-[#1A1B1D] border border-[#313337] hover:border-[#8AB4F8] text-xs font-bold text-[#8AB4F8] cursor-pointer"
                    >
                      إعدادات الإشعارات في حسابي
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={`المظهر الحالي: ${THEME_REGISTRY[theme].nameAr} — التبديل إلى ${THEME_REGISTRY[getNextTheme(theme)].nameAr}`}
              title={`التالي: ${THEME_REGISTRY[getNextTheme(theme)].nameAr}`}
              className="w-11 h-11 rounded-xl bg-[#202124] border border-[#313337] hover:border-[#8AB4F8] flex items-center justify-center cursor-pointer transition-colors"
            >
              {theme === 'dark' ? (
                <Moon className="w-5 h-5 text-[#8AB4F8]" />
              ) : theme === 'light' ? (
                <Sun className="w-5 h-5 text-[#FBBF24]" />
              ) : (
                <Palette className="w-5 h-5 text-[#EAECEF]" />
              )}
            </button>
          </div>
        </div>
      </header>

      <div className="flex-1 flex max-w-[1440px] w-full mx-auto">
        {/* Tablet Compact Rail (768px - 1023px) */}
        <aside
          aria-label="شريط التنقل المختصر"
          className="hidden md:flex lg:hidden w-[88px] shrink-0 border-l border-[#313337] bg-[#1A1B1D] py-3 px-2 flex-col items-center gap-1.5 sticky top-16 h-[calc(100dvh-4rem)]"
        >
          {BOTTOM_TABS.map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => switchMainTab(id)}
                className={`w-full min-h-[52px] rounded-2xl flex flex-col items-center justify-center gap-1 px-1 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#2563EB] text-white'
                    : 'text-[#A6ABB2] hover:text-[#EAECEF] hover:bg-[#202124]'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[11px] font-bold leading-none">{label}</span>
              </button>
            );
          })}

          <div className="mt-auto pt-3 border-t border-[#313337] w-full flex flex-col items-center">
            <button
              type="button"
              onClick={onLogout}
              title="تسجيل الخروج"
              className="w-full min-h-[44px] rounded-xl bg-[#F87171]/10 border border-[#F87171]/30 hover:bg-[#F87171]/20 text-[#F87171] flex flex-col items-center justify-center gap-0.5 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span className="text-[10px] font-bold">خروج</span>
            </button>
          </div>
        </aside>

        {/* Desktop Fixed Right Sidebar (>= 1024px) */}
        <aside
          aria-label="القائمة الجانبية"
          className="hidden lg:flex lg:flex-col w-60 xl:w-64 shrink-0 border-l border-[#313337] bg-[#1A1B1D] p-3 sticky top-16 h-[calc(100dvh-4rem)]"
        >
          {renderDrawerOrSidebarNav()}
          {renderDrawerOrSidebarFooter()}
        </aside>

        {/* Slide-over Drawer on Mobile/Tablet (tap outside or Escape to close) */}
        {drawerOpen && (
          <div
            className="fixed inset-0 z-50 lg:hidden flex"
            role="dialog"
            aria-modal="true"
            aria-label="التنقل بين الصفحات"
          >
            <div
              className="fixed inset-0 bg-[#131314]/80 backdrop-blur-sm"
              onClick={() => setDrawerOpen(false)}
            />
            <div className="relative z-10 w-64 max-w-[80vw] bg-[#1A1B1D] border-l border-[#313337] h-full flex flex-col p-3.5 pt-4 shadow-2xl">
              {renderDrawerOrSidebarNav()}
              {renderDrawerOrSidebarFooter()}
            </div>
          </div>
        )}

        {/* Main Content Viewport */}
        <main className="flex-1 min-w-0 px-3.5 sm:px-6 lg:px-8 pt-4 pb-24 md:py-6 lg:py-8">
          <div className="max-w-5xl mx-auto">
        {activeLessonQuiz ? (
          <PracticeQuizRunner
            studentId={student.id}
            sessionMode={`lesson:${activeLessonQuiz.lessonKey}`}
            lessonKey={activeLessonQuiz.lessonKey}
            quizTitle={`اختبر فهمك: ${activeLessonQuiz.title}`}
            initialSession={activeLessonQuiz.session}
            questions={activeLessonQuiz.questions}
            savedIds={new Set(questionsData?.savedQuestions.map((s) => s.id) || [])}
            allowBookmark={true}
            customBackLabel="العودة للدرس"
            customSummaryTitle={`نتيجة اختبر فهمك: ${activeLessonQuiz.title}`}
            onSubmitPracticeQuiz={onSubmitPracticeQuiz}
            onToggleBookmark={onToggleBookmark}
            onExit={() => onCloseLessonQuiz?.()}
            onFinishedClearSession={() => {}}
            onShowToast={onShowToast}
          />
        ) : (
          <>
            {activeTab === 'home' && homeData && (
              <HomeTab
                data={homeData}
                onOpenLesson={onOpenLesson}
                onGoToAccount={onGoToAccount}
                onGoToLessons={onGoToLessons}
                onGoToLab={onGoToLab}
                onGoToMistakes={onGoToMistakes}
                onGoToExams={onGoToExams}
                onGoToExamResults={onGoToExamResults}
              />
            )}

            {activeTab === 'learn' && homeData && teacherData && (
              <LearnTab
                student={student}
                view={learnView}
                highlightedNoteId={highlightedNoteId}
                homeData={homeData}
                teacherData={teacherData}
                onSelectView={onSelectLearnView}
                onClearHighlightedNote={onClearHighlightedNote}
                onOpenLesson={onOpenLesson}
                onOpenLessonQuiz={onOpenLessonQuiz}
                onRequestCode={onRequestCode}
              />
            )}

            {activeTab === 'practice' && questionsData && (
              <PracticeTab
                student={student}
                view={practiceView}
                data={questionsData}
                chapters={homeData?.chapters || []}
                onSelectView={onSelectPracticeView}
                onSubmitPracticeQuiz={onSubmitPracticeQuiz}
                onToggleBookmark={onToggleBookmark}
                onResolveWrong={onResolveWrong}
                onGoToLessons={onGoToLessons}
                onShowToast={onShowToast}
              />
            )}

            {activeTab === 'exams' && homeData && questionsData && (
              <ExamsTab
                student={student}
                view={examsView}
                homeData={homeData}
                questionsData={questionsData}
                activeExamTrigger={activeExamTrigger}
                onSelectView={onSelectExamsView}
                onClearExamTrigger={onClearExamTrigger}
                onSubmitExam={onSubmitExam}
                onRequestCode={onRequestCode}
                onShowToast={onShowToast}
              />
            )}

            {activeTab === 'account' && settingsData && (
              <MyAccountTab
                settingsData={settingsData}
                ranking={homeData?.ranking || null}
                sectionTrigger={accountSectionTrigger}
                theme={theme}
                onSelectTheme={onSelectTheme}
                onUpdateProfile={onUpdateProfile}
                onRedeemCode={onRedeemCodeInline}
                onOpenVodafone={onOpenVodafone}
                onLogout={onLogout}
                onShowToast={onShowToast}
              />
            )}
          </>
        )}

        {isLoadingActiveTab && (
          <div className="space-y-4">
            {studentDataError ? (
              <div className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-8 text-center space-y-4">
                <p className="text-sm font-bold text-[#F87171]">{studentDataError}</p>
                {onRetryStudentData && (
                  <button
                    type="button"
                    onClick={onRetryStudentData}
                    className="min-h-[44px] px-5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold cursor-pointer"
                  >
                    إعادة المحاولة
                  </button>
                )}
              </div>
            ) : (
              /* Skeleton Loading UI */
              <div className="space-y-4 animate-pulse" aria-label="جاري التحميل">
                <div className="h-24 rounded-2xl bg-[#1A1B1D] border border-[#313337]" />
                <div className="h-24 rounded-2xl bg-[#202124] border border-[#313337]" />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div className="h-28 rounded-2xl bg-[#202124] border border-[#313337]" />
                  <div className="h-28 rounded-2xl bg-[#202124] border border-[#313337]" />
                  <div className="h-28 rounded-2xl bg-[#202124] border border-[#313337]" />
                </div>
              </div>
            )}
          </div>
        )}
          </div>
        </main>
      </div>

      {/* Floating Glass Bottom Navigation Dock on Mobile (< 768px) */}
      <div className="md:hidden fixed bottom-2.5 inset-x-2.5 z-40 max-w-md mx-auto pb-safe">
        <FloatingGlassNav
          items={BOTTOM_TABS}
          activeId={activeTab}
          ariaLabel="شريط التنقل السفلي"
          layoutId="student-dock-nav-pill"
          variant="dock"
          onSelect={switchMainTab}
        />
      </div>
    </div>
  );
};
