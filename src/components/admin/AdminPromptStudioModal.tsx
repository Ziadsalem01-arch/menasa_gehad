import React, { useMemo, useState } from 'react';
import { BookOpen, Check, ClipboardList, Copy, Database, Sparkles, X } from 'lucide-react';
import { formatChapterLabel, GRADE_DESCRIPTORS } from '../../data/defaults';
import { AccessType, DifficultyLevel, ExamScopeType, GradeName } from '../../types/platform';
import { AdminSelect, ADMIN_INPUT_CLASS } from './AdminSharedUI';

export type PromptMode = 'lesson_quiz' | 'comprehensive_exam' | 'question_bank';
export type BankPromptCoverage = 'lesson' | 'chapter' | 'curriculum';

interface AdminPromptStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  onShowToast: (msg: string, variant?: 'success' | 'warning' | 'error') => void;
}

const SCOPE_AR: Record<ExamScopeType, string> = {
  lesson: 'اختبار درس',
  chapter: 'امتحان باب',
  multi_chapter: 'عدة أبواب',
  full_curriculum: 'منهج كامل',
  practice: 'تدريب بنك الأسئلة',
  mistakes: 'مراجعة الأخطاء',
};

export const AdminPromptStudioModal: React.FC<AdminPromptStudioModalProps> = ({
  isOpen,
  onClose,
  onShowToast,
}) => {
  const [mode, setMode] = useState<PromptMode>('comprehensive_exam');

  // Lesson quiz fields
  const [lessonGrade, setLessonGrade] = useState<GradeName>('الثالث الثانوي');
  const [lessonChapter, setLessonChapter] = useState<number>(1);
  const [lessonNum, setLessonNum] = useState<number>(1);
  const [lessonDifficulty, setLessonDifficulty] = useState<DifficultyLevel | 'mixed'>('mixed');

  // Exam fields
  const [examTitle, setExamTitle] = useState('');
  const [examGrade, setExamGrade] = useState<GradeName>('الثالث الثانوي');
  const [examScope, setExamScope] = useState<ExamScopeType>('chapter');
  const [examChapter, setExamChapter] = useState<number>(1);
  const [examDuration, setExamDuration] = useState<number>(30);
  const [examAccess, setExamAccess] = useState<AccessType>('free');

  // Question Bank fields
  const [bankGrade, setBankGrade] = useState<GradeName>('الثالث الثانوي');
  const [bankCoverage, setBankCoverage] = useState<BankPromptCoverage>('lesson');
  const [bankChapter, setBankChapter] = useState<number>(1);
  const [bankLesson, setBankLesson] = useState<number>(1);
  const [bankDifficulty, setBankDifficulty] = useState<DifficultyLevel | 'mixed'>('mixed');

  const [copied, setCopied] = useState(false);

  const generatedPrompt = useMemo(() => {
    const strictExtractionRules = [
      'سيتم إرفاق المصدر الذي يحتوي على الأسئلة مع هذه الرسالة (صور، أو ملف PDF، أو مستند، أو نص).',
      'المهمة الحصرية: استخراج وتحويل الأسئلة الموجودة داخل المصدر المرفق فقط.',
      '',
      'قواعد إلزامية صارمة (ممنوع مخالفتها):',
      '1) استخرج الأسئلة الموجودة في المصدر المرفق حرفياً وبأمانة علمية كاملة — ممنوع منعاً باتاً اختراع أو تأليف أي سؤال من خارج المصدر المرفق أو من ذاكرتك.',
      '2) حافظ على ترتيب ونص كل سؤال والاختيارات الأربعة (A و B و C و D) كما وردت في المصدر المرفق.',
      '3) اكتب الحرف الصحيح للإجابة في سطر ANSWER: (حرف واحد فقط: A أو B أو C أو D بدون أقواس أو نقاط).',
      '4) اكتب تفسيراً علمياً واضحاً ومختصراً لسبب صحة الإجابة في سطر EXPLAIN:.',
      '5) اكتب جميع الصيغ والرموز والأيونات الكيميائية بنظام Unicode (مثل: H₂O و Ti³⁺ و SO₄²⁻ و →) بدون LaTeX أو Markdown.',
      '6) أخرج النتيجة كاملة داخل كتلة كود واحدة فقط (```txt ... ```) بدون أي كلام أو مقدمات خارجها، وافصل بين كل سؤال والذي يليه بسطر يحتوي على --- فقط.',
    ];

    if (mode === 'lesson_quiz') {
      const diffLine =
        lessonDifficulty === 'easy'
          ? 'LEVEL: سهل'
          : lessonDifficulty === 'hard'
          ? 'LEVEL: صعب'
          : 'LEVEL: متوسط';

      return [
        'أنت مساعد متخصص في استخراج ورقمنة أسئلة الكيمياء والعلوم للمناهج المصرية.',
        `البيانات المستهدفة: أسئلة بعد الدرس · ${lessonGrade} · ${formatChapterLabel(
          lessonChapter
        )} · الدرس ${lessonNum}`,
        ...strictExtractionRules,
        lessonDifficulty === 'mixed'
          ? '7) حدد مستوى صعوبة كل سؤال من المصدر عبر سطر LEVEL: سهل أو متوسط أو صعب.'
          : `7) اجعل مستوى الصعوبة في الترويسة: ${diffLine}`,
        '',
        'النموذج المطلوب داخل كتلة الكود:',
        '```txt',
        `GRADE: ${lessonGrade}`,
        `CHAPTER: ${lessonChapter}`,
        `LESSON: ${lessonNum}`,
        diffLine,
        '---',
        'Q: نص السؤال كما ورد في المصدر',
        'A: الاختيار الأول',
        'B: الاختيار الثاني',
        'C: الاختيار الثالث',
        'D: الاختيار الرابع',
        'ANSWER: B',
        'EXPLAIN: التفسير العلمي الواضح للإجابة',
        '```',
      ].join('\n');
    }

    if (mode === 'comprehensive_exam') {
      const resolvedChapter = examScope === 'full_curriculum' ? 0 : Math.max(1, examChapter);
      const resolvedTitle =
        examTitle.trim() ||
        (examScope === 'full_curriculum'
          ? `امتحان شامل — ${examGrade}`
          : `امتحان ${formatChapterLabel(resolvedChapter)} — ${examGrade}`);
      const accessLabel = examAccess === 'paid' ? 'يحتاج كود' : 'مجاني';

      return [
        'أنت مساعد متخصص في استخراج ورقمنة امتحانات الكيمياء والعلوم بدقة تامة.',
        `بيانات الامتحان المطلوب: ${resolvedTitle} · ${examGrade} · ${SCOPE_AR[examScope]} · المدة ${examDuration} دقيقة · الوصول: ${accessLabel}`,
        ...strictExtractionRules,
        '7) أبقِ سطور الترويسة التالية (TITLE, GRADE, SCOPE, CHAPTER, DURATION, ACCESS) في أعلى كتلة الكود كما هي تماماً لرفع الامتحان مباشرة في المنصة.',
        '',
        'النموذج المطلوب داخل كتلة الكود:',
        '```txt',
        `TITLE: ${resolvedTitle}`,
        `GRADE: ${examGrade}`,
        `SCOPE: ${SCOPE_AR[examScope]}`,
        `CHAPTER: ${resolvedChapter}`,
        `DURATION: ${examDuration}`,
        `ACCESS: ${accessLabel}`,
        '---',
        'Q: نص السؤال كما ورد في المصدر',
        'A: الاختيار الأول',
        'B: الاختيار الثاني',
        'C: الاختيار الثالث',
        'D: الاختيار الرابع',
        'ANSWER: C',
        'EXPLAIN: التفسير العلمي الواضح للإجابة',
        '```',
      ].join('\n');
    }

    // question_bank mode
    const resolvedChapter = bankCoverage === 'curriculum' ? 0 : Math.max(1, bankChapter);
    const resolvedLesson = bankCoverage === 'lesson' ? Math.max(1, bankLesson) : 0;
    const coverageDescription =
      bankCoverage === 'curriculum'
        ? 'المنهج بالكامل'
        : bankCoverage === 'chapter'
        ? `${formatChapterLabel(resolvedChapter)} بالكامل`
        : `${formatChapterLabel(resolvedChapter)} · الدرس ${resolvedLesson}`;

    const levelLine =
      bankDifficulty === 'easy'
        ? 'LEVEL: سهل'
        : bankDifficulty === 'hard'
        ? 'LEVEL: صعب'
        : 'LEVEL: متوسط';

    return [
      'أنت مساعد متخصص في استخراج ورقمنة أسئلة بنك الأسئلة لمادة الكيمياء والعلوم.',
      `البيانات المستهدفة: بنك الأسئلة · ${bankGrade} · ${coverageDescription}`,
      ...strictExtractionRules,
      bankDifficulty === 'mixed'
        ? '7) حدد مستوى كل سؤال داخل كتلته عبر سطر LEVEL: سهل أو متوسط أو صعب، وأبقِ سطور GRADE و CHAPTER و LESSON في أعلى الكود كما هي.'
        : `7) أبقِ سطور GRADE و CHAPTER و LESSON و ${levelLine} في أعلى الكود كما هي.`,
      '',
      'النموذج المطلوب داخل كتلة الكود:',
      '```txt',
      `GRADE: ${bankGrade}`,
      `CHAPTER: ${resolvedChapter}`,
      `LESSON: ${resolvedLesson}`,
      levelLine,
      '---',
      'Q: نص السؤال كما ورد في المصدر',
      'A: الاختيار الأول',
      'B: الاختيار الثاني',
      'C: الاختيار الثالث',
      'D: الاختيار الرابع',
      'ANSWER: B',
      'EXPLAIN: التفسير العلمي الواضح للإجابة',
      '```',
    ].join('\n');
  }, [
    mode,
    lessonGrade,
    lessonChapter,
    lessonNum,
    lessonDifficulty,
    examTitle,
    examGrade,
    examScope,
    examChapter,
    examDuration,
    examAccess,
    bankGrade,
    bankCoverage,
    bankChapter,
    bankLesson,
    bankDifficulty,
  ]);

  if (!isOpen) return null;

  const handleCopyPrompt = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(generatedPrompt);
      } else {
        const helper = document.createElement('textarea');
        helper.value = generatedPrompt;
        helper.setAttribute('readonly', '');
        helper.style.position = 'fixed';
        helper.style.opacity = '0';
        document.body.appendChild(helper);
        helper.select();
        document.execCommand('copy');
        document.body.removeChild(helper);
      }
      setCopied(true);
      onShowToast('تم نسخ البرومبت جاهزاً — أرفقي مصدر الأسئلة معه.');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onShowToast('تعذر نسخ البرومبت.', 'error');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 w-full h-dvh bg-[#131314] flex flex-col overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="استوديو البرومبتات"
    >
      {/* Top Bar */}
      <header className="shrink-0 h-16 px-4 sm:px-6 bg-[#1A1B1D] border-b border-[#313337] flex items-center justify-between gap-3 pt-safe">
        <div className="min-w-0 flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-[#2563EB]/15 border border-[#8AB4F8]/40 text-[#8AB4F8] flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-extrabold text-[#EAECEF] truncate">
              برومبتات استخراج الأسئلة والامتحانات
            </h2>
            <p className="text-[11px] text-[#A6ABB2] truncate">
              أدخلي البيانات المطلوبة ثم انسخي البرومبت وأرفقي معه ملف PDF أو الصور
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق البرومبتات"
          className="w-11 h-11 rounded-xl bg-[#202124] border border-[#313337] hover:border-[#8AB4F8] text-[#EAECEF] flex items-center justify-center cursor-pointer shrink-0"
        >
          <X className="w-5 h-5" />
        </button>
      </header>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5">
        <div className="max-w-3xl mx-auto space-y-5 pb-10">
          {/* 1. Mode Selector */}
          <section className="space-y-2.5">
            <p className="text-xs font-extrabold text-[#8AB4F8]">1. اختاري نوع المطلوب</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => setMode('lesson_quiz')}
                className={`min-h-[60px] p-3.5 rounded-2xl border text-right flex items-center gap-3 cursor-pointer transition-colors ${
                  mode === 'lesson_quiz'
                    ? 'bg-[#2563EB]/15 border-[#8AB4F8] text-[#EAECEF]'
                    : 'bg-[#1A1B1D] border-[#313337] text-[#A6ABB2] hover:border-[#8AB4F8]/50'
                }`}
              >
                <BookOpen className="w-5 h-5 text-[#8AB4F8] shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-extrabold">أسئلة بعد درس</p>
                  <p className="text-[11px] text-[#787D85] truncate">استخراج أسئلة درس</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setMode('comprehensive_exam')}
                className={`min-h-[60px] p-3.5 rounded-2xl border text-right flex items-center gap-3 cursor-pointer transition-colors ${
                  mode === 'comprehensive_exam'
                    ? 'bg-[#2563EB]/15 border-[#8AB4F8] text-[#EAECEF]'
                    : 'bg-[#1A1B1D] border-[#313337] text-[#A6ABB2] hover:border-[#8AB4F8]/50'
                }`}
              >
                <ClipboardList className="w-5 h-5 text-[#34D399] shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-extrabold">امتحان</p>
                  <p className="text-[11px] text-[#787D85] truncate">تحديد الصف والنطاق والمدة</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setMode('question_bank')}
                className={`min-h-[60px] p-3.5 rounded-2xl border text-right flex items-center gap-3 cursor-pointer transition-colors ${
                  mode === 'question_bank'
                    ? 'bg-[#2563EB]/15 border-[#8AB4F8] text-[#EAECEF]'
                    : 'bg-[#1A1B1D] border-[#313337] text-[#A6ABB2] hover:border-[#8AB4F8]/50'
                }`}
              >
                <Database className="w-5 h-5 text-[#FBBF24] shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-extrabold">بنك الأسئلة</p>
                  <p className="text-[11px] text-[#787D85] truncate">درس / باب / منهج كامل</p>
                </div>
              </button>
            </div>
          </section>

          {/* 2. Target Metadata Inputs */}
          {mode === 'lesson_quiz' && (
            <section className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-4 sm:p-5 space-y-3.5">
              <p className="text-xs font-extrabold text-[#8AB4F8]">2. بيانات الدرس</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">
                    الصف الدراسي
                  </label>
                  <AdminSelect
                    value={lessonGrade}
                    onChange={(e) => setLessonGrade(e.target.value as GradeName)}
                  >
                    {GRADE_DESCRIPTORS.map((g) => (
                      <option key={g.name} value={g.name}>
                        {g.name}
                      </option>
                    ))}
                  </AdminSelect>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">
                    مستوى الأسئلة
                  </label>
                  <AdminSelect
                    value={lessonDifficulty}
                    onChange={(e) =>
                      setLessonDifficulty(e.target.value as DifficultyLevel | 'mixed')
                    }
                  >
                    <option value="mixed">حسب المصدر (مختلط)</option>
                    <option value="easy">سهل</option>
                    <option value="medium">متوسط</option>
                    <option value="hard">صعب</option>
                  </AdminSelect>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">
                    رقم الباب
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={lessonChapter}
                    onChange={(e) =>
                      setLessonChapter(Math.max(1, Math.min(30, Number(e.target.value) || 1)))
                    }
                    className={`${ADMIN_INPUT_CLASS} font-mono-tech`}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">
                    رقم الدرس
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={lessonNum}
                    onChange={(e) =>
                      setLessonNum(Math.max(1, Math.min(50, Number(e.target.value) || 1)))
                    }
                    className={`${ADMIN_INPUT_CLASS} font-mono-tech`}
                  />
                </div>
              </div>
            </section>
          )}

          {mode === 'comprehensive_exam' && (
            <section className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-4 sm:p-5 space-y-3.5">
              <p className="text-xs font-extrabold text-[#34D399]">2. بيانات الامتحان</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">
                    عنوان الامتحان
                  </label>
                  <input
                    type="text"
                    value={examTitle}
                    onChange={(e) => setExamTitle(e.target.value)}
                    placeholder="مثال: امتحان شامل على الباب الأول — العناصر الانتقالية"
                    className={ADMIN_INPUT_CLASS}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">
                    الصف الدراسي
                  </label>
                  <AdminSelect
                    value={examGrade}
                    onChange={(e) => setExamGrade(e.target.value as GradeName)}
                  >
                    {GRADE_DESCRIPTORS.map((g) => (
                      <option key={g.name} value={g.name}>
                        {g.name}
                      </option>
                    ))}
                  </AdminSelect>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">
                    نطاق الامتحان
                  </label>
                  <AdminSelect
                    value={examScope}
                    onChange={(e) => setExamScope(e.target.value as ExamScopeType)}
                  >
                    <option value="chapter">امتحان باب</option>
                    <option value="multi_chapter">عدة أبواب</option>
                    <option value="full_curriculum">المنهج كاملاً</option>
                  </AdminSelect>
                </div>

                {examScope !== 'full_curriculum' && (
                  <div>
                    <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">
                      رقم الباب
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={examChapter}
                      onChange={(e) =>
                        setExamChapter(Math.max(1, Math.min(30, Number(e.target.value) || 1)))
                      }
                      className={`${ADMIN_INPUT_CLASS} font-mono-tech`}
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">
                    المدة (بالدقائق)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={240}
                    value={examDuration}
                    onChange={(e) =>
                      setExamDuration(Math.max(5, Math.min(240, Number(e.target.value) || 30)))
                    }
                    className={`${ADMIN_INPUT_CLASS} font-mono-tech`}
                  />
                </div>

                <div className={examScope === 'full_curriculum' ? 'sm:col-span-2' : ''}>
                  <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">
                    حالة الوصول
                  </label>
                  <AdminSelect
                    value={examAccess}
                    onChange={(e) => setExamAccess(e.target.value as AccessType)}
                  >
                    <option value="free">مجاني</option>
                    <option value="paid">يحتاج كود</option>
                  </AdminSelect>
                </div>
              </div>
            </section>
          )}

          {mode === 'question_bank' && (
            <section className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-4 sm:p-5 space-y-4">
              <p className="text-xs font-extrabold text-[#FBBF24]">
                2. بيانات بنك الأسئلة
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">
                    الصف الدراسي
                  </label>
                  <AdminSelect
                    value={bankGrade}
                    onChange={(e) => setBankGrade(e.target.value as GradeName)}
                  >
                    {GRADE_DESCRIPTORS.map((g) => (
                      <option key={g.name} value={g.name}>
                        {g.name}
                      </option>
                    ))}
                  </AdminSelect>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">
                    مستوى الأسئلة
                  </label>
                  <AdminSelect
                    value={bankDifficulty}
                    onChange={(e) =>
                      setBankDifficulty(e.target.value as DifficultyLevel | 'mixed')
                    }
                  >
                    <option value="mixed">حسب المصدر (مختلط)</option>
                    <option value="easy">سهل</option>
                    <option value="medium">متوسط</option>
                    <option value="hard">صعب</option>
                  </AdminSelect>
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-bold text-[#A6ABB2]">النطاق في البنك</label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    { id: 'lesson', label: 'على درس محدد' },
                    { id: 'chapter', label: 'على باب كامل' },
                    { id: 'curriculum', label: 'على المنهج كله' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setBankCoverage(opt.id as BankPromptCoverage)}
                      className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                        bankCoverage === opt.id
                          ? 'bg-[#2563EB] border-[#8AB4F8] text-white'
                          : 'bg-[#202124] border-[#313337] text-[#A6ABB2] hover:text-[#EAECEF]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {bankCoverage !== 'curriculum' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">
                      رقم الباب / الفصل
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={bankChapter}
                      onChange={(e) =>
                        setBankChapter(Math.max(1, Math.min(30, Number(e.target.value) || 1)))
                      }
                      className={`${ADMIN_INPUT_CLASS} font-mono-tech`}
                    />
                  </div>

                  {bankCoverage === 'lesson' && (
                    <div>
                      <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">
                        رقم الدرس
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={bankLesson}
                        onChange={(e) =>
                          setBankLesson(Math.max(1, Math.min(50, Number(e.target.value) || 1)))
                        }
                        className={`${ADMIN_INPUT_CLASS} font-mono-tech`}
                      />
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* 3. Hidden Prompt Text — Professional Copy Button Only */}
          <section className="bg-[#1A1B1D] border border-[#8AB4F8]/35 rounded-2xl p-5 space-y-4">
            <div className="space-y-1">
              <p className="text-sm font-extrabold text-[#EAECEF]">
                البرومبت جاهز للنسخ والتنفيذ
              </p>
              <p className="text-xs text-[#A6ABB2] leading-relaxed">
                مضبوط لاستخراج الأسئلة حصرياً من الصور أو ملفات PDF المرفقة بدون تأليف أسئلة خارجية وبنفس صيغة الرفع المباشر.
              </p>
            </div>

            <button
              type="button"
              onClick={handleCopyPrompt}
              className={`w-full min-h-[52px] px-6 py-3 rounded-2xl text-sm font-extrabold inline-flex items-center justify-center gap-2.5 cursor-pointer transition-all shadow-lg ${
                copied
                  ? 'bg-[#34D399] text-[#0F172A]'
                  : 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white'
              }`}
            >
              {copied ? (
                <>
                  <Check className="w-5 h-5 shrink-0" />
                  <span>تم نسخ البرومبت بنجاح</span>
                </>
              ) : (
                <>
                  <Copy className="w-5 h-5 shrink-0" />
                  <span>نسخ البرومبت</span>
                </>
              )}
            </button>
          </section>
        </div>
      </div>
    </div>
  );
};
