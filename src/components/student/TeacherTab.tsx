import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  Bell,
  BookOpen,
  CheckCircle2,
  Clock,
  ExternalLink,
  FlaskConical,
  MapPin,
  MessageSquarePlus,
  Phone,
  Radio,
  Send,
  User,
} from 'lucide-react';
import { isSafeHttpUrl } from '../../data/defaults';
import { StudentTeacherHubPayload } from '../../types/platform';
import { TeacherPortrait } from '../WhaleLogo';
import { VirtualLabSection } from './VirtualLabSection';

export type TeacherSectionTarget = 'profile' | 'notes' | 'live' | 'ask';

interface TeacherTabProps {
  data: StudentTeacherHubPayload;
  sectionTrigger?: { target: TeacherSectionTarget; nonce: number } | null;
  onOpenTrialVideo: (key: string, title: string, url: string) => void;
  onAskTeacher: (question: string) => Promise<void>;
  onRequestCode: (label: string) => void;
}

export const TeacherTab: React.FC<TeacherTabProps> = ({
  data,
  sectionTrigger,
  onOpenTrialVideo,
  onAskTeacher,
  onRequestCode,
}) => {
  const [questionText, setQuestionText] = useState('');
  const [sending, setSending] = useState(false);
  const [askError, setAskError] = useState('');
  const [subView, setSubView] = useState<'main' | 'notes' | 'lab'>('main');

  useEffect(() => {
    if (!sectionTrigger) return;
    if (sectionTrigger.target === 'notes') {
      setSubView('notes');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setSubView('main');
    const idMap: Record<Exclude<TeacherSectionTarget, 'notes'>, string> = {
      profile: 'teacher-profile',
      live: 'teacher-live',
      ask: 'teacher-ask',
    };
    const targetId = idMap[sectionTrigger.target];
    window.requestAnimationFrame(() => {
      const el = document.getElementById(targetId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  }, [sectionTrigger]);

  const handleSubmitQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = questionText.trim();
    if (!clean || sending) return;
    setAskError('');
    setSending(true);
    try {
      await onAskTeacher(clean);
      setQuestionText('');
    } catch (err) {
      setAskError(err instanceof Error ? err.message : 'تعذر إرسال السؤال. حاول مرة أخرى.');
    } finally {
      setSending(false);
    }
  };

  if (subView === 'lab') {
    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#313337]">
          <button
            type="button"
            onClick={() => setSubView('main')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#202124] border border-[#313337] hover:border-[#8AB4F8] text-xs font-bold text-[#EAECEF] cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" />
            <span>رجوع لصفحة المعلم</span>
          </button>
        </div>
        <VirtualLabSection />
      </div>
    );
  }

  if (subView === 'notes') {
    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-[#313337]">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSubView('main')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#202124] border border-[#313337] hover:border-[#8AB4F8] text-xs font-bold text-[#EAECEF] cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
              <span>رجوع</span>
            </button>
            <div>
              <h2 className="text-base sm:text-xl font-extrabold text-[#EAECEF]">
                المذكرات والملخصات ({data.grade})
              </h2>
            </div>
          </div>
        </div>

        {data.notes.length === 0 ? (
          <div className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-8 text-center text-sm text-[#A6ABB2]">
            لا توجد مذكرات مضافة لهذا الصف حالياً.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data.notes.map((n) => (
              <div
                key={n.id}
                className="bg-[#202124] border border-[#313337] rounded-2xl p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <p className="text-xs text-[#8AB4F8] font-semibold">
                    الباب {n.chapter} · {n.unlocked ? 'متاح' : 'يحتاج اشتراك'}
                  </p>
                  <h3 className="text-sm sm:text-base font-bold text-[#EAECEF] mt-1">
                    {n.title}
                  </h3>
                </div>
                {n.unlocked ? (
                  isSafeHttpUrl(n.url) ? (
                    <a
                      href={n.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold inline-flex items-center justify-center gap-2"
                    >
                      <span>فتح المذكرة الآن</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  ) : (
                    <div className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-[#1A1B1D] border border-[#313337] text-[#A6ABB2] text-xs font-semibold flex items-center justify-center text-center">
                      قريباً — لم يُرفع رابط المذكرة بعد
                    </div>
                  )
                ) : (
                  <button
                    type="button"
                    onClick={() => onRequestCode(n.title)}
                    className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-[#282A2D] border border-[#313337] text-[#EAECEF] text-xs font-bold cursor-pointer"
                  >
                    تفعيل بكود الاشتراك
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 1. الملف التعريفي والسيرة الذاتية */}
      <section id="teacher-profile" className="scroll-mt-20 bg-[#1A1B1D] border border-[#313337] rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 pb-5 border-b border-[#313337]">
          <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden border border-[#8AB4F8]/50 bg-[#202124] shrink-0">
            <TeacherPortrait src={data.teacher.photo} className="w-full h-full" />
          </div>
          <div className="space-y-1.5 min-w-0">
            <p className="text-xs font-semibold text-[#8AB4F8]">الملف التعريفي للمعلم</p>
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#EAECEF]">
              {data.teacher.name}
            </h2>
            <p className="text-xs sm:text-sm font-semibold text-[#8AB4F8]">
              {data.teacher.brand} — {data.teacher.tagline}
            </p>
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-bold text-[#EAECEF]">
            <Award className="w-4 h-4 text-[#8AB4F8]" />
            <span>السيرة الذاتية والمؤهلات العلمية</span>
          </div>
          <ul className="space-y-2 text-xs sm:text-sm text-[#A6ABB2] leading-relaxed">
            {data.teacher.qualifications.map((q, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <span className="mt-2 w-1.5 h-1.5 rounded-full bg-[#2563EB] shrink-0" />
                <span>{q}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="pt-3 border-t border-[#313337] flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => setSubView('notes')}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#202124] border border-[#313337] hover:border-[#8AB4F8] text-xs font-bold text-[#EAECEF] cursor-pointer"
          >
            <BookOpen className="w-4 h-4 text-[#8AB4F8]" />
            <span>مذكرات {data.grade}</span>
          </button>
          <button
            type="button"
            onClick={() => setSubView('lab')}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#202124] border border-[#313337] hover:border-[#8AB4F8] text-xs font-bold text-[#EAECEF] cursor-pointer"
          >
            <FlaskConical className="w-4 h-4 text-[#8AB4F8]" />
            <span>المعمل والجدول الدوري</span>
          </button>
        </div>
      </section>

      {/* 2. الحصص المباشرة ومواعيدها */}
      <section id="teacher-live" className="scroll-mt-20 space-y-3">
        <div className="flex items-center gap-2">
          <Radio className="w-4 h-4 text-[#8AB4F8]" />
          <h3 className="text-base sm:text-lg font-extrabold text-[#EAECEF]">
            الحصص المباشرة ومواعيدها ({data.grade})
          </h3>
        </div>

        {data.liveSessions.length === 0 ? (
          <div className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-5 text-xs sm:text-sm text-[#A6ABB2]">
            {data.scheduleText || 'لا توجد بيانات حاليًا — لم تُضف حصص مباشرة لهذا الصف بعد.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {data.liveSessions.map((session) => (
              <div
                key={session.id}
                className="bg-[#202124] border border-[#313337] rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <p className="text-xs font-semibold text-[#34D399]">
                    {session.status === 'live'
                      ? 'مباشر الآن'
                      : session.status === 'recorded'
                      ? 'مسجلة'
                      : 'موعد قادم'}
                    {' · '}
                    <span className="text-[#8AB4F8]">{session.dayTime}</span>
                  </p>
                  <h4 className="text-sm font-bold text-[#EAECEF] truncate">
                    {session.title}
                  </h4>
                </div>
                {isSafeHttpUrl(session.joinUrl) && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenTrialVideo(session.id, session.title, session.joinUrl)
                    }
                    className="px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold shrink-0 cursor-pointer"
                  >
                    دخول
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3 & 4. اسأل أ/ جهاد المصري + متابعة الأسئلة والردود */}
      <section id="teacher-ask" className="scroll-mt-20 space-y-4">
        <div className="flex items-center gap-2">
          <MessageSquarePlus className="w-4 h-4 text-[#8AB4F8]" />
          <h3 className="text-base sm:text-lg font-extrabold text-[#EAECEF]">
            اسأل أ/ جهاد المصري · متابعة الأسئلة والردود
          </h3>
        </div>

        <form
          onSubmit={handleSubmitQuestion}
          className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-5 space-y-3"
        >
          <label
            htmlFor="teacherAskInput"
            className="block text-xs sm:text-sm font-bold text-[#EAECEF]"
          >
            اكتب سؤالك العلمي ليصلك رد أ/ جهاد المصري
          </label>
          <textarea
            id="teacherAskInput"
            rows={3}
            value={questionText}
            onChange={(e) => setQuestionText(e.target.value)}
            placeholder="اكتب سؤالك هنا بالتفصيل..."
            className="w-full px-4 py-3 rounded-xl bg-[#202124] border border-[#313337] text-sm text-[#EAECEF] placeholder-[#787D85] focus:border-[#8AB4F8] focus:outline-none"
          />
          {askError && (
            <p className="text-xs font-semibold text-[#F87171]">{askError}</p>
          )}
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!questionText.trim() || sending}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-xs sm:text-sm font-bold cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>{sending ? 'جاري الإرسال...' : 'إرسال السؤال'}</span>
            </button>
          </div>
        </form>

        <div className="space-y-3">
          {data.qaList.map((item) => {
            const hasAnswer = Boolean(item.answer && item.answer.trim());
            return (
              <article
                key={item.id}
                className="bg-[#202124] border border-[#313337] rounded-2xl p-4 sm:p-5 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-[#A6ABB2] font-semibold">
                    <User className="w-3.5 h-3.5 text-[#8AB4F8]" />
                    <span>{item.student}</span>
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 font-semibold ${
                      hasAnswer ? 'text-[#34D399]' : 'text-[#FBBF24]'
                    }`}
                  >
                    {hasAnswer ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>تم الرد</span>
                      </>
                    ) : (
                      <>
                        <Clock className="w-3.5 h-3.5" />
                        <span>بانتظار رد المعلمة</span>
                      </>
                    )}
                  </span>
                </div>
                <p className="text-sm font-bold text-[#EAECEF]">{item.question}</p>
                {hasAnswer && (
                  <div className="p-3.5 rounded-xl bg-[#1A1B1D] border border-[#34D399]/35 text-xs sm:text-sm text-[#A6ABB2]">
                    <p className="text-xs font-bold text-[#34D399] mb-1">
                      رد أ/ جهاد المصري:
                    </p>
                    <p>{item.answer}</p>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </section>

      {/* 6. إعلانات المعلم (تظهر فقط عند وجود إعلانات فعالة) */}
      {data.announcements.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#8AB4F8]" />
            <h3 className="text-base sm:text-lg font-extrabold text-[#EAECEF]">
              إعلانات المعلم
            </h3>
          </div>
          <div className="space-y-2.5">
            {data.announcements.map((ann) => (
              <div
                key={ann.id}
                className="bg-[#1A1B1D] border border-[#313337] rounded-xl p-4 space-y-1"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#8AB4F8]">{ann.title}</span>
                  <span className="text-[#787D85]">{ann.publishedAt}</span>
                </div>
                <p className="text-xs sm:text-sm text-[#A6ABB2]">{ann.body}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 7. وسائل التواصل */}
      <section className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-5 space-y-3">
        <h3 className="text-base font-extrabold text-[#EAECEF]">
          وسائل التواصل الرسمية
        </h3>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-xs sm:text-sm text-[#A6ABB2]">
          <a
            href={`https://wa.me/2${data.teacher.vodafonePrimary}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 text-[#34D399] font-bold hover:underline"
          >
            <Phone className="w-4 h-4" />
            <span dir="ltr" className="font-mono-tech tabular-nums">
              واتساب: {data.teacher.vodafonePrimary}
            </span>
          </a>
          <span className="inline-flex items-center gap-2">
            <Phone className="w-4 h-4 text-[#8AB4F8]" />
            <span dir="ltr" className="font-mono-tech tabular-nums">
              {data.teacher.vodafoneSecondary}
            </span>
          </span>
          <span className="inline-flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#8AB4F8]" />
            <span>{data.teacher.location}</span>
          </span>
        </div>
      </section>
    </div>
  );
};
