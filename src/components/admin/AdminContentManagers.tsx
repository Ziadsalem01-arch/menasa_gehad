import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  ClipboardPaste,
  Copy,
  ExternalLink,
  Eye,
  FileCode2,
  FileText,
  HelpCircle,
  KeyRound,
  Lock,
  Megaphone,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  detectVideoSource,
  formatChapterLabel,
  getAnnouncementStatus,
  getPublishedChaptersForGrade,
  getPublishedLessonsForGrade,
  GRADE_DESCRIPTORS,
  isSafeHttpUrl,
} from '../../data/defaults';
import { platformApi } from '../../services/api';
import {
  AccessType,
  AdminDashboardState,
  CodeSubscriptionType,
  DifficultyLevel,
  ExamQuestion,
  ExamScopeType,
  GradeName,
  HtmlExamItem,
  LessonItem,
  NoteCategory,
  StageType,
  StructuredCode,
  TrackType,
} from '../../types/platform';
import { parseQuestionsBatchText } from '../../utils/questionImportParser';
import { resolveGradeContentAvailability } from '../../utils/quizAndProgress';
import { AdminQuestionImportModal } from './AdminQuestionImportModal';
import {
  ActiveFilterChip,
  ADMIN_INPUT_CLASS,
  AdminActionMenu,
  AdminButton,
  AdminConfirmDeleteModal,
  AdminEmptyState,
  AdminFilterSheet,
  AdminHorizontalSubNav,
  AdminSearchFilterBar,
  AdminSectionHeader,
  AdminSelect,
  AdminSheetModal,
  AdminSkeletonList,
  AdminStatusBadge,
  BadgeTone,
} from './AdminSharedUI';

export interface ManagerProps {
  state: AdminDashboardState;
  adminToken: string;
  isRefreshing?: boolean;
  onRefresh: () => Promise<void>;
  onShowToast: (msg: string, variant?: 'success' | 'warning' | 'error') => void;
}

const copyText = (text: string, onShowToast: ManagerProps['onShowToast']) => {
  navigator.clipboard?.writeText(text).catch(() => {});
  onShowToast(`تم نسخ ${text}`);
};

const AdminInlineFileUploadButton: React.FC<{
  accept: string;
  label: string;
  uploadingLabel?: string;
  adminToken: string;
  onUploaded: (url: string, filename: string) => void;
  onShowToast: ManagerProps['onShowToast'];
}> = ({
  accept,
  label,
  uploadingLabel = 'جاري الرفع...',
  adminToken,
  onUploaded,
  onShowToast,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const res = await platformApi.uploadAdminFile(file, adminToken);
      onUploaded(res.url, res.filename);
      onShowToast(`تم رفع "${res.filename}" بنجاح.`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'تعذر رفع الملف.', 'error');
    } finally {
      setUploading(false);
    }
  };

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        onChange={handleFileChange}
        className="hidden"
      />
      <AdminButton
        variant="secondary"
        loading={uploading}
        onClick={() => inputRef.current?.click()}
        className="whitespace-nowrap shrink-0 text-[#8AB4F8]"
      >
        {!uploading && <Upload className="w-4 h-4 shrink-0" />}
        <span>{uploading ? uploadingLabel : label}</span>
      </AdminButton>
    </>
  );
};

const SCOPE_LABELS: Record<ExamScopeType, string> = {
  lesson: 'امتحان درس',
  chapter: 'امتحان باب',
  multi_chapter: 'عدة أبواب',
  full_curriculum: 'منهج كامل',
  practice: 'تدريب بنك الأسئلة',
  mistakes: 'مراجعة الأخطاء',
};

const NOTE_CAT_LABELS: Record<NoteCategory, string> = {
  explanation: 'شرح',
  homework: 'واجب',
  revision: 'مراجعة نهائية',
};

const DIFFICULTY_META: Record<DifficultyLevel, { label: string; tone: BadgeTone }> = {
  easy: { label: 'سهل', tone: 'green' },
  medium: { label: 'متوسط', tone: 'yellow' },
  hard: { label: 'صعب', tone: 'red' },
};

const SUB_TYPE_LABELS: Record<CodeSubscriptionType, string> = {
  full_grade: 'فتح الصف بالكامل',
  chapter: 'باب محدد',
  lesson: 'درس محدد',
  exam: 'امتحان محدد',
  note: 'مذكرة محددة',
};

function getCodeStatus(c: StructuredCode): { key: 'active' | 'paused' | 'expired'; label: string; tone: BadgeTone } {
  const isDateExpired = Boolean(c.expiresAt) && new Date(c.expiresAt).getTime() < Date.now();
  const isUsesExhausted = c.usedCount >= c.maxUses;
  if (isDateExpired || isUsesExhausted) {
    return { key: 'expired', label: 'منتهي', tone: 'red' };
  }
  if (!c.active) {
    return { key: 'paused', label: 'موقوف', tone: 'red' };
  }
  return { key: 'active', label: 'نشط', tone: 'green' };
}

function parseLessonKeyMeta(
  lessonKey: string,
  lessonsMap: Record<string, LessonItem>
): { grade: GradeName; chapter: number; lesson: number; title: string } {
  const rec = lessonsMap[lessonKey];
  const gd = GRADE_DESCRIPTORS.find((g) => lessonKey.startsWith(`${g.stage}_g${g.gradeNum}_`));
  const grade: GradeName = rec?.targetGrade || gd?.name || 'الثالث الثانوي';
  const chMatch = /_ch(\d+)_/.exec(lessonKey);
  const lsMatch = /_ls(\d+)/.exec(lessonKey);
  const chapter = chMatch ? Number(chMatch[1]) || 1 : 1;
  const lesson = lsMatch ? Number(lsMatch[1]) || 1 : 1;
  const title =
    rec?.title?.trim() ||
    (lessonKey.startsWith('found_') ? `درس تأهيلي (${lessonKey})` : lessonKey);
  return { grade, chapter, lesson, title };
}

/* ==================== 1. Lessons Manager ==================== */
export const AdminLessonsManager: React.FC<
  ManagerProps & { forcedCategory?: 'subscription' | 'foundation' }
> = ({
  state,
  adminToken,
  isRefreshing,
  forcedCategory,
  onRefresh,
  onShowToast,
}) => {
  const foundationKeys = useMemo(
    () => Object.keys(state.lessons).filter((k) => k.startsWith('found_')),
    [state.lessons]
  );

  const [mainCat, setMainCat] = useState<'subscription' | 'foundation'>(
    forcedCategory || 'subscription'
  );
  const activeCat = forcedCategory || mainCat;

  useEffect(() => {
    if (forcedCategory) {
      setMainCat(forcedCategory);
      setGradeFilter('ALL');
      setAccessFilter('ALL');
    }
  }, [forcedCategory]);

  const [search, setSearch] = useState('');
  const [gradeFilter, setGradeFilter] = useState<string>('ALL');
  const [accessFilter, setAccessFilter] = useState<'ALL' | 'free' | 'paid'>('ALL');
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftGrade, setDraftGrade] = useState<string>('ALL');
  const [draftAccess, setDraftAccess] = useState<'ALL' | 'free' | 'paid'>('ALL');

  // Full-Screen Lesson Editor State
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editCat, setEditCat] = useState<'subscription' | 'foundation'>('subscription');
  const [foundationAutoKey, setFoundationAutoKey] = useState('');
  const [foundationGrade, setFoundationGrade] = useState<GradeName>('الثالث الثانوي');

  const [stage, setStage] = useState<StageType>('sec');
  const [grade, setGrade] = useState('3');
  const [track, setTrack] = useState<TrackType>('general');

  // Chapter & Lesson selection with "+ باب جديد" / "+ درس جديد"
  const [chapterSelect, setChapterSelect] = useState<string>('1');
  const [customChapterInput, setCustomChapterInput] = useState<string>('6');
  const [lessonSelect, setLessonSelect] = useState<string>('1');
  const [customLessonInput, setCustomLessonInput] = useState<string>('5');

  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [access, setAccess] = useState<AccessType>('paid');
  const [saving, setSaving] = useState(false);

  // Embedded Post-Lesson Exam / Quiz Attachment
  const [withAttachedQuiz, setWithAttachedQuiz] = useState(false);
  const [quizInputMode, setQuizInputMode] = useState<'paste' | 'file'>('paste');
  const [quizFileName, setQuizFileName] = useState('');
  const [quizRawText, setQuizRawText] = useState('');

  const [lessonDeleteTarget, setLessonDeleteTarget] = useState<{ key: string; name: string } | null>(null);
  const [lessonDeleting, setLessonDeleting] = useState(false);

  // Existing Lesson Questions Modal State
  const [lessonQuizKey, setLessonQuizKey] = useState<string | null>(null);
  const [lessonImportOpen, setLessonImportOpen] = useState(false);
  const [showAddLessonQ, setShowAddLessonQ] = useState(false);
  const [editingLqId, setEditingLqId] = useState<string | null>(null);
  const [lqText, setLqText] = useState('');
  const [lqImageUrl, setLqImageUrl] = useState('');
  const [lqOpts, setLqOpts] = useState(['', '', '', '']);
  const [lqCorrect, setLqCorrect] = useState(0);
  const [lqDifficulty, setLqDifficulty] = useState<DifficultyLevel>('medium');
  const [lqExp, setLqExp] = useState('');
  const [lqSaving, setLqSaving] = useState(false);
  const [lqDeleteTarget, setLqDeleteTarget] = useState<{
    lessonKey: string;
    id: string;
    name: string;
  } | null>(null);
  const [lqDeleting, setLqDeleting] = useState(false);
  const [showAttachedQuestionsPanel, setShowAttachedQuestionsPanel] = useState(false);
  const [deleteAllQuizTargetKey, setDeleteAllQuizTargetKey] = useState<string | null>(null);
  const [deletingAllQuiz, setDeletingAllQuiz] = useState(false);

  // Discover all chapter & lesson numbers present in saved curriculum lessons + defaults
  const availableChapterNumbers = useMemo(() => {
    const nums = new Set<number>([1, 2, 3, 4, 5]);
    Object.keys(state.lessons).forEach((k) => {
      const m = /_ch(\d+)_ls(\d+)/.exec(k);
      if (m) {
        const ch = Number(m[1]);
        if (ch >= 1 && ch <= 30) nums.add(ch);
      }
    });
    return Array.from(nums).sort((a, b) => a - b);
  }, [state.lessons]);

  const availableLessonNumbers = useMemo(() => {
    const nums = new Set<number>([1, 2, 3, 4]);
    Object.keys(state.lessons).forEach((k) => {
      const m = /_ch(\d+)_ls(\d+)/.exec(k);
      if (m) {
        const ls = Number(m[2]);
        if (ls >= 1 && ls <= 50) nums.add(ls);
      }
    });
    return Array.from(nums).sort((a, b) => a - b);
  }, [state.lessons]);

  const resolvedChapterNum = useMemo(() => {
    if (chapterSelect === '__new__') {
      const parsed = Math.floor(Number(customChapterInput));
      return Number.isFinite(parsed) && parsed >= 1 && parsed <= 30 ? parsed : NaN;
    }
    return Number(chapterSelect) || 1;
  }, [chapterSelect, customChapterInput]);

  const resolvedLessonNum = useMemo(() => {
    if (lessonSelect === '__new__') {
      const parsed = Math.floor(Number(customLessonInput));
      return Number.isFinite(parsed) && parsed >= 1 && parsed <= 50 ? parsed : NaN;
    }
    return Number(lessonSelect) || 1;
  }, [lessonSelect, customLessonInput]);

  const computedTargetKey = useMemo(() => {
    if (editCat === 'foundation') {
      return editingKey && editingKey.startsWith('found_')
        ? editingKey
        : foundationAutoKey || `found_${Date.now().toString(36)}`;
    }
    const ch = Number.isFinite(resolvedChapterNum) ? resolvedChapterNum : 1;
    const ls = Number.isFinite(resolvedLessonNum) ? resolvedLessonNum : 1;
    return `${stage}_g${grade}_${track}_ch${ch}_ls${ls}`;
  }, [editCat, editingKey, foundationAutoKey, stage, grade, track, resolvedChapterNum, resolvedLessonNum]);

  const inferredTargetGrade: GradeName = useMemo(() => {
    if (editCat === 'foundation') return foundationGrade;
    const gd = GRADE_DESCRIPTORS.find(
      (g) => g.stage === stage && String(g.gradeNum) === String(grade)
    );
    return gd?.name || 'الثالث الثانوي';
  }, [editCat, foundationGrade, stage, grade]);

  const existingLessonQuizCount = (state.lessonQuestions?.[computedTargetKey] || []).length;

  const attachedQuizAnalysis = useMemo(() => {
    if (!withAttachedQuiz || !quizRawText.trim()) return null;
    const ch = editCat === 'foundation' ? 1 : Number.isFinite(resolvedChapterNum) ? resolvedChapterNum : 1;
    const ls = editCat === 'foundation' ? 1 : Number.isFinite(resolvedLessonNum) ? resolvedLessonNum : 1;
    return parseQuestionsBatchText(
      quizRawText,
      {
        targetGrade: inferredTargetGrade,
        chapter: ch,
        lesson: ls,
        difficulty: '',
      },
      state.lessonQuestions?.[computedTargetKey] || [],
      {
        lockGrade: true,
        lockChapter: true,
        lockLesson: true,
        destinationName: title.trim() || 'الدرس',
      }
    );
  }, [
    withAttachedQuiz,
    quizRawText,
    editCat,
    resolvedChapterNum,
    resolvedLessonNum,
    inferredTargetGrade,
    state.lessonQuestions,
    computedTargetKey,
    title,
  ]);

  const openLessonEditorForKey = (key: string) => {
    const existing = state.lessons[key];
    const hasAttachedQuestions = (state.lessonQuestions?.[key] || []).length > 0;
    setEditingKey(key);
    setWithAttachedQuiz(hasAttachedQuestions);
    setShowAttachedQuestionsPanel(false);
    resetLessonQuestionForm();
    setShowAddLessonQ(false);
    setQuizInputMode('paste');
    setQuizFileName('');
    setQuizRawText('');

    if (key.startsWith('found_')) {
      setEditCat('foundation');
      setFoundationAutoKey(key);
      setFoundationGrade(existing?.targetGrade || 'الثالث الثانوي');
      setAccess(existing?.access || 'free');
    } else {
      const m = /^(prep|sec)_g(\d+)_(general|azhar)_ch(\d+)_ls(\d+)$/.exec(key);
      setEditCat('subscription');
      if (m) {
        setStage(m[1] as StageType);
        setGrade(m[2]);
        setTrack(m[3] as TrackType);
        setChapterSelect(m[4]);
        setLessonSelect(m[5]);
      }
      setAccess(existing?.access || 'paid');
    }
    setTitle(existing?.title || '');
    setUrl(existing?.url || '');
    setEditorOpen(true);
  };

  const resetLessonQuestionForm = () => {
    setEditingLqId(null);
    setLqText('');
    setLqImageUrl('');
    setLqOpts(['', '', '', '']);
    setLqCorrect(0);
    setLqDifficulty('medium');
    setLqExp('');
  };

  const openLessonQuestionsForKey = (key: string) => {
    setLessonQuizKey(key);
    setShowAddLessonQ(false);
    resetLessonQuestionForm();
  };

  const openNewEditor = () => {
    setEditingKey(null);
    setEditCat(activeCat);
    const nextFoundKey = `found_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
    setFoundationAutoKey(nextFoundKey);
    setFoundationGrade('الثالث الثانوي');
    setStage('sec');
    setGrade('3');
    setTrack('general');
    setChapterSelect('1');
    setCustomChapterInput(String((availableChapterNumbers[availableChapterNumbers.length - 1] || 5) + 1));
    setLessonSelect('1');
    setCustomLessonInput(String((availableLessonNumbers[availableLessonNumbers.length - 1] || 4) + 1));
    setTitle('');
    setUrl('');
    setAccess(activeCat === 'subscription' ? 'paid' : 'free');
    setWithAttachedQuiz(false);
    setShowAttachedQuestionsPanel(false);
    resetLessonQuestionForm();
    setShowAddLessonQ(false);
    setQuizInputMode('paste');
    setQuizFileName('');
    setQuizRawText('');
    setEditorOpen(true);
  };

  const baseLessonRows = useMemo(() => {
    const keys =
      activeCat === 'foundation'
        ? foundationKeys
        : Object.keys(state.lessons).filter((k) => !k.startsWith('found_'));

    return keys.map((k) => {
      const item = state.lessons[k];
      const meta = parseLessonKeyMeta(k, state.lessons);
      const isFound = k.startsWith('found_');
      const resolvedTitle = item?.title?.trim() || meta.title;
      return {
        key: k,
        title: resolvedTitle,
        url: item?.url || '',
        access: (item?.access || (activeCat === 'subscription' ? 'paid' : 'free')) as AccessType,
        gradeName: meta.grade,
        subtitleLabel: isFound
          ? `${meta.grade} · درس تأهيلي`
          : `${meta.grade} · ${formatChapterLabel(meta.chapter)} · الدرس ${meta.lesson}`,
        questionsCount: (state.lessonQuestions?.[k] || []).length,
      };
    });
  }, [state.lessons, state.lessonQuestions, activeCat, foundationKeys]);

  const filterLessonRows = (gVal: string, aVal: string) => {
    const q = search.trim().toLowerCase();
    return baseLessonRows.filter((row) => {
      if (gVal !== 'ALL' && row.gradeName !== gVal) return false;
      if (aVal !== 'ALL' && row.access !== aVal) return false;
      if (!q) return true;
      return (
        row.title.toLowerCase().includes(q) ||
        row.subtitleLabel.toLowerCase().includes(q) ||
        row.gradeName.toLowerCase().includes(q)
      );
    });
  };

  const lessonRows = useMemo(
    () => filterLessonRows(gradeFilter, accessFilter),
    [baseLessonRows, gradeFilter, accessFilter, search]
  );

  const draftLessonCount = useMemo(
    () => filterLessonRows(draftGrade, draftAccess).length,
    [baseLessonRows, draftGrade, draftAccess, search]
  );

  const activeFilters: ActiveFilterChip[] = useMemo(() => {
    const chips: ActiveFilterChip[] = [];
    if (gradeFilter !== 'ALL') {
      chips.push({ key: 'grade', label: gradeFilter, onRemove: () => setGradeFilter('ALL') });
    }
    if (accessFilter !== 'ALL') {
      chips.push({
        key: 'access',
        label: accessFilter === 'free' ? 'مجاني' : 'مدفوع',
        onRemove: () => setAccessFilter('ALL'),
      });
    }
    return chips;
  }, [gradeFilter, accessFilter]);

  const handleAttachedQuizFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setQuizFileName(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const content = String(ev.target?.result || '').replace(/^\uFEFF/, '');
      setQuizRawText(content);
    };
    reader.readAsText(file, 'UTF-8');
  };

  const handleSave = async () => {
    if (editCat === 'subscription') {
      if (!Number.isFinite(resolvedChapterNum) || resolvedChapterNum < 1 || resolvedChapterNum > 30) {
        onShowToast('يرجى إدخال رقم باب صحيح (من 1 إلى 30).', 'warning');
        return;
      }
      if (!Number.isFinite(resolvedLessonNum) || resolvedLessonNum < 1 || resolvedLessonNum > 50) {
        onShowToast('يرجى إدخال رقم درس صحيح (من 1 إلى 50).', 'warning');
        return;
      }
    }
    if (!title.trim()) {
      onShowToast('يرجى إدخال عنوان الدرس.', 'warning');
      return;
    }
    const cleanUrl = url.trim();
    if (!cleanUrl || detectVideoSource(cleanUrl).kind !== 'youtube') {
      onShowToast('يرجى إدخال رابط فيديو يوتيوب صحيح (youtube.com أو youtu.be).', 'warning');
      return;
    }

    const validAttachedDrafts =
      withAttachedQuiz && quizRawText.trim() && attachedQuizAnalysis
        ? attachedQuizAnalysis.items
            .filter((item) => item.status === 'valid' && item.question)
            .map((item) => item.question!)
        : [];

    if (withAttachedQuiz && quizRawText.trim() && validAttachedDrafts.length === 0) {
      onShowToast('لم يتم التعرف على أسئلة صالحة في الامتحان المرفق — راجعي التنسيق أو ألغِ التحديد.', 'warning');
      return;
    }

    setSaving(true);
    try {
      const targetKey = computedTargetKey;
      await platformApi.saveAdminLesson(
        targetKey,
        {
          title: title.trim(),
          url: cleanUrl,
          access,
          targetGrade: inferredTargetGrade,
        },
        adminToken
      );

      let addedQuestions = 0;
      if (validAttachedDrafts.length > 0) {
        const ch = editCat === 'foundation' ? 1 : resolvedChapterNum;
        const ls = editCat === 'foundation' ? 1 : resolvedLessonNum;
        const chunkSize = 50;
        for (let i = 0; i < validAttachedDrafts.length; i += chunkSize) {
          const slice = validAttachedDrafts.slice(i, i + chunkSize).map((d) => ({
            targetGrade: inferredTargetGrade,
            chapter: ch,
            lesson: ls,
            difficulty: d.difficulty,
            q: d.q,
            imageUrl: d.imageUrl,
            options: d.options,
            correct: d.correct,
            exp: d.exp,
          }));
          const res = await platformApi.addLessonQuestionsBatch(targetKey, slice, adminToken);
          addedQuestions += res.addedCount;
        }
      }

      setEditorOpen(false);
      await onRefresh();
      onShowToast(
        addedQuestions > 0
          ? `تم حفظ الدرس وإضافة ${addedQuestions} سؤال بعد الدرس بنجاح.`
          : 'تم حفظ الدرس بنجاح.'
      );
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'تعذر حفظ الدرس.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDeleteLesson = async () => {
    if (!lessonDeleteTarget) return;
    setLessonDeleting(true);
    try {
      await platformApi.deleteAdminLesson(lessonDeleteTarget.key, adminToken);
      setLessonDeleteTarget(null);
      await onRefresh();
      onShowToast('تم حذف الدرس وأسئلته.');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'تعذر حذف الدرس.', 'error');
    } finally {
      setLessonDeleting(false);
    }
  };

  const lessonQuizMeta = useMemo(
    () => (lessonQuizKey ? parseLessonKeyMeta(lessonQuizKey, state.lessons) : null),
    [lessonQuizKey, state.lessons]
  );

  const activeLessonQuestions = useMemo(
    () => (lessonQuizKey ? state.lessonQuestions?.[lessonQuizKey] || [] : []),
    [lessonQuizKey, state.lessonQuestions]
  );

  const editorExistingQuestions = useMemo(
    () => state.lessonQuestions?.[computedTargetKey] || [],
    [state.lessonQuestions, computedTargetKey]
  );

  const activeManagedQuizKey = editorOpen ? computedTargetKey : lessonQuizKey;
  const activeManagedQuizMeta = useMemo(() => {
    if (editorOpen) {
      return {
        grade: inferredTargetGrade,
        chapter: editCat === 'foundation' ? 1 : Number.isFinite(resolvedChapterNum) ? resolvedChapterNum : 1,
        lesson: editCat === 'foundation' ? 1 : Number.isFinite(resolvedLessonNum) ? resolvedLessonNum : 1,
      };
    }
    return lessonQuizMeta;
  }, [editorOpen, inferredTargetGrade, editCat, resolvedChapterNum, resolvedLessonNum, lessonQuizMeta]);

  const handleSaveLessonQuestion = async () => {
    if (!activeManagedQuizKey || !activeManagedQuizMeta) return;
    if (!lqText.trim() || lqOpts.some((o) => !o.trim())) {
      onShowToast('يرجى كتابة نص السؤال والاختيارات الأربعة.', 'warning');
      return;
    }
    setLqSaving(true);
    try {
      const payload = {
        targetGrade: activeManagedQuizMeta.grade,
        chapter: activeManagedQuizMeta.chapter,
        lesson: activeManagedQuizMeta.lesson,
        difficulty: lqDifficulty,
        q: lqText.trim(),
        imageUrl: lqImageUrl.trim(),
        options: lqOpts.map((o) => o.trim()),
        correct: lqCorrect,
        exp: lqExp.trim(),
      };
      if (editingLqId) {
        await platformApi.updateLessonQuestion(activeManagedQuizKey, editingLqId, payload, adminToken);
        onShowToast('تم تعديل سؤال الدرس.');
      } else {
        await platformApi.addLessonQuestion(activeManagedQuizKey, payload, adminToken);
        onShowToast('تمت إضافة السؤال لنهاية الدرس.');
      }
      resetLessonQuestionForm();
      setShowAddLessonQ(false);
      await onRefresh();
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'تعذر حفظ السؤال.', 'error');
    } finally {
      setLqSaving(false);
    }
  };

  const handleConfirmDeleteLessonQuestion = async () => {
    if (!lqDeleteTarget) return;
    setLqDeleting(true);
    try {
      await platformApi.deleteLessonQuestion(
        lqDeleteTarget.lessonKey,
        lqDeleteTarget.id,
        adminToken
      );
      setLqDeleteTarget(null);
      await onRefresh();
      onShowToast('تم حذف السؤال من الدرس.');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'تعذر حذف السؤال.', 'error');
    } finally {
      setLqDeleting(false);
    }
  };

  const handleConfirmDeleteAllLessonQuestions = async () => {
    if (!deleteAllQuizTargetKey) return;
    setDeletingAllQuiz(true);
    try {
      await platformApi.deleteAllLessonQuestions(deleteAllQuizTargetKey, adminToken);
      setDeleteAllQuizTargetKey(null);
      setShowAttachedQuestionsPanel(false);
      setWithAttachedQuiz(false);
      resetLessonQuestionForm();
      setShowAddLessonQ(false);
      await onRefresh();
      onShowToast('تم حذف جميع أسئلة الدرس.');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'تعذر حذف الأسئلة.', 'error');
    } finally {
      setDeletingAllQuiz(false);
    }
  };

  const urlSource = detectVideoSource(url);

  return (
    <div className="space-y-4">
      {/* 2 Category Tabs (Shown only if parent dashboard does not control category directly) */}
      {!forcedCategory && (
        <AdminHorizontalSubNav
          items={[
            { id: 'subscription', label: 'دروس المناهج' },
            { id: 'foundation', label: 'الدروس التأهيلية' },
          ]}
          activeId={activeCat}
          ariaLabel="تصنيف الدروس"
          onSelect={(id) => {
            setMainCat(id as 'subscription' | 'foundation');
            setGradeFilter('ALL');
            setAccessFilter('ALL');
          }}
        />
      )}

      <AdminSearchFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="ابحثي بعنوان الدرس أو الباب..."
        activeFilters={activeFilters}
        onOpenFilter={() => {
          setDraftGrade(gradeFilter);
          setDraftAccess(accessFilter);
          setFilterOpen(true);
        }}
        onClearAllFilters={() => {
          setGradeFilter('ALL');
          setAccessFilter('ALL');
        }}
        trailingAction={
          <button
            type="button"
            onClick={openNewEditor}
            aria-label="إضافة درس"
            title="إضافة درس"
            className="w-11 h-11 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <Plus className="w-5 h-5 shrink-0" />
          </button>
        }
      />

      <AdminFilterSheet
        isOpen={filterOpen}
        title="تصفية الدروس"
        groups={[
          {
            key: 'grade',
            title: 'الصف',
            selectedId: draftGrade,
            onSelect: setDraftGrade,
            options: [
              { id: 'ALL', label: 'الكل' },
              ...GRADE_DESCRIPTORS.map((g) => ({ id: g.name, label: g.name })),
            ],
          },
          {
            key: 'access',
            title: 'حالة الوصول',
            selectedId: draftAccess,
            onSelect: (id: string) => setDraftAccess(id as 'ALL' | 'free' | 'paid'),
            options: [
              { id: 'ALL', label: 'الكل' },
              { id: 'free', label: 'مجاني' },
              { id: 'paid', label: 'مدفوع' },
            ],
          },
        ]}
        liveCount={draftLessonCount}
        itemUnitLabel="درس"
        onReset={() => {
          setDraftGrade('ALL');
          setDraftAccess('ALL');
        }}
        onApply={() => {
          setGradeFilter(draftGrade);
          setAccessFilter(draftAccess);
          setFilterOpen(false);
        }}
        onClose={() => setFilterOpen(false)}
      />

      {isRefreshing ? (
        <AdminSkeletonList />
      ) : lessonRows.length === 0 ? (
        <AdminEmptyState
          icon={BookOpen}
          title="لا توجد دروس مضافة بعد"
          description="يمكنك إضافة درس جديد برابط يوتيوب مع إمكانية إرفاق امتحان بعد الدرس مباشرة."
          actionLabel="إضافة درس"
          onAction={openNewEditor}
        />
      ) : (
        <div className="space-y-2.5">
          {lessonRows.map((row) => (
            <article
              key={row.key}
              onClick={() => openLessonEditorForKey(row.key)}
              className="bg-[#202124] border border-[#313337] hover:border-[#8AB4F8]/50 rounded-2xl p-4 flex items-center justify-between gap-3 cursor-pointer transition-colors"
            >
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-[#EAECEF] truncate">{row.title}</h3>
                  <AdminStatusBadge
                    tone={row.access === 'free' ? 'green' : 'yellow'}
                    label={row.access === 'free' ? 'مجاني' : 'مدفوع'}
                  />
                  {row.questionsCount > 0 && (
                    <AdminStatusBadge tone="gray" label={`${row.questionsCount} سؤال بعد الدرس`} />
                  )}
                  {!row.url && <AdminStatusBadge tone="gray" label="بدون رابط" />}
                </div>
                <p className="text-xs text-[#A6ABB2] truncate">{row.subtitleLabel}</p>
              </div>

              <AdminActionMenu
                items={[
                  {
                    label: 'أسئلة الدرس',
                    icon: HelpCircle,
                    onClick: () => openLessonQuestionsForKey(row.key),
                  },
                  {
                    label: 'تعديل الدرس',
                    icon: Pencil,
                    onClick: () => openLessonEditorForKey(row.key),
                  },
                  {
                    label: 'حذف الدرس',
                    icon: Trash2,
                    danger: true,
                    onClick: () => setLessonDeleteTarget({ key: row.key, name: row.title }),
                  },
                ]}
              />
            </article>
          ))}
        </div>
      )}

      {/* Full-Screen Add/Edit Lesson Overlay (100% viewport on mobile & desktop) */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-50 w-full h-dvh bg-[#131314] flex flex-col overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-label={editingKey ? 'تعديل درس' : 'إضافة درس جديد'}
        >
          {/* Sticky Header */}
          <header className="shrink-0 h-16 px-4 sm:px-6 bg-[#1A1B1D] border-b border-[#313337] flex items-center justify-between gap-3 pt-safe">
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-extrabold text-[#EAECEF] truncate">
                {editingKey ? 'تعديل الدرس' : 'إضافة درس جديد'}
              </h2>
              <p className="text-[11px] text-[#A6ABB2] truncate">
                أدخلي بيانات الدرس ورابط يوتيوب مع خيار إرفاق امتحان بعد الدرس
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              aria-label="إغلاق صفحة الدرس"
              className="w-11 h-11 rounded-xl bg-[#202124] border border-[#313337] hover:border-[#8AB4F8] text-[#EAECEF] flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </header>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5">
            <div className="max-w-3xl mx-auto space-y-5 pb-8">
              {/* Lesson Category */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-[#A6ABB2]">تصنيف الدرس</label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={Boolean(editingKey)}
                    onClick={() => setEditCat('subscription')}
                    className={`min-h-[44px] px-3 rounded-xl border text-xs font-bold transition-colors ${
                      editCat === 'subscription'
                        ? 'bg-[#2563EB] border-[#8AB4F8] text-white'
                        : 'bg-[#1A1B1D] border-[#313337] text-[#A6ABB2]'
                    } ${editingKey ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'}`}
                  >
                    دروس المناهج
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(editingKey)}
                    onClick={() => setEditCat('foundation')}
                    className={`min-h-[44px] px-3 rounded-xl border text-xs font-bold transition-colors ${
                      editCat === 'foundation'
                        ? 'bg-[#2563EB] border-[#8AB4F8] text-white'
                        : 'bg-[#1A1B1D] border-[#313337] text-[#A6ABB2]'
                    } ${editingKey ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'}`}
                  >
                    الدروس التأهيلية
                  </button>
                </div>
              </div>

              {/* Curriculum vs Foundation Fields (Zero ID display) */}
              {editCat === 'foundation' ? (
                <div className="p-4 rounded-2xl bg-[#1A1B1D] border border-[#313337] space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">
                      الصف المستهدف للدرس التأهيلي
                    </label>
                    <AdminSelect
                      value={foundationGrade}
                      onChange={(e) => setFoundationGrade(e.target.value as GradeName)}
                    >
                      {GRADE_DESCRIPTORS.map((g) => (
                        <option key={g.name} value={g.name}>
                          {g.name}
                        </option>
                      ))}
                    </AdminSelect>
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-2xl bg-[#1A1B1D] border border-[#313337] space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">المرحلة</label>
                      <AdminSelect
                        value={stage}
                        disabled={Boolean(editingKey)}
                        onChange={(e) => setStage(e.target.value as StageType)}
                      >
                        <option value="prep">الإعدادية</option>
                        <option value="sec">الثانوية</option>
                      </AdminSelect>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">الصف</label>
                      <AdminSelect
                        value={grade}
                        disabled={Boolean(editingKey)}
                        onChange={(e) => setGrade(e.target.value)}
                      >
                        <option value="1">الصف الأول</option>
                        <option value="2">الصف الثاني</option>
                        <option value="3">الصف الثالث</option>
                      </AdminSelect>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">المسار</label>
                      <AdminSelect
                        value={track}
                        disabled={Boolean(editingKey)}
                        onChange={(e) => setTrack(e.target.value as TrackType)}
                      >
                        <option value="general">عام</option>
                        <option value="azhar">أزهر</option>
                      </AdminSelect>
                    </div>
                  </div>

                  {/* Chapters & Lessons with "+ باب جديد" and "+ درس جديد" */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div className="space-y-2">
                      <label className="block text-xs font-bold text-[#A6ABB2]">الباب</label>
                      <AdminSelect
                        value={chapterSelect}
                        disabled={Boolean(editingKey)}
                        onChange={(e) => setChapterSelect(e.target.value)}
                      >
                        {availableChapterNumbers.map((c) => (
                          <option key={c} value={String(c)}>
                            الباب {c}
                          </option>
                        ))}
                        <option value="__new__">+ باب جديد...</option>
                      </AdminSelect>
                      {chapterSelect === '__new__' && !editingKey && (
                        <input
                          type="number"
                          min={1}
                          max={30}
                          value={customChapterInput}
                          onChange={(e) => setCustomChapterInput(e.target.value)}
                          placeholder="اكتبي رقم الباب (مثال: 6)"
                          className={`${ADMIN_INPUT_CLASS} font-mono-tech`}
                        />
                      )}
                    </div>

                    <div className="space-y-2">
                      <label className="block text-xs font-bold text-[#A6ABB2]">الدرس</label>
                      <AdminSelect
                        value={lessonSelect}
                        disabled={Boolean(editingKey)}
                        onChange={(e) => setLessonSelect(e.target.value)}
                      >
                        {availableLessonNumbers.map((l) => (
                          <option key={l} value={String(l)}>
                            الدرس {l}
                          </option>
                        ))}
                        <option value="__new__">+ درس جديد...</option>
                      </AdminSelect>
                      {lessonSelect === '__new__' && !editingKey && (
                        <input
                          type="number"
                          min={1}
                          max={50}
                          value={customLessonInput}
                          onChange={(e) => setCustomLessonInput(e.target.value)}
                          placeholder="اكتبي رقم الدرس (مثال: 5)"
                          className={`${ADMIN_INPUT_CLASS} font-mono-tech`}
                        />
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Title + Access + YouTube URL */}
              <div className="p-4 rounded-2xl bg-[#1A1B1D] border border-[#313337] space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">
                      عنوان الدرس
                    </label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="مثال: الحصة الأولى — العناصر الانتقالية"
                      className={ADMIN_INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">
                      حالة الوصول
                    </label>
                    <AdminSelect
                      value={access}
                      onChange={(e) => setAccess(e.target.value as AccessType)}
                    >
                      <option value="paid">يحتاج اشتراك / كود</option>
                      <option value="free">متاح مجاناً لطلاب الصف</option>
                    </AdminSelect>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">
                    رابط فيديو يوتيوب (YouTube فقط)
                  </label>
                  <input
                    type="url"
                    inputMode="url"
                    dir="ltr"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://www.youtube.com/watch?v=... أو https://youtu.be/..."
                    className={`${ADMIN_INPUT_CLASS} font-mono-tech`}
                  />
                  {urlSource.kind === 'youtube' ? (
                    <p className="mt-1.5 text-[11px] font-semibold text-[#34D399]">
                      ✓ رابط YouTube صالح — جاهز للتشغيل داخل مشغل المنصة.
                    </p>
                  ) : url.trim().length > 0 ? (
                    <p className="mt-1.5 text-[11px] font-semibold text-[#F87171]">
                      يرجى إدخال رابط YouTube صحيح (youtube.com أو youtu.be).
                    </p>
                  ) : (
                    <p className="mt-1.5 text-[11px] text-[#787D85]">
                      جميع فيديوهات الدروس والتأهيل تُعرض عبر روابط YouTube فقط.
                    </p>
                  )}
                </div>
              </div>

              {/* Post-Lesson Exam / Quiz Option */}
              <div className="p-4 rounded-2xl bg-[#1A1B1D] border border-[#313337] space-y-4">
                <label className="min-h-[44px] flex items-center justify-between gap-3 cursor-pointer">
                  <div className="space-y-0.5">
                    <span className="block text-sm font-extrabold text-[#EAECEF]">
                      يصاحبه امتحان / أسئلة بعد الدرس
                    </span>
                    <span className="block text-[11px] text-[#A6ABB2]">
                      {existingLessonQuizCount > 0
                        ? `يوجد حالياً ${existingLessonQuizCount} سؤال لهذا الدرس — أي أسئلة جديدة تُضاف عليها.`
                        : 'أضيفي أسئلة تُحل تلقائياً بعد انتهاء هذا الدرس مباشرة.'}
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={withAttachedQuiz}
                    onChange={(e) => setWithAttachedQuiz(e.target.checked)}
                    className="w-5 h-5 accent-[#2563EB] shrink-0"
                  />
                </label>

                {(withAttachedQuiz || existingLessonQuizCount > 0) && (
                  <div className="pt-3 border-t border-[#313337] space-y-3.5">
                    {existingLessonQuizCount > 0 && (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <AdminButton
                            variant={showAttachedQuestionsPanel ? 'primary' : 'secondary'}
                            onClick={() => {
                              setShowAttachedQuestionsPanel((prev) => !prev);
                              if (showAttachedQuestionsPanel) {
                                resetLessonQuestionForm();
                                setShowAddLessonQ(false);
                              }
                            }}
                            className="flex-1 sm:flex-none text-xs"
                          >
                            <Pencil className="w-3.5 h-3.5 text-current shrink-0" />
                            <span>
                              {showAttachedQuestionsPanel
                                ? `إخفاء تعديل الأسئلة (${existingLessonQuizCount})`
                                : `تعديل الأسئلة (${existingLessonQuizCount})`}
                            </span>
                          </AdminButton>

                          <AdminButton
                            variant="danger"
                            onClick={() => setDeleteAllQuizTargetKey(computedTargetKey)}
                            className="text-xs px-3.5"
                          >
                            <Trash2 className="w-3.5 h-3.5 shrink-0" />
                            <span>حذف الكل</span>
                          </AdminButton>
                        </div>

                        {showAttachedQuestionsPanel && (
                          <div className="p-3 sm:p-4 rounded-2xl bg-[#202124] border border-[#313337] space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#313337]">
                              <span className="text-xs font-extrabold text-[#8AB4F8]">
                                الأسئلة الحالية للدرس ({editorExistingQuestions.length})
                              </span>
                              <AdminButton
                                variant="secondary"
                                onClick={() => {
                                  if (showAddLessonQ && editingLqId) {
                                    resetLessonQuestionForm();
                                  } else if (showAddLessonQ) {
                                    setShowAddLessonQ(false);
                                  } else {
                                    resetLessonQuestionForm();
                                    setShowAddLessonQ(true);
                                  }
                                }}
                                className="min-h-[40px] px-3 text-xs"
                              >
                                <Plus className="w-3.5 h-3.5 shrink-0" />
                                <span>{showAddLessonQ ? 'إغلاق النموذج' : 'إضافة سؤال'}</span>
                              </AdminButton>
                            </div>

                            {showAddLessonQ && (
                              <div className="p-3 sm:p-4 rounded-xl bg-[#1A1B1D] border border-[#8AB4F8]/45 space-y-2.5">
                                <p className="text-xs font-extrabold text-[#8AB4F8]">
                                  {editingLqId ? 'تعديل سؤال الدرس' : 'إضافة سؤال جديد للدرس'}
                                </p>
                                <input
                                  type="text"
                                  value={lqText}
                                  onChange={(e) => setLqText(e.target.value)}
                                  placeholder="نص السؤال..."
                                  className={ADMIN_INPUT_CLASS}
                                />
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  {lqOpts.map((val, idx) => (
                                    <input
                                      key={idx}
                                      type="text"
                                      value={val}
                                      onChange={(e) => {
                                        const next = [...lqOpts];
                                        next[idx] = e.target.value;
                                        setLqOpts(next);
                                      }}
                                      placeholder={`الاختيار ${idx + 1}`}
                                      className={ADMIN_INPUT_CLASS}
                                    />
                                  ))}
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <AdminSelect
                                    value={lqCorrect}
                                    onChange={(e) => setLqCorrect(Number(e.target.value))}
                                  >
                                    <option value={0}>الصحيح: الاختيار 1</option>
                                    <option value={1}>الصحيح: الاختيار 2</option>
                                    <option value={2}>الصحيح: الاختيار 3</option>
                                    <option value={3}>الصحيح: الاختيار 4</option>
                                  </AdminSelect>
                                  <AdminSelect
                                    value={lqDifficulty}
                                    onChange={(e) => setLqDifficulty(e.target.value as DifficultyLevel)}
                                  >
                                    <option value="easy">سهل</option>
                                    <option value="medium">متوسط</option>
                                    <option value="hard">صعب</option>
                                  </AdminSelect>
                                </div>
                                <input
                                  type="text"
                                  value={lqExp}
                                  onChange={(e) => setLqExp(e.target.value)}
                                  placeholder="التفسير العلمي للإجابة..."
                                  className={ADMIN_INPUT_CLASS}
                                />
                                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                                  <AdminButton
                                    variant="secondary"
                                    onClick={() => {
                                      resetLessonQuestionForm();
                                      setShowAddLessonQ(false);
                                    }}
                                  >
                                    إلغاء
                                  </AdminButton>
                                  <AdminButton
                                    variant="primary"
                                    loading={lqSaving}
                                    onClick={handleSaveLessonQuestion}
                                  >
                                    {lqSaving
                                      ? 'جاري الحفظ...'
                                      : editingLqId
                                      ? 'حفظ تعديلات السؤال'
                                      : 'حفظ السؤال'}
                                  </AdminButton>
                                </div>
                              </div>
                            )}

                            <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-0.5">
                              {editorExistingQuestions.map((q, idx) => {
                                const diff = DIFFICULTY_META[q.difficulty] || DIFFICULTY_META.medium;
                                return (
                                  <article
                                    key={q.id}
                                    className="p-3 rounded-xl bg-[#1A1B1D] border border-[#313337] space-y-2 text-xs"
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <div className="space-y-1 min-w-0">
                                        <div className="flex items-center gap-2">
                                          <span className="font-mono-tech font-bold text-[#8AB4F8]">
                                            #{idx + 1}
                                          </span>
                                          <AdminStatusBadge tone={diff.tone} label={diff.label} />
                                        </div>
                                        <p className="text-xs sm:text-sm font-bold text-[#EAECEF] leading-relaxed break-words">
                                          {q.q}
                                        </p>
                                      </div>

                                      <div className="flex items-center gap-1.5 shrink-0">
                                        <AdminButton
                                          variant="secondary"
                                          onClick={() => {
                                            setEditingLqId(q.id);
                                            setLqText(q.q);
                                            setLqImageUrl(q.imageUrl || '');
                                            setLqOpts([
                                              q.options[0] || '',
                                              q.options[1] || '',
                                              q.options[2] || '',
                                              q.options[3] || '',
                                            ]);
                                            setLqCorrect(typeof q.correct === 'number' ? q.correct : 0);
                                            setLqDifficulty(q.difficulty || 'medium');
                                            setLqExp(q.exp || '');
                                            setShowAddLessonQ(true);
                                          }}
                                          aria-label="تعديل السؤال"
                                          className="w-10 min-h-[40px] px-0"
                                        >
                                          <Pencil className="w-4 h-4 text-[#8AB4F8] shrink-0" />
                                        </AdminButton>
                                        <AdminButton
                                          variant="danger"
                                          onClick={() =>
                                            setLqDeleteTarget({
                                              lessonKey: computedTargetKey,
                                              id: q.id,
                                              name: q.q.slice(0, 60),
                                            })
                                          }
                                          aria-label="حذف السؤال"
                                          className="w-10 min-h-[40px] px-0"
                                        >
                                          <Trash2 className="w-4 h-4 shrink-0" />
                                        </AdminButton>
                                      </div>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                      {q.options.map((opt, optIdx) => {
                                        const isCorrect = optIdx === q.correct;
                                        return (
                                          <div
                                            key={optIdx}
                                            className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center justify-between gap-2 ${
                                              isCorrect
                                                ? 'bg-[#34D399]/15 border-[#34D399]/60 text-[#34D399] font-extrabold'
                                                : 'bg-[#202124] border-[#313337] text-[#A6ABB2]'
                                            }`}
                                          >
                                            <span className="min-w-0 break-words">{opt}</span>
                                            {isCorrect && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                                          </div>
                                        );
                                      })}
                                    </div>

                                    {q.exp && (
                                      <p className="text-[11px] text-[#A6ABB2] leading-relaxed">
                                        <strong className="text-[#8AB4F8]">التفسير: </strong>
                                        {q.exp}
                                      </p>
                                    )}
                                  </article>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {withAttachedQuiz && (
                      <div
                        className={
                          existingLessonQuizCount > 0 ? 'pt-3 border-t border-[#313337] space-y-3' : 'space-y-3'
                        }
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <AdminButton
                            variant={quizInputMode === 'paste' ? 'primary' : 'secondary'}
                            onClick={() => setQuizInputMode('paste')}
                            className="px-3.5 text-xs"
                          >
                            <ClipboardPaste className="w-3.5 h-3.5 shrink-0" />
                            <span>لصق نص الامتحان</span>
                          </AdminButton>
                          <AdminButton
                            variant={quizInputMode === 'file' ? 'primary' : 'secondary'}
                            onClick={() => setQuizInputMode('file')}
                            className="px-3.5 text-xs"
                          >
                            <Upload className="w-3.5 h-3.5 shrink-0" />
                            <span>رفع ملف .txt</span>
                          </AdminButton>
                        </div>

                        {quizInputMode === 'file' && (
                          <div className="p-3.5 rounded-xl bg-[#202124] border border-dashed border-[#8AB4F8]/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-[#EAECEF]">
                                {quizFileName ? `الملف المحدد: ${quizFileName}` : 'اختاري ملف الأسئلة (.txt)'}
                              </p>
                              <p className="text-[11px] text-[#787D85]">
                                نفس قالب البرومبت (Q, A, B, C, D, ANSWER, EXPLAIN)
                              </p>
                            </div>
                            <label className="min-h-[44px] px-4 rounded-xl bg-[#1A1B1D] border border-[#313337] hover:border-[#8AB4F8] text-xs font-bold text-[#EAECEF] inline-flex items-center justify-center gap-2 cursor-pointer shrink-0">
                              <FileText className="w-4 h-4 text-[#8AB4F8]" />
                              <span>اختيار ملف</span>
                              <input
                                type="file"
                                accept=".txt,text/plain"
                                onChange={handleAttachedQuizFile}
                                className="hidden"
                              />
                            </label>
                          </div>
                        )}

                        {quizInputMode === 'paste' && (
                          <textarea
                            rows={6}
                            value={quizRawText}
                            onChange={(e) => setQuizRawText(e.target.value)}
                            placeholder={`---\nQ: نص السؤال...\nA: الاختيار الأول\nB: الاختيار الثاني\nC: الاختيار الثالث\nD: الاختيار الرابع\nANSWER: B\nEXPLAIN: التفسير العلمي...`}
                            className="w-full px-3.5 py-2.5 rounded-xl bg-[#202124] border border-[#313337] focus:border-[#8AB4F8] focus:outline-none text-xs sm:text-sm text-[#EAECEF] placeholder-[#787D85] leading-relaxed"
                          />
                        )}

                        {attachedQuizAnalysis && (
                          <div className="p-3 rounded-xl bg-[#202124] border border-[#313337] flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                            <span className="inline-flex items-center gap-1.5 text-[#8AB4F8]">
                              <Sparkles className="w-4 h-4 shrink-0" />
                              <span>معاينة الامتحان المصاحب:</span>
                            </span>
                            <span className="tabular-nums">
                              <span className="text-[#34D399]">{attachedQuizAnalysis.validCount} صالح</span>
                              {attachedQuizAnalysis.errorCount > 0 && (
                                <>
                                  {' · '}
                                  <span className="text-[#F87171]">
                                    {attachedQuizAnalysis.errorCount} خطأ
                                  </span>
                                </>
                              )}
                              {attachedQuizAnalysis.duplicateCount > 0 && (
                                <>
                                  {' · '}
                                  <span className="text-[#FBBF24]">
                                    {attachedQuizAnalysis.duplicateCount} مكرر
                                  </span>
                                </>
                              )}
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Action Buttons at bottom of page content (not sticky footer) */}
              <div className="pt-4 border-t border-[#313337] flex items-center justify-end gap-2.5 pb-6">
                <AdminButton variant="secondary" onClick={() => setEditorOpen(false)}>
                  إلغاء
                </AdminButton>
                <AdminButton variant="primary" loading={saving} onClick={handleSave} className="px-6">
                  <span>
                    {saving
                      ? 'جاري الحفظ...'
                      : withAttachedQuiz && attachedQuizAnalysis && attachedQuizAnalysis.validCount > 0
                      ? `حفظ الدرس والامتحان (${attachedQuizAnalysis.validCount})`
                      : 'حفظ الدرس'}
                  </span>
                </AdminButton>
              </div>
            </div>
          </div>
        </div>
      )}

      <AdminConfirmDeleteModal
        isOpen={Boolean(lessonDeleteTarget)}
        itemName={lessonDeleteTarget?.name || ''}
        deleting={lessonDeleting}
        onCancel={() => setLessonDeleteTarget(null)}
        onConfirm={handleConfirmDeleteLesson}
      />

      {/* Lesson Questions Manager Modal */}
      <AdminSheetModal
        isOpen={Boolean(lessonQuizKey)}
        title={`أسئلة نهاية الدرس (${activeLessonQuestions.length})`}
        subtitle={
          lessonQuizMeta
            ? lessonQuizKey?.startsWith('found_')
              ? `${lessonQuizMeta.title} · ${lessonQuizMeta.grade} · درس تأهيلي`
              : `${lessonQuizMeta.title} · ${lessonQuizMeta.grade} · ${formatChapterLabel(
                  lessonQuizMeta.chapter
                )} · الدرس ${lessonQuizMeta.lesson}`
            : ''
        }
        onClose={() => setLessonQuizKey(null)}
        extraFooter={
          <AdminButton variant="secondary" onClick={() => setLessonQuizKey(null)}>
            إغلاق
          </AdminButton>
        }
      >
        {lessonQuizMeta && lessonQuizKey && (
          <div className="space-y-4">
            <div className="p-3 rounded-xl bg-[#1A1B1D] border border-[#313337] flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[#8AB4F8] font-bold">
                {lessonQuizMeta.grade} ·{' '}
                {lessonQuizKey.startsWith('found_')
                  ? 'درس تأهيلي'
                  : `${formatChapterLabel(lessonQuizMeta.chapter)} · الدرس ${lessonQuizMeta.lesson}`}
              </span>
              <span className="text-[#A6ABB2] font-semibold truncate">{lessonQuizMeta.title}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <AdminButton
                variant="primary"
                onClick={() => {
                  if (showAddLessonQ && editingLqId) {
                    resetLessonQuestionForm();
                  } else if (showAddLessonQ) {
                    setShowAddLessonQ(false);
                  } else {
                    resetLessonQuestionForm();
                    setShowAddLessonQ(true);
                  }
                }}
                className="flex-1 sm:flex-none"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>{showAddLessonQ ? 'إغلاق النموذج' : 'إضافة سؤال'}</span>
              </AdminButton>
              <AdminButton
                variant="secondary"
                onClick={() => setLessonImportOpen(true)}
                className="flex-1 sm:flex-none"
              >
                <Upload className="w-4 h-4 text-[#8AB4F8] shrink-0" />
                <span>استيراد أسئلة</span>
              </AdminButton>
              {activeLessonQuestions.length > 0 && (
                <AdminButton
                  variant="danger"
                  onClick={() => setDeleteAllQuizTargetKey(lessonQuizKey)}
                  className="flex-1 sm:flex-none"
                >
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span>حذف الكل</span>
                </AdminButton>
              )}
            </div>

            {showAddLessonQ && (
              <div className="p-4 rounded-2xl bg-[#1A1B1D] border border-[#8AB4F8]/40 space-y-3">
                <p className="text-xs font-extrabold text-[#8AB4F8]">
                  {editingLqId ? 'تعديل سؤال الدرس' : 'إضافة سؤال تدريبي للدرس'}
                </p>
                <input
                  type="text"
                  value={lqText}
                  onChange={(e) => setLqText(e.target.value)}
                  placeholder="نص السؤال..."
                  className={ADMIN_INPUT_CLASS}
                />
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    inputMode="url"
                    dir="ltr"
                    value={lqImageUrl}
                    onChange={(e) => setLqImageUrl(e.target.value)}
                    placeholder="رابط صورة اختياري أو رفع صورة..."
                    className={`${ADMIN_INPUT_CLASS} flex-1 min-w-0 font-mono-tech`}
                  />
                  <AdminInlineFileUploadButton
                    accept="image/*"
                    label="رفع صورة"
                    adminToken={adminToken}
                    onUploaded={(u) => setLqImageUrl(u)}
                    onShowToast={onShowToast}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {lqOpts.map((val, idx) => (
                    <input
                      key={idx}
                      type="text"
                      value={val}
                      onChange={(e) => {
                        const next = [...lqOpts];
                        next[idx] = e.target.value;
                        setLqOpts(next);
                      }}
                      placeholder={`الاختيار ${idx + 1}`}
                      className={ADMIN_INPUT_CLASS}
                    />
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <AdminSelect
                    value={lqCorrect}
                    onChange={(e) => setLqCorrect(Number(e.target.value))}
                  >
                    <option value={0}>الصحيح: الاختيار 1</option>
                    <option value={1}>الصحيح: الاختيار 2</option>
                    <option value={2}>الصحيح: الاختيار 3</option>
                    <option value={3}>الصحيح: الاختيار 4</option>
                  </AdminSelect>
                  <AdminSelect
                    value={lqDifficulty}
                    onChange={(e) => setLqDifficulty(e.target.value as DifficultyLevel)}
                  >
                    <option value="easy">سهل</option>
                    <option value="medium">متوسط</option>
                    <option value="hard">صعب</option>
                  </AdminSelect>
                </div>
                <input
                  type="text"
                  value={lqExp}
                  onChange={(e) => setLqExp(e.target.value)}
                  placeholder="التفسير العلمي للإجابة..."
                  className={ADMIN_INPUT_CLASS}
                />
                <div className="flex justify-end gap-2">
                  {editingLqId && (
                    <AdminButton
                      variant="secondary"
                      onClick={() => {
                        resetLessonQuestionForm();
                        setShowAddLessonQ(false);
                      }}
                    >
                      إلغاء التعديل
                    </AdminButton>
                  )}
                  <AdminButton
                    variant="primary"
                    loading={lqSaving}
                    onClick={handleSaveLessonQuestion}
                  >
                    {lqSaving
                      ? 'جاري الحفظ...'
                      : editingLqId
                      ? 'حفظ تعديلات السؤال'
                      : 'حفظ السؤال في الدرس'}
                  </AdminButton>
                </div>
              </div>
            )}

            {activeLessonQuestions.length === 0 ? (
              <AdminEmptyState
                icon={HelpCircle}
                title="لا توجد أسئلة لهذا الدرس بعد"
                description="أضيفي سؤالاً أو استوردي أسئلة ليظهر قسم «اختبر فهمك» للطالب في نهاية الدرس وتحفظ نتيجته في سجله."
              />
            ) : (
              <div className="space-y-2.5">
                {activeLessonQuestions.map((q, idx) => {
                  const diff = DIFFICULTY_META[q.difficulty] || DIFFICULTY_META.medium;
                  return (
                    <article
                      key={q.id}
                      className="p-3.5 rounded-xl bg-[#1A1B1D] border border-[#313337] space-y-2 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono-tech font-bold text-[#8AB4F8]">
                              #{idx + 1}
                            </span>
                            <AdminStatusBadge tone={diff.tone} label={diff.label} />
                          </div>
                          <p className="text-sm font-bold text-[#EAECEF] leading-relaxed">
                            {q.q}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <AdminButton
                            variant="secondary"
                            onClick={() => {
                              setEditingLqId(q.id);
                              setLqText(q.q);
                              setLqImageUrl(q.imageUrl || '');
                              setLqOpts([
                                q.options[0] || '',
                                q.options[1] || '',
                                q.options[2] || '',
                                q.options[3] || '',
                              ]);
                              setLqCorrect(typeof q.correct === 'number' ? q.correct : 0);
                              setLqDifficulty(q.difficulty || 'medium');
                              setLqExp(q.exp || '');
                              setShowAddLessonQ(true);
                            }}
                            aria-label="تعديل السؤال"
                            className="w-11 px-0"
                          >
                            <Pencil className="w-4 h-4 text-[#8AB4F8] shrink-0" />
                          </AdminButton>
                          <AdminButton
                            variant="danger"
                            onClick={() =>
                              setLqDeleteTarget({
                                lessonKey: lessonQuizKey,
                                id: q.id,
                                name: q.q.slice(0, 60),
                              })
                            }
                            aria-label="حذف السؤال"
                            className="w-11 px-0"
                          >
                            <Trash2 className="w-4 h-4 shrink-0" />
                          </AdminButton>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {q.options.map((opt, optIdx) => {
                          const isCorrect = optIdx === q.correct;
                          return (
                            <div
                              key={optIdx}
                              className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center justify-between gap-2 ${
                                isCorrect
                                  ? 'bg-[#34D399]/15 border-[#34D399]/60 text-[#34D399] font-extrabold'
                                  : 'bg-[#202124] border-[#313337] text-[#A6ABB2]'
                              }`}
                            >
                              <span className="min-w-0 break-words">{opt}</span>
                              {isCorrect && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                            </div>
                          );
                        })}
                      </div>

                      {q.exp && (
                        <p className="text-[11px] text-[#A6ABB2] leading-relaxed">
                          <strong className="text-[#8AB4F8]">التفسير: </strong>
                          {q.exp}
                        </p>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </AdminSheetModal>

      <AdminConfirmDeleteModal
        isOpen={Boolean(lqDeleteTarget)}
        itemName={lqDeleteTarget?.name || ''}
        deleting={lqDeleting}
        onCancel={() => setLqDeleteTarget(null)}
        onConfirm={handleConfirmDeleteLessonQuestion}
      />

      <AdminConfirmDeleteModal
        isOpen={Boolean(deleteAllQuizTargetKey)}
        itemName="جميع أسئلة هذا الدرس"
        description="سيتم حذف كل الأسئلة المصاحبة لهذا الدرس نهائياً."
        deleting={deletingAllQuiz}
        onCancel={() => setDeleteAllQuizTargetKey(null)}
        onConfirm={handleConfirmDeleteAllLessonQuestions}
      />

      {lessonQuizKey && lessonQuizMeta && (
        <AdminQuestionImportModal
          isOpen={lessonImportOpen}
          destination={{
            kind: 'lesson',
            label: `أسئلة درس: ${lessonQuizMeta.title}`,
            defaultGrade: lessonQuizMeta.grade,
            defaultChapter: lessonQuizMeta.chapter,
            defaultLesson: lessonQuizMeta.lesson,
            lockGrade: true,
            lockChapter: true,
            lockLesson: true,
            existingQuestions: activeLessonQuestions,
            submitLabelPrefix: 'حفظ في أسئلة الدرس',
            onSaveValidBatch: async (drafts) => {
              const chunkSize = 50;
              let savedCount = 0;
              for (let i = 0; i < drafts.length; i += chunkSize) {
                const slice = drafts.slice(i, i + chunkSize).map((d) => ({
                  targetGrade: lessonQuizMeta.grade,
                  chapter: lessonQuizMeta.chapter,
                  lesson: lessonQuizMeta.lesson,
                  difficulty: d.difficulty,
                  q: d.q,
                  imageUrl: d.imageUrl,
                  options: d.options,
                  correct: d.correct,
                  exp: d.exp,
                }));
                const res = await platformApi.addLessonQuestionsBatch(
                  lessonQuizKey,
                  slice,
                  adminToken
                );
                savedCount += res.addedCount;
              }
              await onRefresh();
              onShowToast(`تم استيراد ${savedCount} سؤال إلى نهاية الدرس.`);
              return savedCount;
            },
          }}
          onClose={() => setLessonImportOpen(false)}
          onShowToast={onShowToast}
        />
      )}
    </div>
  );
};

/* ==================== 3. Structured Question Bank Manager ==================== */
export const AdminQuestionBankManager: React.FC<ManagerProps> = ({
  state,
  adminToken,
  isRefreshing,
  onRefresh,
  onShowToast,
}) => {
  const [search, setSearch] = useState('');
  const [filterGrade, setFilterGrade] = useState<string>('ALL');
  const [filterChapter, setFilterChapter] = useState<string>('ALL');
  const [filterLesson, setFilterLesson] = useState<string>('ALL');
  const [filterDifficulty, setFilterDifficulty] = useState<string>('ALL');

  const [filterOpen, setFilterOpen] = useState(false);
  const [draftGrade, setDraftGrade] = useState<string>('ALL');
  const [draftChapter, setDraftChapter] = useState<string>('ALL');
  const [draftLesson, setDraftLesson] = useState<string>('ALL');
  const [draftDifficulty, setDraftDifficulty] = useState<string>('ALL');

  const [sheetOpen, setSheetOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);

  const [targetGrade, setTargetGrade] = useState<GradeName>('الثالث الثانوي');
  const [coverageMode, setCoverageMode] = useState<'lesson' | 'chapter' | 'curriculum'>('lesson');
  const [chapter, setChapter] = useState(1);
  const [lesson, setLesson] = useState(1);
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('medium');
  const [qText, setQText] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [opts, setOpts] = useState(['', '', '', '']);
  const [correct, setCorrect] = useState(0);
  const [exp, setExp] = useState('');
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const availableChapterNums = useMemo(() => {
    const set = new Set<number>([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    state.questionBank.forEach((q) => {
      if (q.chapter >= 1) set.add(q.chapter);
    });
    Object.keys(state.lessons).forEach((k) => {
      const m = /_ch(\d+)_/.exec(k);
      if (m) set.add(Number(m[1]));
    });
    if (chapter >= 1) set.add(chapter);
    return Array.from(set).sort((a, b) => a - b);
  }, [state.questionBank, state.lessons, chapter]);

  const availableLessonNums = useMemo(() => {
    const set = new Set<number>([1, 2, 3, 4, 5, 6, 7, 8]);
    state.questionBank.forEach((q) => {
      if (q.lesson >= 1) set.add(q.lesson);
    });
    Object.keys(state.lessons).forEach((k) => {
      const m = /_ls(\d+)/.exec(k);
      if (m) set.add(Number(m[1]));
    });
    if (lesson >= 1) set.add(lesson);
    return Array.from(set).sort((a, b) => a - b);
  }, [state.questionBank, state.lessons, lesson]);

  const filterGradePool = useMemo(
    () =>
      draftGrade === 'ALL'
        ? state.questionBank
        : state.questionBank.filter((q) => q.targetGrade === draftGrade),
    [state.questionBank, draftGrade]
  );

  const filterHasCurriculumWide = useMemo(
    () => filterGradePool.some((q) => q.chapter === 0),
    [filterGradePool]
  );

  const filterChapterNums = useMemo(() => {
    const set = new Set<number>();
    filterGradePool.forEach((q) => {
      if (q.chapter >= 1) set.add(q.chapter);
    });
    return Array.from(set).sort((a, b) => a - b);
  }, [filterGradePool]);

  const filterChapterPool = useMemo(() => {
    const chNum = Number(draftChapter);
    if (draftChapter === 'ALL' || draftChapter === '0' || !Number.isInteger(chNum)) return [];
    return filterGradePool.filter((q) => q.chapter === chNum);
  }, [filterGradePool, draftChapter]);

  const filterHasChapterWide = useMemo(
    () => filterChapterPool.some((q) => q.lesson === 0),
    [filterChapterPool]
  );

  const filterLessonNums = useMemo(() => {
    const set = new Set<number>();
    filterChapterPool.forEach((q) => {
      if (q.lesson >= 1) set.add(q.lesson);
    });
    return Array.from(set).sort((a, b) => a - b);
  }, [filterChapterPool]);

  const formatQuestionScope = (q: { targetGrade: string; chapter: number; lesson: number }) => {
    if (q.chapter === 0) return `${q.targetGrade} · المنهج كاملاً`;
    if (q.lesson === 0) return `${q.targetGrade} · ${formatChapterLabel(q.chapter)} (كاملاً)`;
    return `${q.targetGrade} · ${formatChapterLabel(q.chapter)} · الدرس ${q.lesson}`;
  };

  const filterQuestionsList = (
    gVal: string,
    chVal: string,
    lsVal: string,
    diffVal: string
  ) => {
    const q = search.trim().toLowerCase();
    return state.questionBank.filter((item) => {
      if (gVal !== 'ALL' && item.targetGrade !== gVal) return false;
      if (chVal !== 'ALL' && item.chapter !== Number(chVal)) return false;
      if (chVal !== 'ALL' && chVal !== '0' && lsVal !== 'ALL' && item.lesson !== Number(lsVal)) {
        return false;
      }
      if (diffVal !== 'ALL' && item.difficulty !== diffVal) return false;
      if (!q) return true;
      return (
        item.q.toLowerCase().includes(q) ||
        item.targetGrade.toLowerCase().includes(q) ||
        (item.exp || '').toLowerCase().includes(q)
      );
    });
  };

  const filteredQuestions = useMemo(
    () => filterQuestionsList(filterGrade, filterChapter, filterLesson, filterDifficulty),
    [state.questionBank, filterGrade, filterChapter, filterLesson, filterDifficulty, search]
  );

  const draftQuestionsCount = useMemo(
    () => filterQuestionsList(draftGrade, draftChapter, draftLesson, draftDifficulty).length,
    [state.questionBank, draftGrade, draftChapter, draftLesson, draftDifficulty, search]
  );

  const activeFilters: ActiveFilterChip[] = useMemo(() => {
    const chips: ActiveFilterChip[] = [];
    if (filterGrade !== 'ALL') {
      chips.push({ key: 'grade', label: filterGrade, onRemove: () => setFilterGrade('ALL') });
    }
    if (filterChapter !== 'ALL') {
      chips.push({
        key: 'chapter',
        label:
          filterChapter === '0'
            ? 'على المنهج كله'
            : formatChapterLabel(Number(filterChapter)),
        onRemove: () => {
          setFilterChapter('ALL');
          setFilterLesson('ALL');
        },
      });
    }
    if (filterChapter !== 'ALL' && filterChapter !== '0' && filterLesson !== 'ALL') {
      chips.push({
        key: 'lesson',
        label: filterLesson === '0' ? 'على الباب كاملاً' : `الدرس ${filterLesson}`,
        onRemove: () => setFilterLesson('ALL'),
      });
    }
    if (filterDifficulty !== 'ALL') {
      const lbl = DIFFICULTY_META[filterDifficulty as DifficultyLevel]?.label || filterDifficulty;
      chips.push({
        key: 'difficulty',
        label: lbl,
        onRemove: () => setFilterDifficulty('ALL'),
      });
    }
    return chips;
  }, [filterGrade, filterChapter, filterLesson, filterDifficulty]);

  const openEditQuestion = (q: (typeof state.questionBank)[number]) => {
    setEditingQuestionId(q.id);
    setTargetGrade(q.targetGrade);
    const ch = typeof q.chapter === 'number' ? q.chapter : 1;
    const ls = typeof q.lesson === 'number' ? q.lesson : 1;
    if (ch === 0) {
      setCoverageMode('curriculum');
      setChapter(1);
      setLesson(1);
    } else if (ls === 0) {
      setCoverageMode('chapter');
      setChapter(ch);
      setLesson(1);
    } else {
      setCoverageMode('lesson');
      setChapter(ch);
      setLesson(ls);
    }
    setDifficulty(q.difficulty || 'medium');
    setQText(q.q);
    setImageUrl(q.imageUrl || '');
    setOpts([q.options[0] || '', q.options[1] || '', q.options[2] || '', q.options[3] || '']);
    setCorrect(typeof q.correct === 'number' ? q.correct : 0);
    setExp(q.exp || '');
    setSheetOpen(true);
  };

  const handleSaveQuestion = async () => {
    if (!qText.trim() || opts.some((o) => !o.trim())) {
      onShowToast('يرجى كتابة نص السؤال والاختيارات الأربعة.', 'warning');
      return;
    }
    const resolvedChapter = coverageMode === 'curriculum' ? 0 : chapter;
    const resolvedLesson = coverageMode === 'lesson' ? lesson : 0;

    setSaving(true);
    try {
      const payload = {
        targetGrade,
        chapter: resolvedChapter,
        lesson: resolvedLesson,
        difficulty,
        q: qText.trim(),
        imageUrl: imageUrl.trim(),
        options: opts.map((o) => o.trim()),
        correct,
        exp: exp.trim(),
      };
      if (editingQuestionId) {
        await platformApi.updateBankQuestion(editingQuestionId, payload, adminToken);
        onShowToast('تم تعديل السؤال في بنك الأسئلة.');
      } else {
        await platformApi.addBankQuestion(payload, adminToken);
        onShowToast('تمت إضافة السؤال إلى بنك الأسئلة.');
      }
      setEditingQuestionId(null);
      setQText('');
      setImageUrl('');
      setOpts(['', '', '', '']);
      setExp('');
      setSheetOpen(false);
      await onRefresh();
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'تعذر حفظ السؤال.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await platformApi.deleteBankQuestion(deleteTarget.id, adminToken);
      setDeleteTarget(null);
      await onRefresh();
      onShowToast('تم حذف السؤال.');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'تعذر الحذف.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <AdminSearchFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="ابحثي في نص السؤال أو التفسير..."
        activeFilters={activeFilters}
        onOpenFilter={() => {
          setDraftGrade(filterGrade);
          setDraftChapter(filterChapter);
          setDraftLesson(filterChapter === 'ALL' || filterChapter === '0' ? 'ALL' : filterLesson);
          setDraftDifficulty(filterDifficulty);
          setFilterOpen(true);
        }}
        onClearAllFilters={() => {
          setFilterGrade('ALL');
          setFilterChapter('ALL');
          setFilterLesson('ALL');
          setFilterDifficulty('ALL');
        }}
        trailingAction={
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            aria-label="إضافة أسئلة"
            title="إضافة أسئلة"
            className="w-11 h-11 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <Plus className="w-5 h-5 shrink-0" />
          </button>
        }
      />

      <AdminFilterSheet
        isOpen={filterOpen}
        title="تصفية بنك الأسئلة"
        groups={[
          {
            key: 'grade',
            title: 'الصف',
            selectedId: draftGrade,
            onSelect: (gId) => {
              setDraftGrade(gId);
              const nextPool =
                gId === 'ALL'
                  ? state.questionBank
                  : state.questionBank.filter((q) => q.targetGrade === gId);
              if (
                draftChapter !== 'ALL' &&
                !nextPool.some((q) => String(q.chapter) === draftChapter)
              ) {
                setDraftChapter('ALL');
                setDraftLesson('ALL');
              } else if (
                draftChapter !== 'ALL' &&
                draftChapter !== '0' &&
                draftLesson !== 'ALL' &&
                !nextPool.some(
                  (q) => String(q.chapter) === draftChapter && String(q.lesson) === draftLesson
                )
              ) {
                setDraftLesson('ALL');
              }
            },
            options: [
              { id: 'ALL', label: 'الكل' },
              ...GRADE_DESCRIPTORS.map((g) => ({ id: g.name, label: g.name })),
            ],
          },
          {
            key: 'chapter',
            title: 'الباب / التغطية',
            selectedId: draftChapter,
            onSelect: (id) => {
              setDraftChapter(id);
              if (id === 'ALL' || id === '0') {
                setDraftLesson('ALL');
              } else {
                const chPool = filterGradePool.filter((q) => String(q.chapter) === id);
                if (
                  draftLesson !== 'ALL' &&
                  !chPool.some((q) => String(q.lesson) === draftLesson)
                ) {
                  setDraftLesson('ALL');
                }
              }
            },
            options: [
              { id: 'ALL', label: 'الكل' },
              ...(filterHasCurriculumWide ? [{ id: '0', label: 'المنهج كاملاً' }] : []),
              ...filterChapterNums.map((c) => ({ id: String(c), label: formatChapterLabel(c) })),
            ],
          },
          ...(draftChapter !== 'ALL' && draftChapter !== '0'
            ? [
                {
                  key: 'lesson',
                  title: 'الدرس',
                  selectedId: draftLesson,
                  onSelect: setDraftLesson,
                  options: [
                    { id: 'ALL', label: 'الكل' },
                    ...(filterHasChapterWide ? [{ id: '0', label: 'الباب كاملاً' }] : []),
                    ...filterLessonNums.map((l) => ({ id: String(l), label: `الدرس ${l}` })),
                  ],
                },
              ]
            : []),
          {
            key: 'difficulty',
            title: 'مستوى الصعوبة',
            selectedId: draftDifficulty,
            onSelect: setDraftDifficulty,
            options: [
              { id: 'ALL', label: 'الكل' },
              { id: 'easy', label: 'سهل' },
              { id: 'medium', label: 'متوسط' },
              { id: 'hard', label: 'صعب' },
            ],
          },
        ]}
        liveCount={draftQuestionsCount}
        itemUnitLabel="سؤال"
        onReset={() => {
          setDraftGrade('ALL');
          setDraftChapter('ALL');
          setDraftLesson('ALL');
          setDraftDifficulty('ALL');
        }}
        onApply={() => {
          setFilterGrade(draftGrade);
          setFilterChapter(draftChapter);
          setFilterLesson(draftChapter === 'ALL' || draftChapter === '0' ? 'ALL' : draftLesson);
          setFilterDifficulty(draftDifficulty);
          setFilterOpen(false);
        }}
        onClose={() => setFilterOpen(false)}
      />

      {isRefreshing ? (
        <AdminSkeletonList />
      ) : filteredQuestions.length === 0 ? (
        <AdminEmptyState
          icon={HelpCircle}
          title="لا توجد أسئلة مطابقة"
          description="اضغطي على زر الإضافة (+) لرفع ملف .txt أو لصق الأسئلة."
          actionLabel="إضافة أسئلة"
          onAction={() => setImportOpen(true)}
        />
      ) : (
        <div className="space-y-2.5">
          {filteredQuestions.map((q) => {
            const diff = DIFFICULTY_META[q.difficulty] || DIFFICULTY_META.medium;
            return (
              <article
                key={q.id}
                className="bg-[#202124] border border-[#313337] rounded-2xl p-4 flex items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <AdminStatusBadge tone={diff.tone} label={diff.label} />
                    <span className="text-xs text-[#8AB4F8] font-semibold">
                      {formatQuestionScope(q)}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-[#EAECEF] line-clamp-2">{q.q}</p>
                </div>

                <AdminActionMenu
                  items={[
                    {
                      label: 'تعديل السؤال',
                      icon: Pencil,
                      onClick: () => openEditQuestion(q),
                    },
                    {
                      label: 'حذف',
                      icon: Trash2,
                      danger: true,
                      onClick: () => setDeleteTarget({ id: q.id, name: q.q.slice(0, 60) }),
                    },
                  ]}
                />
              </article>
            );
          })}
        </div>
      )}

      <AdminSheetModal
        isOpen={sheetOpen}
        title={editingQuestionId ? 'تعديل سؤال في بنك الأسئلة' : 'إضافة سؤال لبنك الأسئلة'}
        subtitle="حددي الصف ونطاق التغطية (درس محدد، باب كامل، أو المنهج كله) ومستوى الصعوبة"
        onClose={() => setSheetOpen(false)}
        submitLabel={editingQuestionId ? 'حفظ التعديلات' : 'إضافة سؤال للبنك'}
        onSubmit={handleSaveQuestion}
        submitting={saving}
      >
        <div className="space-y-2.5">
          <div
            role="group"
            aria-label="نطاق السؤال"
            className="w-full grid grid-cols-3 p-1 rounded-xl bg-[#1A1B1D] border border-[#313337]"
          >
            {(
              [
                { id: 'lesson', label: 'على درس محدد' },
                { id: 'chapter', label: 'على باب كامل' },
                { id: 'curriculum', label: 'على المنهج كله' },
              ] as const
            ).map((opt) => {
              const active = coverageMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCoverageMode(opt.id)}
                  className={`min-h-[40px] px-1.5 sm:px-3 rounded-lg text-[11px] sm:text-xs font-extrabold text-center whitespace-nowrap truncate cursor-pointer transition-all ${
                    active
                      ? 'bg-[#2563EB] text-white shadow-sm'
                      : 'bg-transparent text-[#A6ABB2] hover:text-[#EAECEF]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <AdminSelect
              value={targetGrade}
              onChange={(e) => setTargetGrade(e.target.value as GradeName)}
              className={coverageMode === 'curriculum' ? 'col-span-1 sm:col-span-2' : ''}
            >
              {GRADE_DESCRIPTORS.map((g) => (
                <option key={g.name} value={g.name}>
                  {g.name}
                </option>
              ))}
            </AdminSelect>

            {coverageMode !== 'curriculum' && (
              <AdminSelect
                value={chapter}
                onChange={(e) => setChapter(Number(e.target.value))}
              >
                {availableChapterNums.map((c) => (
                  <option key={c} value={c}>
                    {formatChapterLabel(c)}
                  </option>
                ))}
              </AdminSelect>
            )}

            {coverageMode === 'lesson' && (
              <AdminSelect
                value={lesson}
                onChange={(e) => setLesson(Number(e.target.value))}
              >
                {availableLessonNums.map((l) => (
                  <option key={l} value={l}>
                    الدرس {l}
                  </option>
                ))}
              </AdminSelect>
            )}

            <AdminSelect
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)}
            >
              <option value="easy">سهل</option>
              <option value="medium">متوسط</option>
              <option value="hard">صعب</option>
            </AdminSelect>
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">نص السؤال</label>
          <input
            type="text"
            value={qText}
            onChange={(e) => setQText(e.target.value)}
            placeholder="نص السؤال..."
            className={ADMIN_INPUT_CLASS}
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">
            صورة اختيارية للسؤال (رابط أو رفع من جهازك)
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              inputMode="url"
              dir="ltr"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              placeholder="https://... أو /uploads/..."
              className={`${ADMIN_INPUT_CLASS} flex-1 min-w-0 font-mono-tech`}
            />
            <AdminInlineFileUploadButton
              accept="image/*"
              label="رفع صورة"
              adminToken={adminToken}
              onUploaded={(u) => setImageUrl(u)}
              onShowToast={onShowToast}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {opts.map((val, idx) => (
            <input
              key={idx}
              type="text"
              value={val}
              onChange={(e) => {
                const next = [...opts];
                next[idx] = e.target.value;
                setOpts(next);
              }}
              placeholder={`الاختيار ${idx + 1}`}
              className={ADMIN_INPUT_CLASS}
            />
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <AdminSelect
            value={correct}
            onChange={(e) => setCorrect(Number(e.target.value))}
          >
            <option value={0}>الصحيح: الاختيار 1</option>
            <option value={1}>الصحيح: الاختيار 2</option>
            <option value={2}>الصحيح: الاختيار 3</option>
            <option value={3}>الصحيح: الاختيار 4</option>
          </AdminSelect>
          <input
            type="text"
            value={exp}
            onChange={(e) => setExp(e.target.value)}
            placeholder="التفسير العلمي للإجابة..."
            className={ADMIN_INPUT_CLASS}
          />
        </div>
      </AdminSheetModal>

      <AdminConfirmDeleteModal
        isOpen={Boolean(deleteTarget)}
        itemName={deleteTarget?.name || ''}
        deleting={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />

      <AdminQuestionImportModal
        isOpen={importOpen}
        destination={{
          kind: 'bank',
          label: 'بنك الأسئلة',
          existingQuestions: state.questionBank,
          submitLabelPrefix: 'إضافة لبنك الأسئلة',
          onSaveValidBatch: async (drafts) => {
            const chunkSize = 50;
            let savedCount = 0;
            for (let i = 0; i < drafts.length; i += chunkSize) {
              const slice = drafts.slice(i, i + chunkSize).map((q) => ({
                targetGrade: q.targetGrade,
                chapter: q.chapter,
                lesson: q.lesson,
                difficulty: q.difficulty,
                q: q.q,
                imageUrl: q.imageUrl,
                options: q.options,
                correct: q.correct,
                exp: q.exp,
              }));
              const res = await platformApi.addBankQuestionsBatch(slice, adminToken);
              savedCount += res.addedCount;
            }
            await onRefresh();
            onShowToast(`تمت إضافة ${savedCount} سؤال على الموجود في بنك الأسئلة بنجاح.`);
            return savedCount;
          },
        }}
        onClose={() => setImportOpen(false)}
        onShowToast={onShowToast}
      />
    </div>
  );
};

/* ==================== 4. Structured Codes Manager ==================== */
export const AdminCodesManager: React.FC<ManagerProps> = ({
  state,
  adminToken,
  isRefreshing,
  onRefresh,
  onShowToast,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'active' | 'paused' | 'expired'>('ALL');
  const [gradeFilter, setGradeFilter] = useState<string>('ALL');
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftStatus, setDraftStatus] = useState<'ALL' | 'active' | 'paused' | 'expired'>('ALL');
  const [draftGrade, setDraftGrade] = useState<string>('ALL');
  const [sheetOpen, setSheetOpen] = useState(false);

  const [code, setCode] = useState('');
  const [targetGrade, setTargetGrade] = useState<GradeName>('الثالث الثانوي');
  const [subscriptionType, setSubscriptionType] =
    useState<CodeSubscriptionType>('full_grade');
  const [targetId, setTargetId] = useState('ALL');
  const [targetLabel, setTargetLabel] = useState('');
  const [targetLabelEdited, setTargetLabelEdited] = useState(false);
  const [lessonScopeSelect, setLessonScopeSelect] = useState<string>('');
  const [expiresAt, setExpiresAt] = useState('');
  const [maxUsesInput, setMaxUsesInput] = useState('50');
  const [saving, setSaving] = useState(false);
  const [lastCreatedCode, setLastCreatedCode] = useState<{
    code: string;
    targetLabel: string;
  } | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filterCodesList = (sVal: string, gVal: string) => {
    const q = search.trim().toLowerCase();
    return state.codes.filter((c) => {
      const st = getCodeStatus(c);
      if (sVal !== 'ALL' && st.key !== sVal) return false;
      if (gVal !== 'ALL' && c.targetGrade !== gVal) return false;
      if (!q) return true;
      return (
        c.code.toLowerCase().includes(q) ||
        c.targetLabel.toLowerCase().includes(q) ||
        c.targetGrade.toLowerCase().includes(q)
      );
    });
  };

  const filteredCodes = useMemo(
    () => filterCodesList(statusFilter, gradeFilter),
    [state.codes, statusFilter, gradeFilter, search]
  );

  const draftCodesCount = useMemo(
    () => filterCodesList(draftStatus, draftGrade).length,
    [state.codes, draftStatus, draftGrade, search]
  );

  const activeFilters: ActiveFilterChip[] = useMemo(() => {
    const chips: ActiveFilterChip[] = [];
    if (statusFilter !== 'ALL') {
      const label =
        statusFilter === 'active' ? 'نشط' : statusFilter === 'paused' ? 'موقوف' : 'منتهي';
      chips.push({ key: 'status', label, onRemove: () => setStatusFilter('ALL') });
    }
    if (gradeFilter !== 'ALL') {
      chips.push({ key: 'grade', label: gradeFilter, onRemove: () => setGradeFilter('ALL') });
    }
    return chips;
  }, [statusFilter, gradeFilter]);

  const publishedChapters = useMemo(() => {
    const chNums = getPublishedChaptersForGrade(state.lessons, targetGrade);
    return chNums.map((chapterNum) => ({
      chapterNum,
      lessonsCount: getPublishedLessonsForGrade(state.lessons, targetGrade, chapterNum).length,
    }));
  }, [state.lessons, targetGrade]);

  const foundationLessonsForGrade = useMemo(() => {
    return Object.entries(state.lessons)
      .filter(
        ([k, rec]) =>
          k.startsWith('found_') && (rec.targetGrade || 'الثالث الثانوي') === targetGrade
      )
      .map(([key, rec]) => ({
        key,
        label: rec.title?.trim() || 'درس تأهيلي',
      }));
  }, [state.lessons, targetGrade]);

  const lessonChapterGroups = useMemo(() => {
    const groups: { id: string; label: string }[] = publishedChapters.map((c) => ({
      id: String(c.chapterNum),
      label: `${formatChapterLabel(c.chapterNum)} (${c.lessonsCount} ${
        c.lessonsCount === 1 ? 'درس' : 'دروس'
      })`,
    }));
    if (foundationLessonsForGrade.length > 0) {
      groups.push({
        id: 'found',
        label: `الدروس التأهيلية (${foundationLessonsForGrade.length})`,
      });
    }
    return groups;
  }, [publishedChapters, foundationLessonsForGrade]);

  const availableSubscriptionTypes = useMemo(
    () =>
      resolveGradeContentAvailability({
        targetGrade,
        publishedChaptersCount: publishedChapters.length,
        foundationLessonsCount: foundationLessonsForGrade.length,
        exams: state.exams,
        notes: state.notes,
      }),
    [targetGrade, publishedChapters.length, foundationLessonsForGrade.length, state.exams, state.notes]
  );

  useEffect(() => {
    if (!availableSubscriptionTypes.some((opt) => opt.value === subscriptionType)) {
      setSubscriptionType(availableSubscriptionTypes[0]?.value || 'full_grade');
      setTargetLabelEdited(false);
    }
  }, [availableSubscriptionTypes, subscriptionType]);

  useEffect(() => {
    if (lessonChapterGroups.length === 0) {
      setLessonScopeSelect('');
      return;
    }
    if (!lessonChapterGroups.some((g) => g.id === lessonScopeSelect)) {
      setLessonScopeSelect(lessonChapterGroups[0].id);
    }
  }, [lessonChapterGroups, lessonScopeSelect]);

  const targetOptions = useMemo(() => {
    if (subscriptionType === 'full_grade') {
      return [{ id: 'ALL', label: `فتح الصف بالكامل (${targetGrade})` }];
    }
    if (subscriptionType === 'chapter') {
      return publishedChapters.map((c) => ({
        id: String(c.chapterNum),
        label: `${formatChapterLabel(c.chapterNum)} — ${targetGrade} (${c.lessonsCount} ${
          c.lessonsCount === 1 ? 'درس مرفوع' : 'دروس مرفوعة'
        })`,
      }));
    }
    if (subscriptionType === 'lesson') {
      if (lessonScopeSelect === 'found') {
        return foundationLessonsForGrade.map((f) => ({
          id: f.key,
          label: `${f.label} (تأهيلي)`,
        }));
      }
      const chNum = Number(lessonScopeSelect);
      if (!Number.isInteger(chNum) || chNum < 1) return [];
      return getPublishedLessonsForGrade(state.lessons, targetGrade, chNum).map((l) => ({
        id: l.key,
        label: `الدرس ${l.lessonNum}: ${l.title}`,
      }));
    }
    if (subscriptionType === 'exam') {
      return state.exams
        .filter((ex) => ex.targetGrade === targetGrade)
        .map((ex) => ({ id: ex.id, label: ex.title }));
    }
    if (subscriptionType === 'note') {
      return state.notes
        .filter((n) => n.targetGrade === targetGrade)
        .map((n) => ({ id: n.id, label: `${n.title} (${formatChapterLabel(n.chapter)})` }));
    }
    return [];
  }, [
    subscriptionType,
    targetGrade,
    lessonScopeSelect,
    publishedChapters,
    foundationLessonsForGrade,
    state.lessons,
    state.exams,
    state.notes,
  ]);

  // Keep targetId & default targetLabel synced whenever targetGrade / subscriptionType / options change
  useEffect(() => {
    if (subscriptionType === 'full_grade') {
      setTargetId('ALL');
      if (!targetLabelEdited) {
        setTargetLabel(`فتح الصف بالكامل (${targetGrade})`);
      }
      return;
    }
    if (targetOptions.length === 0) {
      setTargetId('');
      if (!targetLabelEdited) {
        setTargetLabel('');
      }
      return;
    }
    const existing = targetOptions.find((opt) => opt.id === targetId);
    const resolved = existing || targetOptions[0];
    if (!existing) {
      setTargetId(resolved.id);
    }
    if (!targetLabelEdited) {
      setTargetLabel(resolved.label);
    }
  }, [subscriptionType, targetGrade, lessonScopeSelect, targetOptions, targetId, targetLabelEdited]);

  const generateRandomCode = () => {
    const rand = Math.random().toString(36).substring(2, 8).toUpperCase();
    setCode(`HOUT-${rand}`);
  };

  const trimmedMaxUses = maxUsesInput.trim();
  const parsedMaxUsesNum = /^\d+$/.test(trimmedMaxUses) ? Number(trimmedMaxUses) : NaN;
  const isMaxUsesValid = Number.isInteger(parsedMaxUsesNum) && parsedMaxUsesNum >= 1;

  const handleCreate = async () => {
    const cleanCode = code.trim().toUpperCase();
    if (cleanCode.length < 4) {
      onShowToast('يرجى إدخال كود من 4 أحرف على الأقل.', 'warning');
      return;
    }
    if (subscriptionType !== 'full_grade' && !targetId) {
      onShowToast('لا يوجد هدف مرفوع ومتاح لهذا النوع في الصف المختار.', 'warning');
      return;
    }
    if (!isMaxUsesValid) {
      onShowToast('الحد الأقصى للاستخدام يجب أن يكون رقماً صحيحاً (1 فأكثر).', 'warning');
      return;
    }
    const finalLabel =
      targetLabel.trim() || `${SUB_TYPE_LABELS[subscriptionType]} (${targetGrade})`;

    setSaving(true);
    try {
      const created = await platformApi.createCode(
        {
          code: cleanCode,
          targetGrade,
          subscriptionType,
          targetId: subscriptionType === 'full_grade' ? 'ALL' : targetId,
          targetLabel: finalLabel,
          expiresAt: expiresAt.trim(),
          maxUses: parsedMaxUsesNum,
        },
        adminToken
      );
      setLastCreatedCode({ code: created.code.code, targetLabel: created.code.targetLabel });
      setCode('');
      setTargetLabel('');
      setTargetLabelEdited(false);
      setExpiresAt('');
      setMaxUsesInput('50');
      setSheetOpen(false);
      await onRefresh();
      onShowToast('تم إنشاء كود الاشتراك المهيكل بنجاح.');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'تعذر إنشاء الكود.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await platformApi.deleteCode(deleteTarget.id, adminToken);
      setDeleteTarget(null);
      await onRefresh();
      onShowToast('تم حذف الكود.');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'تعذر حذف الكود.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <AdminSectionHeader
        title="أكواد الاشتراك"
        count={filteredCodes.length}
        subtitle="أكواد مربوطة بالأبواب والدروس والمذكرات والامتحانات المرفوعة فعلياً."
        addLabel="إنشاء كود"
        onAdd={() => setSheetOpen(true)}
      />

      {lastCreatedCode && (
        <div className="bg-[#34D399]/12 border border-[#34D399]/45 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-extrabold text-[#34D399] inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>تم إنشاء الكود وحفظه بنجاح</span>
            </p>
            <p className="text-sm sm:text-base font-mono-tech font-extrabold text-[#EAECEF]" dir="ltr">
              {lastCreatedCode.code}
            </p>
            <p className="text-xs text-[#A6ABB2] truncate">{lastCreatedCode.targetLabel}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <AdminButton
              variant="secondary"
              onClick={() => copyText(lastCreatedCode.code, onShowToast)}
            >
              <Copy className="w-4 h-4 text-[#34D399] shrink-0" />
              <span>نسخ الكود</span>
            </AdminButton>
            <AdminButton
              variant="secondary"
              onClick={() => setLastCreatedCode(null)}
              aria-label="إخفاء"
              className="w-11 px-0 text-[#A6ABB2]"
            >
              <X className="w-4 h-4 shrink-0" />
            </AdminButton>
          </div>
        </div>
      )}

      <AdminSearchFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="ابحثي بالكود أو الوصف أو الصف..."
        activeFilters={activeFilters}
        onOpenFilter={() => {
          setDraftStatus(statusFilter);
          setDraftGrade(gradeFilter);
          setFilterOpen(true);
        }}
        onClearAllFilters={() => {
          setStatusFilter('ALL');
          setGradeFilter('ALL');
        }}
      />

      <AdminFilterSheet
        isOpen={filterOpen}
        title="تصفية الأكواد"
        groups={[
          {
            key: 'status',
            title: 'الحالة',
            selectedId: draftStatus,
            onSelect: (id) => setDraftStatus(id as typeof draftStatus),
            options: [
              { id: 'ALL', label: 'الكل' },
              { id: 'active', label: 'نشط' },
              { id: 'paused', label: 'موقوف' },
              { id: 'expired', label: 'منتهي' },
            ],
          },
          {
            key: 'grade',
            title: 'الصف',
            selectedId: draftGrade,
            onSelect: setDraftGrade,
            options: [
              { id: 'ALL', label: 'الكل' },
              ...GRADE_DESCRIPTORS.map((g) => ({ id: g.name, label: g.name })),
            ],
          },
        ]}
        liveCount={draftCodesCount}
        itemUnitLabel="كود"
        onReset={() => {
          setDraftStatus('ALL');
          setDraftGrade('ALL');
        }}
        onApply={() => {
          setStatusFilter(draftStatus);
          setGradeFilter(draftGrade);
          setFilterOpen(false);
        }}
        onClose={() => setFilterOpen(false)}
      />

      {isRefreshing ? (
        <AdminSkeletonList />
      ) : filteredCodes.length === 0 ? (
        <AdminEmptyState
          icon={KeyRound}
          title="لا توجد أكواد مطابقة"
          description="أنشئي كود اشتراك جديد وحددي الصف والصلاحية وعدد الاستخدامات."
          actionLabel="إنشاء كود"
          onAction={() => setSheetOpen(true)}
        />
      ) : (
        <div className="space-y-2.5">
          {filteredCodes.map((c) => {
            const st = getCodeStatus(c);
            return (
              <article
                key={c.id}
                className="bg-[#202124] border border-[#313337] rounded-2xl p-4 flex items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-tech font-bold text-sm text-[#8AB4F8]" dir="ltr">
                      {c.code}
                    </span>
                    <AdminStatusBadge tone={st.tone} label={st.label} />
                    <span className="px-2 py-0.5 rounded-lg bg-[#1A1B1D] border border-[#313337] text-[11px] font-mono-tech tabular-nums text-[#EAECEF]">
                      {c.usedCount}/{c.maxUses}
                    </span>
                  </div>
                  <p className="text-xs text-[#A6ABB2] truncate">
                    {c.targetGrade} · {SUB_TYPE_LABELS[c.subscriptionType] || c.subscriptionType} ·{' '}
                    {c.targetLabel} · ينتهي: {c.expiresAt || 'بدون انتهاء'}
                  </p>
                </div>

                <AdminActionMenu
                  items={[
                    {
                      label: 'نسخ الكود',
                      icon: Copy,
                      onClick: () => copyText(c.code, onShowToast),
                    },
                    {
                      label: c.active ? 'إيقاف الكود' : 'تفعيل الكود',
                      icon: c.active ? PauseCircle : PlayCircle,
                      onClick: async () => {
                        try {
                          await platformApi.toggleCodeActive(c.id, !c.active, adminToken);
                          await onRefresh();
                          onShowToast(c.active ? 'تم إيقاف الكود.' : 'تم تفعيل الكود.');
                        } catch (err) {
                          onShowToast(
                            err instanceof Error ? err.message : 'تعذر تعديل حالة الكود.',
                            'error'
                          );
                        }
                      },
                    },
                    {
                      label: 'حذف',
                      icon: Trash2,
                      danger: true,
                      onClick: () => setDeleteTarget({ id: c.id, name: c.code }),
                    },
                  ]}
                />
              </article>
            );
          })}
        </div>
      )}

      <AdminSheetModal
        isOpen={sheetOpen}
        title="إنشاء كود اشتراك"
        subtitle="اختيار الصلاحيات بناءً على الأبواب والدروس والمذكرات والامتحانات المرفوعة فقط"
        onClose={() => setSheetOpen(false)}
        submitLabel="إنشاء الكود الآن"
        onSubmit={handleCreate}
        submitting={saving}
        submitDisabled={(subscriptionType !== 'full_grade' && !targetId) || !isMaxUsesValid}
      >
        <div>
          <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">الكود</label>
          <div className="flex gap-2">
            <input
              type="text"
              dir="ltr"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="HOUT-CHEM-2026"
              className={`${ADMIN_INPUT_CLASS} flex-1 min-w-0 font-mono-tech`}
            />
            <AdminButton
              variant="secondary"
              onClick={generateRandomCode}
              className="whitespace-nowrap shrink-0 text-[#8AB4F8]"
            >
              توليد HOUT
            </AdminButton>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">الصف المستهدف</label>
            <AdminSelect
              value={targetGrade}
              onChange={(e) => {
                setTargetGrade(e.target.value as GradeName);
                setTargetLabelEdited(false);
              }}
            >
              {GRADE_DESCRIPTORS.map((g) => (
                <option key={g.name} value={g.name}>
                  {g.name}
                </option>
              ))}
            </AdminSelect>
          </div>
          <div>
            <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">نوع الصلاحية</label>
            <AdminSelect
              value={subscriptionType}
              onChange={(e) => {
                setSubscriptionType(e.target.value as CodeSubscriptionType);
                setTargetLabelEdited(false);
              }}
            >
              {availableSubscriptionTypes.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </AdminSelect>
          </div>
        </div>

        {/* Dynamic Real Published Target Selector */}
        {subscriptionType === 'full_grade' ? (
          <div className="px-3.5 py-2.5 rounded-xl bg-[#1A1B1D] border border-[#313337] text-xs font-semibold text-[#8AB4F8]">
            سيفتح هذا الكود جميع محتوى {targetGrade} بالكامل.
          </div>
        ) : subscriptionType === 'lesson' ? (
          lessonChapterGroups.length === 0 ? (
            <div className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#1A1B1D] border border-[#FBBF24]/40 text-xs text-[#FBBF24] flex items-center">
              لا توجد دروس مرفوعة لـ {targetGrade} بعد. أضيفي درساً من قسم الدروس أولاً.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">
                  الباب / التصنيف المرفوع
                </label>
                <AdminSelect
                  value={lessonScopeSelect}
                  onChange={(e) => {
                    setLessonScopeSelect(e.target.value);
                    setTargetLabelEdited(false);
                  }}
                >
                  {lessonChapterGroups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.label}
                    </option>
                  ))}
                </AdminSelect>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">
                  الدرس المستهدف
                </label>
                {targetOptions.length === 0 ? (
                  <div className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#1A1B1D] border border-[#FBBF24]/40 text-xs text-[#FBBF24] flex items-center">
                    لا توجد دروس مرفوعة هنا حالياً
                  </div>
                ) : (
                  <AdminSelect
                    value={targetId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setTargetId(nextId);
                      setTargetLabelEdited(false);
                      const opt = targetOptions.find((o) => o.id === nextId);
                      if (opt) setTargetLabel(opt.label);
                    }}
                  >
                    {targetOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </AdminSelect>
                )}
              </div>
            </div>
          )
        ) : (
          <div>
            <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">
              اختر {SUB_TYPE_LABELS[subscriptionType]}
            </label>
            {targetOptions.length === 0 ? (
              <div className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#1A1B1D] border border-[#FBBF24]/40 text-xs text-[#FBBF24] flex items-center">
                {subscriptionType === 'chapter'
                  ? `لا توجد أبواب بها دروس مرفوعة لـ ${targetGrade} حتى الآن — أضيفي دروساً في الباب أولاً.`
                  : `لا توجد عناصر من نوع «${SUB_TYPE_LABELS[subscriptionType]}» مضافة لـ ${targetGrade} حالياً.`}
              </div>
            ) : (
              <AdminSelect
                value={targetId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setTargetId(nextId);
                  setTargetLabelEdited(false);
                  const opt = targetOptions.find((o) => o.id === nextId);
                  if (opt) setTargetLabel(opt.label);
                }}
              >
                {targetOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </AdminSelect>
            )}
          </div>
        )}

        <div>
          <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">وصف الاشتراك للطالب</label>
          <input
            type="text"
            value={targetLabel}
            onChange={(e) => {
              const val = e.target.value;
              setTargetLabel(val);
              setTargetLabelEdited(val.trim().length > 0);
            }}
            placeholder="وصف يظهر للطالب بعد التفعيل"
            className={ADMIN_INPUT_CLASS}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="block text-xs font-bold text-[#A6ABB2]">
                تاريخ الانتهاء (اختياري)
              </label>
              {!expiresAt && (
                <span className="text-[11px] font-bold text-[#34D399]">بدون انتهاء</span>
              )}
            </div>
            <input
              type="date"
              dir="ltr"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className={`${ADMIN_INPUT_CLASS} font-mono-tech`}
            />
            <p className="text-[11px] text-[#787D85] mt-1">
              {expiresAt ? `ينتهي في: ${expiresAt}` : 'بدون انتهاء (اختياري)'}
            </p>
          </div>
          <div>
            <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">
              الحد الأقصى للاستخدام
            </label>
            <input
              type="number"
              min={1}
              step={1}
              required
              value={maxUsesInput}
              onChange={(e) => setMaxUsesInput(e.target.value)}
              className={`${ADMIN_INPUT_CLASS} font-mono-tech ${
                !isMaxUsesValid ? 'border-[#F87171]' : ''
              }`}
            />
            {!isMaxUsesValid && (
              <p className="text-[11px] font-bold text-[#F87171] mt-1">
                الحد الأدنى للاستخدام 1 (لا يُقبل فارغاً أو غير رقمي)
              </p>
            )}
          </div>
        </div>
      </AdminSheetModal>

      <AdminConfirmDeleteModal
        isOpen={Boolean(deleteTarget)}
        itemName={deleteTarget?.name || ''}
        deleting={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
};

/* ==================== 5. Exams Manager ==================== */
export const AdminExamsManager: React.FC<
  ManagerProps & { onPreviewHtmlExam?: (exam: HtmlExamItem) => void }
> = ({ state, adminToken, isRefreshing, onPreviewHtmlExam, onRefresh, onShowToast }) => {
  const [search, setSearch] = useState('');
  const [scopeFilter, setScopeFilter] = useState<string>('ALL');
  const [gradeFilter, setGradeFilter] = useState<string>('ALL');
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftScope, setDraftScope] = useState<string>('ALL');
  const [draftGrade, setDraftGrade] = useState<string>('ALL');

  // New exam creation via Paste or .txt file ONLY
  const [createOpen, setCreateOpen] = useState(false);
  const [examInputMode, setExamInputMode] = useState<'paste' | 'file'>('paste');
  const [examRawText, setExamRawText] = useState('');
  const [examFileName, setExamFileName] = useState('');

  // Edit existing exam modal
  const [sheetOpen, setSheetOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [targetGrade, setTargetGrade] = useState<GradeName>('الثالث الثانوي');
  const [scope, setScope] = useState<ExamScopeType>('chapter');
  const [chapter, setChapter] = useState(1);
  const [title, setTitle] = useState('');
  const [durationMin, setDurationMin] = useState(20);
  const [scheduledAt, setScheduledAt] = useState('متاح الآن');
  const [access, setAccess] = useState<AccessType>('free');
  const [questions, setQuestions] = useState<ExamQuestion[]>([]);
  const [saving, setSaving] = useState(false);

  const [legacyHtmlOpen, setLegacyHtmlOpen] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<{
    kind: 'exam' | 'html';
    id: string;
    name: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const isLockedByAttempts = Boolean(
    editingExamId && state.startedExamIds?.includes(editingExamId)
  );

  const chapterSelectNums = useMemo(() => {
    const set = new Set<number>([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    state.exams.forEach((ex) => {
      if (ex.chapter >= 1) set.add(ex.chapter);
    });
    if (chapter >= 1) set.add(chapter);
    return Array.from(set).sort((a, b) => a - b);
  }, [state.exams, chapter]);

  const filterExamsList = (scVal: string, gVal: string) => {
    const q = search.trim().toLowerCase();
    return state.exams.filter((ex) => {
      if (scVal !== 'ALL' && ex.scope !== scVal) return false;
      if (gVal !== 'ALL' && ex.targetGrade !== gVal) return false;
      if (!q) return true;
      return (
        ex.title.toLowerCase().includes(q) ||
        ex.targetGrade.toLowerCase().includes(q)
      );
    });
  };

  const filteredExams = useMemo(
    () => filterExamsList(scopeFilter, gradeFilter),
    [state.exams, scopeFilter, gradeFilter, search]
  );

  const draftExamsCount = useMemo(
    () => filterExamsList(draftScope, draftGrade).length,
    [state.exams, draftScope, draftGrade, search]
  );

  const activeFilters: ActiveFilterChip[] = useMemo(() => {
    const chips: ActiveFilterChip[] = [];
    if (scopeFilter !== 'ALL') {
      chips.push({
        key: 'scope',
        label: SCOPE_LABELS[scopeFilter as ExamScopeType] || scopeFilter,
        onRemove: () => setScopeFilter('ALL'),
      });
    }
    if (gradeFilter !== 'ALL') {
      chips.push({ key: 'grade', label: gradeFilter, onRemove: () => setGradeFilter('ALL') });
    }
    return chips;
  }, [scopeFilter, gradeFilter]);

  const parsedNewExam = useMemo(() => {
    if (!examRawText.trim()) return null;
    return parseQuestionsBatchText(
      examRawText,
      {
        targetGrade: 'الثالث الثانوي',
        chapter: 1,
        lesson: 0,
        difficulty: '',
      },
      [],
      { ignoreLevel: true, destinationName: 'الامتحان الجديد' }
    );
  }, [examRawText]);

  const openNewExamModal = () => {
    setEditingExamId(null);
    setExamInputMode('paste');
    setExamRawText('');
    setExamFileName('');
    setCreateOpen(true);
  };

  const openEditExamModal = (ex: (typeof state.exams)[number]) => {
    setEditingExamId(ex.id);
    setTargetGrade(ex.targetGrade);
    setScope(ex.scope || 'chapter');
    setChapter(ex.chapter || 1);
    setTitle(ex.title);
    setDurationMin(ex.durationMin || 20);
    setScheduledAt(ex.scheduledAt || '');
    setAccess(ex.access);
    setQuestions(ex.questions.map((q) => ({ ...q, options: [...q.options] })));
    setSheetOpen(true);
  };

  const handleExamFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setExamFileName(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const content = String(ev.target?.result || '').replace(/^\uFEFF/, '');
      setExamRawText(content);
    };
    reader.readAsText(file, 'UTF-8');
  };

  const handleSaveParsedExam = async () => {
    if (!examRawText.trim() || !parsedNewExam) {
      onShowToast('يرجى لصق نص الامتحان أو رفع ملف .txt أولاً.', 'warning');
      return;
    }
    const validQuestions: ExamQuestion[] = parsedNewExam.items
      .filter((it) => it.status === 'valid' && it.question)
      .map((it) => ({
        q: it.question!.q,
        imageUrl: it.question!.imageUrl,
        options: it.question!.options,
        correct: it.question!.correct,
        exp: it.question!.exp,
      }));

    if (validQuestions.length === 0) {
      onShowToast('لم يتم العثور على أسئلة صالحة في النص أو الملف.', 'warning');
      return;
    }
    if (validQuestions.length > 200) {
      onShowToast('الحد الأقصى للأسئلة في الامتحان هو 200 سؤال.', 'error');
      return;
    }

    const meta = parsedNewExam.examMeta;
    const resolvedGrade: GradeName =
      meta?.targetGrade || parsedNewExam.headerDefaults.targetGrade || 'الثالث الثانوي';
    const resolvedChapter =
      meta?.chapter ??
      (typeof parsedNewExam.headerDefaults.chapter === 'number'
        ? parsedNewExam.headerDefaults.chapter
        : 1);
    const resolvedScope: ExamScopeType =
      meta?.scope || (resolvedChapter === 0 ? 'full_curriculum' : 'chapter');
    const resolvedDuration = meta?.durationMin || 30;
    const resolvedAccess: AccessType = meta?.access || 'free';
    const resolvedScheduled = meta?.scheduledAt || 'متاح الآن';
    const resolvedTitle =
      meta?.title?.trim() ||
      (examFileName
        ? examFileName.replace(/\.txt$/i, '').trim()
        : resolvedScope === 'full_curriculum'
        ? `امتحان شامل — ${resolvedGrade}`
        : `امتحان ${formatChapterLabel(Math.max(1, resolvedChapter))} — ${resolvedGrade}`);

    setSaving(true);
    try {
      await platformApi.saveAdminExam(
        {
          targetGrade: resolvedGrade,
          scope: resolvedScope,
          chapter: resolvedScope === 'full_curriculum' ? 1 : Math.max(1, resolvedChapter),
          title: resolvedTitle,
          durationMin: resolvedDuration,
          scheduledAt: resolvedScheduled,
          access: resolvedAccess,
          questions: validQuestions,
        },
        adminToken
      );
      setCreateOpen(false);
      setExamRawText('');
      setExamFileName('');
      await onRefresh();
      onShowToast(`تم نشر الامتحان (${validQuestions.length} سؤال) بنجاح.`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'تعذر حفظ الامتحان.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveExam = async () => {
    if (!title.trim() || questions.length === 0) {
      onShowToast('يرجى إدخال عنوان الامتحان وإضافة سؤال واحد على الأقل.', 'warning');
      return;
    }
    if (questions.length > 200) {
      onShowToast('الحد الأقصى للأسئلة في الامتحان هو 200 سؤال.', 'error');
      return;
    }
    setSaving(true);
    try {
      await platformApi.saveAdminExam(
        {
          id: editingExamId || undefined,
          targetGrade,
          scope,
          chapter,
          title: title.trim(),
          durationMin: Math.max(1, Number(durationMin) || 20),
          scheduledAt,
          access,
          questions,
        },
        adminToken
      );
      setEditingExamId(null);
      setTitle('');
      setQuestions([]);
      setSheetOpen(false);
      await onRefresh();
      onShowToast('تم حفظ تعديلات الامتحان بنجاح.');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'تعذر الحفظ.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.kind === 'html') {
        await platformApi.deleteHtmlExam(deleteTarget.id, adminToken);
        onShowToast('تم حذف امتحان HTML.');
      } else {
        await platformApi.deleteAdminExam(deleteTarget.id, adminToken);
        onShowToast('تم حذف الامتحان.');
      }
      setDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'تعذر الحذف.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <AdminSearchFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="ابحثي بعنوان الامتحان أو الصف..."
        activeFilters={activeFilters}
        onOpenFilter={() => {
          setDraftScope(scopeFilter);
          setDraftGrade(gradeFilter);
          setFilterOpen(true);
        }}
        onClearAllFilters={() => {
          setScopeFilter('ALL');
          setGradeFilter('ALL');
        }}
        trailingAction={
          <button
            type="button"
            onClick={openNewExamModal}
            aria-label="إضافة امتحان"
            title="إضافة امتحان"
            className="w-11 h-11 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <Plus className="w-5 h-5 shrink-0" />
          </button>
        }
      />

      <AdminFilterSheet
        isOpen={filterOpen}
        title="تصفية الامتحانات"
        groups={[
          {
            key: 'scope',
            title: 'النطاق',
            selectedId: draftScope,
            onSelect: setDraftScope,
            options: [
              { id: 'ALL', label: 'الكل' },
              ...(state.exams.some((e) => e.scope === 'chapter')
                ? [{ id: 'chapter', label: 'امتحان باب' }]
                : []),
              ...(state.exams.some((e) => e.scope === 'multi_chapter')
                ? [{ id: 'multi_chapter', label: 'عدة أبواب' }]
                : []),
              ...(state.exams.some((e) => e.scope === 'full_curriculum')
                ? [{ id: 'full_curriculum', label: 'منهج كامل' }]
                : []),
            ],
          },
          {
            key: 'grade',
            title: 'الصف',
            selectedId: draftGrade,
            onSelect: setDraftGrade,
            options: [
              { id: 'ALL', label: 'الكل' },
              ...GRADE_DESCRIPTORS.map((g) => ({ id: g.name, label: g.name })),
            ],
          },
        ]}
        liveCount={draftExamsCount}
        itemUnitLabel="امتحان"
        onReset={() => {
          setDraftScope('ALL');
          setDraftGrade('ALL');
        }}
        onApply={() => {
          setScopeFilter(draftScope);
          setGradeFilter(draftGrade);
          setFilterOpen(false);
        }}
        onClose={() => setFilterOpen(false)}
      />

      {isRefreshing ? (
        <AdminSkeletonList />
      ) : filteredExams.length === 0 ? (
        <AdminEmptyState
          icon={ClipboardList}
          title="لا توجد امتحانات مطابقة"
          description="أنشئي امتحاناً جديداً مع إلحاق أسئلته أو استيرادها بالنص."
          actionLabel="إضافة امتحان"
          onAction={openNewExamModal}
        />
      ) : (
        <div className="space-y-2.5">
          {filteredExams.map((ex) => (
            <article
              key={ex.id}
              className="bg-[#202124] border border-[#313337] rounded-2xl p-4 flex items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-[#EAECEF] truncate">{ex.title}</h3>
                  <AdminStatusBadge
                    tone={ex.access === 'free' ? 'green' : 'yellow'}
                    label={ex.access === 'free' ? 'مجاني' : 'مدفوع'}
                  />
                </div>
                <p className="text-xs text-[#A6ABB2] flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span>{ex.targetGrade}</span>
                  <span>·</span>
                  <span>{SCOPE_LABELS[ex.scope] || ex.scope}</span>
                  <span>·</span>
                  <span className="tabular-nums">{ex.questions.length} سؤال</span>
                  <span>·</span>
                  <span className="tabular-nums">{ex.durationMin} دقيقة</span>
                </p>
              </div>

              <AdminActionMenu
                items={[
                  {
                    label: 'تعديل الامتحان',
                    icon: Pencil,
                    onClick: () => openEditExamModal(ex),
                  },
                  {
                    label: 'حذف',
                    icon: Trash2,
                    danger: true,
                    onClick: () => setDeleteTarget({ kind: 'exam', id: ex.id, name: ex.title }),
                  },
                ]}
              />
            </article>
          ))}
        </div>
      )}

      {/* Legacy HTML Exams (Delete/Preview Only — Upload Removed) */}
      {state.htmlExams.length > 0 && (
        <section className="bg-[#1A1B1D] border border-[#313337] rounded-2xl overflow-hidden">
          <button
            type="button"
            onClick={() => setLegacyHtmlOpen((prev) => !prev)}
            className="w-full min-h-[48px] px-4 py-3 flex items-center justify-between gap-3 text-right cursor-pointer hover:bg-[#202124] transition-colors"
          >
            <span className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-[#A6ABB2]">
              <FileCode2 className="w-4 h-4 text-[#8AB4F8] shrink-0" />
              <span>امتحانات HTML القديمة ({state.htmlExams.length})</span>
            </span>
            <ChevronDown
              className={`w-4 h-4 text-[#A6ABB2] transition-transform ${
                legacyHtmlOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {legacyHtmlOpen && (
            <div className="px-4 pb-4 pt-2 border-t border-[#313337] space-y-2">
              <p className="text-[11px] text-[#787D85]">
                تم إيقاف رفع امتحانات HTML الجديدة. يمكنك فقط معاينة أو حذف الامتحانات المسجلة سابقاً.
              </p>
              {state.htmlExams.map((hx) => (
                <div
                  key={hx.id}
                  className="bg-[#202124] border border-[#313337] rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-bold text-[#EAECEF] truncate">
                      {hx.title}
                    </p>
                    <p className="text-[11px] text-[#A6ABB2]">{hx.targetGrade}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {onPreviewHtmlExam && (
                      <AdminButton
                        variant="secondary"
                        onClick={() => onPreviewHtmlExam(hx)}
                        aria-label="معاينة"
                        className="w-11 px-0 text-[#8AB4F8]"
                      >
                        <Eye className="w-4 h-4 shrink-0" />
                      </AdminButton>
                    )}
                    <AdminButton
                      variant="danger"
                      onClick={() => setDeleteTarget({ kind: 'html', id: hx.id, name: hx.title })}
                      aria-label="حذف"
                      className="w-11 px-0"
                    >
                      <Trash2 className="w-4 h-4 shrink-0" />
                    </AdminButton>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* New Exam Upload Modal: Paste Text or Upload .txt ONLY */}
      <AdminSheetModal
        isOpen={createOpen}
        title="إضافة امتحان جديد"
        subtitle="اختاري رفع ملف .txt أو لصق النص المتضمن بيانات الامتحان وأسئلته"
        onClose={() => setCreateOpen(false)}
        submitLabel={
          parsedNewExam && parsedNewExam.validCount > 0
            ? `نشر الامتحان (${parsedNewExam.validCount} سؤال)`
            : 'حفظ ونشر الامتحان'
        }
        onSubmit={handleSaveParsedExam}
        submitting={saving}
        submitDisabled={!parsedNewExam || parsedNewExam.validCount === 0}
      >
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setExamInputMode('paste')}
            className={`min-h-[46px] px-3.5 rounded-xl border text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
              examInputMode === 'paste'
                ? 'bg-[#2563EB] border-[#8AB4F8] text-white'
                : 'bg-[#1A1B1D] border-[#313337] text-[#A6ABB2] hover:text-[#EAECEF]'
            }`}
          >
            <ClipboardPaste className="w-4 h-4 shrink-0" />
            <span>لصق النص</span>
          </button>

          <button
            type="button"
            onClick={() => setExamInputMode('file')}
            className={`min-h-[46px] px-3.5 rounded-xl border text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
              examInputMode === 'file'
                ? 'bg-[#2563EB] border-[#8AB4F8] text-white'
                : 'bg-[#1A1B1D] border-[#313337] text-[#A6ABB2] hover:text-[#EAECEF]'
            }`}
          >
            <Upload className="w-4 h-4 shrink-0" />
            <span>رفع ملف .txt</span>
          </button>
        </div>

        {examInputMode === 'file' && (
          <div className="p-4 rounded-2xl bg-[#1A1B1D] border border-dashed border-[#8AB4F8]/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs font-bold text-[#EAECEF]">
                {examFileName ? `الملف المحدد: ${examFileName}` : 'اختاري ملف الامتحان بصيغة .txt'}
              </p>
              <p className="text-[11px] text-[#787D85]">
                يقرأ العنوان والصف والنطاق والمدة والوصول والأسئلة تلقائياً.
              </p>
            </div>
            <label className="min-h-[44px] px-4 rounded-xl bg-[#202124] border border-[#313337] hover:border-[#8AB4F8] text-xs font-bold text-[#EAECEF] inline-flex items-center justify-center gap-2 cursor-pointer shrink-0 whitespace-nowrap">
              <FileText className="w-4 h-4 text-[#8AB4F8]" />
              <span>اختيار ملف .txt</span>
              <input
                type="file"
                accept=".txt,text/plain"
                onChange={handleExamFileUpload}
                className="hidden"
              />
            </label>
          </div>
        )}

        {examInputMode === 'paste' && (
          <textarea
            rows={9}
            value={examRawText}
            onChange={(e) => setExamRawText(e.target.value)}
            placeholder={`TITLE: امتحان شامل الباب الأول\nGRADE: الثالث الثانوي\nSCOPE: امتحان باب\nCHAPTER: 1\nDURATION: 30\nACCESS: مجاني\n---\nQ: نص السؤال...\nA: الاختيار الأول\nB: الاختيار الثاني\nC: الاختيار الثالث\nD: الاختيار الرابع\nANSWER: B\nEXPLAIN: التفسير العلمي...`}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1B1D] border border-[#313337] focus:border-[#8AB4F8] focus:outline-none text-xs sm:text-sm text-[#EAECEF] placeholder-[#787D85] leading-relaxed"
          />
        )}

        {parsedNewExam && (
          <div className="p-4 rounded-2xl bg-[#1A1B1D] border border-[#313337] space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-extrabold text-[#8AB4F8]">ملخص الامتحان المستخرج</span>
              <span className="font-mono-tech tabular-nums font-bold">
                <span className="text-[#34D399]">{parsedNewExam.validCount} سؤال صالح</span>
                {parsedNewExam.errorCount > 0 && (
                  <>
                    {' · '}
                    <span className="text-[#F87171]">{parsedNewExam.errorCount} خطأ</span>
                  </>
                )}
              </span>
            </div>
            <p className="text-[#EAECEF] font-bold">
              {parsedNewExam.examMeta?.title || 'سيُنشأ العنوان تلقائياً حسب الصف والنطاق'}
            </p>
            <p className="text-[11px] text-[#A6ABB2] tabular-nums">
              {parsedNewExam.examMeta?.targetGrade ||
                parsedNewExam.headerDefaults.targetGrade ||
                'الثالث الثانوي'}{' '}
              ·{' '}
              {SCOPE_LABELS[
                parsedNewExam.examMeta?.scope ||
                  (parsedNewExam.headerDefaults.chapter === 0 ? 'full_curriculum' : 'chapter')
              ]}{' '}
              · {parsedNewExam.examMeta?.durationMin || 30} دقيقة ·{' '}
              {parsedNewExam.examMeta?.access === 'paid' ? 'يحتاج كود' : 'مجاني'}
            </p>
          </div>
        )}
      </AdminSheetModal>

      {/* Edit Existing Exam Modal */}
      <AdminSheetModal
        isOpen={sheetOpen}
        title="تعديل الامتحان"
        subtitle="تحديث بيانات الامتحان أو إلحاق أسئلة إضافية بنص أو ملف .txt"
        onClose={() => setSheetOpen(false)}
        submitLabel="حفظ التعديلات"
        onSubmit={handleSaveExam}
        submitting={saving}
      >
        <div className="grid grid-cols-2 gap-2.5">
          <AdminSelect
            value={targetGrade}
            onChange={(e) => setTargetGrade(e.target.value as GradeName)}
          >
            {GRADE_DESCRIPTORS.map((g) => (
              <option key={g.name} value={g.name}>
                {g.name}
              </option>
            ))}
          </AdminSelect>
          <AdminSelect
            value={scope}
            onChange={(e) => setScope(e.target.value as ExamScopeType)}
          >
            <option value="chapter">امتحان باب</option>
            <option value="multi_chapter">عدة أبواب</option>
            <option value="full_curriculum">المنهج كاملاً</option>
          </AdminSelect>
          <AdminSelect
            value={chapter}
            onChange={(e) => setChapter(Number(e.target.value))}
          >
            {chapterSelectNums.map((c) => (
              <option key={c} value={c}>
                {formatChapterLabel(c)}
              </option>
            ))}
          </AdminSelect>
          <AdminSelect
            value={access}
            onChange={(e) => setAccess(e.target.value as AccessType)}
          >
            <option value="free">مجاني</option>
            <option value="paid">يحتاج كود</option>
          </AdminSelect>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="عنوان الامتحان"
            className={`${ADMIN_INPUT_CLASS} sm:col-span-2`}
          />
          <input
            type="number"
            min={1}
            value={durationMin}
            onChange={(e) => setDurationMin(Math.max(1, Number(e.target.value) || 1))}
            placeholder="المدة بالدقائق"
            className={`${ADMIN_INPUT_CLASS} font-mono-tech`}
          />
        </div>

        <input
          type="text"
          value={scheduledAt}
          onChange={(e) => setScheduledAt(e.target.value)}
          placeholder="الموعد (مثال: الخميس – 7 مساءً)"
          className={ADMIN_INPUT_CLASS}
        />

        <div className="p-4 rounded-2xl bg-[#1A1B1D] border border-[#313337] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-[#8AB4F8] tabular-nums">
              أسئلة الامتحان ({questions.length}/200)
            </span>
            <AdminButton
              variant="secondary"
              disabled={isLockedByAttempts}
              onClick={() => setImportOpen(true)}
              className="px-3 text-xs"
            >
              <Plus className="w-4 h-4 text-[#8AB4F8] shrink-0" />
              <span>إضافة أسئلة</span>
            </AdminButton>
          </div>

          {isLockedByAttempts && (
            <div className="p-3 rounded-xl bg-[#FBBF24]/15 border border-[#FBBF24]/45 text-xs font-bold text-[#FBBF24] flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              <span>تم قفل إضافة الأسئلة لأن هناك طلاباً بدأوا حل هذا الامتحان.</span>
            </div>
          )}

          {questions.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-[#313337] max-h-56 overflow-y-auto">
              {questions.map((dq, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#202124] text-xs"
                >
                  <span className="text-[#EAECEF] truncate">
                    {idx + 1}. {dq.q}
                  </span>
                  <AdminButton
                    variant="danger"
                    onClick={() =>
                      setQuestions((prev) => prev.filter((_, qIdx) => qIdx !== idx))
                    }
                    className="px-3 text-xs shrink-0"
                  >
                    إزالة
                  </AdminButton>
                </div>
              ))}
            </div>
          )}
        </div>
      </AdminSheetModal>

      <AdminQuestionImportModal
        isOpen={importOpen}
        destination={{
          kind: 'exam',
          label: title.trim() || `امتحان ${targetGrade} — ${formatChapterLabel(chapter)}`,
          defaultGrade: targetGrade,
          defaultChapter: chapter,
          existingQuestions: questions,
          isLockedByAttempts,
          lockedNotice: 'لا يمكن استيراد أسئلة لأن هناك طلاباً بدأوا حل هذا الامتحان.',
          maxAllowedQuestions: Math.max(0, 200 - questions.length),
          submitLabelPrefix: 'إلحاق بمسودة الامتحان',
          onSaveValidBatch: (drafts) => {
            const appended: ExamQuestion[] = drafts.map((d) => ({
              q: d.q,
              imageUrl: d.imageUrl,
              options: d.options,
              correct: d.correct,
              exp: d.exp,
            }));
            setQuestions((prev) => [...prev, ...appended]);
            onShowToast(`تم إلحاق ${appended.length} سؤال إلى مسودة الامتحان.`);
            return appended.length;
          },
        }}
        onClose={() => setImportOpen(false)}
        onShowToast={onShowToast}
      />

      <AdminConfirmDeleteModal
        isOpen={Boolean(deleteTarget)}
        itemName={deleteTarget?.name || ''}
        deleting={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
};

/* ==================== 6. Announcements Manager (Live Sessions Removed) ==================== */
export const AdminAnnouncementsManager: React.FC<ManagerProps> = ({
  state,
  adminToken,
  isRefreshing,
  onRefresh,
  onShowToast,
}) => {
  const toLocalInputValue = (d: Date) => {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
      d.getHours()
    )}:${pad(d.getMinutes())}`;
  };

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'active' | 'scheduled' | 'expired' | 'draft'>('ALL');
  const [gradeFilter, setGradeFilter] = useState<string>('ALL');
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftStatus, setDraftStatus] = useState<'ALL' | 'active' | 'scheduled' | 'expired' | 'draft'>('ALL');
  const [draftGrade, setDraftGrade] = useState<string>('ALL');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingAnnId, setEditingAnnId] = useState<string | null>(null);

  const [annGrade, setAnnGrade] = useState<GradeName | 'الكل'>('الكل');
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annStartLocal, setAnnStartLocal] = useState(() => toLocalInputValue(new Date()));
  const [annDurationHours, setAnnDurationHours] = useState<number>(72);
  const [annPublishedNow, setAnnPublishedNow] = useState<boolean>(true);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const statusMeta: Record<
    'active' | 'scheduled' | 'expired' | 'draft',
    { label: string; tone: BadgeTone }
  > = {
    active: { label: 'نشط الآن', tone: 'green' },
    scheduled: { label: 'مجدول', tone: 'yellow' },
    expired: { label: 'منتهي', tone: 'red' },
    draft: { label: 'غير منشور', tone: 'gray' },
  };

  const filterAnnList = (stVal: string, gVal: string) => {
    const q = search.trim().toLowerCase();
    return state.announcements.filter((a) => {
      const st = getAnnouncementStatus(a);
      if (stVal !== 'ALL' && st !== stVal) return false;
      if (gVal !== 'ALL' && a.targetGrade !== gVal) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.body.toLowerCase().includes(q) ||
        a.targetGrade.toLowerCase().includes(q)
      );
    });
  };

  const filteredAnnouncements = useMemo(
    () => filterAnnList(statusFilter, gradeFilter),
    [state.announcements, statusFilter, gradeFilter, search]
  );

  const draftAnnCount = useMemo(
    () => filterAnnList(draftStatus, draftGrade).length,
    [state.announcements, draftStatus, draftGrade, search]
  );

  const activeFilters: ActiveFilterChip[] = useMemo(() => {
    const chips: ActiveFilterChip[] = [];
    if (statusFilter !== 'ALL') {
      chips.push({
        key: 'status',
        label: statusMeta[statusFilter].label,
        onRemove: () => setStatusFilter('ALL'),
      });
    }
    if (gradeFilter !== 'ALL') {
      chips.push({
        key: 'grade',
        label: gradeFilter === 'الكل' ? 'جميع الصفوف' : gradeFilter,
        onRemove: () => setGradeFilter('ALL'),
      });
    }
    return chips;
  }, [statusFilter, gradeFilter]);

  const openNewAnn = () => {
    setEditingAnnId(null);
    setAnnGrade('الكل');
    setAnnTitle('');
    setAnnBody('');
    setAnnStartLocal(toLocalInputValue(new Date()));
    setAnnDurationHours(72);
    setAnnPublishedNow(true);
    setSheetOpen(true);
  };

  const openEditAnn = (a: (typeof state.announcements)[number]) => {
    setEditingAnnId(a.id);
    setAnnGrade(a.targetGrade || 'الكل');
    setAnnTitle(a.title);
    setAnnBody(a.body);
    setAnnStartLocal(
      a.publishedAtIso && !Number.isNaN(Date.parse(a.publishedAtIso))
        ? toLocalInputValue(new Date(a.publishedAtIso))
        : toLocalInputValue(new Date())
    );
    setAnnDurationHours(a.durationHours || 72);
    setAnnPublishedNow(a.isPublished !== false);
    setSheetOpen(true);
  };

  const handleSaveAnn = async () => {
    if (!annTitle.trim() || !annBody.trim()) {
      onShowToast('يرجى إدخال عنوان الإعلان ونصه.', 'warning');
      return;
    }
    const startDate = annStartLocal ? new Date(annStartLocal) : new Date();
    const publishedAtIso = Number.isNaN(startDate.getTime())
      ? new Date().toISOString()
      : startDate.toISOString();

    setSaving(true);
    try {
      const payload = {
        targetGrade: annGrade,
        title: annTitle,
        body: annBody,
        publishedAtIso,
        durationHours: Number(annDurationHours) || 72,
        isPublished: annPublishedNow,
      };
      if (editingAnnId) {
        await platformApi.updateAnnouncement(editingAnnId, payload, adminToken);
        onShowToast('تم تعديل الإعلان بنجاح.');
      } else {
        await platformApi.createAnnouncement(payload, adminToken);
        onShowToast(annPublishedNow ? 'تم نشر الإعلان للطلاب.' : 'تم حفظ الإعلان كمسودة.');
      }
      setEditingAnnId(null);
      setAnnTitle('');
      setAnnBody('');
      setAnnStartLocal(toLocalInputValue(new Date()));
      setSheetOpen(false);
      await onRefresh();
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'تعذر حفظ الإعلان.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await platformApi.deleteAnnouncement(deleteTarget.id, adminToken);
      setDeleteTarget(null);
      await onRefresh();
      onShowToast('تم حذف الإعلان.');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'تعذر الحذف.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <AdminSectionHeader
        title="الإعلانات"
        count={filteredAnnouncements.length}
        subtitle="الإعلانات المنتهية تختفي تلقائياً من صفحة الطالب وتبقى محفوظة هنا."
        addLabel="إضافة إعلان"
        onAdd={openNewAnn}
      />

      <AdminSearchFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="ابحثي بعنوان الإعلان أو النص..."
        activeFilters={activeFilters}
        onOpenFilter={() => {
          setDraftStatus(statusFilter);
          setDraftGrade(gradeFilter);
          setFilterOpen(true);
        }}
        onClearAllFilters={() => {
          setStatusFilter('ALL');
          setGradeFilter('ALL');
        }}
      />

      <AdminFilterSheet
        isOpen={filterOpen}
        title="تصفية الإعلانات"
        groups={[
          {
            key: 'status',
            title: 'الحالة',
            selectedId: draftStatus,
            onSelect: (id) => setDraftStatus(id as typeof draftStatus),
            options: [
              { id: 'ALL', label: 'الكل' },
              { id: 'active', label: 'نشط' },
              { id: 'scheduled', label: 'مجدول' },
              { id: 'expired', label: 'منتهي' },
              { id: 'draft', label: 'غير منشور' },
            ],
          },
          {
            key: 'grade',
            title: 'الفئة المستهدفة',
            selectedId: draftGrade,
            onSelect: setDraftGrade,
            options: [
              { id: 'ALL', label: 'الكل' },
              { id: 'الكل', label: 'جميع الصفوف' },
              ...GRADE_DESCRIPTORS.map((g) => ({ id: g.name, label: g.name })),
            ],
          },
        ]}
        liveCount={draftAnnCount}
        itemUnitLabel="إعلان"
        onReset={() => {
          setDraftStatus('ALL');
          setDraftGrade('ALL');
        }}
        onApply={() => {
          setStatusFilter(draftStatus);
          setGradeFilter(draftGrade);
          setFilterOpen(false);
        }}
        onClose={() => setFilterOpen(false)}
      />

      {isRefreshing ? (
        <AdminSkeletonList />
      ) : filteredAnnouncements.length === 0 ? (
        <AdminEmptyState
          icon={Megaphone}
          title="لا توجد إعلانات مطابقة"
          description="أضيفي إعلاناً جديداً لصف محدد أو لجميع الصفوف بمدة صلاحية محددة."
          actionLabel="إضافة إعلان"
          onAction={openNewAnn}
        />
      ) : (
        <div className="space-y-2.5">
          {filteredAnnouncements.map((a) => {
            const st = getAnnouncementStatus(a);
            const meta = statusMeta[st];
            const expiresLabel = a.expiresAtIso
              ? new Date(a.expiresAtIso).toLocaleString('ar-EG', {
                  dateStyle: 'short',
                  timeStyle: 'short',
                })
              : 'غير محدد';

            return (
              <article
                key={a.id}
                className="bg-[#202124] border border-[#313337] rounded-2xl p-4 flex items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-[#EAECEF] truncate">{a.title}</h3>
                    <AdminStatusBadge tone={meta.tone} label={meta.label} />
                    <span className="text-xs font-semibold text-[#8AB4F8]">({a.targetGrade})</span>
                  </div>
                  <p className="text-xs text-[#A6ABB2] line-clamp-2">{a.body}</p>
                  <p className="text-[11px] text-[#787D85]">
                    النشر: {a.publishedAt} · الانتهاء: {expiresLabel}
                  </p>
                </div>

                <AdminActionMenu
                  items={[
                    {
                      label: 'تعديل الإعلان',
                      icon: Pencil,
                      onClick: () => openEditAnn(a),
                    },
                    {
                      label: a.isPublished === false ? 'تفعيل الإعلان' : 'إيقاف مؤقت',
                      icon: a.isPublished === false ? PlayCircle : PauseCircle,
                      onClick: async () => {
                        try {
                          await platformApi.updateAnnouncement(
                            a.id,
                            { isPublished: a.isPublished === false },
                            adminToken
                          );
                          await onRefresh();
                          onShowToast(
                            a.isPublished === false ? 'تم تفعيل الإعلان.' : 'تم إيقاف الإعلان.'
                          );
                        } catch (err) {
                          onShowToast(
                            err instanceof Error ? err.message : 'تعذر التحديث.',
                            'error'
                          );
                        }
                      },
                    },
                    {
                      label: 'حذف',
                      icon: Trash2,
                      danger: true,
                      onClick: () => setDeleteTarget({ id: a.id, name: a.title }),
                    },
                  ]}
                />
              </article>
            );
          })}
        </div>
      )}

      <AdminSheetModal
        isOpen={sheetOpen}
        title={editingAnnId ? 'تعديل الإعلان' : 'إضافة إعلان جديد'}
        subtitle="حددي الفئة المستهدفة ووقت النشر ومدة الصلاحية"
        onClose={() => setSheetOpen(false)}
        submitLabel={editingAnnId ? 'حفظ التعديلات' : annPublishedNow ? 'نشر الإعلان' : 'حفظ كغير منشور'}
        onSubmit={handleSaveAnn}
        submitting={saving}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">الفئة المستهدفة</label>
            <AdminSelect
              value={annGrade}
              onChange={(e) => setAnnGrade(e.target.value as GradeName | 'الكل')}
            >
              <option value="الكل">جميع الصفوف</option>
              {GRADE_DESCRIPTORS.map((g) => (
                <option key={g.name} value={g.name}>
                  {g.name}
                </option>
              ))}
            </AdminSelect>
          </div>
          <div>
            <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">عنوان الإعلان</label>
            <input
              type="text"
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              placeholder="عنوان الإعلان"
              className={ADMIN_INPUT_CLASS}
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">
              تاريخ ووقت النشر
            </label>
            <input
              type="datetime-local"
              dir="ltr"
              value={annStartLocal}
              onChange={(e) => setAnnStartLocal(e.target.value)}
              className={`${ADMIN_INPUT_CLASS} font-mono-tech`}
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">
              مدة صلاحية الإعلان
            </label>
            <AdminSelect
              value={annDurationHours}
              onChange={(e) => setAnnDurationHours(Number(e.target.value))}
            >
              <option value={12}>12 ساعة</option>
              <option value={24}>24 ساعة (يوم واحد)</option>
              <option value={48}>48 ساعة (يومان)</option>
              <option value={72}>72 ساعة (3 أيام)</option>
              <option value={168}>7 أيام (أسبوع)</option>
              <option value={336}>14 يومًا (أسبوعان)</option>
              <option value={720}>30 يومًا (شهر)</option>
            </AdminSelect>
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">نص الإعلان</label>
          <textarea
            rows={4}
            value={annBody}
            onChange={(e) => setAnnBody(e.target.value)}
            placeholder="نص الإعلان..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1B1D] border border-[#313337] focus:border-[#8AB4F8] focus:outline-none text-sm text-[#EAECEF]"
          />
        </div>

        <label className="min-h-[44px] inline-flex items-center gap-2.5 text-xs font-bold text-[#EAECEF] cursor-pointer">
          <input
            type="checkbox"
            checked={annPublishedNow}
            onChange={(e) => setAnnPublishedNow(e.target.checked)}
            className="w-4 h-4 accent-[#2563EB]"
          />
          <span>نشر وتفعيل الإعلان للطلاب</span>
        </label>
      </AdminSheetModal>

      <AdminConfirmDeleteModal
        isOpen={Boolean(deleteTarget)}
        itemName={deleteTarget?.name || ''}
        deleting={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
};

/* ==================== 7. Notes Manager ==================== */
export const AdminNotesManager: React.FC<ManagerProps> = ({
  state,
  adminToken,
  isRefreshing,
  onRefresh,
  onShowToast,
}) => {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<string>('ALL');
  const [gradeFilter, setGradeFilter] = useState<string>('ALL');
  const [accessFilter, setAccessFilter] = useState<'ALL' | 'free' | 'paid'>('ALL');
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftCat, setDraftCat] = useState<string>('ALL');
  const [draftGrade, setDraftGrade] = useState<string>('ALL');
  const [draftAccess, setDraftAccess] = useState<'ALL' | 'free' | 'paid'>('ALL');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);

  const [cat, setCat] = useState<NoteCategory>('explanation');
  const [targetGrade, setTargetGrade] = useState<GradeName>('الثالث الثانوي');
  const [chapter, setChapter] = useState(1);
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [access, setAccess] = useState<AccessType>('free');
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filterNotesList = (cVal: string, gVal: string, aVal: string) => {
    const q = search.trim().toLowerCase();
    return state.notes.filter((n) => {
      if (cVal !== 'ALL' && n.cat !== cVal) return false;
      if (gVal !== 'ALL' && n.targetGrade !== gVal) return false;
      if (aVal !== 'ALL' && n.access !== aVal) return false;
      if (!q) return true;
      return n.title.toLowerCase().includes(q) || n.targetGrade.toLowerCase().includes(q);
    });
  };

  const filteredNotes = useMemo(
    () => filterNotesList(catFilter, gradeFilter, accessFilter),
    [state.notes, catFilter, gradeFilter, accessFilter, search]
  );

  const draftNotesCount = useMemo(
    () => filterNotesList(draftCat, draftGrade, draftAccess).length,
    [state.notes, draftCat, draftGrade, draftAccess, search]
  );

  const activeFilters: ActiveFilterChip[] = useMemo(() => {
    const chips: ActiveFilterChip[] = [];
    if (catFilter !== 'ALL') {
      chips.push({
        key: 'cat',
        label: NOTE_CAT_LABELS[catFilter as NoteCategory] || catFilter,
        onRemove: () => setCatFilter('ALL'),
      });
    }
    if (gradeFilter !== 'ALL') {
      chips.push({ key: 'grade', label: gradeFilter, onRemove: () => setGradeFilter('ALL') });
    }
    if (accessFilter !== 'ALL') {
      chips.push({
        key: 'access',
        label: accessFilter === 'free' ? 'مجاني' : 'مدفوع',
        onRemove: () => setAccessFilter('ALL'),
      });
    }
    return chips;
  }, [catFilter, gradeFilter, accessFilter]);

  const openNewNote = () => {
    setEditingNoteId(null);
    setCat('explanation');
    setTargetGrade('الثالث الثانوي');
    setChapter(1);
    setTitle('');
    setUrl('');
    setAccess('free');
    setSheetOpen(true);
  };

  const openEditNote = (n: (typeof state.notes)[number]) => {
    setEditingNoteId(n.id);
    setCat(n.cat);
    setTargetGrade(n.targetGrade);
    setChapter(n.chapter || 1);
    setTitle(n.title);
    setUrl(n.url);
    setAccess(n.access);
    setSheetOpen(true);
  };

  const handleSave = async () => {
    if (!title.trim() || !isSafeHttpUrl(url)) {
      onShowToast('يرجى إدخال عنوان المذكرة ورفع ملف أو إدخال رابط صحيح.', 'warning');
      return;
    }
    setSaving(true);
    try {
      await platformApi.saveNote(
        {
          id: editingNoteId || undefined,
          cat,
          targetGrade,
          chapter,
          title: title.trim(),
          url: url.trim(),
          access,
        },
        adminToken
      );
      setEditingNoteId(null);
      setTitle('');
      setUrl('');
      setSheetOpen(false);
      await onRefresh();
      onShowToast(editingNoteId ? 'تم تحديث بيانات المذكرة.' : 'تم حفظ المذكرة.');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'تعذر حفظ المذكرة.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await platformApi.deleteNote(deleteTarget.id, adminToken);
      setDeleteTarget(null);
      await onRefresh();
      onShowToast('تم حذف المذكرة.');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'تعذر الحذف.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <AdminSectionHeader
        title="المذكرات والملخصات"
        count={filteredNotes.length}
        subtitle="مذكرات الشرح والواجب والمراجعة النهائية لكل صف."
        addLabel="إضافة مذكرة"
        onAdd={openNewNote}
      />

      <AdminSearchFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="ابحثي بعنوان المذكرة أو الصف..."
        activeFilters={activeFilters}
        onOpenFilter={() => {
          setDraftCat(catFilter);
          setDraftGrade(gradeFilter);
          setDraftAccess(accessFilter);
          setFilterOpen(true);
        }}
        onClearAllFilters={() => {
          setCatFilter('ALL');
          setGradeFilter('ALL');
          setAccessFilter('ALL');
        }}
      />

      <AdminFilterSheet
        isOpen={filterOpen}
        title="تصفية المذكرات"
        groups={[
          {
            key: 'cat',
            title: 'التصنيف',
            selectedId: draftCat,
            onSelect: setDraftCat,
            options: [
              { id: 'ALL', label: 'الكل' },
              { id: 'explanation', label: 'شرح' },
              { id: 'homework', label: 'واجب' },
              { id: 'revision', label: 'مراجعة نهائية' },
            ],
          },
          {
            key: 'grade',
            title: 'الصف',
            selectedId: draftGrade,
            onSelect: setDraftGrade,
            options: [
              { id: 'ALL', label: 'الكل' },
              ...GRADE_DESCRIPTORS.map((g) => ({ id: g.name, label: g.name })),
            ],
          },
          {
            key: 'access',
            title: 'حالة الوصول',
            selectedId: draftAccess,
            onSelect: (id) => setDraftAccess(id as 'ALL' | 'free' | 'paid'),
            options: [
              { id: 'ALL', label: 'الكل' },
              { id: 'free', label: 'مجاني' },
              { id: 'paid', label: 'مدفوع' },
            ],
          },
        ]}
        liveCount={draftNotesCount}
        itemUnitLabel="مذكرة"
        onReset={() => {
          setDraftCat('ALL');
          setDraftGrade('ALL');
          setDraftAccess('ALL');
        }}
        onApply={() => {
          setCatFilter(draftCat);
          setGradeFilter(draftGrade);
          setAccessFilter(draftAccess);
          setFilterOpen(false);
        }}
        onClose={() => setFilterOpen(false)}
      />

      {isRefreshing ? (
        <AdminSkeletonList />
      ) : filteredNotes.length === 0 ? (
        <AdminEmptyState
          icon={FileText}
          title="لا توجد مذكرات مطابقة"
          description="أضيفي مذكرة شرح أو واجب أو مراجعة نهائية وارفعي ملفها أو رابطها."
          actionLabel="إضافة مذكرة"
          onAction={openNewNote}
        />
      ) : (
        <div className="space-y-2.5">
          {filteredNotes.map((n) => (
            <article
              key={n.id}
              className="bg-[#202124] border border-[#313337] rounded-2xl p-4 flex items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-[#EAECEF] truncate">{n.title}</h3>
                  <AdminStatusBadge
                    tone={n.access === 'free' ? 'green' : 'yellow'}
                    label={n.access === 'free' ? 'مجاني' : 'مدفوع'}
                  />
                </div>
                <p className="text-xs text-[#A6ABB2]">
                  {NOTE_CAT_LABELS[n.cat]} · {n.targetGrade} · {formatChapterLabel(n.chapter)}
                </p>
              </div>

              <AdminActionMenu
                items={[
                  {
                    label: 'تعديل المذكرة',
                    icon: Pencil,
                    onClick: () => openEditNote(n),
                  },
                  ...(isSafeHttpUrl(n.url)
                    ? [
                        {
                          label: 'فتح الملف',
                          icon: ExternalLink,
                          onClick: () => {
                            const a = document.createElement('a');
                            a.href = n.url;
                            a.target = '_blank';
                            a.rel = 'noopener noreferrer';
                            a.click();
                          },
                        },
                      ]
                    : []),
                  {
                    label: 'حذف',
                    icon: Trash2,
                    danger: true,
                    onClick: () => setDeleteTarget({ id: n.id, name: n.title }),
                  },
                ]}
              />
            </article>
          ))}
        </div>
      )}

      <AdminSheetModal
        isOpen={sheetOpen}
        title={editingNoteId ? 'تعديل المذكرة' : 'إضافة مذكرة'}
        subtitle="اختاري التصنيف والصف والباب وارفعي الملف أو الصقي الرابط"
        onClose={() => setSheetOpen(false)}
        submitLabel={editingNoteId ? 'حفظ التعديلات' : 'حفظ المذكرة'}
        onSubmit={handleSave}
        submitting={saving}
      >
        <div className="grid grid-cols-2 gap-2.5">
          <AdminSelect
            value={cat}
            onChange={(e) => setCat(e.target.value as NoteCategory)}
          >
            <option value="explanation">شرح</option>
            <option value="homework">واجب</option>
            <option value="revision">مراجعة نهائية</option>
          </AdminSelect>
          <AdminSelect
            value={targetGrade}
            onChange={(e) => setTargetGrade(e.target.value as GradeName)}
          >
            {GRADE_DESCRIPTORS.map((g) => (
              <option key={g.name} value={g.name}>
                {g.name}
              </option>
            ))}
          </AdminSelect>
          <AdminSelect
            value={chapter}
            onChange={(e) => setChapter(Number(e.target.value))}
          >
            {Array.from(
              new Set<number>([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, chapter].filter((n) => n >= 1))
            )
              .sort((a, b) => a - b)
              .map((c) => (
                <option key={c} value={c}>
                  {formatChapterLabel(c)}
                </option>
              ))}
          </AdminSelect>
          <AdminSelect
            value={access}
            onChange={(e) => setAccess(e.target.value as AccessType)}
          >
            <option value="free">مجاني</option>
            <option value="paid">مدفوع</option>
          </AdminSelect>
        </div>

        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="عنوان المذكرة"
          className={ADMIN_INPUT_CLASS}
        />

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            inputMode="url"
            dir="ltr"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://... أو /uploads/..."
            className={`${ADMIN_INPUT_CLASS} flex-1 min-w-0 font-mono-tech`}
          />
          <AdminInlineFileUploadButton
            accept=".pdf,image/*"
            label="رفع PDF"
            adminToken={adminToken}
            onUploaded={(u) => setUrl(u)}
            onShowToast={onShowToast}
          />
        </div>
      </AdminSheetModal>

      <AdminConfirmDeleteModal
        isOpen={Boolean(deleteTarget)}
        itemName={deleteTarget?.name || ''}
        deleting={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
};

/* ==================== 9. Honor Board Manager (Sheet + Delete Confirm) ==================== */
export const AdminHonorBoardManager: React.FC<ManagerProps> = ({
  state,
  adminToken,
  isRefreshing,
  onRefresh,
  onShowToast,
}) => {
  const [search, setSearch] = useState('');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingHonorId, setEditingHonorId] = useState<string | null>(null);

  const [honorName, setHonorName] = useState('');
  const [honorGrade, setHonorGrade] = useState('');
  const [honorBadge, setHonorBadge] = useState('حوت الكيمياء الأول');
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filteredHonor = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.honorList.filter((h) => {
      if (!q) return true;
      return (
        h.name.toLowerCase().includes(q) ||
        h.grade.toLowerCase().includes(q) ||
        (h.badge || '').toLowerCase().includes(q)
      );
    });
  }, [state.honorList, search]);

  const openNewHonor = () => {
    setEditingHonorId(null);
    setHonorName('');
    setHonorGrade('');
    setHonorBadge('حوت الكيمياء الأول');
    setSheetOpen(true);
  };

  const openEditHonor = (h: (typeof state.honorList)[number]) => {
    setEditingHonorId(h.id);
    setHonorName(h.name);
    setHonorGrade(h.grade);
    setHonorBadge(h.badge || '');
    setSheetOpen(true);
  };

  const handleSaveHonor = async () => {
    if (!honorName.trim() || !honorGrade.trim()) {
      onShowToast('يرجى إدخال اسم الطالب والصف والدرجة.', 'warning');
      return;
    }
    setSaving(true);
    try {
      await platformApi.saveHonor(
        {
          id: editingHonorId || undefined,
          name: honorName.trim(),
          grade: honorGrade.trim(),
          badge: honorBadge.trim(),
        },
        adminToken
      );
      setEditingHonorId(null);
      setHonorName('');
      setHonorGrade('');
      setSheetOpen(false);
      await onRefresh();
      onShowToast(editingHonorId ? 'تم تحديث بيانات لوحة الشرف.' : 'تمت إضافة الطالب إلى لوحة الشرف.');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'تعذر حفظ لوحة الشرف.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await platformApi.deleteHonor(deleteTarget.id, adminToken);
      setDeleteTarget(null);
      await onRefresh();
      onShowToast('تم الحذف من لوحة الشرف.');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'تعذر الحذف.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <AdminSectionHeader
        title="لوحة الشرف"
        count={filteredHonor.length}
        subtitle="تكريم الطلاب المتفوقين وألقاب التميز."
        addLabel="إضافة متفوق"
        onAdd={openNewHonor}
      />

      <div className="relative">
        <Search className="w-4 h-4 text-[#787D85] pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="ابحثي باسم الطالب أو اللقب..."
          className="w-full h-11 pr-10 pl-11 rounded-xl bg-[#1A1B1D] border border-[#313337] focus:border-[#8AB4F8] focus:outline-none text-sm text-[#EAECEF] placeholder-[#787D85]"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch('')}
            aria-label="مسح البحث"
            className="w-10 h-10 rounded-xl text-[#A6ABB2] hover:text-[#EAECEF] flex items-center justify-center cursor-pointer absolute left-0.5 top-1/2 -translate-y-1/2"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {isRefreshing ? (
        <AdminSkeletonList />
      ) : filteredHonor.length === 0 ? (
        <AdminEmptyState
          icon={Award}
          title="لوحة الشرف فارغة"
          description="أضيفي أسماء المتفوقين ودرجاتهم وألقابهم."
          actionLabel="إضافة متفوق"
          onAction={openNewHonor}
        />
      ) : (
        <div className="space-y-2.5">
          {filteredHonor.map((h) => (
            <article
              key={h.id}
              className="bg-[#202124] border border-[#313337] rounded-2xl p-4 flex items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-[#EAECEF] truncate">{h.name}</h3>
                  {h.badge && <AdminStatusBadge tone="green" label={h.badge} />}
                </div>
                <p className="text-xs text-[#A6ABB2]">{h.grade}</p>
              </div>

              <AdminActionMenu
                items={[
                  {
                    label: 'تعديل',
                    icon: Pencil,
                    onClick: () => openEditHonor(h),
                  },
                  {
                    label: 'حذف',
                    icon: Trash2,
                    danger: true,
                    onClick: () => setDeleteTarget({ id: h.id, name: h.name }),
                  },
                ]}
              />
            </article>
          ))}
        </div>
      )}

      <AdminSheetModal
        isOpen={sheetOpen}
        title={editingHonorId ? 'تعديل طالب في لوحة الشرف' : 'إضافة طالب للوحة الشرف'}
        onClose={() => setSheetOpen(false)}
        submitLabel={editingHonorId ? 'حفظ التعديلات' : 'إضافة للوحة الشرف'}
        onSubmit={handleSaveHonor}
        submitting={saving}
      >
        <input
          type="text"
          value={honorName}
          onChange={(e) => setHonorName(e.target.value)}
          placeholder="اسم الطالب"
          className={ADMIN_INPUT_CLASS}
        />
        <input
          type="text"
          value={honorGrade}
          onChange={(e) => setHonorGrade(e.target.value)}
          placeholder="الصف والدرجة (مثال: الثالث الثانوي · 60/60)"
          className={ADMIN_INPUT_CLASS}
        />
        <input
          type="text"
          value={honorBadge}
          onChange={(e) => setHonorBadge(e.target.value)}
          placeholder="اللقب"
          className={ADMIN_INPUT_CLASS}
        />
      </AdminSheetModal>

      <AdminConfirmDeleteModal
        isOpen={Boolean(deleteTarget)}
        itemName={deleteTarget?.name || ''}
        deleting={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
};
