import React, { useEffect, useState } from 'react';
import {
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';
import { VODAFONE_PRIMARY, VODAFONE_SECONDARY } from '../../data/defaults';
import { getAdminAuthStatus } from '../../services/localPlatformService';
import { StudentProfile } from '../../types/platform';

/* ==================== 1. Code Activation Modal ==================== */
interface CodeModalProps {
  isOpen: boolean;
  targetLabel: string;
  studentGrade?: string;
  onClose: () => void;
  onRedeemCode: (code: string) => Promise<void>;
  onRequestPurchase: () => void;
}

export const CodeActivationModal: React.FC<CodeModalProps> = ({
  isOpen,
  targetLabel,
  studentGrade,
  onClose,
  onRedeemCode,
  onRequestPurchase,
}) => {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setCode('');
      setError('');
      setSubmitting(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async () => {
    const clean = code.trim();
    if (!clean) {
      setError('يرجى إدخال كود التفعيل أولاً.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await onRedeemCode(clean);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تفعيل الكود.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#131314]/85 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="code-modal-title"
    >
      <div className="w-full max-w-md bg-[#202124] border border-[#313337] rounded-2xl p-5 sm:p-6 shadow-2xl max-h-[90dvh] overflow-y-auto">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#282A2D] border border-[#313337] flex items-center justify-center text-[#8AB4F8]">
              <KeyRound className="w-4 h-4" />
            </div>
            <h3 id="code-modal-title" className="text-base font-bold text-[#EAECEF]">
              تفعيل كود الاشتراك
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-11 h-11 rounded-xl bg-[#282A2D] text-[#A6ABB2] hover:text-[#EAECEF] flex items-center justify-center cursor-pointer shrink-0"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-[#A6ABB2] mb-2 leading-relaxed">{targetLabel}</p>
        {studentGrade && (
          <p className="text-xs text-[#8AB4F8] mb-4">
            سيتم التحقق من مطابقة الكود لصفك الدراسي ({studentGrade}) وصلاحيته.
          </p>
        )}

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-[#F87171]/15 border border-[#F87171]/40 text-xs text-[#F87171] font-semibold">
            {error}
          </div>
        )}

        <div className="mb-4">
          <label className="block text-xs font-bold text-[#A6ABB2] mb-1.5">
            أدخل كود الاشتراك
          </label>
          <input
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSubmit();
            }}
            placeholder="HOUT-XXXX-2026"
            dir="ltr"
            className="w-full px-4 py-3 rounded-xl bg-[#1A1B1D] border border-[#313337] text-center text-base sm:text-sm font-mono-tech font-semibold tracking-wider text-[#EAECEF] placeholder-[#787D85] focus:border-[#8AB4F8] focus:outline-none"
          />
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            disabled={submitting}
            onClick={handleSubmit}
            className="flex-1 min-h-[48px] py-3 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white font-bold text-sm transition-colors cursor-pointer"
          >
            {submitting ? 'جاري التحقق...' : 'تفعيل الكود الآن'}
          </button>
          <button
            type="button"
            onClick={onRequestPurchase}
            className="min-h-[48px] py-3 px-4 rounded-xl bg-[#282A2D] border border-[#313337] hover:border-[#8AB4F8] text-[#EAECEF] font-semibold text-sm transition-colors cursor-pointer"
          >
            طلب كود اشتراك
          </button>
        </div>
      </div>
    </div>
  );
};

/* ==================== 2. Vodafone Cash Modal ==================== */
interface VodafoneModalProps {
  isOpen: boolean;
  targetLabel: string;
  student: StudentProfile | null;
  onClose: () => void;
}

export const VodafoneCashModal: React.FC<VodafoneModalProps> = ({
  isOpen,
  targetLabel,
  student,
  onClose,
}) => {
  if (!isOpen) return null;

  const stInfo = student
    ? `الاسم: ${student.name}\nالصف: ${student.grade}\nالمحافظة: ${student.gov}\nرقم الطالب: ${student.whatsapp}`
    : 'طالب جديد بالمنصة';
  const msg = encodeURIComponent(
    `السلام عليكم أ/ جهاد المصري 🐋\nأرغب في تفعيل الاشتراك في:\n📌 ${targetLabel}\n\nبياناتي:\n${stInfo}\n(مرفق صورة إيصال تحويل فودافون كاش)`
  );
  const whatsappUrl = `https://wa.me/2${VODAFONE_PRIMARY}?text=${msg}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#131314]/85 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="voda-modal-title"
    >
      <div className="w-full max-w-lg bg-[#202124] border border-[#313337] rounded-2xl p-5 sm:p-6 shadow-2xl max-h-[90dvh] overflow-y-auto">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#282A2D] border border-[#313337] flex items-center justify-center text-[#8AB4F8]">
              <CreditCard className="w-4 h-4" />
            </div>
            <h3 id="voda-modal-title" className="text-base font-bold text-[#EAECEF]">
              الاشتراك عبر فودافون كاش
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-11 h-11 rounded-xl bg-[#282A2D] text-[#A6ABB2] hover:text-[#EAECEF] flex items-center justify-center cursor-pointer shrink-0"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-[#A6ABB2] mb-4">
          للاشتراك في:{' '}
          <strong className="text-[#EAECEF] font-bold">
            {targetLabel || 'محتوى الصف الدراسي'}
          </strong>
        </p>

        <div className="bg-[#1A1B1D] border border-dashed border-[#8AB4F8]/50 rounded-xl p-5 text-center mb-4">
          <p className="text-xs font-semibold text-[#A6ABB2] mb-2">
            حوّل قيمة الاشتراك على رقم فودافون كاش التالي:
          </p>
          <p
            className="text-2xl font-extrabold text-[#8AB4F8] font-mono-tech tracking-wider tabular-nums my-1"
            dir="ltr"
          >
            {VODAFONE_PRIMARY}
          </p>
          <p className="text-xs text-[#A6ABB2] mt-2">
            أو الرقم البديل:{' '}
            <strong className="text-[#EAECEF] font-mono-tech tabular-nums" dir="ltr">
              {VODAFONE_SECONDARY}
            </strong>
          </p>
        </div>

        <p className="text-xs sm:text-sm text-[#A6ABB2] leading-relaxed mb-5">
          بعد إتمام التحويل، اضغط على الزر أدناه لإرسال صورة إيصال التحويل وبياناتك مباشرة إلى واتساب أ/ جهاد المصري لاستلام كود التفعيل المخصص لصفك.
        </p>

        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full min-h-[48px] py-3.5 px-5 rounded-xl bg-[#34D399] hover:bg-[#2db67b] text-[#131314] font-bold text-sm transition-colors flex items-center justify-center gap-2"
        >
          <span>إرسال إيصال التحويل عبر واتساب الآن</span>
          <ExternalLink className="w-4 h-4" />
        </a>
      </div>
    </div>
  );
};

/* ==================== 3. Admin Auth Modal (Local Password Auth) ==================== */
interface AdminAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAdminPasswordSignIn: (password: string) => Promise<void>;
}

export const AdminAuthModal: React.FC<AdminAuthModalProps> = ({
  isOpen,
  onClose,
  onAdminPasswordSignIn,
}) => {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isPasswordConfigured, setIsPasswordConfigured] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setPassword('');
    setShowPassword(false);
    setError('');
    setSubmitting(false);

    let active = true;
    getAdminAuthStatus()
      .then((res) => {
        if (active) setIsPasswordConfigured(res.isPasswordConfigured);
      })
      .catch(() => {
        if (active) setIsPasswordConfigured(true);
      });

    return () => {
      active = false;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) {
      setError('يرجى إدخال كلمة مرور لوحة الإدارة.');
      return;
    }
    if (isPasswordConfigured === false && password.trim().length < 6) {
      setError('يرجى تعيين كلمة مرور من 6 أحرف أو أرقام على الأقل.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await onAdminPasswordSignIn(password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر التحقق من كلمة مرور الإدارة.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#131314]/85 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-auth-title"
    >
      <div className="w-full max-w-sm bg-[#202124] border border-[#313337] rounded-2xl p-5 sm:p-6 shadow-2xl max-h-[90dvh] overflow-y-auto">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#282A2D] border border-[#313337] flex items-center justify-center text-[#8AB4F8]">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <h3 id="admin-auth-title" className="text-base font-bold text-[#EAECEF]">
              دخول لوحة المعلمة
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-11 h-11 rounded-xl bg-[#282A2D] text-[#A6ABB2] hover:text-[#EAECEF] flex items-center justify-center cursor-pointer shrink-0"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs sm:text-sm text-[#A6ABB2] mb-4 leading-relaxed">
          {isPasswordConfigured === false
            ? 'أول دخول محلي: عيّني كلمة مرور جديدة (6 أحرف أو أرقام على الأقل) لحماية لوحة تحكم أ/ جهاد المصري.'
            : 'أدخلي كلمة مرور الإدارة للوصول إلى لوحة تحكم أ/ جهاد المصري وإدارة المحتوى والطلاب.'}
        </p>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-[#F87171]/15 border border-[#F87171]/40 text-xs text-[#F87171] font-semibold">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="adminPasswordInput"
              className="block text-xs font-bold text-[#A6ABB2] mb-1.5"
            >
              {isPasswordConfigured === false ? 'كلمة المرور الجديدة للإدارة' : 'كلمة مرور الإدارة'}
            </label>
            <div className="relative">
              <input
                id="adminPasswordInput"
                type={showPassword ? 'text' : 'password'}
                autoComplete={isPasswordConfigured === false ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  isPasswordConfigured === false ? '6 أحرف أو أرقام على الأقل' : 'أدخل كلمة المرور'
                }
                className="w-full h-12 px-4 pl-12 rounded-xl bg-[#1A1B1D] border border-[#313337] text-base sm:text-sm text-[#EAECEF] placeholder-[#787D85] focus:border-[#8AB4F8] focus:outline-none"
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
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white font-bold text-sm transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Lock className="w-4 h-4 shrink-0" />
            <span>
              {submitting
                ? 'جاري التحقق...'
                : isPasswordConfigured === false
                ? 'حفظ كلمة المرور والدخول'
                : 'دخول لوحة الإدارة'}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
};

/* ==================== 4. Video Player Modal ==================== */
export {
  LessonVideoPlayerModal as VideoPlayerModal,
  type VideoPlaylistItem,
} from './LessonVideoPlayerModal';
