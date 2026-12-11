import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ExternalLink,
  FileText,
  FlaskConical,
  HelpCircle,
  KeyRound,
  Lock,
  Play,
  Sparkles,
  Unlock,
  Video,
} from 'lucide-react';
import { formatChapterLabel, isSafeHttpUrl } from '../../data/defaults';
import {
  LearnSubViewId,
  StudentHomePayload,
  StudentProfile,
  StudentTeacherHubPayload,
} from '../../types/platform';
import { StyledSelect } from '../ui/StyledSelect';
import { SubNavChips } from './SubNavChips';
import { VirtualLabSection } from './VirtualLabSection';

interface LearnTabProps {
  student: StudentProfile;
  view: LearnSubViewId;
  highlightedNoteId: string | null;
  homeData: StudentHomePayload;
  teacherData: StudentTeacherHubPayload;
  onSelectView: (view: LearnSubViewId) => void;
  onClearHighlightedNote: () => void;
  onOpenLesson: (lessonKey: string, title: string, url: string) => void;
  onOpenLessonQuiz?: (lessonKey: string, title: string) => void;
  onRequestCode: (label: string) => void;
}

interface UnlockedExplanationVideo {
  key: string;
  title: string;
  url: string;
  chapterFilterKey: string;
  chapterLabel: string;
  access: 'free' | 'code';
  completed: boolean;
  watchedPct: number;
  questionCount: number;
}

const SUB_TABS: {
  id: LearnSubViewId;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'lessons', label: 'دروس المنهج', Icon: BookOpen },
  { id: 'notes', label: 'المذكرات', Icon: FileText },
  { id: 'lab', label: 'أدوات المعمل', Icon: FlaskConical },
];

const NOTE_CATEGORY_LABEL: Record<'explanation' | 'homework' | 'revision', string> = {
  explanation: 'مذكرة شرح',
  homework: 'واجب وتدريبات',
  revision: 'مراجعة نهائية',
};

export const LearnTab: React.FC<LearnTabProps> = ({
  student,
  view,
  highlightedNoteId,
  homeData,
  teacherData,
  onSelectView,
  onClearHighlightedNote,
  onOpenLesson,
  onOpenLessonQuiz,
  onRequestCode,
}) => {
  const [videoChapterFilter, setVideoChapterFilter] = useState<string>('all');
  const [videoAccessFilter, setVideoAccessFilter] = useState<'all' | 'free' | 'code'>('all');
  const [noteChapterFilter, setNoteChapterFilter] = useState<string>('all');
  const [noteCatFilter, setNoteCatFilter] = useState<string>('all');

  useEffect(() => {
    if (view === 'notes' && highlightedNoteId) {
      const el = document.getElementById(`note-card-${highlightedNoteId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      const timer = window.setTimeout(() => onClearHighlightedNote(), 2800);
      return () => window.clearTimeout(timer);
    }
  }, [view, highlightedNoteId, onClearHighlightedNote]);

  // Collect all explanation videos unlocked for the student (curriculum chapters + foundation)
  const unlockedVideos = useMemo<UnlockedExplanationVideo[]>(() => {
    const seenKeys = new Set<string>();
    const items: UnlockedExplanationVideo[] = [];

    for (const chapter of homeData.chapters) {
      for (const lesson of chapter.lessons) {
        if (!lesson.unlocked || seenKeys.has(lesson.key)) continue;
        seenKeys.add(lesson.key);
        items.push({
          key: lesson.key,
          title: lesson.title,
          url: lesson.url,
          chapterFilterKey: String(chapter.chapterNum),
          chapterLabel: chapter.chapterName || formatChapterLabel(chapter.chapterNum),
          access: lesson.access === 'free' ? 'free' : 'code',
          completed: lesson.completed,
          watchedPct: lesson.watchedPct,
          questionCount: lesson.questionCount || 0,
        });
      }
    }

    for (const lesson of homeData.foundationLessons) {
      if (!lesson.unlocked || seenKeys.has(lesson.key)) continue;
      seenKeys.add(lesson.key);
      items.push({
        key: lesson.key,
        title: lesson.title,
        url: lesson.url,
        chapterFilterKey: 'found',
        chapterLabel: 'درس تأهيلي',
        access: lesson.access === 'free' ? 'free' : 'code',
        completed: lesson.completed,
        watchedPct: lesson.watchedPct,
        questionCount: lesson.questionCount || 0,
      });
    }

    return items;
  }, [homeData.chapters, homeData.foundationLessons]);

  const videoChapterOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of unlockedVideos) {
      if (!map.has(item.chapterFilterKey)) {
        map.set(item.chapterFilterKey, item.chapterLabel);
      }
    }
    return [
      { value: 'all', label: 'جميع الأبواب والتأهيل المفتوحة' },
      ...Array.from(map.entries()).map(([value, label]) => ({ value, label })),
    ];
  }, [unlockedVideos]);

  const filteredUnlockedVideos = useMemo(() => {
    return unlockedVideos.filter((v) => {
      if (videoChapterFilter !== 'all' && v.chapterFilterKey !== videoChapterFilter) return false;
      if (videoAccessFilter !== 'all' && v.access !== videoAccessFilter) return false;
      return true;
    });
  }, [unlockedVideos, videoChapterFilter, videoAccessFilter]);

  const hasLockedContent =
    homeData.chapters.some((c) => !c.unlocked || c.lessons.some((l) => !l.unlocked)) ||
    homeData.foundationLessons.some((l) => !l.unlocked);

  const noteChapterOptions = useMemo(() => {
    const chapters = Array.from(new Set(teacherData.notes.map((n) => n.chapter))).sort(
      (a, b) => a - b
    );
    return [
      { value: 'all', label: 'جميع الأبواب' },
      ...chapters.map((ch) => ({ value: String(ch), label: formatChapterLabel(ch) })),
    ];
  }, [teacherData.notes]);

  const filteredNotes = useMemo(() => {
    return teacherData.notes.filter((n) => {
      if (noteChapterFilter !== 'all' && String(n.chapter) !== noteChapterFilter) return false;
      if (noteCatFilter !== 'all' && n.cat !== noteCatFilter) return false;
      return true;
    });
  }, [teacherData.notes, noteChapterFilter, noteCatFilter]);

  const noteCatOptions = useMemo(() => {
    const cats = new Set(
      teacherData.notes
        .filter((n) => noteChapterFilter === 'all' || String(n.chapter) === noteChapterFilter)
        .map((n) => n.cat)
    );
    const opts = [{ value: 'all', label: 'جميع الأنواع' }];
    (['explanation', 'homework', 'revision'] as const).forEach((cat) => {
      if (cats.has(cat)) {
        opts.push({ value: cat, label: NOTE_CATEGORY_LABEL[cat] });
      }
    });
    return opts;
  }, [teacherData.notes, noteChapterFilter]);

  useEffect(() => {
    if (
      videoChapterFilter !== 'all' &&
      !videoChapterOptions.some((opt) => opt.value === videoChapterFilter)
    ) {
      setVideoChapterFilter('all');
    }
  }, [videoChapterFilter, videoChapterOptions]);

  useEffect(() => {
    if (
      noteChapterFilter !== 'all' &&
      !noteChapterOptions.some((opt) => opt.value === noteChapterFilter)
    ) {
      setNoteChapterFilter('all');
    }
  }, [noteChapterFilter, noteChapterOptions]);

  useEffect(() => {
    if (
      noteCatFilter !== 'all' &&
      !noteCatOptions.some((opt) => opt.value === noteCatFilter)
    ) {
      setNoteCatFilter('all');
    }
  }, [noteCatFilter, noteCatOptions]);

  return (
    <div className="space-y-5">
      {/* Sub-navigation bar: دروس المنهج · المذكرات · أدوات المعمل */}
      <SubNavChips
        items={SUB_TABS}
        activeId={view}
        ariaLabel="أقسام الدروس"
        onSelect={onSelectView}
      />

      {/* 1. دروس المنهج + الفيديوهات المفتوحة + الدروس التأهيلية */}
      {view === 'lessons' && (
        <div className="space-y-6">
          {/* فيديوهات الشرح المفتوحة للطالب */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Video className="w-4 h-4 text-[#8AB4F8] shrink-0" />
                <h2 className="text-base sm:text-lg font-extrabold text-[#EAECEF]">
                  فيديوهات الشرح المفتوحة لك
                </h2>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-xs text-[#8AB4F8] font-semibold tabular-nums">
                  {unlockedVideos.length} فيديو متاح
                </span>
                {hasLockedContent && (
                  <button
                    type="button"
                    onClick={() => onRequestCode(`اشتراك ${student.grade}`)}
                    className="min-h-[44px] px-3.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>تفعيل كود</span>
                  </button>
                )}
              </div>
            </div>

            {unlockedVideos.length === 0 ? (
              <div className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-6 text-center space-y-3">
                <p className="text-sm font-bold text-[#EAECEF]">
                  لا توجد فيديوهات شرح مفتوحة لك حتى الآن.
                </p>
                <p className="text-xs text-[#A6ABB2]">
                  يمكنك تفعيل كود اشتراك لفتح دروس وشرح {student.grade}.
                </p>
                <button
                  type="button"
                  onClick={() => onRequestCode(`اشتراك ${student.grade}`)}
                  className="min-h-[44px] px-5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>تفعيل كود اشتراك</span>
                </button>
              </div>
            ) : (
              <>
                {unlockedVideos.length > 1 && (
                  <div className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <StyledSelect
                      id="myLessonsVideoChapterFilter"
                      label="تصفية حسب الباب"
                      value={videoChapterFilter}
                      onChange={setVideoChapterFilter}
                      options={videoChapterOptions}
                    />
                    <StyledSelect
                      id="myLessonsVideoAccessFilter"
                      label="طريقة الإتاحة"
                      value={videoAccessFilter}
                      onChange={(val) => setVideoAccessFilter(val as 'all' | 'free' | 'code')}
                      options={[
                        { value: 'all', label: 'الكل (المجاني والمفعّل بكود)' },
                        { value: 'free', label: 'الدروس المجانية' },
                        { value: 'code', label: 'المفعّلة بكود اشتراك' },
                      ]}
                    />
                  </div>
                )}

                {filteredUnlockedVideos.length === 0 ? (
                  <div className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <p className="text-xs sm:text-sm text-[#A6ABB2]">
                      لا توجد فيديوهات مطابقة للتصفية المختارة.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setVideoChapterFilter('all');
                        setVideoAccessFilter('all');
                      }}
                      className="min-h-[44px] px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold cursor-pointer shrink-0"
                    >
                      عرض جميع الفيديوهات
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {filteredUnlockedVideos.map((vid) => (
                      <article
                        key={vid.key}
                        className="bg-[#202124] border border-[#313337] hover:border-[#8AB4F8]/60 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3.5 transition-colors"
                      >
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="text-[#8AB4F8] font-semibold truncate">
                              {vid.chapterLabel}
                            </span>
                            <span className="inline-flex items-center gap-1 font-bold text-[#34D399] shrink-0">
                              {vid.completed ? (
                                <>
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>مكتمل</span>
                                </>
                              ) : (
                                <>
                                  <Unlock className="w-3.5 h-3.5" />
                                  <span>{vid.access === 'free' ? 'مجاني' : 'مفعّل بكود'}</span>
                                </>
                              )}
                            </span>
                          </div>

                          <h3 className="text-sm sm:text-base font-bold text-[#EAECEF] leading-relaxed">
                            {vid.title}
                          </h3>

                          {vid.watchedPct > 0 && !vid.completed && (
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[11px] text-[#A6ABB2] tabular-nums">
                                <span>تقدم المشاهدة</span>
                                <span>{vid.watchedPct}%</span>
                              </div>
                              <div className="h-1.5 w-full rounded-full bg-[#1A1B1D] overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-[#2563EB]"
                                  style={{
                                    width: `${Math.min(100, Math.max(0, vid.watchedPct))}%`,
                                  }}
                                />
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenLesson(vid.key, vid.title, vid.url)}
                            className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>
                              {vid.watchedPct > 0 && !vid.completed
                                ? 'استكمال الشرح'
                                : 'مشاهدة الشرح'}
                            </span>
                          </button>

                          {vid.questionCount > 0 && onOpenLessonQuiz && (
                            <button
                              type="button"
                              onClick={() => onOpenLessonQuiz(vid.key, vid.title)}
                              className="min-h-[44px] px-3.5 rounded-xl bg-[#1A1B1D] border border-[#313337] hover:border-[#8AB4F8] text-[#8AB4F8] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer tabular-nums"
                            >
                              <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                              <span>اختبر فهمك ({vid.questionCount})</span>
                            </button>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </>
            )}
          </section>

          {/* الدروس التأهيلية */}
          {homeData.foundationLessons.length > 0 && (
            <section className="space-y-4 pt-2 border-t border-[#313337]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#8AB4F8]" />
                  <h2 className="text-base sm:text-lg font-extrabold text-[#EAECEF]">
                    الدروس التأهيلية
                  </h2>
                </div>
                <span className="text-xs text-[#8AB4F8] font-semibold tabular-nums">
                  {homeData.foundationLessons.length} درس
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {homeData.foundationLessons.map((lesson) => (
                  <article
                    key={lesson.key}
                    className="bg-[#202124] border border-[#313337] rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3.5"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-[#8AB4F8] font-semibold">درس تأهيلي</span>
                        <span
                          className={`inline-flex items-center gap-1 font-bold ${
                            lesson.unlocked ? 'text-[#34D399]' : 'text-[#FBBF24]'
                          }`}
                        >
                          {lesson.completed ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>مكتمل</span>
                            </>
                          ) : lesson.unlocked ? (
                            <>
                              <Unlock className="w-3.5 h-3.5" />
                              <span>{lesson.access === 'free' ? 'مجاني' : 'مفعل'}</span>
                            </>
                          ) : (
                            <>
                              <Lock className="w-3.5 h-3.5" />
                              <span>مدفوع</span>
                            </>
                          )}
                        </span>
                      </div>
                      <h3 className="text-sm sm:text-base font-bold text-[#EAECEF]">
                        {lesson.title}
                      </h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {lesson.unlocked ? (
                        <>
                          <button
                            type="button"
                            onClick={() => onOpenLesson(lesson.key, lesson.title, lesson.url)}
                            className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>مشاهدة الشرح</span>
                          </button>
                          {(lesson.questionCount || 0) > 0 && onOpenLessonQuiz && (
                            <button
                              type="button"
                              onClick={() => onOpenLessonQuiz(lesson.key, lesson.title)}
                              className="min-h-[44px] px-3.5 rounded-xl bg-[#1A1B1D] border border-[#313337] hover:border-[#8AB4F8] text-[#8AB4F8] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer tabular-nums"
                            >
                              <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                              <span>اختبر فهمك ({lesson.questionCount})</span>
                            </button>
                          )}
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onRequestCode(lesson.title)}
                          className="w-full min-h-[44px] px-4 rounded-xl bg-[#282A2D] border border-[#313337] hover:border-[#8AB4F8] text-[#EAECEF] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <KeyRound className="w-3.5 h-3.5 text-[#8AB4F8]" />
                          <span>تفعيل كود</span>
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* 2. المذكرات */}
      {view === 'notes' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base sm:text-lg font-extrabold text-[#EAECEF]">
              المذكرات والملخصات ({teacherData.grade})
            </h2>
            <span className="text-xs text-[#787D85] tabular-nums">
              {filteredNotes.length} مذكرة
            </span>
          </div>

          {teacherData.notes.length > 0 && (
            <div className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <StyledSelect
                id="notesChapterFilter"
                label="الباب"
                value={noteChapterFilter}
                onChange={setNoteChapterFilter}
                options={noteChapterOptions}
              />
              <StyledSelect
                id="notesCatFilter"
                label="نوع المذكرة"
                value={noteCatFilter}
                onChange={setNoteCatFilter}
                options={noteCatOptions}
              />
            </div>
          )}

          {teacherData.notes.length === 0 ? (
            <div className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-8 text-center space-y-3">
              <p className="text-sm font-bold text-[#EAECEF]">
                لا توجد مذكرات مضافة لهذا الصف حالياً.
              </p>
              <p className="text-xs text-[#A6ABB2]">
                ستظهر هنا مذكرات الشرح والواجب والمراجعات النهائية فور إضافتها.
              </p>
              <button
                type="button"
                onClick={() => onSelectView('lessons')}
                className="min-h-[44px] px-5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold cursor-pointer"
              >
                العودة إلى دروس المنهج
              </button>
            </div>
          ) : filteredNotes.length === 0 ? (
            <div className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs sm:text-sm text-[#A6ABB2]">
                لا توجد مذكرات مطابقة للتصفية المختارة.
              </p>
              <button
                type="button"
                onClick={() => {
                  setNoteChapterFilter('all');
                  setNoteCatFilter('all');
                }}
                className="min-h-[44px] px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold cursor-pointer shrink-0"
              >
                عرض جميع المذكرات
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredNotes.map((n) => {
                const isHighlighted = highlightedNoteId === n.id;
                return (
                  <article
                    id={`note-card-${n.id}`}
                    key={n.id}
                    className={`bg-[#202124] rounded-2xl p-5 flex flex-col justify-between gap-4 border transition-colors ${
                      isHighlighted ? 'border-[#8AB4F8]' : 'border-[#313337]'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-[#8AB4F8] font-semibold">
                          {NOTE_CATEGORY_LABEL[n.cat]} · {formatChapterLabel(n.chapter)}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 font-bold ${
                            n.unlocked ? 'text-[#34D399]' : 'text-[#FBBF24]'
                          }`}
                        >
                          {n.unlocked ? (
                            <>
                              <Unlock className="w-3.5 h-3.5" />
                              <span>{n.access === 'free' ? 'مجاني' : 'متاح'}</span>
                            </>
                          ) : (
                            <>
                              <Lock className="w-3.5 h-3.5" />
                              <span>مدفوع</span>
                            </>
                          )}
                        </span>
                      </div>
                      <h3 className="text-sm sm:text-base font-bold text-[#EAECEF]">{n.title}</h3>
                    </div>

                    {n.unlocked ? (
                      isSafeHttpUrl(n.url) ? (
                        <a
                          href={n.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full min-h-[44px] px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold inline-flex items-center justify-center gap-2"
                        >
                          <span>فتح المذكرة الآن</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      ) : (
                        <div className="w-full min-h-[44px] px-4 rounded-xl bg-[#1A1B1D] border border-[#313337] text-[#A6ABB2] text-xs font-semibold flex items-center justify-center">
                          قريباً — لم يُرفع رابط المذكرة بعد
                        </div>
                      )
                    ) : (
                      <button
                        type="button"
                        onClick={() => onRequestCode(n.title)}
                        className="w-full min-h-[44px] px-4 rounded-xl bg-[#282A2D] border border-[#313337] hover:border-[#8AB4F8] text-[#EAECEF] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5 text-[#8AB4F8]" />
                        <span>تفعيل كود</span>
                      </button>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 3. أدوات المعمل */}
      {view === 'lab' && <VirtualLabSection />}
    </div>
  );
};
