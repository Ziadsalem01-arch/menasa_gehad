import React, { useMemo } from 'react';
import {
  ArrowLeft,
  Award,
  Bell,
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  Clock,
  FlaskConical,
  Play,
  RotateCcw,
  Trophy,
} from 'lucide-react';
import { isAnnouncementActive } from '../../data/defaults';
import { StudentHomePayload } from '../../types/platform';

interface HomeTabProps {
  data: StudentHomePayload;
  onOpenLesson: (lessonKey: string, title: string, url: string) => void;
  onGoToAccount: () => void;
  onGoToLessons: () => void;
  onGoToLab: () => void;
  onGoToMistakes: () => void;
  onGoToExams: () => void;
  onGoToExamResults: () => void;
}

export const HomeTab: React.FC<HomeTabProps> = ({
  data,
  onOpenLesson,
  onGoToAccount,
  onGoToLessons,
  onGoToLab,
  onGoToMistakes,
  onGoToExams,
  onGoToExamResults,
}) => {
  const activeAnnouncements = useMemo(
    () => data.announcements.filter((ann) => isAnnouncementActive(ann)),
    [data.announcements]
  );

  const firstName = data.student.name.split(' ')[0] || data.student.name;
  const totalPoints = Number(data.ranking.points ?? data.student.points ?? 0);

  // Determine the lesson to open directly on "استكمال آخر درس" / "ابدأ أول درس"
  const lastLesson = data.progressSummary.lastLesson;
  const allLessonsFlat = useMemo(
    () => [...data.chapters.flatMap((ch) => ch.lessons), ...data.foundationLessons],
    [data.chapters, data.foundationLessons]
  );

  const firstUnlockedLesson = useMemo(
    () => allLessonsFlat.find((l) => l.unlocked) || null,
    [allLessonsFlat]
  );

  const handlePrimaryLessonAction = () => {
    if (lastLesson) {
      const lessonObj = allLessonsFlat.find((l) => l.key === lastLesson.lessonKey);
      if (lessonObj && lessonObj.unlocked) {
        onOpenLesson(lastLesson.lessonKey, lastLesson.title, lessonObj.url);
        return;
      }
      onGoToLessons();
      return;
    }

    if (firstUnlockedLesson) {
      onOpenLesson(
        firstUnlockedLesson.key,
        firstUnlockedLesson.title,
        firstUnlockedLesson.url
      );
      return;
    }

    onGoToLessons();
  };

  // Nearest upcoming exam shortcut
  const nearestExam = data.upcomingExams[0] || null;

  return (
    <div id="home-top" className="space-y-4 sm:space-y-5">
      {/* 1. الترحيب واستكمال الدرس (مضبوط للهاتف) */}
      <section className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
        <div className="space-y-1 min-w-0">
          <h2 className="text-lg sm:text-xl font-extrabold text-[#EAECEF] truncate">
            أهلاً يا {firstName}
          </h2>
          <p className="text-xs sm:text-sm text-[#A6ABB2] flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{data.student.gov}</span>
            <span className="text-[#787D85]">·</span>
            <span className="text-[#8AB4F8] font-bold">{data.student.grade}</span>
          </p>
        </div>

        <button
          type="button"
          onClick={handlePrimaryLessonAction}
          className="w-full sm:w-auto min-h-[48px] px-5 py-3 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer shrink-0 whitespace-nowrap transition-colors"
        >
          <Play className="w-4 h-4 fill-current shrink-0" />
          <span>{lastLesson ? 'استكمال آخر درس' : 'ابدأ أول درس'}</span>
        </button>
      </section>

      {/* 2. بطاقات الأرقام والتقدم بنفس أسلوب الرئيسية للأدمن */}
      <section aria-label="ملخص التقدم والأرقام" className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {/* نسبة الإنجاز ← الدروس */}
        <button
          type="button"
          onClick={onGoToLessons}
          className="text-right bg-[#202124] border border-[#313337] hover:border-[#8AB4F8] rounded-2xl p-4 space-y-2 cursor-pointer transition-colors"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#A6ABB2]">نسبة الإنجاز</span>
            <BookOpen className="w-4 h-4 text-[#8AB4F8] shrink-0" />
          </div>
          <p className="text-2xl font-extrabold text-[#8AB4F8] font-mono-tech tabular-nums leading-none">
            {data.progressSummary.overallCompletionPct}%
          </p>
          <p className="text-[11px] text-[#787D85] truncate tabular-nums">
            {data.progressSummary.completedLessonsCount} من {data.progressSummary.totalLessonsCount}{' '}
            درس
          </p>
        </button>

        {/* آخر نتيجة امتحان ← الامتحانات > نتائجي */}
        <button
          type="button"
          onClick={onGoToExamResults}
          className="text-right bg-[#202124] border border-[#313337] hover:border-[#34D399] rounded-2xl p-4 space-y-2 cursor-pointer transition-colors"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#A6ABB2]">آخر امتحان</span>
            <ClipboardCheck className="w-4 h-4 text-[#34D399] shrink-0" />
          </div>
          <p className="text-2xl font-extrabold text-[#34D399] font-mono-tech tabular-nums leading-none">
            {data.progressSummary.lastExamResult
              ? `${data.progressSummary.lastExamResult.percentage}%`
              : '—'}
          </p>
          <p className="text-[11px] text-[#787D85] truncate">
            {data.progressSummary.lastExamResult
              ? data.progressSummary.lastExamResult.examTitle
              : 'لم تؤدِ امتحاناً بعد'}
          </p>
        </button>

        {/* أسئلة للمراجعة ← التدريب > الأخطاء */}
        <button
          type="button"
          onClick={onGoToMistakes}
          className="text-right bg-[#202124] border border-[#313337] hover:border-[#FBBF24] rounded-2xl p-4 space-y-2 cursor-pointer transition-colors"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#A6ABB2]">للمراجعة</span>
            <RotateCcw className="w-4 h-4 text-[#FBBF24] shrink-0" />
          </div>
          <p className="text-2xl font-extrabold text-[#FBBF24] font-mono-tech tabular-nums leading-none">
            {data.progressSummary.wrongQuestionsCount}
          </p>
          <p className="text-[11px] text-[#787D85] truncate">مراجعة الأخطاء</p>
        </button>

        {/* النقاط واللقب ← حسابي */}
        <button
          type="button"
          onClick={onGoToAccount}
          className="text-right bg-[#202124] border border-[#313337] hover:border-[#34D399] rounded-2xl p-4 space-y-2 cursor-pointer transition-colors"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#A6ABB2]">النقاط</span>
            <Trophy className="w-4 h-4 text-[#34D399] shrink-0" />
          </div>
          <p className="text-2xl font-extrabold text-[#34D399] font-mono-tech tabular-nums leading-none">
            {totalPoints.toLocaleString('en-US')}
          </p>
          <p className="text-[11px] text-[#787D85] truncate">{data.ranking.titleLabel}</p>
        </button>
      </section>

      {/* 3. إعلانات وإشعارات المعلمة */}
      {activeAnnouncements.length > 0 && (
        <section id="home-announcements" className="scroll-mt-20 space-y-2.5">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#8AB4F8] shrink-0" />
            <h3 className="text-sm sm:text-base font-extrabold text-[#EAECEF]">إعلانات المعلمة</h3>
          </div>

          <div className="space-y-2.5">
            {activeAnnouncements.map((ann) => {
              const expiryLabel = ann.expiresAtIso
                ? new Date(ann.expiresAtIso).toLocaleString('ar-EG', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })
                : null;
              return (
                <article
                  key={ann.id}
                  className="bg-[#1A1B1D] border border-[#8AB4F8]/35 rounded-2xl p-4 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-[#8AB4F8] inline-flex items-center gap-1.5">
                      <Award className="w-4 h-4 shrink-0" />
                      <span>{ann.title}</span>
                    </span>
                    <span className="text-[#787D85] inline-flex items-center gap-1 tabular-nums">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>{ann.publishedAt}</span>
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-[#A6ABB2] leading-relaxed">{ann.body}</p>
                  {expiryLabel && (
                    <p className="text-[11px] text-[#787D85]">صالح حتى: {expiryLabel}</p>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* 4. امتحان متاح الآن */}
      {nearestExam && (
        <section className="space-y-2.5">
          <div className="flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-[#8AB4F8] shrink-0" />
            <h3 className="text-sm sm:text-base font-extrabold text-[#EAECEF]">امتحان متاح الآن</h3>
          </div>

          <button
            type="button"
            onClick={onGoToExams}
            className="w-full min-h-[72px] text-right bg-[#1A1B1D] border border-[#313337] hover:border-[#8AB4F8] rounded-2xl p-4 flex items-center justify-between gap-3 cursor-pointer transition-colors group"
          >
            <div className="min-w-0 space-y-1">
              <p className="text-xs font-semibold text-[#8AB4F8] truncate">
                {nearestExam.scheduledAt || 'متاح الآن'}
              </p>
              <h4 className="text-sm font-bold text-[#EAECEF] truncate">{nearestExam.title}</h4>
              <p className="text-xs text-[#787D85] tabular-nums">
                {nearestExam.questionCount} سؤال · {nearestExam.durationMin} دقيقة
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-bold text-[#8AB4F8] shrink-0 whitespace-nowrap">
              <span>الامتحانات</span>
              <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" />
            </span>
          </button>
        </section>
      )}

      {/* 5. اختصار المعمل الافتراضي ← التعلّم > أدوات المعمل */}
      <button
        type="button"
        onClick={onGoToLab}
        className="w-full min-h-[68px] text-right bg-[#1A1B1D] border border-[#313337] hover:border-[#8AB4F8] rounded-2xl p-4 flex items-center justify-between gap-3 cursor-pointer transition-colors group"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-[#202124] border border-[#313337] group-hover:border-[#8AB4F8]/60 flex items-center justify-center text-[#8AB4F8] shrink-0">
            <FlaskConical className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[#EAECEF] truncate">
              المعمل الافتراضي وأدوات الكيمياء
            </h3>
            <p className="text-xs text-[#A6ABB2] truncate mt-0.5">
              الجدول الدوري · التوزيع الإلكتروني · دليل الألوان
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 text-xs font-bold text-[#8AB4F8] shrink-0 whitespace-nowrap">
          <span>فتح</span>
          <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" />
        </span>
      </button>
    </div>
  );
};
