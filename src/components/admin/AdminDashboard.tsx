import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  ClipboardCheck,
  ClipboardList,
  FileText,
  HelpCircle,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  RefreshCw,
  Settings,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import { GRADE_DESCRIPTORS } from '../../data/defaults';
import { ThemeId } from '../../theme/themes';
import {
  AdminDashboardState,
  ExamScopeType,
  GradeName,
  HtmlExamItem,
} from '../../types/platform';
import { AppearanceSettingsSection } from '../ui/AppearanceSettingsSection';
import { FloatingGlassNav } from '../ui/FloatingGlassNav';
import {
  AdminAnnouncementsManager,
  AdminCodesManager,
  AdminExamsManager,
  AdminHonorBoardManager,
  AdminLessonsManager,
  AdminNotesManager,
  AdminQuestionBankManager,
} from './AdminContentManagers';
import { AdminPromptStudioModal } from './AdminPromptStudioModal';
import {
  ActiveFilterChip,
  AdminButton,
  AdminEmptyState,
  AdminFilterSheet,
  AdminHorizontalSubNav,
  AdminSearchFilterBar,
  AdminSectionHeader,
  AdminSelect,
  AdminSkeletonList,
  AdminStatusBadge,
} from './AdminSharedUI';

interface AdminDashboardProps {
  adminState: AdminDashboardState;
  adminToken: string;
  theme: ThemeId;
  onSelectTheme: (theme: ThemeId) => void;
  onRefresh: () => Promise<void>;
  onPreviewHtmlExam?: (exam: HtmlExamItem) => void;
  onExitAdmin?: () => void;
  onLogoutAdmin: () => void;
  onShowToast: (msg: string, variant?: 'success' | 'warning' | 'error') => void;
}

type AdminMainGroupId = 'overview' | 'content' | 'assessments' | 'studentsGroup' | 'codes' | 'settings';

type AdminSubPageId =
  | 'overview'
  | 'lessons'
  | 'foundationLessons'
  | 'notes'
  | 'questionBank'
  | 'exams'
  | 'results'
  | 'students'
  | 'announcements'
  | 'honorBoard'
  | 'codes'
  | 'settings';

interface SubSectionMeta {
  id: AdminSubPageId;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}

const CONTENT_SUB_TABS: SubSectionMeta[] = [
  { id: 'lessons', label: 'دروس المنهج', Icon: BookOpen },
  { id: 'foundationLessons', label: 'الدروس التأهيلية', Icon: Sparkles },
  { id: 'notes', label: 'المذكرات', Icon: FileText },
];

const ASSESSMENTS_SUB_TABS: SubSectionMeta[] = [
  { id: 'questionBank', label: 'بنك الأسئلة', Icon: HelpCircle },
  { id: 'exams', label: 'الامتحانات', Icon: ClipboardList },
  { id: 'results', label: 'درجات الطلاب', Icon: ClipboardCheck },
];

const STUDENTS_SUB_TABS: SubSectionMeta[] = [
  { id: 'students', label: 'الطلاب', Icon: Users },
  { id: 'announcements', label: 'الإعلانات', Icon: Megaphone },
  { id: 'honorBoard', label: 'لوحة الشرف', Icon: Award },
];

const BOTTOM_TABS: {
  id: Exclude<AdminMainGroupId, 'settings'>;
  label: string;
  Icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  defaultPage: AdminSubPageId;
}[] = [
  { id: 'overview', label: 'الرئيسية', Icon: LayoutDashboard, defaultPage: 'overview' },
  { id: 'content', label: 'المحتوى', Icon: BookOpen, defaultPage: 'lessons' },
  { id: 'assessments', label: 'الاختبارات', Icon: ClipboardList, defaultPage: 'questionBank' },
  { id: 'studentsGroup', label: 'الطلاب', Icon: Users, defaultPage: 'students' },
  { id: 'codes', label: 'الأكواد', Icon: KeyRound, defaultPage: 'codes' },
];

const PAGE_TO_GROUP: Record<AdminSubPageId, AdminMainGroupId> = {
  overview: 'overview',
  lessons: 'content',
  foundationLessons: 'content',
  notes: 'content',
  questionBank: 'assessments',
  exams: 'assessments',
  results: 'assessments',
  students: 'studentsGroup',
  announcements: 'studentsGroup',
  honorBoard: 'studentsGroup',
  codes: 'codes',
  settings: 'settings',
};

const PAGE_TITLES: Record<AdminSubPageId, string> = {
  overview: 'الرئيسية',
  lessons: 'المحتوى · دروس المنهج',
  foundationLessons: 'المحتوى · الدروس التأهيلية',
  notes: 'المحتوى · المذكرات',
  questionBank: 'الاختبارات · بنك الأسئلة',
  exams: 'الاختبارات · الامتحانات',
  results: 'الاختبارات · درجات الطلاب',
  students: 'الطلاب · قائمة الطلاب',
  announcements: 'الطلاب · الإعلانات',
  honorBoard: 'الطلاب · لوحة الشرف',
  codes: 'الأكواد',
  settings: 'الإعدادات',
};

const RESULT_SCOPE_LABELS: Record<ExamScopeType, string> = {
  full_curriculum: 'امتحان منهج كامل',
  multi_chapter: 'امتحان عدة أبواب',
  chapter: 'امتحان باب',
  lesson: 'اختبار درس',
  practice: 'تدريب بنك الأسئلة',
  mistakes: 'مراجعة الأخطاء',
};

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  adminState,
  adminToken,
  theme,
  onSelectTheme,
  onRefresh,
  onPreviewHtmlExam,
  onLogoutAdmin,
  onShowToast,
}) => {
  const [activePage, setActivePage] = useState<AdminSubPageId>('overview');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Overview ranking filter
  const [rankingGrade, setRankingGrade] = useState<GradeName>('الثالث الثانوي');

  // Students filter
  const [studentQuery, setStudentQuery] = useState('');
  const [studentGradeFilter, setStudentGradeFilter] = useState<string>('ALL');
  const [studentFilterOpen, setStudentFilterOpen] = useState(false);
  const [draftStudentGrade, setDraftStudentGrade] = useState<string>('ALL');
  const [expandedStudentId, setExpandedStudentId] = useState<string | null>(null);

  // Student results / scores inspection filter
  const [resultQuery, setResultQuery] = useState('');
  const [resultGradeFilter, setResultGradeFilter] = useState<string>('ALL');
  const [resultScopeFilter, setResultScopeFilter] = useState<string>('ALL');
  const [resultFilterOpen, setResultFilterOpen] = useState(false);
  const [draftResultGrade, setDraftResultGrade] = useState<string>('ALL');
  const [draftResultScope, setDraftResultScope] = useState<string>('ALL');
  const [expandedAdminResultId, setExpandedAdminResultId] = useState<string | null>(null);

  // Prompts Studio
  const [promptsOpen, setPromptsOpen] = useState(false);

  useEffect(() => {
    if (!drawerOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [drawerOpen]);

  const activeGroup = PAGE_TO_GROUP[activePage];

  const filterSubscribers = (gradeVal: string) => {
    const q = studentQuery.trim().toLowerCase();
    return adminState.subscribers.filter((s) => {
      if (gradeVal !== 'ALL' && s.grade !== gradeVal) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.grade.toLowerCase().includes(q) ||
        s.whatsapp.includes(q) ||
        s.gov.toLowerCase().includes(q)
      );
    });
  };

  const filteredSubscribers = useMemo(
    () => filterSubscribers(studentGradeFilter),
    [adminState.subscribers, studentGradeFilter, studentQuery]
  );

  const draftSubscribersCount = useMemo(
    () => filterSubscribers(draftStudentGrade).length,
    [adminState.subscribers, draftStudentGrade, studentQuery]
  );

  const activeStudentFilters: ActiveFilterChip[] = useMemo(() => {
    if (studentGradeFilter === 'ALL') return [];
    return [
      {
        key: 'grade',
        label: studentGradeFilter,
        onRemove: () => setStudentGradeFilter('ALL'),
      },
    ];
  }, [studentGradeFilter]);

  const availableStudentGrades = useMemo(() => {
    const set = new Set(adminState.subscribers.map((s) => s.grade));
    return GRADE_DESCRIPTORS.map((g) => g.name).filter((name) => set.has(name));
  }, [adminState.subscribers]);

  useEffect(() => {
    if (studentGradeFilter !== 'ALL' && !availableStudentGrades.includes(studentGradeFilter as GradeName)) {
      setStudentGradeFilter('ALL');
    }
  }, [studentGradeFilter, availableStudentGrades]);

  const studentExamResults = adminState.studentExamResults || [];

  const availableResultGrades = useMemo(() => {
    const set = new Set(studentExamResults.map((r) => r.studentGrade));
    return GRADE_DESCRIPTORS.map((g) => g.name).filter((name) => set.has(name));
  }, [studentExamResults]);

  const getAvailableResultScopes = (gradeVal: string) => {
    const pool =
      gradeVal === 'ALL'
        ? studentExamResults
        : studentExamResults.filter((r) => r.studentGrade === gradeVal);
    const set = new Set(pool.map((r) => r.scope));
    return (Object.keys(RESULT_SCOPE_LABELS) as ExamScopeType[]).filter((sc) => set.has(sc));
  };

  useEffect(() => {
    if (resultGradeFilter !== 'ALL' && !availableResultGrades.includes(resultGradeFilter as GradeName)) {
      setResultGradeFilter('ALL');
    }
  }, [resultGradeFilter, availableResultGrades]);

  useEffect(() => {
    const validScopes = getAvailableResultScopes(resultGradeFilter);
    if (resultScopeFilter !== 'ALL' && !validScopes.includes(resultScopeFilter as ExamScopeType)) {
      setResultScopeFilter('ALL');
    }
  }, [resultGradeFilter, resultScopeFilter, studentExamResults]);

  const filterExamResults = (gradeVal: string, scopeVal: string) => {
    const q = resultQuery.trim().toLowerCase();
    return studentExamResults.filter((r) => {
      if (gradeVal !== 'ALL' && r.studentGrade !== gradeVal) return false;
      if (scopeVal !== 'ALL' && r.scope !== scopeVal) return false;
      if (!q) return true;
      return (
        r.studentName.toLowerCase().includes(q) ||
        r.examTitle.toLowerCase().includes(q) ||
        r.studentGrade.toLowerCase().includes(q) ||
        r.studentWhatsapp.includes(q) ||
        r.performanceLevel.toLowerCase().includes(q)
      );
    });
  };

  const filteredStudentResults = useMemo(
    () => filterExamResults(resultGradeFilter, resultScopeFilter),
    [studentExamResults, resultGradeFilter, resultScopeFilter, resultQuery]
  );

  const draftResultsCount = useMemo(
    () => filterExamResults(draftResultGrade, draftResultScope).length,
    [studentExamResults, draftResultGrade, draftResultScope, resultQuery]
  );

  const activeResultFilters: ActiveFilterChip[] = useMemo(() => {
    const chips: ActiveFilterChip[] = [];
    if (resultGradeFilter !== 'ALL') {
      chips.push({
        key: 'grade',
        label: resultGradeFilter,
        onRemove: () => setResultGradeFilter('ALL'),
      });
    }
    if (resultScopeFilter !== 'ALL') {
      chips.push({
        key: 'scope',
        label: RESULT_SCOPE_LABELS[resultScopeFilter as ExamScopeType] || resultScopeFilter,
        onRemove: () => setResultScopeFilter('ALL'),
      });
    }
    return chips;
  }, [resultGradeFilter, resultScopeFilter]);

  const navigateTo = (page: AdminSubPageId) => {
    setActivePage(page);
    setDrawerOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    try {
      await onRefresh();
      onShowToast('تم تحديث البيانات.');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'تعذر التحديث.', 'error');
    } finally {
      setIsRefreshing(false);
    }
  };

  const currentSubTabs: SubSectionMeta[] | null =
    activeGroup === 'content'
      ? CONTENT_SUB_TABS
      : activeGroup === 'assessments'
      ? ASSESSMENTS_SUB_TABS
      : activeGroup === 'studentsGroup'
      ? STUDENTS_SUB_TABS
      : null;

  const sidebarItemClass = (isActive: boolean) =>
    `w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-right text-sm font-bold flex items-center gap-3 cursor-pointer transition-colors ${
      isActive
        ? 'bg-[#2563EB] text-white'
        : 'text-[#A6ABB2] hover:text-[#EAECEF] hover:bg-[#202124]'
    }`;

  const renderDrawerOrSidebarNav = () => (
    <nav aria-label="توجيه الصفحات" className="space-y-1.5">
      {BOTTOM_TABS.map(({ id, label, Icon, defaultPage }) => (
        <button
          key={id}
          type="button"
          onClick={() => navigateTo(defaultPage)}
          className={sidebarItemClass(activeGroup === id)}
        >
          <Icon className="w-4 h-4 shrink-0" />
          <span>{label}</span>
        </button>
      ))}

      <button
        type="button"
        onClick={() => navigateTo('settings')}
        className={sidebarItemClass(activePage === 'settings')}
      >
        <Settings className="w-4 h-4 shrink-0" />
        <span>الإعدادات</span>
      </button>
    </nav>
  );

  const renderDrawerOrSidebarFooter = () => (
    <div className="pt-3 mt-auto border-t border-[#313337]">
      <button
        type="button"
        onClick={() => {
          setDrawerOpen(false);
          onLogoutAdmin();
        }}
        className="w-full min-h-[44px] px-3.5 py-2 rounded-xl text-right text-xs font-bold text-[#F87171] bg-[#F87171]/10 border border-[#F87171]/30 hover:bg-[#F87171]/20 flex items-center gap-2.5 cursor-pointer"
      >
        <LogOut className="w-4 h-4 shrink-0" />
        <span>تسجيل خروج الإدارة</span>
      </button>
    </div>
  );

  return (
    <div className="min-h-dvh flex flex-col relative z-10 bg-[#131314]">
      {/* Minimal Top Bar */}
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
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-extrabold text-[#EAECEF] truncate leading-tight">
                {PAGE_TITLES[activePage]}
              </h1>
              <p className="text-[11px] text-[#8AB4F8] truncate">لوحة تحكم الإدارة</p>
            </div>
          </div>

          {/* يسار (RTL): زر التحديث */}
          <AdminButton
            variant="secondary"
            loading={isRefreshing}
            onClick={handleManualRefresh}
            className="shrink-0"
          >
            {!isRefreshing && <RefreshCw className="w-4 h-4 text-[#8AB4F8] shrink-0" />}
            <span>تحديث</span>
          </AdminButton>
        </div>
      </header>

      <div className="flex-1 flex max-w-[1440px] w-full mx-auto">
        {/* Tablet Compact Rail (768px - 1023px) */}
        <aside
          aria-label="شريط تنقل الإدارة المختصر"
          className="hidden md:flex lg:hidden w-[88px] shrink-0 border-l border-[#313337] bg-[#1A1B1D] py-3 px-2 flex-col items-center gap-1.5 sticky top-16 h-[calc(100dvh-4rem)]"
        >
          {BOTTOM_TABS.map(({ id, label, Icon, defaultPage }) => {
            const active = activeGroup === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => navigateTo(defaultPage)}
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

          <button
            type="button"
            onClick={() => navigateTo('settings')}
            className={`w-full min-h-[52px] rounded-2xl flex flex-col items-center justify-center gap-1 px-1 cursor-pointer transition-colors ${
              activePage === 'settings'
                ? 'bg-[#2563EB] text-white'
                : 'text-[#A6ABB2] hover:text-[#EAECEF] hover:bg-[#202124]'
            }`}
          >
            <Settings className="w-5 h-5" />
            <span className="text-[11px] font-bold leading-none">الإعدادات</span>
          </button>

          <div className="mt-auto pt-3 border-t border-[#313337] w-full flex flex-col items-center">
            <button
              type="button"
              onClick={onLogoutAdmin}
              title="تسجيل خروج الإدارة"
              className="w-full min-h-[44px] rounded-xl bg-[#F87171]/10 border border-[#F87171]/30 hover:bg-[#F87171]/20 text-[#F87171] flex flex-col items-center justify-center gap-0.5 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span className="text-[10px] font-bold">خروج</span>
            </button>
          </div>
        </aside>

        {/* Desktop Fixed Right Sidebar (>= 1024px) */}
        <aside
          aria-label="القائمة الجانبية للإدارة"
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
          <div className="max-w-5xl mx-auto space-y-5">
            {/* Horizontal Sub-Nav Strip for Grouped Tabs (with bottom divider matching Content/Assessments sections) */}
            {currentSubTabs && (
              <div className="pb-4 border-b border-[#313337]">
                <AdminHorizontalSubNav
                  items={currentSubTabs.map(({ id, label, Icon }) => ({ id, label, Icon }))}
                  activeId={activePage}
                  ariaLabel="الأقسام الفرعية"
                  onSelect={(id) => navigateTo(id as AdminSubPageId)}
                />
              </div>
            )}

            {/* 1) الرئيسية (Overview) */}
            {activePage === 'overview' && (
              <div className="space-y-5">
                {isRefreshing ? (
                  <AdminSkeletonList rows={5} />
                ) : (
                  <>
                    {/* 4 Clickable Stat Cards */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                      <button
                        type="button"
                        onClick={() => navigateTo('students')}
                        className="text-right bg-[#202124] border border-[#313337] hover:border-[#8AB4F8] rounded-2xl p-4 space-y-2 cursor-pointer transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#A6ABB2]">الطلاب</span>
                          <Users className="w-4 h-4 text-[#8AB4F8]" />
                        </div>
                        <p className="text-2xl font-extrabold text-[#8AB4F8] font-mono-tech tabular-nums">
                          {adminState.subscribers.length}
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => navigateTo('codes')}
                        className="text-right bg-[#202124] border border-[#313337] hover:border-[#34D399] rounded-2xl p-4 space-y-2 cursor-pointer transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#A6ABB2]">الأكواد النشطة</span>
                          <KeyRound className="w-4 h-4 text-[#34D399]" />
                        </div>
                        <p className="text-2xl font-extrabold text-[#34D399] font-mono-tech tabular-nums">
                          {adminState.codes.filter((c) => c.active).length}
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => navigateTo('questionBank')}
                        className="text-right bg-[#202124] border border-[#313337] hover:border-[#8AB4F8] rounded-2xl p-4 space-y-2 cursor-pointer transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#A6ABB2]">
                            الأسئلة والامتحانات
                          </span>
                          <HelpCircle className="w-4 h-4 text-[#8AB4F8]" />
                        </div>
                        <p className="text-base sm:text-lg font-extrabold text-[#EAECEF] font-mono-tech tabular-nums">
                          {adminState.questionBank.length} سؤال · {adminState.exams.length} امتحان
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => navigateTo('results')}
                        className="text-right bg-[#202124] border border-[#313337] hover:border-[#FBBF24] rounded-2xl p-4 space-y-2 cursor-pointer transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#A6ABB2]">
                            درجات الطلاب
                          </span>
                          <ClipboardCheck className="w-4 h-4 text-[#FBBF24]" />
                        </div>
                        <p className="text-2xl font-extrabold text-[#FBBF24] font-mono-tech tabular-nums">
                          {adminState.examResultsCount}
                        </p>
                      </button>
                    </div>

                    {/* Student Ranking Board */}
                    <section className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-4 sm:p-5 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <Trophy className="w-4 h-4 text-[#FBBF24] shrink-0" />
                          <h2 className="text-base font-extrabold text-[#EAECEF]">
                            لوحة ترتيب الطلاب
                          </h2>
                        </div>

                        <AdminSelect
                          wrapperClassName="w-full sm:w-64 shrink-0"
                          aria-label="تصفية الترتيب حسب الصف"
                          value={rankingGrade}
                          onChange={(e) => setRankingGrade(e.target.value as GradeName)}
                        >
                          {GRADE_DESCRIPTORS.map((g) => (
                            <option key={g.name} value={g.name}>
                              {g.name}
                            </option>
                          ))}
                        </AdminSelect>
                      </div>

                      {(adminState.gradeRankings[rankingGrade] || []).length === 0 ? (
                        <AdminEmptyState
                          icon={Trophy}
                          title="لا يوجد طلاب مسجلون في هذا الصف بعد"
                          description="عند تسجيل الطلاب وأدائهم للامتحانات سيظهر ترتيبهم هنا تلقائياً."
                        />
                      ) : (
                        <div className="space-y-2">
                          {(adminState.gradeRankings[rankingGrade] || []).map((r) => (
                            <div
                              key={r.studentId}
                              className="bg-[#202124] border border-[#313337] rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="w-7 h-7 rounded-lg bg-[#1A1B1D] border border-[#313337] text-[#8AB4F8] font-mono-tech font-bold flex items-center justify-center shrink-0">
                                  #{r.rank}
                                </span>
                                <div className="min-w-0">
                                  <p className="font-bold text-[#EAECEF] truncate">{r.name}</p>
                                  <p className="text-[11px] text-[#787D85] tabular-nums">
                                    {r.examsCount} امتحان
                                  </p>
                                </div>
                              </div>
                              <span className="font-mono-tech tabular-nums font-extrabold text-[#34D399] shrink-0">
                                {r.points} نقطة
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  </>
                )}
              </div>
            )}

            {/* 2) المحتوى */}
            {(activePage === 'lessons' || activePage === 'foundationLessons') && (
              <AdminLessonsManager
                state={adminState}
                adminToken={adminToken}
                isRefreshing={isRefreshing}
                forcedCategory={activePage === 'foundationLessons' ? 'foundation' : 'subscription'}
                onRefresh={onRefresh}
                onShowToast={onShowToast}
              />
            )}

            {activePage === 'notes' && (
              <AdminNotesManager
                state={adminState}
                adminToken={adminToken}
                isRefreshing={isRefreshing}
                onRefresh={onRefresh}
                onShowToast={onShowToast}
              />
            )}

            {/* 3) الاختبارات */}
            {activePage === 'questionBank' && (
              <AdminQuestionBankManager
                state={adminState}
                adminToken={adminToken}
                isRefreshing={isRefreshing}
                onRefresh={onRefresh}
                onShowToast={onShowToast}
              />
            )}

            {activePage === 'exams' && (
              <AdminExamsManager
                state={adminState}
                adminToken={adminToken}
                isRefreshing={isRefreshing}
                onPreviewHtmlExam={onPreviewHtmlExam}
                onRefresh={onRefresh}
                onShowToast={onShowToast}
              />
            )}

            {activePage === 'results' && (
              <div className="space-y-4">
                <AdminSearchFilterBar
                  searchValue={resultQuery}
                  onSearchChange={setResultQuery}
                  searchPlaceholder="بحث باسم الطالب أو عنوان الاختبار أو رقم الهاتف..."
                  activeFilters={activeResultFilters}
                  onOpenFilter={() => {
                    setDraftResultGrade(resultGradeFilter);
                    setDraftResultScope(resultScopeFilter);
                    setResultFilterOpen(true);
                  }}
                  onClearAllFilters={() => {
                    setResultGradeFilter('ALL');
                    setResultScopeFilter('ALL');
                  }}
                />

                <AdminFilterSheet
                  isOpen={resultFilterOpen}
                  title="تصفية درجات الطلاب"
                  groups={[
                    {
                      key: 'grade',
                      title: 'الصف الدراسي',
                      selectedId: draftResultGrade,
                      onSelect: (val) => {
                        setDraftResultGrade(val);
                        const nextScopes = getAvailableResultScopes(val);
                        if (
                          draftResultScope !== 'ALL' &&
                          !nextScopes.includes(draftResultScope as ExamScopeType)
                        ) {
                          setDraftResultScope('ALL');
                        }
                      },
                      options: [
                        { id: 'ALL', label: 'جميع الصفوف' },
                        ...availableResultGrades.map((g) => ({ id: g, label: g })),
                      ],
                    },
                    {
                      key: 'scope',
                      title: 'نوع الاختبار',
                      selectedId: draftResultScope,
                      onSelect: setDraftResultScope,
                      options: [
                        { id: 'ALL', label: 'جميع الأنواع' },
                        ...getAvailableResultScopes(draftResultGrade).map((sc) => ({
                          id: sc,
                          label: RESULT_SCOPE_LABELS[sc] || sc,
                        })),
                      ],
                    },
                  ]}
                  liveCount={draftResultsCount}
                  itemUnitLabel="نتيجة"
                  onReset={() => {
                    setDraftResultGrade('ALL');
                    setDraftResultScope('ALL');
                  }}
                  onApply={() => {
                    setResultGradeFilter(draftResultGrade);
                    setResultScopeFilter(draftResultScope);
                    setResultFilterOpen(false);
                  }}
                  onClose={() => setResultFilterOpen(false)}
                />

                {isRefreshing ? (
                  <AdminSkeletonList />
                ) : filteredStudentResults.length === 0 ? (
                  <AdminEmptyState
                    icon={ClipboardCheck}
                    title={
                      studentExamResults.length === 0
                        ? 'لا توجد نتائج مسجلة بعد'
                        : 'لا توجد نتائج مطابقة للتصفية'
                    }
                    description={
                      studentExamResults.length === 0
                        ? 'عند إتمام أي طالب لامتحان أو اختبار درس أو تدريب بنك الأسئلة ستظهر درجته وتفاصيلها هنا.'
                        : 'جرّبي تغيير نص البحث أو فلاتر الصف ونوع الاختبار.'
                    }
                  />
                ) : (
                  <div className="space-y-3">
                    {filteredStudentResults.map((res) => {
                      const expanded = expandedAdminResultId === res.id;
                      const mins = Math.floor(res.durationSec / 60);
                      const secs = res.durationSec % 60;
                      const scoreTone: 'green' | 'yellow' | 'red' =
                        res.percentage >= 75
                          ? 'green'
                          : res.percentage >= 50
                          ? 'yellow'
                          : 'red';
                      return (
                        <article
                          key={res.id}
                          className="bg-[#202124] border border-[#313337] rounded-2xl p-4 space-y-3"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="text-sm font-extrabold text-[#EAECEF]">
                                  {res.studentName}
                                </h3>
                                <AdminStatusBadge tone="gray" label={res.studentGrade} />
                                <AdminStatusBadge
                                  tone="gray"
                                  label={RESULT_SCOPE_LABELS[res.scope] || res.scope}
                                />
                              </div>
                              <p className="text-xs font-bold text-[#8AB4F8]">{res.examTitle}</p>
                              <p className="text-[11px] text-[#A6ABB2] tabular-nums">
                                <span dir="ltr" className="font-mono-tech">
                                  {res.studentWhatsapp}
                                </span>{' '}
                                · {res.submittedAt} · المدة: {mins}د {secs}ث · التقدير:{' '}
                                <strong className="text-[#EAECEF]">{res.performanceLevel}</strong>
                              </p>
                            </div>

                            <div className="flex items-center gap-2.5 shrink-0">
                              <AdminStatusBadge
                                tone={scoreTone}
                                label={`${res.score}/${res.total} (${res.percentage}%)`}
                              />
                              <AdminButton
                                variant="secondary"
                                onClick={() =>
                                  setExpandedAdminResultId(expanded ? null : res.id)
                                }
                                className="tabular-nums"
                              >
                                {expanded
                                  ? 'إخفاء الإجابات'
                                  : `الإجابات (${res.answersDetail.length})`}
                              </AdminButton>
                            </div>
                          </div>

                          {expanded && (
                            <div className="pt-3 border-t border-[#313337] space-y-2">
                              {res.answersDetail.length === 0 ? (
                                <p className="text-xs text-[#787D85]">
                                  لا توجد تفاصيل أسئلة محفوظة لهذه المحاولة.
                                </p>
                              ) : (
                                res.answersDetail.map((ans, idx) => (
                                  <div
                                    key={idx}
                                    className="bg-[#1A1B1D] border border-[#313337] rounded-xl p-3 text-xs space-y-1"
                                  >
                                    <p className="font-bold text-[#EAECEF]">
                                      {idx + 1}. {ans.questionText}
                                    </p>
                                    <p
                                      className={
                                        ans.isCorrect ? 'text-[#34D399]' : 'text-[#F87171]'
                                      }
                                    >
                                      إجابة الطالب: <strong>{ans.selectedText}</strong>
                                      {!ans.isCorrect && (
                                        <>
                                          {' '}
                                          · الصحيح:{' '}
                                          <strong className="text-[#34D399]">
                                            {ans.correctText}
                                          </strong>
                                        </>
                                      )}
                                    </p>
                                    {ans.exp && <p className="text-[#A6ABB2]">{ans.exp}</p>}
                                  </div>
                                ))
                              )}
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* 4) الطلاب */}
            {activePage === 'students' && (
              <div className="space-y-4">
                <AdminSectionHeader
                  title="الطلاب"
                  count={filteredSubscribers.length}
                  subtitle="البحث بالاسم أو رقم الهاتف أو المحافظة ومتابعة النقاط والدرجات والاشتراكات."
                />

                <AdminSearchFilterBar
                  searchValue={studentQuery}
                  onSearchChange={setStudentQuery}
                  searchPlaceholder="بحث بالاسم أو الهاتف أو المحافظة..."
                  activeFilters={activeStudentFilters}
                  onOpenFilter={() => {
                    setDraftStudentGrade(studentGradeFilter);
                    setStudentFilterOpen(true);
                  }}
                  onClearAllFilters={() => setStudentGradeFilter('ALL')}
                />

                <AdminFilterSheet
                  isOpen={studentFilterOpen}
                  title="تصفية الطلاب"
                  groups={[
                    {
                      key: 'grade',
                      title: 'الصف الدراسي',
                      selectedId: draftStudentGrade,
                      onSelect: setDraftStudentGrade,
                      options: [
                        { id: 'ALL', label: 'جميع الصفوف' },
                        ...availableStudentGrades.map((g) => ({ id: g, label: g })),
                      ],
                    },
                  ]}
                  liveCount={draftSubscribersCount}
                  itemUnitLabel="طالب"
                  onReset={() => setDraftStudentGrade('ALL')}
                  onApply={() => {
                    setStudentGradeFilter(draftStudentGrade);
                    setStudentFilterOpen(false);
                  }}
                  onClose={() => setStudentFilterOpen(false)}
                />

                {isRefreshing ? (
                  <AdminSkeletonList />
                ) : filteredSubscribers.length === 0 ? (
                  <AdminEmptyState
                    icon={Users}
                    title="لا يوجد طلاب مطابقون"
                    description="جرّبي تغيير نص البحث أو فلتر الصف الدراسي."
                  />
                ) : (
                  <div className="space-y-2.5">
                    {filteredSubscribers.map((s) => {
                      const expanded = expandedStudentId === s.id;
                      const perStudentResults = studentExamResults.filter(
                        (r) => r.studentId === s.id
                      );
                      return (
                        <article
                          key={s.id}
                          className="bg-[#202124] border border-[#313337] rounded-2xl p-4 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="min-w-0 space-y-1">
                              <h3 className="text-sm font-bold text-[#EAECEF] truncate">
                                {s.name}
                              </h3>
                              <p className="text-xs text-[#A6ABB2]">
                                {s.grade} · {s.gov} ·{' '}
                                <span dir="ltr" className="font-mono-tech">
                                  {s.whatsapp}
                                </span>
                              </p>
                              <p className="text-xs font-bold text-[#34D399] tabular-nums">
                                {s.points} نقطة · {perStudentResults.length} نتيجة مسجلة ·{' '}
                                {s.entitlementsCount || 0} اشتراك
                              </p>
                            </div>

                            <AdminButton
                              variant="secondary"
                              onClick={() => setExpandedStudentId(expanded ? null : s.id)}
                              className="shrink-0 tabular-nums"
                            >
                              {expanded
                                ? 'إخفاء السجل'
                                : `السجل والدرجات (${perStudentResults.length})`}
                            </AdminButton>
                          </div>

                          {expanded && (
                            <div className="pt-3 border-t border-[#313337] space-y-4">
                              <div className="space-y-2">
                                <p className="text-xs font-extrabold text-[#8AB4F8]">
                                  الدرجات والنتائج ({perStudentResults.length})
                                </p>
                                {perStudentResults.length === 0 ? (
                                  <p className="text-xs text-[#787D85]">
                                    لم يؤدِ الطالب أي امتحان أو اختبار بعد.
                                  </p>
                                ) : (
                                  <div className="space-y-1.5">
                                    {perStudentResults.map((res) => (
                                      <div
                                        key={res.id}
                                        className="bg-[#1A1B1D] border border-[#313337] rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                                      >
                                        <div className="min-w-0">
                                          <p className="font-bold text-[#EAECEF] truncate">
                                            {res.examTitle}
                                          </p>
                                          <p className="text-[11px] text-[#787D85]">
                                            {RESULT_SCOPE_LABELS[res.scope] || res.scope} ·{' '}
                                            {res.submittedAt}
                                          </p>
                                        </div>
                                        <span
                                          className={`font-mono-tech tabular-nums font-extrabold ${
                                            res.percentage >= 75
                                              ? 'text-[#34D399]'
                                              : res.percentage >= 50
                                              ? 'text-[#FBBF24]'
                                              : 'text-[#F87171]'
                                          }`}
                                        >
                                          {res.score}/{res.total} ({res.percentage}%)
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>

                              <div className="space-y-1.5">
                                <p className="text-xs font-extrabold text-[#A6ABB2]">سجل النشاط</p>
                                {s.activities.length === 0 ? (
                                  <p className="text-xs text-[#787D85]">لا يوجد نشاط مسجل بعد.</p>
                                ) : (
                                  <ul className="space-y-1.5 text-xs text-[#A6ABB2]">
                                    {s.activities.map((a, idx) => (
                                      <li key={idx} className="flex items-center justify-between gap-2">
                                        <span className="truncate">• {a.text}</span>
                                        <span className="text-[#787D85] shrink-0">{a.time}</span>
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            )}



            {activePage === 'announcements' && (
              <AdminAnnouncementsManager
                state={adminState}
                adminToken={adminToken}
                isRefreshing={isRefreshing}
                onRefresh={onRefresh}
                onShowToast={onShowToast}
              />
            )}

            {activePage === 'honorBoard' && (
              <AdminHonorBoardManager
                state={adminState}
                adminToken={adminToken}
                isRefreshing={isRefreshing}
                onRefresh={onRefresh}
                onShowToast={onShowToast}
              />
            )}

            {/* 5) الأكواد */}
            {activePage === 'codes' && (
              <AdminCodesManager
                state={adminState}
                adminToken={adminToken}
                isRefreshing={isRefreshing}
                onRefresh={onRefresh}
                onShowToast={onShowToast}
              />
            )}

            {/* 6) الإعدادات */}
            {activePage === 'settings' && (
              <div className="space-y-5">
                <AdminSectionHeader
                  title="الإعدادات"
                  subtitle="ضبط المظهر واستوديو البرومبتات."
                />

                <div className="bg-[#202124] border border-[#8AB4F8]/35 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="inline-flex items-center gap-2 text-sm font-extrabold text-[#EAECEF]">
                      <Sparkles className="w-4 h-4 text-[#8AB4F8] shrink-0" />
                      <span>برومبتات</span>
                    </div>
                    <p className="text-xs text-[#A6ABB2] leading-relaxed">
                      تجهيز ونسخ برومبتات استخراج الأسئلة من الصور والملفات بنفس صيغة الاستيراد المباشر.
                    </p>
                  </div>
                  <AdminButton
                    variant="primary"
                    onClick={() => setPromptsOpen(true)}
                    className="shrink-0"
                  >
                    <Sparkles className="w-4 h-4 shrink-0" />
                    <span>فتح استوديو البرومبتات</span>
                  </AdminButton>
                </div>

                <AppearanceSettingsSection theme={theme} onSelectTheme={onSelectTheme} />
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Floating Glass Bottom Navigation Dock on Mobile (< 768px) */}
      <div className="md:hidden fixed bottom-2.5 inset-x-2.5 z-40 max-w-md mx-auto pb-safe">
        <FloatingGlassNav
          items={BOTTOM_TABS.map(({ id, label, Icon }) => ({ id, label, Icon }))}
          activeId={activeGroup === 'settings' ? null : activeGroup}
          ariaLabel="شريط تنقل الإدارة السفلي"
          layoutId="admin-dock-nav-pill"
          variant="dock"
          onSelect={(groupId) => {
            const found = BOTTOM_TABS.find((t) => t.id === groupId);
            if (found) navigateTo(found.defaultPage);
          }}
        />
      </div>

      <AdminPromptStudioModal
        isOpen={promptsOpen}
        onClose={() => setPromptsOpen(false)}
        onShowToast={onShowToast}
      />
    </div>
  );
};
