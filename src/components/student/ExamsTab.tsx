import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  FileCode2,
  KeyRound,
  Layers,
  Lock,
  Play,
  Trophy,
  Unlock,
} from 'lucide-react';
import {
  ExamAttemptResult,
  ExamsSubViewId,
  HtmlExamItem,
  StudentExamView,
  StudentHomePayload,
  StudentProfile,
  StudentQuestionsHubPayload,
} from '../../types/platform';
import {
  computeRemainingExamSeconds,
  loadExamSessionsMap,
  SavedExamSession,
} from '../../utils/sessionStorage';
import { StyledSelect } from '../ui/StyledSelect';
import { ExamRunnerPanel, SandboxedHtmlViewer } from './ExamRunnerPanel';
import { SubNavChips } from './SubNavChips';

interface ExamsTabProps {
  student: StudentProfile;
  view: ExamsSubViewId;
  homeData: StudentHomePayload;
  questionsData: StudentQuestionsHubPayload;
  activeExamTrigger: StudentExamView | null;
  onSelectView: (view: ExamsSubViewId) => void;
  onClearExamTrigger: () => void;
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
  onRequestCode: (label: string) => void;
  onShowToast?: (msg: string, variant?: 'success' | 'warning' | 'error') => void;
}

const SUB_TABS: {
  id: ExamsSubViewId;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'comprehensive', label: 'الشاملة', Icon: Layers },
  { id: 'results', label: 'نتائجي', Icon: Trophy },
];

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, seconds);
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const ExamsTab: React.FC<ExamsTabProps> = ({
  student,
  view,
  homeData,
  questionsData,
  activeExamTrigger,
  onSelectView,
  onClearExamTrigger,
  onSubmitExam,
  onRequestCode,
  onShowToast,
}) => {
  const [runningExam, setRunningExam] = useState<StudentExamView | null>(null);
  const [activeHtmlView, setActiveHtmlView] = useState<{
    title: string;
    htmlCode: string;
  } | null>(null);
  const [expandedResultId, setExpandedResultId] = useState<string | null>(null);
  const [compScopeFilter, setCompScopeFilter] = useState<
    'all' | StudentExamView['scope'] | 'html'
  >('all');
  const [compStatusFilter, setCompStatusFilter] = useState<'all' | 'unlocked' | 'locked'>('all');

  const [sessionsMap, setSessionsMap] = useState<Record<string, SavedExamSession>>(() =>
    loadExamSessionsMap(student.id)
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const refreshSessions = useCallback(() => {
    setSessionsMap(loadExamSessionsMap(student.id));
    setNowMs(Date.now());
  }, [student.id]);

  useEffect(() => {
    refreshSessions();
    const handleEvent = () => refreshSessions();
    window.addEventListener('gehad:exam-sessions-updated', handleEvent);
    return () => window.removeEventListener('gehad:exam-sessions-updated', handleEvent);
  }, [refreshSessions]);

  // Live countdown tick for resume banners while sessions exist
  const hasSavedSessions = Object.keys(sessionsMap).length > 0;
  useEffect(() => {
    if (!hasSavedSessions || runningExam) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [hasSavedSessions, runningExam]);

  useEffect(() => {
    if (activeExamTrigger) {
      setActiveHtmlView(null);
      setRunningExam(activeExamTrigger);
      onClearExamTrigger();
    }
  }, [activeExamTrigger, onClearExamTrigger]);

  useEffect(() => {
    if (!activeExamTrigger) {
      setRunningExam(null);
      setActiveHtmlView(null);
    }
  }, [view, activeExamTrigger]);

  if (runningExam) {
    return (
      <ExamRunnerPanel
        student={student}
        exam={runningExam}
        onBack={() => {
          setRunningExam(null);
          refreshSessions();
        }}
        onSubmitExam={onSubmitExam}
        onShowToast={onShowToast}
        onSessionChanged={refreshSessions}
      />
    );
  }

  if (activeHtmlView) {
    return (
      <SandboxedHtmlViewer
        title={activeHtmlView.title}
        htmlCode={activeHtmlView.htmlCode}
        onBack={() => setActiveHtmlView(null)}
      />
    );
  }

  const scopeLabel = (scope: StudentExamView['scope']) => {
    if (scope === 'full_curriculum') return 'المنهج كاملاً';
    if (scope === 'multi_chapter') return 'عدة أبواب';
    if (scope === 'chapter') return 'امتحان باب';
    return 'اختبار درس';
  };

  // Find active incomplete official exams (deduplicated by exam id)
  const allOfficialExamsMap = new Map<string, StudentExamView>();
  for (const ex of [...homeData.upcomingExams, ...questionsData.comprehensiveExams]) {
    if (!allOfficialExamsMap.has(ex.id)) {
      allOfficialExamsMap.set(ex.id, ex);
    }
  }
  const allOfficialExams: StudentExamView[] = Array.from(allOfficialExamsMap.values());
  const activeIncompleteEntries = allOfficialExams
    .map((ex) => {
      const session = sessionsMap[ex.id];
      if (!session || !ex.unlocked) return null;
      const rem = computeRemainingExamSeconds(session, nowMs);
      if (rem <= 0) return null;
      return { exam: ex, session, remainingSeconds: rem };
    })
    .filter(
      (
        item
      ): item is {
        exam: StudentExamView;
        session: SavedExamSession;
        remainingSeconds: number;
      } => Boolean(item)
    );

  return (
    <div className="space-y-5">
      {/* Shared Sticky Single-Row Sub-Navigation: الشاملة · نتائجي */}
      <SubNavChips
        items={SUB_TABS}
        activeId={view}
        ariaLabel="أقسام الامتحانات"
        onSelect={onSelectView}
      />

      {/* Resume Banner for Active Incomplete Official Exams (NO restart-from-scratch button!) */}
      {view === 'comprehensive' &&
        activeIncompleteEntries.length > 0 && (
          <div className="space-y-3">
            {activeIncompleteEntries.map(({ exam, session, remainingSeconds }) => (
              <div
                key={exam.id}
                className="bg-[#202124] border border-[#8AB4F8]/60 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <p className="text-sm font-bold text-[#EAECEF]">
                    عندك جلسة سابقة لم تكتمل: {exam.title} (سؤال{' '}
                    {Math.min(session.currentQuestionIndex + 1, Math.max(1, exam.questionCount))} من{' '}
                    {exam.questionCount})
                  </p>
                  <p className="text-xs text-[#8AB4F8] font-mono-tech tabular-nums inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    <span>الوقت المتبقي الفعلي:</span>
                    <span dir="ltr">{formatCountdown(remainingSeconds)}</span>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setRunningExam(exam)}
                  className="min-h-[44px] px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold shrink-0 cursor-pointer"
                >
                  أكمل من حيث توقفت
                </button>
              </div>
            ))}
          </div>
        )}

      {/* 1. الشاملة والمؤقتة (بما فيها امتحانات HTML) */}
      {view === 'comprehensive' && (() => {
        const filteredComprehensive = questionsData.comprehensiveExams.filter((ex) => {
          if (compScopeFilter === 'html') return false;
          if (compScopeFilter !== 'all' && ex.scope !== compScopeFilter) return false;
          if (compStatusFilter === 'unlocked' && !ex.unlocked) return false;
          if (compStatusFilter === 'locked' && ex.unlocked) return false;
          return true;
        });

        const filteredHtmlExams = questionsData.htmlExams.filter((ex) => {
          if (compScopeFilter !== 'all' && compScopeFilter !== 'html') return false;
          if (compStatusFilter === 'unlocked' && !ex.unlocked) return false;
          if (compStatusFilter === 'locked' && ex.unlocked) return false;
          return true;
        });

        const totalAvailable = questionsData.comprehensiveExams.length + questionsData.htmlExams.length;
        const totalFiltered = filteredComprehensive.length + filteredHtmlExams.length;

        return (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base sm:text-lg font-extrabold text-[#EAECEF]">
              الامتحانات الشاملة والمؤقتة
            </h2>
            <span className="text-xs text-[#787D85] tabular-nums">
              {totalFiltered} امتحان
            </span>
          </div>

          {totalAvailable > 0 && (() => {
            const scopeOptions: { value: string; label: string }[] = [
              { value: 'all', label: 'جميع الامتحانات' },
            ];
            if (questionsData.comprehensiveExams.some((ex) => ex.scope === 'full_curriculum')) {
              scopeOptions.push({ value: 'full_curriculum', label: 'المنهج كاملاً' });
            }
            if (questionsData.comprehensiveExams.some((ex) => ex.scope === 'multi_chapter')) {
              scopeOptions.push({ value: 'multi_chapter', label: 'عدة أبواب' });
            }
            if (questionsData.comprehensiveExams.some((ex) => ex.scope === 'chapter')) {
              scopeOptions.push({ value: 'chapter', label: 'امتحان باب' });
            }
            if (questionsData.comprehensiveExams.some((ex) => ex.scope === 'lesson')) {
              scopeOptions.push({ value: 'lesson', label: 'اختبار درس' });
            }
            if (questionsData.htmlExams.length > 0) {
              scopeOptions.push({ value: 'html', label: 'امتحانات HTML تفاعلية' });
            }
            const safeScopeValue = scopeOptions.some((o) => o.value === compScopeFilter)
              ? compScopeFilter
              : 'all';

            return (
            <div className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <StyledSelect
                id="compExamsScopeFilter"
                label="نوع ونطاق الامتحان"
                value={safeScopeValue}
                onChange={(val) =>
                  setCompScopeFilter(val as 'all' | StudentExamView['scope'] | 'html')
                }
                options={scopeOptions}
              />

              <StyledSelect
                id="compExamsStatusFilter"
                label="حالة الإتاحة"
                value={compStatusFilter}
                onChange={(val) => setCompStatusFilter(val as 'all' | 'unlocked' | 'locked')}
                options={[
                  { value: 'all', label: 'الكل (المتاح والمدفوع)' },
                  { value: 'unlocked', label: 'المتاح والمفعّل فقط' },
                  { value: 'locked', label: 'يحتاج تفعيل كود' },
                ]}
              />
            </div>
            );
          })()}

          {totalAvailable === 0 ? (
            <div className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-8 text-center space-y-2">
              <p className="text-sm font-bold text-[#EAECEF]">
                لا توجد امتحانات منشورة حالياً لصف {student.grade}.
              </p>
              <p className="text-xs text-[#A6ABB2]">
                ستظهر هنا الامتحانات الشاملة والجزئية فور إضافتها من المعلمة.
              </p>
            </div>
          ) : totalFiltered === 0 ? (
            <div className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs sm:text-sm text-[#A6ABB2]">
                لا توجد امتحانات مطابقة للتصفية المختارة.
              </p>
              <button
                type="button"
                onClick={() => {
                  setCompScopeFilter('all');
                  setCompStatusFilter('all');
                }}
                className="min-h-[44px] px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold cursor-pointer shrink-0"
              >
                عرض جميع الامتحانات
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredComprehensive.map((ex) => {
                const inProgress = sessionsMap[ex.id];
                const remSec = inProgress ? computeRemainingExamSeconds(inProgress, nowMs) : 0;
                const hasActiveSession = Boolean(inProgress && remSec > 0);

                return (
                  <article
                    key={ex.id}
                    className="bg-[#202124] border border-[#313337] rounded-2xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[#A6ABB2] tabular-nums">
                          {scopeLabel(ex.scope)} · {ex.questionCount} سؤال · {ex.durationMin} دقيقة
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 font-bold ${
                            ex.completedAttempt || ex.unlocked
                              ? 'text-[#34D399]'
                              : 'text-[#FBBF24]'
                          }`}
                        >
                          {ex.completedAttempt ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>مكتمل</span>
                            </>
                          ) : ex.unlocked ? (
                            <>
                              <Unlock className="w-3.5 h-3.5" />
                              <span>{ex.access === 'free' ? 'مجاني' : 'متاح'}</span>
                            </>
                          ) : (
                            <>
                              <Lock className="w-3.5 h-3.5" />
                              <span>مدفوع</span>
                            </>
                          )}
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-[#EAECEF]">{ex.title}</h3>
                      {ex.completedAttempt && (
                        <p className="text-xs text-[#34D399] tabular-nums">
                          آخر درجة: {ex.completedAttempt.score}/{ex.completedAttempt.total} (
                          {ex.completedAttempt.percentage}%)
                        </p>
                      )}
                    </div>

                    {ex.unlocked ? (
                      <button
                        type="button"
                        onClick={() => setRunningExam(ex)}
                        className="w-full min-h-[44px] px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>
                          {hasActiveSession
                            ? `أكمل من حيث توقفت (${formatCountdown(remSec)})`
                            : ex.completedAttempt
                            ? 'إعادة الامتحان'
                            : 'ابدأ'}
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onRequestCode(ex.title)}
                        className="w-full min-h-[44px] px-4 rounded-xl bg-[#282A2D] border border-[#313337] hover:border-[#8AB4F8] text-xs font-bold text-[#EAECEF] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5 text-[#8AB4F8]" />
                        <span>أدخل كود</span>
                      </button>
                    )}
                  </article>
                );
              })}

              {filteredHtmlExams.map((ex: HtmlExamItem & { unlocked: boolean }) => (
                <article
                  key={ex.id}
                  className="bg-[#202124] border border-[#8AB4F8]/40 rounded-2xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#8AB4F8] inline-flex items-center gap-1 font-semibold">
                        <FileCode2 className="w-3.5 h-3.5" />
                        <span>امتحان HTML تفاعلي</span>
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 font-bold ${
                          ex.unlocked ? 'text-[#34D399]' : 'text-[#FBBF24]'
                        }`}
                      >
                        {ex.unlocked ? (
                          <>
                            <Unlock className="w-3.5 h-3.5" />
                            <span>{ex.access === 'free' ? 'مجاني' : 'متاح'}</span>
                          </>
                        ) : (
                          <>
                            <Lock className="w-3.5 h-3.5" />
                            <span>مدفوع</span>
                          </>
                        )}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-[#EAECEF]">{ex.title}</h3>
                  </div>

                  {ex.unlocked ? (
                    <button
                      type="button"
                      onClick={() =>
                        setActiveHtmlView({ title: ex.title, htmlCode: ex.htmlCode })
                      }
                      className="w-full min-h-[44px] px-4 rounded-xl bg-[#282A2D] border border-[#8AB4F8] text-[#8AB4F8] text-xs font-bold cursor-pointer"
                    >
                      فتح الامتحان التفاعلي
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onRequestCode(ex.title)}
                      className="w-full min-h-[44px] px-4 rounded-xl bg-[#282A2D] border border-[#313337] hover:border-[#8AB4F8] text-[#EAECEF] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5 text-[#8AB4F8]" />
                      <span>أدخل كود</span>
                    </button>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
        );
      })()}

      {/* 3. نتائجي */}
      {view === 'results' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base sm:text-lg font-extrabold text-[#EAECEF]">نتائجي</h2>
            <span className="text-xs text-[#34D399] font-semibold tabular-nums">
              {questionsData.examResults.length} نتيجة
            </span>
          </div>

          {questionsData.examResults.length === 0 ? (
            <div className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-8 text-center space-y-3">
              <p className="text-sm font-bold text-[#EAECEF]">
                لم تكمل أي امتحان بعد.
              </p>
              <p className="text-xs text-[#A6ABB2]">
                ستظهر هنا درجاتك، النسبة المئوية، مدة الحل، ومستوى الأداء مع مراجعة الإجابات.
              </p>
              <button
                type="button"
                onClick={() => onSelectView('comprehensive')}
                className="min-h-[44px] px-5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold cursor-pointer"
              >
                ابدأ امتحاناً الآن
              </button>
            </div>
          ) : (
            <div className="space-y-3.5">
              {questionsData.examResults.map((res) => {
                const expanded = expandedResultId === res.id;
                const mins = Math.floor(res.durationSec / 60);
                const secs = res.durationSec % 60;
                return (
                  <article
                    key={res.id}
                    className="bg-[#202124] border border-[#313337] rounded-2xl p-5 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm sm:text-base font-bold text-[#EAECEF]">
                          {res.examTitle}
                        </h3>
                        <p className="text-xs text-[#A6ABB2] mt-1 tabular-nums">
                          {res.submittedAt} · المدة: {mins}د {secs}ث · المستوى:{' '}
                          <strong className="text-[#8AB4F8]">{res.performanceLevel}</strong>
                        </p>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-lg font-extrabold text-[#34D399] font-mono-tech tabular-nums">
                          {res.score}/{res.total} ({res.percentage}%)
                        </span>
                        <button
                          type="button"
                          onClick={() => setExpandedResultId(expanded ? null : res.id)}
                          className="min-h-[44px] px-3.5 rounded-xl bg-[#282A2D] border border-[#313337] hover:border-[#8AB4F8] text-xs font-bold text-[#EAECEF] cursor-pointer"
                        >
                          {expanded ? 'إخفاء الإجابات' : 'مراجعة الإجابات'}
                        </button>
                      </div>
                    </div>

                    {expanded && (
                      <div className="pt-3 border-t border-[#313337] space-y-2.5">
                        {res.answersDetail.map((ans, idx) => (
                          <div
                            key={idx}
                            className="bg-[#1A1B1D] border border-[#313337] rounded-xl p-3.5 text-xs space-y-1"
                          >
                            <p className="font-bold text-[#EAECEF]">
                              {idx + 1}. {ans.questionText}
                            </p>
                            <p className={ans.isCorrect ? 'text-[#34D399]' : 'text-[#F87171]'}>
                              إجابتك: {ans.selectedText}{' '}
                              {!ans.isCorrect && `· الصحيح: ${ans.correctText}`}
                            </p>
                            <p className="text-[#A6ABB2]">{ans.exp}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
