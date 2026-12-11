import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { AdminDashboard } from './components/admin/AdminDashboard';
import { LandingPage } from './components/LandingPage';
import {
  AdminAuthModal,
  CodeActivationModal,
  VideoPlayerModal,
  type VideoPlaylistItem,
  VodafoneCashModal,
} from './components/modals/PlatformModals';
import { StudentDashboard } from './components/StudentDashboard';
import type { SubmitPracticeQuizPayload } from './components/student/PracticeQuizRunner';
import { ChemistryMotifBackground } from './components/WhaleLogo';
import { getGradeDescriptor } from './data/defaults';
import { platformApi } from './services/api';
import {
  getAdminState,
  getPublicTeacher,
  getStoredAdminToken,
  getStoredStudentToken,
  loadFullStudentBundle,
  loginAdminWithPassword,
  setStoredAdminToken,
  setStoredStudentToken,
  signOutAdmin,
  signOutStudent,
  subscribeLocalRealtime,
} from './services/localPlatformService';
import {
  AccountSectionTarget,
  AdminDashboardState,
  BankQuestion,
  ExamsSubViewId,
  GradeName,
  HtmlExamItem,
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
} from './types/platform';
import { extractFriendlyError } from './utils/platformHelpers';
import { shuffleQuizItems } from './utils/quizAndProgress';
import {
  loadPracticeSession,
  SavedPracticeSession,
  savePracticeSession,
} from './utils/sessionStorage';

import {
  applyThemeToDocument,
  getNextTheme,
  getThemeScopeKey,
  loadThemeForScope,
  saveThemeForScope,
  ThemeId,
  ThemeScope,
} from './theme/themes';

export default function App() {
  const [initializing, setInitializing] = useState(true);
  const [teacherPhoto, setTeacherPhoto] = useState<string>('');

  // Local Session Auth & Role states
  const [currentStudent, setCurrentStudent] = useState<StudentProfile | null>(null);
  const [studentToken, setStudentToken] = useState<string | null>(() => getStoredStudentToken());
  const [adminToken, setAdminToken] = useState<string | null>(() => getStoredAdminToken());
  const [adminState, setAdminState] = useState<AdminDashboardState | null>(null);
  const [viewMode, setViewMode] = useState<'student' | 'admin'>('student');

  const activeThemeScope: ThemeScope =
    viewMode === 'admin' && adminToken
      ? { role: 'admin' }
      : currentStudent
      ? { role: 'student', studentId: currentStudent.id }
      : { role: 'guest' };
  const activeScopeKey = getThemeScopeKey(activeThemeScope);

  const [themeState, setThemeState] = useState<{
    scopeKey: string;
    theme: ThemeId;
    isExplicit: boolean;
  }>(() => {
    const initial = loadThemeForScope({ role: 'guest' });
    return { scopeKey: 'guest', ...initial };
  });
  const theme = themeState.theme;

  // 5-Tab Student Navigation State (الرئيسية · التعلّم · التدريب · الامتحانات · حسابي)
  const [activeTab, setActiveTab] = useState<MainTabId>('home');
  const [learnView, setLearnView] = useState<LearnSubViewId>('lessons');
  const [highlightedNoteId, setHighlightedNoteId] = useState<string | null>(null);
  const [practiceView, setPracticeView] = useState<PracticeSubViewId>('bank');
  const [examsView, setExamsView] = useState<ExamsSubViewId>('comprehensive');
  const [activeExamTrigger, setActiveExamTrigger] = useState<StudentExamView | null>(null);
  const [accountSectionTrigger, setAccountSectionTrigger] = useState<{
    target: AccountSectionTarget;
    nonce: number;
  } | null>(null);

  // Student Payloads
  const [homeData, setHomeData] = useState<StudentHomePayload | null>(null);
  const [questionsData, setQuestionsData] = useState<StudentQuestionsHubPayload | null>(null);
  const [teacherData, setTeacherData] = useState<StudentTeacherHubPayload | null>(null);
  const [settingsData, setSettingsData] = useState<StudentSettingsPayload | null>(null);
  const [studentDataError, setStudentDataError] = useState<string | null>(null);

  // Toast
  type ToastVariant = 'success' | 'warning' | 'error';
  const [toast, setToast] = useState<{
    id: number;
    message: string;
    variant: ToastVariant;
    visible: boolean;
  } | null>(null);
  const toastHideTimerRef = useRef<number | undefined>(undefined);
  const toastClearTimerRef = useRef<number | undefined>(undefined);

  const showToast = useCallback((msg: string, variant: ToastVariant = 'success') => {
    if (toastHideTimerRef.current) window.clearTimeout(toastHideTimerRef.current);
    if (toastClearTimerRef.current) window.clearTimeout(toastClearTimerRef.current);

    const id = Date.now();
    setToast({ id, message: msg, variant, visible: false });

    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        setToast((prev) => (prev && prev.id === id ? { ...prev, visible: true } : prev));
      });
    });

    toastHideTimerRef.current = window.setTimeout(() => {
      setToast((prev) => (prev && prev.id === id ? { ...prev, visible: false } : prev));
    }, 2350);

    toastClearTimerRef.current = window.setTimeout(() => {
      setToast((prev) => (prev && prev.id === id ? null : prev));
    }, 2650);
  }, []);

  // Modals
  const [adminAuthOpen, setAdminAuthOpen] = useState(false);
  const [vodafoneTarget, setVodafoneTarget] = useState<string | null>(null);
  const [codeTargetLabel, setCodeTargetLabel] = useState<string | null>(null);
  const [videoModalData, setVideoModalData] = useState<{
    lessonKey: string;
    title: string;
    url: string;
  } | null>(null);
  const [activeLessonQuiz, setActiveLessonQuiz] = useState<{
    lessonKey: string;
    title: string;
    questions: BankQuestion[];
    session: SavedPracticeSession;
  } | null>(null);
  const [adminHtmlPreview, setAdminHtmlPreview] = useState<{
    title: string;
    htmlCode: string;
  } | null>(null);

  const refreshStudentData = useCallback(async (tokenToUse?: string | null) => {
    setStudentDataError(null);
    const token = tokenToUse || getStoredStudentToken();
    if (!token) return;
    try {
      const bundle = await loadFullStudentBundle(token);
      setHomeData(bundle.home);
      setQuestionsData(bundle.questions);
      setTeacherData(bundle.teacher);
      setSettingsData(bundle.settings);
      setCurrentStudent(bundle.student);
      if (bundle.teacher?.teacher?.photo !== undefined) {
        setTeacherPhoto(bundle.teacher.teacher.photo);
      }
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === 401 || status === 404) {
        setStoredStudentToken(null);
        setStudentToken(null);
        setCurrentStudent(null);
        setHomeData(null);
        setQuestionsData(null);
        setTeacherData(null);
        setSettingsData(null);
        return;
      }
      const message = extractFriendlyError(err, 'تعذر تحميل بيانات الطالب من قاعدة البيانات المحلية.');
      setStudentDataError(message);
      throw err;
    }
  }, []);

  const refreshAdminState = useCallback(async (tokenToUse?: string | null) => {
    const token = tokenToUse || getStoredAdminToken();
    if (!token) return;
    const state = await getAdminState(token);
    setAdminState(state);
    setTeacherPhoto(state.teacherPhoto);
  }, []);

  // Initial public settings + Local Session restoration
  useEffect(() => {
    let mounted = true;

    async function bootstrap() {
      try {
        const pub = await getPublicTeacher().catch(() => null);
        if (mounted && pub?.teacherPhoto) {
          setTeacherPhoto(pub.teacherPhoto);
        }

        const savedStudentToken = getStoredStudentToken();
        if (savedStudentToken && mounted) {
          try {
            const bundle = await loadFullStudentBundle(savedStudentToken);
            if (mounted) {
              setStudentToken(savedStudentToken);
              setCurrentStudent(bundle.student);
              setHomeData(bundle.home);
              setQuestionsData(bundle.questions);
              setTeacherData(bundle.teacher);
              setSettingsData(bundle.settings);
            }
          } catch {
            if (mounted) {
              setStoredStudentToken(null);
              setStudentToken(null);
              setCurrentStudent(null);
            }
          }
        }

        const savedAdminToken = getStoredAdminToken();
        if (savedAdminToken && mounted) {
          try {
            const state = await getAdminState(savedAdminToken);
            if (mounted) {
              setAdminToken(savedAdminToken);
              setAdminState(state);
              setTeacherPhoto(state.teacherPhoto);
              if (window.location.search.includes('admin=1')) {
                setViewMode('admin');
              }
            }
          } catch {
            if (mounted) {
              setStoredAdminToken(null);
              setAdminToken(null);
              setAdminState(null);
            }
          }
        }
      } finally {
        if (mounted) {
          setInitializing(false);
        }
      }
    }

    void bootstrap();

    return () => {
      mounted = false;
    };
  }, []);

  // Real-time SSE listener for logged-in student
  useEffect(() => {
    if (!currentStudent?.id || !studentToken || viewMode !== 'student') return;
    return subscribeLocalRealtime('student', () => {
      void refreshStudentData(studentToken).catch(() => {});
    });
  }, [currentStudent?.id, studentToken, viewMode, refreshStudentData]);

  // Real-time SSE listener for Admin Dashboard
  useEffect(() => {
    if (!adminToken || viewMode !== 'admin') return;
    return subscribeLocalRealtime('admin', () => {
      void refreshAdminState(adminToken).catch(() => {});
    });
  }, [adminToken, viewMode, refreshAdminState]);

  const handleOpenAdminAuth = useCallback(async () => {
    if (adminToken) {
      try {
        await refreshAdminState(adminToken);
        setViewMode('admin');
        return;
      } catch {
        setStoredAdminToken(null);
        setAdminToken(null);
        setAdminState(null);
      }
    }
    setAdminAuthOpen(true);
  }, [adminToken, refreshAdminState]);

  // Shortcut Ctrl+Shift+G (or Cmd+Shift+G) for Admin panel across keyboard layouts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key.toLowerCase() === 'g' || e.code === 'KeyG')) {
        e.preventDefault();
        void handleOpenAdminAuth();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleOpenAdminAuth]);

  useEffect(() => {
    const loaded = loadThemeForScope(activeThemeScope);
    setThemeState({ scopeKey: activeScopeKey, ...loaded });
  }, [activeScopeKey]);

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  useEffect(() => {
    if (themeState.isExplicit || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const handleSystemChange = (e: MediaQueryListEvent) => {
      setThemeState((prev) =>
        prev.isExplicit ? prev : { ...prev, theme: e.matches ? 'light' : 'dark' }
      );
    };
    mq.addEventListener('change', handleSystemChange);
    return () => mq.removeEventListener('change', handleSystemChange);
  }, [themeState.isExplicit]);

  const handleSelectTheme = useCallback(
    (nextTheme: ThemeId) => {
      saveThemeForScope(activeThemeScope, nextTheme);
      setThemeState({ scopeKey: activeScopeKey, theme: nextTheme, isExplicit: true });
    },
    [activeScopeKey, activeThemeScope]
  );

  const handleToggleTheme = useCallback(() => {
    const nextTheme = getNextTheme(theme);
    saveThemeForScope(activeThemeScope, nextTheme);
    setThemeState({ scopeKey: activeScopeKey, theme: nextTheme, isExplicit: true });
  }, [activeScopeKey, activeThemeScope, theme]);

  const resetNavigationState = () => {
    setActiveTab('home');
    setLearnView('lessons');
    setHighlightedNoteId(null);
    setPracticeView('bank');
    setExamsView('comprehensive');
    setActiveExamTrigger(null);
    setActiveLessonQuiz(null);
    setAccountSectionTrigger(null);
  };

  // Student Auth Handlers
  const handlePhoneLogin = async (payload: { whatsapp: string; password: string }) => {
    const res = await platformApi.loginStudent(payload);
    setStudentToken(res.token);
    setCurrentStudent(res.student);
    resetNavigationState();
    await refreshStudentData(res.token);
    showToast(`أهلاً بعودتك يا ${res.student.name}!`);
  };

  const handleRegisterStudent = async (payload: {
    name: string;
    grade: GradeName;
    gov: string;
    whatsapp: string;
    password: string;
  }) => {
    const res = await platformApi.registerStudent(payload);
    setStudentToken(res.token);
    setCurrentStudent(res.student);
    resetNavigationState();
    await refreshStudentData(res.token);
    showToast(
      res.alreadyRegistered
        ? `أهلاً بعودتك يا ${res.student.name}!`
        : `أهلاً بك يا ${res.student.name} في صف ${res.student.grade}!`
    );
  };

  const handleLogoutStudent = async () => {
    await signOutStudent(studentToken);
    setCurrentStudent(null);
    setStudentToken(null);
    setHomeData(null);
    setQuestionsData(null);
    setTeacherData(null);
    setSettingsData(null);
    setStudentDataError(null);
    resetNavigationState();
    showToast('تم تسجيل الخروج بنجاح.');
  };

  // Admin Auth Handlers
  const handleAdminPasswordSignIn = async (password: string) => {
    const res = await loginAdminWithPassword(password);
    setAdminToken(res.token);
    await refreshAdminState(res.token);
    setAdminAuthOpen(false);
    setViewMode('admin');
    showToast(
      res.isFirstTimeSetup
        ? 'تم تعيين كلمة مرور الإدارة وفتح لوحة أ/ جهاد المصري.'
        : 'تم فتح لوحة تحكم أ/ جهاد المصري.'
    );
  };

  const handleLogoutAdmin = async () => {
    await signOutAdmin(adminToken);
    setAdminToken(null);
    setAdminState(null);
    setViewMode('student');
    showToast('تم تسجيل خروج الإدارة.');
  };

  // Student Actions
  const handleOpenLesson = (lessonKey: string, title: string, url: string) => {
    setVideoModalData({ lessonKey, title, url });
  };

  const handleOpenLessonQuiz = useCallback(
    async (lessonKey: string, title: string) => {
      if (!currentStudent || !studentToken) return;
      try {
        const res = await platformApi.getStudentLessonQuestions(lessonKey, studentToken);
        if (res.questions.length === 0) {
          showToast('لا توجد أسئلة مضافة لهذا الدرس حالياً.', 'warning');
          return;
        }
        const mode = `lesson:${lessonKey}` as const;
        const existing = loadPracticeSession(currentStudent.id, mode);
        const shuffledQuestions = shuffleQuizItems(res.questions, existing?.questionIds);
        const session: SavedPracticeSession = {
          version: 1,
          studentId: currentStudent.id,
          filters: { chapter: 0, lesson: 0, difficulty: 'all' },
          questionIds: shuffledQuestions.map((q) => q.id),
          currentIndex: 0,
          answers: {},
          updatedAtMs: Date.now(),
        };
        savePracticeSession(session, mode);
        setActiveTab('learn');
        setActiveLessonQuiz({
          lessonKey,
          title: res.title || title,
          questions: shuffledQuestions,
          session,
        });
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch (err) {
        showToast(extractFriendlyError(err, 'تعذر تحميل أسئلة الدرس.'), 'error');
      }
    },
    [currentStudent, studentToken, showToast]
  );

  const handleReportLessonProgress = useCallback(
    async (lessonKey: string, watchedPct: number) => {
      if (!studentToken || !lessonKey || lessonKey.startsWith('live_')) return;
      try {
        await platformApi.reportLessonProgress({ lessonKey, watchedPct }, studentToken);
        if (watchedPct > 0) {
          await refreshStudentData(studentToken).catch(() => {});
        }
      } catch {
        // Silent background progress update
      }
    },
    [studentToken, refreshStudentData]
  );

  const handleRedeemCode = async (code: string) => {
    if (!studentToken) return;
    const res = await platformApi.redeemCode(code, studentToken);
    setCodeTargetLabel(null);
    await refreshStudentData(studentToken);
    showToast(res.message);
  };

  const handleSubmitPracticeQuiz = async (payload: SubmitPracticeQuizPayload) => {
    const res = await platformApi.submitPracticeQuiz(payload, studentToken || '');
    if (studentToken) {
      await refreshStudentData(studentToken).catch(() => {});
    }
    return res;
  };

  const handleToggleBookmark = async (questionId: string) => {
    if (!studentToken) return;
    try {
      const res = await platformApi.toggleBookmark(questionId, studentToken);
      await refreshStudentData(studentToken);
      showToast(
        res.saved ? 'تم حفظ السؤال في أسئلتك المحفوظة.' : 'تمت إزالة السؤال من المحفوظات.',
        res.saved ? 'success' : 'warning'
      );
    } catch (err) {
      showToast(extractFriendlyError(err, 'تعذر تحديث المفضلة.'), 'error');
    }
  };

  const handleResolveWrong = async (wrongId: string) => {
    if (!studentToken) return;
    await platformApi.resolveWrongQuestion(wrongId, studentToken);
    await refreshStudentData(studentToken);
    showToast('تم تأكيد إتقان السؤال ونقله من قائمة المراجعة.');
  };

  const handleSubmitExam = async (
    examId: string,
    answers: Record<number, number>,
    durationSec: number
  ) => {
    const res = await platformApi.submitExam({ examId, answers, durationSec }, studentToken || '');
    if (studentToken) {
      await refreshStudentData(studentToken);
    }
    return res;
  };

  const handleUpdateProfile = async (payload: {
    name?: string;
    gov?: string;
    whatsapp?: string;
    notifications?: StudentNotificationsConfig;
  }) => {
    if (!studentToken) return;
    await platformApi.updateStudentSettings(payload, studentToken);
    await refreshStudentData(studentToken);
    showToast('تم تحديث بياناتك وإعداداتك بنجاح.');
  };

  const videoContext = (() => {
    const empty = {
      questionCount: 0,
      subjectName: currentStudent ? getGradeDescriptor(currentStudent.grade).subject : undefined,
      gradeName: currentStudent?.grade,
      chapterName: undefined as string | undefined,
      isCompleted: false,
      initialWatchedPct: 0,
      playlistItems: [] as VideoPlaylistItem[],
    };
    if (!videoModalData) return empty;
    const lk = videoModalData.lessonKey;

    const chapters = homeData?.chapters || [];
    const foundationLessons = homeData?.foundationLessons || [];
    const matchedFoundation = foundationLessons.find((l) => l.key === lk);

    if (matchedFoundation) {
      return {
        questionCount: matchedFoundation.questionCount || 0,
        subjectName: empty.subjectName,
        gradeName: empty.gradeName,
        chapterName: 'دروس التأسيس والتمهيد',
        isCompleted: matchedFoundation.completed,
        initialWatchedPct: matchedFoundation.watchedPct,
        playlistItems: foundationLessons.map((l) => ({
          key: l.key,
          title: l.title,
          url: l.url,
          chapterNum: 0,
          chapterName: 'دروس التأسيس والتمهيد',
          lessonNum: l.lessonNum,
          unlocked: l.unlocked,
          completed: l.completed,
          watchedPct: l.watchedPct,
          questionCount: l.questionCount || 0,
        })),
      };
    }

    if (chapters.length > 0) {
      let questionCount = 0;
      let chapterName: string | undefined;
      let isCompleted = false;
      let initialWatchedPct = 0;
      const playlistItems: VideoPlaylistItem[] = [];

      for (const ch of chapters) {
        for (const l of ch.lessons) {
          playlistItems.push({
            key: l.key,
            title: l.title,
            url: l.url,
            chapterNum: ch.chapterNum,
            chapterName: ch.chapterName,
            lessonNum: l.lessonNum,
            unlocked: l.unlocked,
            completed: l.completed,
            watchedPct: l.watchedPct,
            questionCount: l.questionCount || 0,
          });
          if (l.key === lk) {
            questionCount = l.questionCount || 0;
            chapterName = ch.chapterName;
            isCompleted = l.completed;
            initialWatchedPct = l.watchedPct;
          }
        }
      }

      if (chapterName) {
        return {
          questionCount,
          subjectName: empty.subjectName,
          gradeName: empty.gradeName,
          chapterName,
          isCompleted,
          initialWatchedPct,
          playlistItems,
        };
      }
    }

    return empty;
  })();

  return (
    <div className="min-h-dvh bg-[#131314] text-[#EAECEF] chem-lattice-bg relative">
      <ChemistryMotifBackground />

      {initializing ? (
        <div className="min-h-dvh flex flex-col items-center justify-center gap-3 relative z-10 p-6">
          <div className="w-10 h-10 rounded-full border-2 border-[#8AB4F8] border-t-transparent animate-spin" />
          <p className="text-sm text-[#A6ABB2] font-semibold">
            جاري تجهيز منصة حيتان الكيمياء والعلوم...
          </p>
        </div>
      ) : viewMode === 'admin' && adminState && adminToken ? (
        <AdminDashboard
          adminState={adminState}
          adminToken={adminToken}
          theme={theme}
          onSelectTheme={handleSelectTheme}
          onRefresh={() => refreshAdminState(adminToken)}
          onPreviewHtmlExam={(exam: HtmlExamItem) =>
            setAdminHtmlPreview({ title: exam.title, htmlCode: exam.htmlCode })
          }
          onExitAdmin={async () => {
            setViewMode('student');
            if (studentToken) {
              await refreshStudentData(studentToken).catch(() => {});
            }
          }}
          onLogoutAdmin={handleLogoutAdmin}
          onShowToast={showToast}
        />
      ) : currentStudent ? (
        <StudentDashboard
          student={currentStudent}
          activeTab={activeTab}
          learnView={learnView}
          practiceView={practiceView}
          examsView={examsView}
          highlightedNoteId={highlightedNoteId}
          activeExamTrigger={activeExamTrigger}
          accountSectionTrigger={accountSectionTrigger}
          homeData={homeData}
          questionsData={questionsData}
          teacherData={teacherData}
          settingsData={settingsData}
          studentDataError={studentDataError}
          onRetryStudentData={() => {
            if (studentToken) {
              refreshStudentData(studentToken).catch(() => {});
            }
          }}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          onSelectTheme={handleSelectTheme}
          onSelectTab={(tab) => {
            setActiveTab(tab);
            if (tab !== 'account') setAccountSectionTrigger(null);
          }}
          onSelectLearnView={setLearnView}
          onClearHighlightedNote={() => setHighlightedNoteId(null)}
          onSelectPracticeView={setPracticeView}
          onSelectExamsView={setExamsView}
          onClearExamTrigger={() => setActiveExamTrigger(null)}
          onGoToAccount={() => {
            setActiveTab('account');
            setAccountSectionTrigger({ target: 'top', nonce: Date.now() });
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onGoToAccountSecurity={() => {
            setActiveTab('account');
            setAccountSectionTrigger({ target: 'security', nonce: Date.now() });
          }}
          onGoToLessons={() => {
            setActiveTab('learn');
            setLearnView('lessons');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onGoToLab={() => {
            setActiveTab('learn');
            setLearnView('lab');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onGoToMistakes={() => {
            setActiveTab('practice');
            setPracticeView('mistakes');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onGoToExams={() => {
            setActiveTab('exams');
            setExamsView('comprehensive');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onGoToExamResults={() => {
            setActiveTab('exams');
            setExamsView('results');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onOpenAdminAuth={handleOpenAdminAuth}
          onOpenLesson={handleOpenLesson}
          activeLessonQuiz={activeLessonQuiz}
          onOpenLessonQuiz={(lessonKey, title) => {
            void handleOpenLessonQuiz(lessonKey, title);
          }}
          onCloseLessonQuiz={() => setActiveLessonQuiz(null)}
          onRequestCode={(label) => setCodeTargetLabel(label)}
          onOpenVodafone={(label) => setVodafoneTarget(label)}
          onSubmitPracticeQuiz={handleSubmitPracticeQuiz}
          onToggleBookmark={handleToggleBookmark}
          onResolveWrong={handleResolveWrong}
          onSubmitExam={handleSubmitExam}
          onUpdateProfile={handleUpdateProfile}
          onRedeemCodeInline={handleRedeemCode}
          onLogout={handleLogoutStudent}
          onShowToast={showToast}
        />
      ) : (
        <LandingPage
          teacherPhoto={teacherPhoto}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          onOpenAdminAuth={handleOpenAdminAuth}
          onRegisterStudent={handleRegisterStudent}
          onPhoneLogin={handlePhoneLogin}
        />
      )}

      {/* Modals */}
      <CodeActivationModal
        isOpen={Boolean(codeTargetLabel)}
        targetLabel={codeTargetLabel || ''}
        studentGrade={currentStudent?.grade}
        onClose={() => setCodeTargetLabel(null)}
        onRedeemCode={handleRedeemCode}
        onRequestPurchase={() => {
          const lbl = codeTargetLabel || 'محتوى المنصة';
          setCodeTargetLabel(null);
          setVodafoneTarget(lbl);
        }}
      />

      <VodafoneCashModal
        isOpen={Boolean(vodafoneTarget)}
        targetLabel={vodafoneTarget || ''}
        student={currentStudent}
        onClose={() => setVodafoneTarget(null)}
      />

      <AdminAuthModal
        isOpen={adminAuthOpen}
        onClose={() => setAdminAuthOpen(false)}
        onAdminPasswordSignIn={handleAdminPasswordSignIn}
      />

      <VideoPlayerModal
        isOpen={Boolean(videoModalData)}
        lessonKey={videoModalData?.lessonKey || ''}
        title={videoModalData?.title || ''}
        videoUrl={videoModalData?.url || ''}
        lessonQuestionCount={videoContext.questionCount}
        subjectName={videoContext.subjectName}
        gradeName={videoContext.gradeName}
        chapterName={videoContext.chapterName}
        isCompleted={videoContext.isCompleted}
        initialWatchedPct={videoContext.initialWatchedPct}
        playlistItems={videoContext.playlistItems}
        onReportProgress={handleReportLessonProgress}
        onSelectLesson={(item) => {
          setVideoModalData({
            lessonKey: item.key,
            title: item.title,
            url: item.url,
          });
        }}
        onRequestCode={(label) => {
          setVideoModalData(null);
          setCodeTargetLabel(label);
        }}
        onOpenLessonQuiz={
          videoModalData
            ? () => {
                void handleOpenLessonQuiz(videoModalData.lessonKey, videoModalData.title);
              }
            : undefined
        }
        onClose={() => setVideoModalData(null)}
      />

      {/* Admin HTML Preview Modal */}
      {adminHtmlPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#131314]/85 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-5xl bg-[#202124] border border-[#313337] rounded-2xl overflow-hidden shadow-2xl flex flex-col max-h-[92dvh]">
            <div className="px-4 py-3 bg-[#1A1B1D] border-b border-[#313337] flex items-center justify-between gap-3">
              <h3 className="text-sm sm:text-base font-bold text-[#8AB4F8] truncate">
                معاينة: {adminHtmlPreview.title}
              </h3>
              <button
                type="button"
                onClick={() => setAdminHtmlPreview(null)}
                className="w-11 h-11 rounded-xl bg-[#282A2D] text-[#A6ABB2] hover:text-[#EAECEF] flex items-center justify-center cursor-pointer shrink-0"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <iframe
              srcDoc={adminHtmlPreview.htmlCode}
              sandbox="allow-scripts allow-forms allow-modals"
              title={adminHtmlPreview.title}
              className="w-full h-[70dvh] sm:h-[76dvh] bg-[#1A1B1D] border-0"
            />
          </div>
        </div>
      )}

      {/* Compact Non-Blocking Top Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-[max(4.5rem,calc(env(safe-area-inset-top)+4rem))] sm:top-[78px] inset-x-4 z-[100] flex justify-center pointer-events-none"
        >
          <div
            className={`pointer-events-none inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#202124]/95 backdrop-blur-md text-[#EAECEF] text-xs font-bold shadow-lg border max-w-[min(92vw,380px)] transition-all duration-250 ease-out ${
              toast.variant === 'error'
                ? 'border-[#F87171]/65'
                : toast.variant === 'warning'
                ? 'border-[#FBBF24]/65'
                : 'border-[#34D399]/65'
            } ${
              toast.visible
                ? 'opacity-100 translate-y-0 scale-100'
                : 'opacity-0 -translate-y-2 scale-95'
            }`}
          >
            {toast.variant === 'error' ? (
              <AlertCircle className="w-4 h-4 text-[#F87171] shrink-0" />
            ) : toast.variant === 'warning' ? (
              <AlertTriangle className="w-4 h-4 text-[#FBBF24] shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-[#34D399] shrink-0" />
            )}
            <span className="leading-snug text-center">{toast.message}</span>
          </div>
        </div>
      )}
    </div>
  );
}
