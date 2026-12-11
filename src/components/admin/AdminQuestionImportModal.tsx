import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  FileText,
  Lock,
  Sparkles,
  Target,
  Upload,
  XCircle,
} from 'lucide-react';
import { GradeName } from '../../types/platform';
import {
  ImportDestinationKind,
  ParsedQuestionDraft,
  parseQuestionsBatchText,
  QuestionImportAnalysis,
} from '../../utils/questionImportParser';
import { AdminButton, AdminSheetModal, AdminStatusBadge } from './AdminSharedUI';

export interface ImportDestinationConfig {
  kind: ImportDestinationKind;
  label: string;
  defaultGrade?: GradeName;
  defaultChapter?: number;
  defaultLesson?: number;
  lockGrade?: boolean;
  lockChapter?: boolean;
  lockLesson?: boolean;
  isLockedByAttempts?: boolean;
  lockedNotice?: string;
  maxAllowedQuestions?: number;
  existingQuestions: { q: string }[];
  submitLabelPrefix?: string;
  onSaveValidBatch: (drafts: ParsedQuestionDraft[]) => Promise<number | void> | number | void;
}

interface AdminQuestionImportModalProps {
  isOpen: boolean;
  destination: ImportDestinationConfig;
  onClose: () => void;
  onShowToast: (msg: string, variant?: 'success' | 'warning' | 'error') => void;
}

const MAX_IMPORT_QUESTIONS = 200;
const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

export const AdminQuestionImportModal: React.FC<AdminQuestionImportModalProps> = ({
  isOpen,
  destination,
  onClose,
  onShowToast,
}) => {
  const [inputMode, setInputMode] = useState<'paste' | 'file'>('paste');
  const [rawText, setRawText] = useState('');
  const [fileName, setFileName] = useState('');

  const [analysis, setAnalysis] = useState<QuestionImportAnalysis | null>(null);
  const [analyzedFingerprint, setAnalyzedFingerprint] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setInputMode('paste');
    setRawText('');
    setFileName('');
    setAnalysis(null);
    setAnalyzedFingerprint('');
  }, [isOpen, destination.kind, destination.label]);

  const maxLimit = destination.maxAllowedQuestions ?? MAX_IMPORT_QUESTIONS;
  const isExamMode = destination.kind === 'exam';

  const currentFingerprint = useMemo(
    () =>
      JSON.stringify({
        kind: destination.kind,
        rawText,
        existingCount: destination.existingQuestions.length,
      }),
    [destination.kind, rawText, destination.existingQuestions.length]
  );

  const isPreviewFresh = analysis !== null && analyzedFingerprint === currentFingerprint;

  const runAnalysis = (textToParse: string) => {
    const result = parseQuestionsBatchText(
      textToParse,
      {
        targetGrade: destination.defaultGrade ?? '',
        chapter: destination.defaultChapter ?? '',
        lesson: destination.defaultLesson ?? '',
        difficulty: '',
      },
      destination.existingQuestions,
      {
        ignoreLevel: isExamMode,
        lockGrade: destination.lockGrade,
        lockChapter: destination.lockChapter,
        lockLesson: destination.lockLesson,
        destinationName: destination.label,
      }
    );
    const nextFingerprint = JSON.stringify({
      kind: destination.kind,
      rawText: textToParse,
      existingCount: destination.existingQuestions.length,
    });
    setAnalysis(result);
    setAnalyzedFingerprint(nextFingerprint);
    return result;
  };

  const handleAnalyze = () => {
    if (!rawText.trim()) {
      onShowToast('يرجى لصق النص أو اختيار ملف .txt أولاً.', 'warning');
      return;
    }
    const result = runAnalysis(rawText);
    if (result.totalParsedCount === 0) {
      onShowToast('لم يتم العثور على أسئلة في النص.', 'warning');
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const content = String(ev.target?.result || '').replace(/^\uFEFF/, '');
      setRawText(content);
      const result = runAnalysis(content);
      if (result.totalParsedCount === 0) {
        onShowToast('لم يتم العثور على أسئلة في الملف المحدد.', 'warning');
      }
    };
    reader.readAsText(file, 'UTF-8');
  };

  const handleSaveValidOnly = async () => {
    if (destination.isLockedByAttempts) {
      onShowToast(
        destination.lockedNotice || 'لا يمكن إضافة أسئلة لأن طلاباً بدأوا هذا الامتحان.',
        'error'
      );
      return;
    }
    if (!rawText.trim()) {
      onShowToast('يرجى لصق النص أو رفع ملف .txt أولاً.', 'warning');
      return;
    }

    const activeAnalysis = isPreviewFresh && analysis ? analysis : runAnalysis(rawText);

    if (activeAnalysis.totalParsedCount > MAX_IMPORT_QUESTIONS) {
      onShowToast(`الحد الأقصى للإضافة ${MAX_IMPORT_QUESTIONS} سؤال في المرة الواحدة.`, 'error');
      return;
    }

    const validDrafts = activeAnalysis.items
      .filter((item) => item.status === 'valid' && item.question)
      .map((item) => item.question!);

    if (validDrafts.length === 0) {
      onShowToast('لا توجد أسئلة صالحة للحفظ — تأكدي من وجود الصف والبيانات في النص.', 'warning');
      return;
    }
    if (validDrafts.length > maxLimit) {
      onShowToast(`يتجاوز العدد الحد المسموح (${maxLimit} سؤال).`, 'error');
      return;
    }

    setSaving(true);
    try {
      await destination.onSaveValidBatch(validDrafts);
      setRawText('');
      setFileName('');
      setAnalysis(null);
      setAnalyzedFingerprint('');
      onClose();
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'تعذر حفظ الأسئلة.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const exceedsBatchLimit = Boolean(analysis && analysis.totalParsedCount > MAX_IMPORT_QUESTIONS);
  const exceedsDestinationLimit = Boolean(analysis && analysis.validCount > maxLimit);
  const canSave =
    !destination.isLockedByAttempts &&
    rawText.trim().length > 0 &&
    !exceedsBatchLimit &&
    !exceedsDestinationLimit &&
    !saving;

  const submitBase = destination.submitLabelPrefix || 'حفظ الأسئلة';

  return (
    <AdminSheetModal
      isOpen={isOpen}
      title={`إضافة أسئلة · ${destination.label}`}
      subtitle="اختاري رفع ملف .txt أو لصق النص (متضمناً الصف والباب والدرس)"
      onClose={onClose}
      submitLabel={
        analysis && isPreviewFresh ? `${submitBase} (${analysis.validCount})` : submitBase
      }
      onSubmit={handleSaveValidOnly}
      submitting={saving}
      submitDisabled={!canSave}
    >
      {/* Destination summary */}
      <div className="px-3.5 py-2.5 rounded-xl bg-[#2563EB]/12 border border-[#2563EB]/40 flex items-center justify-between gap-2 text-xs font-extrabold text-[#8AB4F8]">
        <span className="inline-flex items-center gap-2 min-w-0">
          <Target className="w-4 h-4 shrink-0" />
          <span className="truncate">الوجهة: {destination.label}</span>
        </span>
      </div>

      {destination.isLockedByAttempts && (
        <div className="p-3 rounded-xl bg-[#F87171]/15 border border-[#F87171]/45 text-xs font-bold text-[#F87171] flex items-center gap-2">
          <Lock className="w-4 h-4 shrink-0" />
          <span>
            {destination.lockedNotice ||
              'تم تعطيل الإضافة لأن هناك طلاباً بدأوا هذا الامتحان بالفعل.'}
          </span>
        </div>
      )}

      {!destination.isLockedByAttempts && maxLimit === 0 && (
        <div className="p-3 rounded-xl bg-[#FBBF24]/15 border border-[#FBBF24]/45 text-xs font-bold text-[#FBBF24] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>تم الوصول للحد الأقصى (200 سؤال) في هذه الوجهة.</span>
        </div>
      )}

      {/* Only Two Input Options: Paste Text OR Upload .txt File */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => setInputMode('paste')}
          className={`min-h-[46px] px-3.5 rounded-xl border text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
            inputMode === 'paste'
              ? 'bg-[#2563EB] border-[#8AB4F8] text-white'
              : 'bg-[#1A1B1D] border-[#313337] text-[#A6ABB2] hover:text-[#EAECEF]'
          }`}
        >
          <ClipboardPaste className="w-4 h-4 shrink-0" />
          <span>لصق النص</span>
        </button>

        <button
          type="button"
          onClick={() => setInputMode('file')}
          className={`min-h-[46px] px-3.5 rounded-xl border text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
            inputMode === 'file'
              ? 'bg-[#2563EB] border-[#8AB4F8] text-white'
              : 'bg-[#1A1B1D] border-[#313337] text-[#A6ABB2] hover:text-[#EAECEF]'
          }`}
        >
          <Upload className="w-4 h-4 shrink-0" />
          <span>رفع ملف .txt</span>
        </button>
      </div>

      {/* File Upload Dropzone */}
      {inputMode === 'file' && (
        <div className="p-4 rounded-2xl bg-[#1A1B1D] border border-dashed border-[#8AB4F8]/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <p className="text-xs font-bold text-[#EAECEF]">
              {fileName ? `الملف المحدد: ${fileName}` : 'اختاري ملف نصي بصيغة .txt'}
            </p>
            <p className="text-[11px] text-[#787D85]">
              يقرأ الصف والباب والدرس والأسئلة تلقائياً من الملف.
            </p>
          </div>
          <label className="min-h-[44px] px-4 rounded-xl bg-[#202124] border border-[#313337] hover:border-[#8AB4F8] text-xs font-bold text-[#EAECEF] inline-flex items-center justify-center gap-2 cursor-pointer shrink-0 whitespace-nowrap">
            <FileText className="w-4 h-4 text-[#8AB4F8]" />
            <span>اختيار ملف .txt</span>
            <input
              type="file"
              accept=".txt,text/plain"
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>
        </div>
      )}

      {/* Paste Textarea */}
      {inputMode === 'paste' && (
        <textarea
          rows={8}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder={`GRADE: الثالث الثانوي\nCHAPTER: 1\nLESSON: 1${isExamMode ? '' : '\nLEVEL: متوسط'}\n---\nQ: نص السؤال...\nA: الاختيار الأول\nB: الاختيار الثاني\nC: الاختيار الثالث\nD: الاختيار الرابع\nANSWER: B\nEXPLAIN: التفسير العلمي...`}
          className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1B1D] border border-[#313337] focus:border-[#8AB4F8] focus:outline-none text-xs sm:text-sm text-[#EAECEF] placeholder-[#787D85] leading-relaxed"
        />
      )}

      {/* Preview button when text is present */}
      {rawText.trim().length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <AdminButton
            variant="secondary"
            onClick={handleAnalyze}
            className="border-[#8AB4F8]/50 text-[#8AB4F8]"
          >
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>معاينة الأسئلة</span>
          </AdminButton>

          {analysis && !isPreviewFresh && (
            <span className="text-[11px] font-bold text-[#FBBF24]">
              تم تعديل النص — اضغطي «معاينة الأسئلة» للتحديث
            </span>
          )}
        </div>
      )}

      {/* Analysis Preview Results */}
      {analysis && (
        <div className="space-y-3 pt-3 border-t border-[#313337]">
          <div className="bg-[#1A1B1D] border border-[#313337] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold">
            <span className="text-[#EAECEF] tabular-nums">
              <span className="text-[#34D399]">{analysis.validCount} صالح</span>
              {' · '}
              <span className="text-[#F87171]">{analysis.errorCount} خطأ</span>
              {' · '}
              <span className="text-[#FBBF24]">{analysis.duplicateCount} مكرر</span>
            </span>
            <span className="text-[#787D85] font-mono-tech tabular-nums">
              الإجمالي: {analysis.totalParsedCount}/{MAX_IMPORT_QUESTIONS}
            </span>
          </div>

          {(exceedsBatchLimit || exceedsDestinationLimit) && (
            <div className="p-3 rounded-xl bg-[#F87171]/15 border border-[#F87171]/45 text-xs font-bold text-[#F87171] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                {exceedsBatchLimit
                  ? `الحد الأقصى للإضافة هو ${MAX_IMPORT_QUESTIONS} سؤال في المرة الواحدة.`
                  : `عدد الأسئلة الصالحة (${analysis.validCount}) يتجاوز السعة المتبقية (${maxLimit}).`}
              </span>
            </div>
          )}

          <div className="space-y-2.5 max-h-72 overflow-y-auto pr-0.5">
            {analysis.items.map((item) => (
              <div
                key={item.index}
                className={`p-3.5 rounded-xl border text-xs space-y-2 ${
                  item.status === 'valid'
                    ? 'bg-[#1A1B1D] border-[#34D399]/35'
                    : item.status === 'duplicate'
                    ? 'bg-[#1A1B1D] border-[#FBBF24]/35'
                    : 'bg-[#1A1B1D] border-[#F87171]/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    {item.status === 'valid' ? (
                      <CheckCircle2 className="w-4 h-4 text-[#34D399] shrink-0 mt-0.5" />
                    ) : item.status === 'duplicate' ? (
                      <AlertTriangle className="w-4 h-4 text-[#FBBF24] shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-4 h-4 text-[#F87171] shrink-0 mt-0.5" />
                    )}
                    <p className="font-bold text-[#EAECEF] whitespace-pre-line leading-relaxed">
                      #{item.index} — {item.question ? item.question.q : item.qPreview}
                    </p>
                  </div>

                  <AdminStatusBadge
                    tone={
                      item.status === 'valid'
                        ? 'green'
                        : item.status === 'duplicate'
                        ? 'yellow'
                        : 'red'
                    }
                    label={
                      item.status === 'valid'
                        ? 'صالح'
                        : item.status === 'duplicate'
                        ? 'مكرر'
                        : 'خطأ'
                    }
                  />
                </div>

                {item.question && (
                  <div className="space-y-2 pr-6">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {item.question.options.map((optText, optIdx) => {
                        const isCorrect = optIdx === item.question!.correct;
                        return (
                          <div
                            key={optIdx}
                            className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center justify-between gap-2 ${
                              isCorrect
                                ? 'bg-[#34D399]/15 border-[#34D399]/60 text-[#34D399] font-extrabold'
                                : 'bg-[#202124] border-[#313337] text-[#A6ABB2]'
                            }`}
                          >
                            <span className="min-w-0 break-words">
                              <strong className="font-mono-tech ml-1">
                                {OPTION_LETTERS[optIdx]}:
                              </strong>
                              {optText}
                            </span>
                            {isCorrect && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                          </div>
                        );
                      })}
                    </div>

                    <p className="text-[11px] text-[#787D85]">
                      {item.question.targetGrade} ·{' '}
                      {item.question.chapter === 0
                        ? 'على المنهج كله'
                        : item.question.lesson === 0
                        ? `الباب ${item.question.chapter} (كامل الباب)`
                        : `الباب ${item.question.chapter} · الدرس ${item.question.lesson}`}
                      {!isExamMode &&
                        ` · ${
                          item.question.difficulty === 'easy'
                            ? 'سهل'
                            : item.question.difficulty === 'hard'
                            ? 'صعب'
                            : 'متوسط'
                        }`}
                    </p>
                  </div>
                )}

                {item.status === 'duplicate' && item.duplicateReason && (
                  <p className="text-[11px] text-[#FBBF24] font-semibold pr-6">
                    {item.duplicateReason}
                  </p>
                )}

                {item.status === 'error' && item.errors.length > 0 && (
                  <p className="text-[11px] text-[#F87171] font-semibold pr-6">
                    {item.errors.join(' · ')}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </AdminSheetModal>
  );
};
