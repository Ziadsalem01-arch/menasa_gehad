import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  ExternalLink,
  Eye,
  EyeOff,
  FlaskConical,
  GraduationCap,
  Lock,
  LogIn,
  MapPin,
  Moon,
  Palette,
  Phone,
  Sun,
  UserPlus,
} from 'lucide-react';
import {
  EGYPT_GOVERNORATES,
  GRADE_DESCRIPTORS,
  TEACHER_QUALIFICATIONS,
  VODAFONE_PRIMARY,
  VODAFONE_SECONDARY,
} from '../data/defaults';
import { normalizeDigits } from '../utils/platformHelpers';
import { GradeName } from '../types/platform';
import { getNextTheme, THEME_REGISTRY, ThemeId } from '../theme/themes';
import { StyledSelect } from './ui/StyledSelect';
import { TeacherPortrait, WhaleLogo } from './WhaleLogo';

interface LandingPageProps {
  teacherPhoto?: string;
  theme: ThemeId;
  onToggleTheme: () => void;
  onOpenAdminAuth: () => void;
  onRegisterStudent: (payload: {
    name: string;
    grade: GradeName;
    gov: string;
    whatsapp: string;
    password: string;
  }) => Promise<void>;
  onPhoneLogin: (payload: { whatsapp: string; password: string }) => Promise<void>;
}

type LandingView = 'home' | 'login' | 'register';

export const LandingPage: React.FC<LandingPageProps> = ({
  teacherPhoto,
  theme,
  onToggleTheme,
  onOpenAdminAuth,
  onRegisterStudent,
  onPhoneLogin,
}) => {
  const [view, setView] = useState<LandingView>('home');

  // Form states
  const [name, setName] = useState('');
  const [grade, setGrade] = useState<GradeName | ''>('');
  const [gov, setGov] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [loginWhatsapp, setLoginWhatsapp] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const lastBrandTapRef = useRef(0);
  const lastAdminTriggerRef = useRef(0);

  const triggerAdminFromLogo = () => {
    const now = Date.now();
    if (now - lastAdminTriggerRef.current < 450) return;
    lastAdminTriggerRef.current = now;
    lastBrandTapRef.current = 0;
    onOpenAdminAuth();
  };

  const handleBrandLogoTap = () => {
    const now = Date.now();
    if (now - lastBrandTapRef.current <= 420) {
      triggerAdminFromLogo();
      return;
    }
    lastBrandTapRef.current = now;
    switchView('home');
  };

  const switchView = (next: LandingView) => {
    setView(next);
    setErrors({});
    setSubmitError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    const nextErrors: Record<string, string> = {};

    const cleanPhone = normalizeDigits(loginWhatsapp);
    if (!/^[0-9]{11}$/.test(cleanPhone)) {
      nextErrors.loginWhatsapp = 'يجب أن يتكون رقم الهاتف من 11 رقماً صحيحاً (مثال: 010xxxxxxxx).';
    }
    if (!loginPassword || loginPassword.length < 6) {
      nextErrors.loginPassword = 'كلمة المرور يجب أن تكون 6 أحرف أو أرقام على الأقل.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      await onPhoneLogin({ whatsapp: cleanPhone, password: loginPassword });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'تعذر تسجيل الدخول.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    const nextErrors: Record<string, string> = {};

    const trimmedPhone = normalizeDigits(whatsapp);
    if (!/^[0-9]{11}$/.test(trimmedPhone)) {
      nextErrors.whatsapp = 'يجب أن يتكون رقم الواتساب من 11 رقماً صحيحاً (مثال: 010xxxxxxxx).';
    }
    if (name.trim().length < 4) {
      nextErrors.name = 'يرجى إدخال اسم الطالب ثلاثي بشكل صحيح.';
    }
    if (!grade) {
      nextErrors.grade = 'يرجى اختيار الصف الدراسي (يُحدد مرة واحدة للحساب).';
    }
    if (!gov) {
      nextErrors.gov = 'يرجى اختيار المحافظة من القائمة.';
    }
    if (!password || password.length < 6) {
      nextErrors.password = 'يرجى اختيار كلمة مرور من 6 أحرف أو أرقام على الأقل.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      if (grade) {
        await onRegisterStudent({
          name: name.trim(),
          grade,
          gov,
          whatsapp: trimmedPhone,
          password,
        });
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'تعذر إتمام التسجيل.');
    } finally {
      setSubmitting(false);
    }
  };

  const inputBaseClass =
    'w-full h-12 px-4 rounded-xl bg-[#1A1B1D] border border-[#313337] text-base sm:text-sm text-[#EAECEF] placeholder-[#787D85] focus:border-[#8AB4F8] focus:outline-none transition-colors';

  return (
    <div className="min-h-dvh flex flex-col relative z-10 bg-[#131314] text-[#EAECEF]">
      {/* Clean Minimal Sticky Top Header */}
      <header className="sticky top-0 z-40 border-b border-[#313337] bg-[#131314]/95 backdrop-blur-md pt-safe">
        <div className="max-w-6xl mx-auto px-3.5 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2.5 sm:gap-3">
          {/* Brand */}
          <button
            type="button"
            onClick={handleBrandLogoTap}
            onDoubleClick={triggerAdminFromLogo}
            className="flex items-center gap-2 sm:gap-2.5 text-right cursor-pointer min-w-0 min-h-[44px]"
            title="Gehad EL-Masry | حيتان الكيمياء والعلوم"
          >
            <div className="w-9 h-9 rounded-xl bg-[#202124] border border-[#313337] flex items-center justify-center shrink-0">
              <WhaleLogo size={22} variant="blue" />
            </div>
            <span
              className="text-sm sm:text-base font-extrabold text-[#EAECEF] tracking-tight truncate"
              dir="ltr"
            >
              Gehad EL-Masry
            </span>
          </button>

          {/* Theme Switcher (Dark / Light / Soft Elegant) */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={`المظهر الحالي: ${THEME_REGISTRY[theme].nameAr} — اضغط للتبديل إلى ${THEME_REGISTRY[getNextTheme(theme)].nameAr}`}
              title={`التبديل إلى ${THEME_REGISTRY[getNextTheme(theme)].nameAr}`}
              className="inline-flex items-center gap-2 px-3 sm:px-3.5 py-2 rounded-xl bg-[#202124] border border-[#313337] hover:border-[#8AB4F8] text-xs sm:text-sm font-semibold text-[#EAECEF] transition-colors cursor-pointer min-h-[44px] whitespace-nowrap"
            >
              {theme === 'dark' ? (
                <>
                  <Moon className="w-4 h-4 text-[#8AB4F8] shrink-0" />
                  <span>{THEME_REGISTRY.dark.nameAr}</span>
                </>
              ) : theme === 'light' ? (
                <>
                  <Sun className="w-4 h-4 text-[#FBBF24] shrink-0" />
                  <span>{THEME_REGISTRY.light.nameAr}</span>
                </>
              ) : (
                <>
                  <Palette className="w-4 h-4 text-[#8AB4F8] shrink-0" />
                  <span>{THEME_REGISTRY['minimal-monochrome'].nameEn}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* ==================== VIEW 1: ORGANIZED HOME PAGE ==================== */}
      {view === 'home' && (
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-8 sm:space-y-10">
          {/* Hero Section: Centered Portrait/Logo -> Teacher Name & Bio -> Action Buttons */}
          <section className="bg-[#1A1B1D] border border-[#313337] rounded-2xl px-5 py-7 sm:px-10 sm:py-10 lg:py-12">
            <div className="max-w-2xl mx-auto flex flex-col items-center text-center space-y-5">
              {/* Top-Center Portrait / Logo */}
              <div className="w-32 h-32 sm:w-40 sm:h-40 rounded-2xl overflow-hidden border-2 border-[#8AB4F8]/45 bg-[#202124] shadow-lg shrink-0">
                <TeacherPortrait
                  src={teacherPhoto}
                  alt="أ/ جهاد المصري - حيتان الكيمياء والعلوم"
                  className="w-full h-full"
                />
              </div>

              {/* Teacher Name, Specialization & Bio */}
              <div className="space-y-2.5">
                <p className="text-xs sm:text-sm font-semibold text-[#8AB4F8]">
                  المنصة التعليمية الرسمية · المرحلة الإعدادية والثانوية
                </p>

                <h1 className="text-2xl sm:text-4xl font-extrabold text-[#EAECEF] leading-tight">
                  أ/ جهاد المصري
                </h1>

                <p className="text-sm sm:text-lg font-bold text-[#8AB4F8]">
                  حيتان الكيمياء والعلوم — الكيمياء للمرحلة الثانوية والعلوم المتكاملة للإعدادية
                </p>

                <p className="text-xs sm:text-base text-[#A6ABB2] leading-relaxed max-w-xl mx-auto pt-1">
                  منظومة تعليمية متكاملة تجمع بين الشرح المنهجي المبسط، بنك الأسئلة المتدرج حسب الصعوبة، الامتحانات الإلكترونية المؤقتة، والمعمل التفاعلي لكل صف دراسي من الأول الإعدادي حتى الثالث الثانوي.
                </p>
              </div>

              {/* Centered Action Buttons */}
              <div className="w-full sm:w-auto pt-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => switchView('register')}
                  className="w-full sm:w-auto px-7 py-3.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer min-h-[48px] shadow-sm"
                >
                  <UserPlus className="w-4 h-4 shrink-0" />
                  <span>إنشاء حساب طالب جديد</span>
                </button>

                <button
                  type="button"
                  onClick={() => switchView('login')}
                  className="w-full sm:w-auto px-7 py-3.5 rounded-xl bg-[#202124] border border-[#313337] hover:border-[#8AB4F8] text-[#EAECEF] font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer min-h-[48px]"
                >
                  <LogIn className="w-4 h-4 text-[#8AB4F8] shrink-0" />
                  <span>تسجيل الدخول</span>
                </button>
              </div>
            </div>
          </section>

          {/* Platform Highlights Grid */}
          <section aria-labelledby="features-heading" className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-[#8AB4F8]">مميزات الدراسة بالمنصة</p>
                <h2 id="features-heading" className="text-lg sm:text-xl font-extrabold text-[#EAECEF] mt-0.5">
                  كل ما يحتاجه الطالب للتفوق في مكان واحد
                </h2>
              </div>
              <span className="text-xs text-[#787D85]">
                على قدر أهدافنا .. تتسع الأرض لنا
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <article className="bg-[#202124] border border-[#313337] rounded-2xl p-5 space-y-2.5">
                <div className="w-10 h-10 rounded-xl bg-[#282A2D] border border-[#313337] flex items-center justify-center text-[#8AB4F8]">
                  <GraduationCap className="w-5 h-5" />
                </div>
                <h3 className="text-base font-bold text-[#EAECEF]">تخصيص كامل لكل صف</h3>
                <p className="text-xs sm:text-sm text-[#A6ABB2] leading-relaxed">
                  محتوى ودروس وامتحانات مخصصة لصفك الدراسي فقط من الأول الإعدادي حتى الثالث الثانوي، مع ترتيب عادل داخل الصف.
                </p>
              </article>

              <article className="bg-[#202124] border border-[#313337] rounded-2xl p-5 space-y-2.5">
                <div className="w-10 h-10 rounded-xl bg-[#282A2D] border border-[#313337] flex items-center justify-center text-[#8AB4F8]">
                  <BookOpen className="w-5 h-5" />
                </div>
                <h3 className="text-base font-bold text-[#EAECEF]">بنك أسئلة وامتحانات مؤقتة</h3>
                <p className="text-xs sm:text-sm text-[#A6ABB2] leading-relaxed">
                  تدريبات مقسمة بالأبواب ومستويات الصعوبة، مع تصحيح فوري وتفسير علمي ومراجعة تلقائية للأخطاء.
                </p>
              </article>

              <article className="sm:col-span-2 lg:col-span-1 bg-[#202124] border border-[#313337] rounded-2xl p-5 space-y-2.5">
                <div className="w-10 h-10 rounded-xl bg-[#282A2D] border border-[#313337] flex items-center justify-center text-[#8AB4F8]">
                  <FlaskConical className="w-5 h-5" />
                </div>
                <h3 className="text-base font-bold text-[#EAECEF]">معمل افتراضي ومتابعة مستمرة</h3>
                <p className="text-xs sm:text-sm text-[#A6ABB2] leading-relaxed">
                  جدول دوري تفاعلي ودليل رواسب الكيمياء التحليلية، بالإضافة للتواصل المباشر مع المعلمة لطرح الأسئلة.
                </p>
              </article>
            </div>
          </section>

          {/* Teacher Biography & Qualifications + Official Contacts */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            <article className="lg:col-span-7 bg-[#1A1B1D] border border-[#313337] rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-2.5 pb-3 border-b border-[#313337]">
                <Award className="w-5 h-5 text-[#8AB4F8]" />
                <h2 className="text-base sm:text-lg font-extrabold text-[#EAECEF]">
                  التعريف بالمعلمة والخبرات العلمية
                </h2>
              </div>

              <div className="space-y-1">
                <p className="text-base font-bold text-[#EAECEF]">أ/ جهاد المصري</p>
                <p className="text-xs sm:text-sm text-[#8AB4F8] font-semibold">
                  معلمة الكيمياء للمرحلة الثانوية والعلوم المتكاملة للمرحلة الإعدادية
                </p>
              </div>

              <ul className="space-y-2.5 text-xs sm:text-sm text-[#A6ABB2] leading-relaxed">
                {TEACHER_QUALIFICATIONS.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="mt-2 w-1.5 h-1.5 rounded-full bg-[#8AB4F8] shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </article>

            <aside className="lg:col-span-5 bg-[#202124] border border-[#313337] rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5">
              <div className="space-y-4">
                <div className="pb-3 border-b border-[#313337]">
                  <h2 className="text-base sm:text-lg font-extrabold text-[#EAECEF]">
                    وسائل التواصل والدعم
                  </h2>
                  <p className="text-xs text-[#A6ABB2] mt-1">
                    للاستفسارات والاشتراكات وتفعيل أكواد الصفوف الدراسية
                  </p>
                </div>

                <div className="space-y-3 text-xs sm:text-sm text-[#EAECEF]">
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-[#1A1B1D] border border-[#313337] rounded-xl px-4 py-3">
                    <span className="text-[#A6ABB2] inline-flex items-center gap-2">
                      <Phone className="w-4 h-4 text-[#8AB4F8] shrink-0" />
                      <span>الرقم الأساسي</span>
                    </span>
                    <span className="font-mono-tech tabular-nums font-bold" dir="ltr">
                      {VODAFONE_PRIMARY}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 bg-[#1A1B1D] border border-[#313337] rounded-xl px-4 py-3">
                    <span className="text-[#A6ABB2] inline-flex items-center gap-2">
                      <Phone className="w-4 h-4 text-[#8AB4F8] shrink-0" />
                      <span>رقم بديل</span>
                    </span>
                    <span className="font-mono-tech tabular-nums font-bold" dir="ltr">
                      {VODAFONE_SECONDARY}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 bg-[#1A1B1D] border border-[#313337] rounded-xl px-4 py-3">
                    <span className="text-[#A6ABB2] inline-flex items-center gap-2">
                      <MapPin className="w-4 h-4 text-[#8AB4F8] shrink-0" />
                      <span>المقر</span>
                    </span>
                    <span className="font-semibold text-xs sm:text-sm">الفيوم - جمهورية مصر العربية</span>
                  </div>
                </div>
              </div>

              <a
                href={`https://wa.me/2${VODAFONE_PRIMARY}`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <span>التواصل المباشر عبر واتساب</span>
                <ExternalLink className="w-4 h-4" />
              </a>
            </aside>
          </section>
        </main>
      )}

      {/* ==================== VIEW 2: DEDICATED LOGIN PAGE ==================== */}
      {view === 'login' && (
        <main className="flex-1 flex items-center justify-center px-4 py-8 sm:py-12">
          <section className="w-full max-w-md bg-[#202124] border border-[#313337] rounded-2xl p-6 sm:p-8 space-y-6">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => switchView('home')}
                className="min-h-[44px] px-2 -mr-2 rounded-lg inline-flex items-center gap-1.5 text-xs font-semibold text-[#A6ABB2] hover:text-[#EAECEF] cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" />
                <span>العودة للرئيسية</span>
              </button>
              <span className="text-xs font-semibold text-[#8AB4F8]">بوابة الطالب</span>
            </div>

            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-[#EAECEF]">
                تسجيل الدخول
              </h1>
              <p className="text-xs sm:text-sm text-[#A6ABB2] mt-1">
                سجّل الدخول برقم هاتفك وكلمة المرور للوصول إلى دروسك واختباراتك.
              </p>
            </div>

            {submitError && (
              <div className="p-3 rounded-xl bg-[#F87171]/15 border border-[#F87171]/40 text-xs sm:text-sm text-[#F87171] font-semibold">
                {submitError}
              </div>
            )}

            <form onSubmit={handleLoginSubmit} noValidate className="space-y-4">
              <div>
                <label
                  htmlFor="loginPhone"
                  className="block text-xs font-bold text-[#EAECEF] mb-1.5"
                >
                  رقم الهاتف / الواتساب *
                </label>
                <input
                  id="loginPhone"
                  type="tel"
                  inputMode="numeric"
                  dir="ltr"
                  autoComplete="tel"
                  value={loginWhatsapp}
                  onChange={(e) => {
                    setLoginWhatsapp(e.target.value);
                    if (errors.loginWhatsapp) setErrors((p) => ({ ...p, loginWhatsapp: '' }));
                  }}
                  placeholder="010xxxxxxxx"
                  className={`${inputBaseClass} text-right font-mono-tech`}
                />
                {errors.loginWhatsapp && (
                  <p className="mt-1 text-xs text-[#F87171] font-medium">{errors.loginWhatsapp}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="loginPassword"
                  className="block text-xs font-bold text-[#EAECEF] mb-1.5"
                >
                  كلمة المرور *
                </label>
                <div className="relative">
                  <input
                    id="loginPassword"
                    type={showLoginPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={loginPassword}
                    onChange={(e) => {
                      setLoginPassword(e.target.value);
                      if (errors.loginPassword) setErrors((p) => ({ ...p, loginPassword: '' }));
                    }}
                    placeholder="أدخل كلمة المرور"
                    className={`${inputBaseClass} pl-12`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword((prev) => !prev)}
                    aria-label={showLoginPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    className="w-11 h-11 rounded-lg absolute left-1 top-1/2 -translate-y-1/2 text-[#A6ABB2] hover:text-[#EAECEF] flex items-center justify-center cursor-pointer"
                  >
                    {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {errors.loginPassword && (
                  <p className="mt-1 text-xs text-[#F87171] font-medium">{errors.loginPassword}</p>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-12 px-5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white font-bold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogIn className="w-4 h-4 shrink-0" />
                <span>{submitting ? 'جاري التحقق من الحساب...' : 'تسجيل الدخول'}</span>
              </button>
            </form>

            <div className="pt-4 border-t border-[#313337] text-center text-xs sm:text-sm text-[#A6ABB2]">
              ليس لديك حساب بعد؟{' '}
              <button
                type="button"
                onClick={() => switchView('register')}
                className="text-[#8AB4F8] hover:underline font-bold cursor-pointer"
              >
                إنشاء حساب جديد
              </button>
            </div>
          </section>
        </main>
      )}

      {/* ==================== VIEW 3: DEDICATED REGISTER PAGE ==================== */}
      {view === 'register' && (
        <main className="flex-1 flex items-center justify-center px-4 py-8 sm:py-10">
          <section className="w-full max-w-lg bg-[#202124] border border-[#313337] rounded-2xl p-6 sm:p-8 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => switchView('home')}
                className="min-h-[44px] px-2 -mr-2 rounded-lg inline-flex items-center gap-1.5 text-xs font-semibold text-[#A6ABB2] hover:text-[#EAECEF] cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" />
                <span>العودة للرئيسية</span>
              </button>
              <span className="text-xs font-semibold text-[#8AB4F8]">تسجيل طالب جديد</span>
            </div>

            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-[#EAECEF]">
                إنشاء حساب طالب جديد
              </h1>
              <p className="text-xs sm:text-sm text-[#A6ABB2] mt-1">
                أنشئ حسابك برقم هاتفك واختر صفك الدراسي لتخصيص كل الدروس والامتحانات لك.
              </p>
            </div>

            {submitError && (
              <div className="p-3 rounded-xl bg-[#F87171]/15 border border-[#F87171]/40 text-xs sm:text-sm text-[#F87171] font-semibold">
                {submitError}
              </div>
            )}

            <form onSubmit={handleRegisterSubmit} noValidate className="space-y-4">
              <div>
                <label
                  htmlFor="stName"
                  className="block text-xs font-bold text-[#EAECEF] mb-1.5"
                >
                  اسم الطالب ثلاثي *
                </label>
                <input
                  id="stName"
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (errors.name) setErrors((p) => ({ ...p, name: '' }));
                  }}
                  placeholder="مثال: أحمد محمد محمود"
                  className={inputBaseClass}
                />
                {errors.name && (
                  <p className="mt-1 text-xs text-[#F87171] font-medium">{errors.name}</p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <StyledSelect
                  id="stGrade"
                  label="الصف الدراسي *"
                  value={grade}
                  onChange={(val) => {
                    setGrade(val as GradeName);
                    if (errors.grade) setErrors((p) => ({ ...p, grade: '' }));
                  }}
                  placeholder="اختر الصف الدراسي"
                  options={GRADE_DESCRIPTORS.map((opt) => ({
                    value: opt.name,
                    label: opt.label,
                  }))}
                  error={errors.grade}
                  selectClassName="bg-[#1A1B1D]"
                />

                <StyledSelect
                  id="stGov"
                  label="المحافظة *"
                  value={gov}
                  onChange={(val) => {
                    setGov(val);
                    if (errors.gov) setErrors((p) => ({ ...p, gov: '' }));
                  }}
                  placeholder="اختر المحافظة"
                  options={EGYPT_GOVERNORATES.map((gName) => ({
                    value: gName,
                    label: gName,
                  }))}
                  error={errors.gov}
                  selectClassName="bg-[#1A1B1D]"
                />
              </div>

              <p className="text-[11px] text-[#787D85] inline-flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-[#8AB4F8] shrink-0" />
                <span>يُثبّت الصف الدراسي لحسابك وتُخصص لك كل الدروس والامتحانات بناءً عليه.</span>
              </p>

              <div>
                <label
                  htmlFor="stWhatsapp"
                  className="block text-xs font-bold text-[#EAECEF] mb-1.5"
                >
                  رقم الهاتف / الواتساب *
                </label>
                <input
                  id="stWhatsapp"
                  type="tel"
                  inputMode="numeric"
                  dir="ltr"
                  autoComplete="tel"
                  value={whatsapp}
                  onChange={(e) => {
                    setWhatsapp(e.target.value);
                    if (errors.whatsapp) setErrors((p) => ({ ...p, whatsapp: '' }));
                  }}
                  placeholder="010xxxxxxxx"
                  className={`${inputBaseClass} text-right font-mono-tech`}
                />
                {errors.whatsapp && (
                  <p className="mt-1 text-xs text-[#F87171] font-medium">{errors.whatsapp}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="stPassword"
                  className="block text-xs font-bold text-[#EAECEF] mb-1.5"
                >
                  كلمة المرور (6 أحرف أو أرقام على الأقل) *
                </label>
                <div className="relative">
                  <input
                    id="stPassword"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (errors.password) setErrors((p) => ({ ...p, password: '' }));
                    }}
                    placeholder="اختر كلمة مرور لحفظ حسابك"
                    className={`${inputBaseClass} pl-12`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    className="w-11 h-11 rounded-lg absolute left-1 top-1/2 -translate-y-1/2 text-[#A6ABB2] hover:text-[#EAECEF] flex items-center justify-center cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {errors.password && (
                  <p className="mt-1 text-xs text-[#F87171] font-medium">{errors.password}</p>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-12 px-5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white font-bold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>
                  {submitting ? 'جاري التسجيل...' : 'إنشاء الحساب والدخول للمنصة'}
                </span>
                <ArrowLeft className="w-4 h-4" />
              </button>
            </form>

            <div className="pt-4 border-t border-[#313337] text-center text-xs sm:text-sm text-[#A6ABB2]">
              لديك حساب بالفعل؟{' '}
              <button
                type="button"
                onClick={() => switchView('login')}
                className="text-[#8AB4F8] hover:underline font-bold cursor-pointer"
              >
                تسجيل الدخول
              </button>
            </div>
          </section>
        </main>
      )}

      {/* Clean Minimal Footer */}
      <footer className="border-t border-[#313337] bg-[#1A1B1D] py-5 px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-xs sm:text-sm text-[#A6ABB2]">
        <div className="max-w-6xl mx-auto flex items-center justify-center text-center">
          <p>
            جميع الحقوق محفوظة © 2026 — منصة{' '}
            <span className="text-[#EAECEF] font-bold">Gehad EL-Masry</span> | حيتان الكيمياء والعلوم
          </p>
        </div>
      </footer>
    </div>
  );
};
