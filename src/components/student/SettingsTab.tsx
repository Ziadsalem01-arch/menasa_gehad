import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Bell,
  CreditCard,
  ExternalLink,
  History,
  KeyRound,
  Lock,
  LogOut,
  MapPin,
  Pencil,
  Phone,
  Save,
  User,
} from 'lucide-react';
import {
  EGYPT_GOVERNORATES,
  VODAFONE_PRIMARY,
  VODAFONE_SECONDARY,
} from '../../data/defaults';
import { normalizeDigits } from '../../utils/platformHelpers';
import { ThemeId } from '../../theme/themes';
import {
  AccountSectionTarget,
  StudentHomePayload,
  StudentNotificationsConfig,
  StudentSettingsPayload,
} from '../../types/platform';
import { AppearanceSettingsSection } from '../ui/AppearanceSettingsSection';
import { StyledSelect } from '../ui/StyledSelect';

interface SettingsTabProps {
  data: StudentSettingsPayload;
  ranking?: StudentHomePayload['ranking'] | null;
  sectionTrigger?: { target: AccountSectionTarget; nonce: number } | null;
  theme: ThemeId;
  onSelectTheme: (theme: ThemeId) => void;
  onUpdateProfile: (payload: {
    name?: string;
    gov?: string;
    whatsapp?: string;
    notifications?: StudentNotificationsConfig;
  }) => Promise<void>;
  onRedeemCode: (code: string) => Promise<void>;
  onOpenVodafone: (label: string) => void;
  onLogout: () => void;
  onShowToast?: (msg: string, variant?: 'success' | 'warning' | 'error') => void;
}

type EditableField = 'name' | 'gov' | 'whatsapp';

export const SettingsTab: React.FC<SettingsTabProps> = ({
  data,
  sectionTrigger,
  theme,
  onSelectTheme,
  onUpdateProfile,
  onRedeemCode,
  onOpenVodafone,
  onLogout,
  onShowToast,
}) => {
  const [profilePageOpen, setProfilePageOpen] = useState(false);
  const [editingField, setEditingField] = useState<EditableField | null>(null);

  const [nameInput, setNameInput] = useState(data.student.name);
  const [govInput, setGovInput] = useState(data.student.gov);
  const [whatsappInput, setWhatsappInput] = useState(data.student.whatsapp);
  const [savingField, setSavingField] = useState<EditableField | null>(null);
  const [fieldError, setFieldError] = useState('');

  const [codeInput, setCodeInput] = useState('');
  const [redeemMsg, setRedeemMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [redeeming, setRedeeming] = useState(false);
  const codeInputRef = useRef<HTMLInputElement>(null);

  const [notifs, setNotifs] = useState<StudentNotificationsConfig>(data.student.notifications);

  useEffect(() => {
    setNameInput(data.student.name);
    setGovInput(data.student.gov);
    setWhatsappInput(data.student.whatsapp);
    setNotifs(data.student.notifications);
  }, [data.student]);

  useEffect(() => {
    if (!sectionTrigger) return;
    if (sectionTrigger.target === 'profile') {
      setProfilePageOpen(true);
      setEditingField(null);
      setFieldError('');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setProfilePageOpen(false);
    setEditingField(null);
    setFieldError('');

    const idMap: Record<Exclude<AccountSectionTarget, 'profile'>, string> = {
      top: 'account-top',
      subscriptions: 'account-codes',
      security: 'account-security',
    };
    const targetId = idMap[sectionTrigger.target];
    window.requestAnimationFrame(() => {
      const el = document.getElementById(targetId);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }, [sectionTrigger]);

  const openProfilePage = () => {
    setProfilePageOpen(true);
    setEditingField(null);
    setFieldError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const closeProfilePage = () => {
    setProfilePageOpen(false);
    setEditingField(null);
    setFieldError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const startEditingField = (field: EditableField) => {
    setFieldError('');
    setNameInput(data.student.name);
    setGovInput(data.student.gov);
    setWhatsappInput(data.student.whatsapp);
    setEditingField(field);
  };

  const cancelEditingField = () => {
    setEditingField(null);
    setFieldError('');
    setNameInput(data.student.name);
    setGovInput(data.student.gov);
    setWhatsappInput(data.student.whatsapp);
  };

  const handleSaveSingleField = async (e: React.FormEvent, field: EditableField) => {
    e.preventDefault();
    setFieldError('');

    const payload: { name?: string; gov?: string; whatsapp?: string } = {};

    if (field === 'name') {
      const cleanName = nameInput.trim();
      if (cleanName.length < 4) {
        setFieldError('يرجى إدخال اسم الطالب ثلاثي بشكل صحيح (4 أحرف على الأقل).');
        return;
      }
      payload.name = cleanName;
    } else if (field === 'gov') {
      const cleanGov = govInput.trim();
      if (cleanGov.length < 2) {
        setFieldError('يرجى اختيار المحافظة بشكل صحيح.');
        return;
      }
      payload.gov = cleanGov;
    } else if (field === 'whatsapp') {
      const cleanPhone = normalizeDigits(whatsappInput);
      if (!/^[0-9]{11}$/.test(cleanPhone)) {
        setFieldError('يجب أن يتكون رقم الواتساب من 11 رقماً صحيحاً (مثال: 010xxxxxxxx).');
        return;
      }
      payload.whatsapp = cleanPhone;
    }

    setSavingField(field);
    try {
      await onUpdateProfile(payload);
      setEditingField(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر حفظ التعديل.';
      setFieldError(msg);
      onShowToast?.(msg, 'error');
    } finally {
      setSavingField(null);
    }
  };

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = codeInput.trim();
    if (!clean) return;
    setRedeemMsg(null);
    setRedeeming(true);
    try {
      await onRedeemCode(clean);
      setRedeemMsg({
        type: 'ok',
        text: `تم تفعيل الكود بنجاح لصف ${data.student.grade}.`,
      });
      setCodeInput('');
    } catch (err) {
      setRedeemMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'تعذر تفعيل الكود.',
      });
    } finally {
      setRedeeming(false);
    }
  };

  const toggleNotif = async (key: keyof StudentNotificationsConfig) => {
    const prev = notifs;
    const next = { ...notifs, [key]: !notifs[key] };
    setNotifs(next);
    try {
      await onUpdateProfile({ notifications: next });
    } catch (err) {
      setNotifs(prev);
      onShowToast?.(
        err instanceof Error ? err.message : 'تعذر تحديث إعدادات الإشعارات.',
        'error'
      );
    }
  };

  const govOptions = [
    ...(!EGYPT_GOVERNORATES.includes(govInput) && govInput.trim() !== ''
      ? [{ value: govInput, label: govInput }]
      : []),
    ...EGYPT_GOVERNORATES.map((item) => ({ value: item, label: item })),
  ];

  /* ==================== SUB-PAGE: البيانات الشخصية ==================== */
  if (profilePageOpen) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-[#313337]">
          <div>
            <button
              type="button"
              onClick={closeProfilePage}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-[#202124] border border-[#313337] hover:border-[#8AB4F8] text-xs font-bold text-[#EAECEF] cursor-pointer mb-2"
            >
              <ArrowRight className="w-4 h-4" />
              <span>رجوع</span>
            </button>
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#EAECEF]">
              البيانات الشخصية
            </h2>
            <p className="text-xs sm:text-sm text-[#A6ABB2] mt-0.5">
              اختر أي بيان لتعديله وحفظه بشكل مستقل.
            </p>
          </div>
        </div>

        <div className="space-y-3.5">
          {/* اسم الطالب */}
          <div className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#202124] border border-[#313337] flex items-center justify-center shrink-0">
                  <User className="w-4 h-4 text-[#8AB4F8]" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#A6ABB2]">اسم الطالب</p>
                  <p className="text-sm sm:text-base font-bold text-[#EAECEF] truncate mt-0.5">
                    {data.student.name}
                  </p>
                </div>
              </div>

              {editingField !== 'name' && (
                <button
                  type="button"
                  onClick={() => startEditingField('name')}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-[#202124] border border-[#313337] hover:border-[#8AB4F8] text-xs font-bold text-[#EAECEF] cursor-pointer shrink-0 transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5 text-[#8AB4F8]" />
                  <span>تعديل</span>
                </button>
              )}
            </div>

            {editingField === 'name' && (
              <form
                onSubmit={(e) => handleSaveSingleField(e, 'name')}
                className="pt-3 border-t border-[#313337] space-y-3"
              >
                <label htmlFor="editStudentName" className="block text-xs font-bold text-[#A6ABB2]">
                  الاسم الجديد
                </label>
                <input
                  id="editStudentName"
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="أدخل اسم الطالب ثلاثي"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#202124] border border-[#313337] text-base sm:text-sm text-[#EAECEF] focus:border-[#8AB4F8] focus:outline-none"
                />
                {fieldError && (
                  <p className="text-xs font-semibold text-[#F87171]">{fieldError}</p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    disabled={savingField === 'name'}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingField === 'name' ? 'جاري الحفظ...' : 'حفظ الاسم'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={cancelEditingField}
                    className="min-h-[44px] px-4 rounded-xl bg-[#202124] border border-[#313337] hover:border-[#8AB4F8] text-xs font-bold text-[#A6ABB2] hover:text-[#EAECEF] cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* المحافظة */}
          <div className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#202124] border border-[#313337] flex items-center justify-center shrink-0">
                  <MapPin className="w-4 h-4 text-[#8AB4F8]" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#A6ABB2]">المحافظة</p>
                  <p className="text-sm sm:text-base font-bold text-[#EAECEF] truncate mt-0.5">
                    {data.student.gov}
                  </p>
                </div>
              </div>

              {editingField !== 'gov' && (
                <button
                  type="button"
                  onClick={() => startEditingField('gov')}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-[#202124] border border-[#313337] hover:border-[#8AB4F8] text-xs font-bold text-[#EAECEF] cursor-pointer shrink-0 transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5 text-[#8AB4F8]" />
                  <span>تعديل</span>
                </button>
              )}
            </div>

            {editingField === 'gov' && (
              <form
                onSubmit={(e) => handleSaveSingleField(e, 'gov')}
                className="pt-3 border-t border-[#313337] space-y-3"
              >
                <StyledSelect
                  id="editStudentGov"
                  label="اختر المحافظة"
                  value={govInput}
                  onChange={setGovInput}
                  options={govOptions}
                />
                {fieldError && (
                  <p className="text-xs font-semibold text-[#F87171]">{fieldError}</p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    disabled={savingField === 'gov'}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingField === 'gov' ? 'جاري الحفظ...' : 'حفظ المحافظة'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={cancelEditingField}
                    className="min-h-[44px] px-4 rounded-xl bg-[#202124] border border-[#313337] hover:border-[#8AB4F8] text-xs font-bold text-[#A6ABB2] hover:text-[#EAECEF] cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* رقم الواتساب */}
          <div className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#202124] border border-[#313337] flex items-center justify-center shrink-0">
                  <Phone className="w-4 h-4 text-[#8AB4F8]" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#A6ABB2]">رقم الواتساب</p>
                  <p
                    dir="ltr"
                    className="text-sm sm:text-base font-bold font-mono-tech tabular-nums text-[#EAECEF] text-right mt-0.5"
                  >
                    {data.student.whatsapp}
                  </p>
                </div>
              </div>

              {editingField !== 'whatsapp' && (
                <button
                  type="button"
                  onClick={() => startEditingField('whatsapp')}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-[#202124] border border-[#313337] hover:border-[#8AB4F8] text-xs font-bold text-[#EAECEF] cursor-pointer shrink-0 transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5 text-[#8AB4F8]" />
                  <span>تعديل</span>
                </button>
              )}
            </div>

            {editingField === 'whatsapp' && (
              <form
                onSubmit={(e) => handleSaveSingleField(e, 'whatsapp')}
                className="pt-3 border-t border-[#313337] space-y-3"
              >
                <label
                  htmlFor="editStudentWhatsapp"
                  className="block text-xs font-bold text-[#A6ABB2]"
                >
                  رقم الواتساب الجديد (11 رقماً)
                </label>
                <input
                  id="editStudentWhatsapp"
                  type="tel"
                  inputMode="numeric"
                  dir="ltr"
                  value={whatsappInput}
                  onChange={(e) => setWhatsappInput(e.target.value)}
                  placeholder="010xxxxxxxx"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#202124] border border-[#313337] text-base sm:text-sm font-mono-tech text-[#EAECEF] text-right focus:border-[#8AB4F8] focus:outline-none"
                />
                <p className="text-[11px] text-[#787D85]">
                  يُستخدم هذا الرقم للتواصل عبر واتساب ولا يغيّر رقم تسجيل الدخول الأصلي للحساب.
                </p>
                {fieldError && (
                  <p className="text-xs font-semibold text-[#F87171]">{fieldError}</p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    disabled={savingField === 'whatsapp'}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingField === 'whatsapp' ? 'جاري الحفظ...' : 'حفظ الرقم'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={cancelEditingField}
                    className="min-h-[44px] px-4 rounded-xl bg-[#202124] border border-[#313337] hover:border-[#8AB4F8] text-xs font-bold text-[#A6ABB2] hover:text-[#EAECEF] cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* الصف الدراسي (مثبت) */}
          <div className="bg-[#1A1B1D] border border-[#8AB4F8]/35 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#202124] border border-[#8AB4F8]/35 flex items-center justify-center shrink-0">
                <Lock className="w-4 h-4 text-[#8AB4F8]" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#A6ABB2]">الصف الدراسي</p>
                <p className="text-sm sm:text-base font-bold text-[#8AB4F8] mt-0.5">
                  {data.student.grade}
                </p>
              </div>
            </div>
            <span className="text-xs font-semibold text-[#787D85] shrink-0">مثبّت للحساب</span>
          </div>
        </div>
      </div>
    );
  }

  /* ==================== MAIN VIEW: حسابي ==================== */
  return (
    <div id="account-top" className="space-y-5">
      {/* 1. البيانات الشخصية + زر تعديل */}
      <section
        id="account-profile"
        className="scroll-mt-20 bg-[#1A1B1D] border border-[#313337] rounded-2xl p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#313337]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#202124] border border-[#313337] flex items-center justify-center shrink-0">
              <User className="w-4 h-4 text-[#8AB4F8]" />
            </div>
            <h2 className="text-base sm:text-lg font-extrabold text-[#EAECEF] truncate">
              البيانات الشخصية
            </h2>
          </div>

          <button
            type="button"
            onClick={openProfilePage}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-[#202124] border border-[#313337] hover:border-[#8AB4F8] text-xs font-bold text-[#8AB4F8] cursor-pointer shrink-0 transition-colors"
          >
            <Pencil className="w-3.5 h-3.5 shrink-0" />
            <span>تعديل</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="bg-[#202124] border border-[#313337] rounded-xl px-3.5 py-2.5 space-y-1">
            <p className="text-[#A6ABB2] font-semibold">اسم الطالب</p>
            <p className="text-sm font-bold text-[#EAECEF] truncate">{data.student.name}</p>
          </div>

          <div className="bg-[#202124] border border-[#313337] rounded-xl px-3.5 py-2.5 space-y-1">
            <p className="text-[#A6ABB2] font-semibold">الصف الدراسي</p>
            <p className="text-sm font-bold text-[#8AB4F8] truncate">{data.student.grade}</p>
          </div>

          <div className="bg-[#202124] border border-[#313337] rounded-xl px-3.5 py-2.5 space-y-1">
            <p className="text-[#A6ABB2] font-semibold">المحافظة</p>
            <p className="text-sm font-bold text-[#EAECEF] truncate">{data.student.gov}</p>
          </div>

          <div className="bg-[#202124] border border-[#313337] rounded-xl px-3.5 py-2.5 space-y-1">
            <p className="text-[#A6ABB2] font-semibold">رقم الواتساب</p>
            <p dir="ltr" className="text-sm font-bold font-mono-tech tabular-nums text-[#EAECEF] text-right">
              {data.student.whatsapp}
            </p>
          </div>
        </div>
      </section>

      {/* 2. إعدادات المظهر (Theme System) */}
      <AppearanceSettingsSection theme={theme} onSelectTheme={onSelectTheme} />

      {/* 3. تفعيل كود اشتراك */}
      <form
        id="account-codes"
        onSubmit={handleRedeem}
        className="scroll-mt-20 bg-[#202124] border border-[#8AB4F8]/45 rounded-2xl p-5 space-y-4"
      >
        <div className="flex items-center gap-2 text-sm font-bold text-[#EAECEF]">
          <KeyRound className="w-4 h-4 text-[#8AB4F8]" />
          <span>تفعيل كود اشتراك</span>
        </div>

        <p className="text-xs text-[#A6ABB2]">
          الكود يجب أن يكون مخصصاً لـ <strong className="text-[#8AB4F8]">{data.student.grade}</strong>{' '}
          وساري الصلاحية.
        </p>

        {redeemMsg && (
          <div
            className={`p-3 rounded-xl text-xs font-semibold border ${
              redeemMsg.type === 'ok'
                ? 'bg-[#34D399]/15 border-[#34D399]/40 text-[#34D399]'
                : 'bg-[#F87171]/15 border-[#F87171]/40 text-[#F87171]'
            }`}
          >
            {redeemMsg.text}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            ref={codeInputRef}
            type="text"
            dir="ltr"
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value)}
            placeholder="HOUT-SEC3-2026"
            className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#1A1B1D] border border-[#313337] text-base sm:text-sm font-mono-tech text-[#EAECEF] focus:border-[#8AB4F8] focus:outline-none"
          />
          <button
            type="submit"
            disabled={redeeming || !codeInput.trim()}
            className="min-h-[44px] px-5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-xs sm:text-sm font-bold cursor-pointer shrink-0"
          >
            {redeeming ? 'جاري التفعيل...' : 'تفعيل الكود'}
          </button>
        </div>
      </form>

      {/* 5. سجل الأكواد والتفعيلات */}
      <section className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-[#EAECEF]">
          <History className="w-4 h-4 text-[#8AB4F8]" />
          <span>سجل الأكواد والتفعيلات</span>
        </div>

        {data.codeHistory.length === 0 ? (
          <div className="flex flex-col items-center justify-center text-center space-y-3 py-3">
            <p className="text-xs text-[#A6ABB2]">لم يتم تفعيل أي أكواد بعد.</p>
            <button
              type="button"
              onClick={() => onOpenVodafone(`اشتراك ${data.student.grade}`)}
              className="min-h-[44px] px-5 rounded-xl bg-[#202124] border border-[#313337] hover:border-[#8AB4F8] text-xs font-bold text-[#EAECEF] cursor-pointer transition-colors"
            >
              طلب كود اشتراك جديد
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {data.codeHistory.map((rec) => (
              <div
                key={rec.id}
                className="bg-[#202124] border border-[#313337] rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <span className="text-[#EAECEF] font-semibold">
                  {rec.targetLabel} ·{' '}
                  <span className="font-mono-tech text-[#8AB4F8]">{rec.code}</span>
                </span>
                <span className="text-[#787D85]">{rec.activatedAt}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 5. الإشعارات */}
      <section
        id="account-security"
        className="scroll-mt-20 bg-[#1A1B1D] border border-[#313337] rounded-2xl p-5 space-y-2"
      >
        <div className="flex items-center gap-2 text-base font-extrabold text-[#EAECEF] pb-1">
          <Bell className="w-4 h-4 text-[#8AB4F8]" />
          <span>الإشعارات</span>
        </div>

        <div className="divide-y divide-[#313337]/70">
          {[
            { key: 'announcements' as const, label: 'إعلانات المعلمة والتحديثات' },
            { key: 'exams' as const, label: 'تنبيهات الامتحانات المتاحة' },
            { key: 'teacherReplies' as const, label: 'ردود المعلمة على أسئلتك' },
          ].map((item) => {
            const active = Boolean(notifs[item.key]);
            return (
              <button
                key={item.key}
                type="button"
                role="switch"
                aria-checked={active}
                onClick={() => toggleNotif(item.key)}
                className="w-full min-h-[52px] py-2.5 flex items-center justify-between gap-4 cursor-pointer text-right group"
              >
                <span className="text-sm font-semibold text-[#EAECEF] group-hover:text-[#8AB4F8] transition-colors">
                  {item.label}
                </span>

                <span
                  dir="ltr"
                  aria-hidden="true"
                  className={`w-12 h-7 rounded-full p-0.5 transition-colors duration-200 flex items-center shrink-0 ${
                    active ? 'bg-[#2563EB]' : 'switch-track-off'
                  }`}
                >
                  <span
                    className={`w-6 h-6 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                      active ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 7. الدعم والمساعدة وطلب الأكواد */}
      <section className="bg-[#1A1B1D] border border-[#313337] rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-[#EAECEF]">
          <CreditCard className="w-4 h-4 text-[#8AB4F8]" />
          <span>الدعم والمساعدة وطلب الأكواد</span>
        </div>
        <p className="text-xs text-[#A6ABB2] leading-relaxed">
          فودافون كاش: <strong dir="ltr">{VODAFONE_PRIMARY}</strong> /{' '}
          <strong dir="ltr">{VODAFONE_SECONDARY}</strong>
        </p>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => onOpenVodafone(`اشتراك ${data.student.grade}`)}
            className="min-h-[44px] px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold cursor-pointer"
          >
            بيانات التحويل
          </button>
          <a
            href={`https://wa.me/2${VODAFONE_PRIMARY}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-[#34D399] text-[#131314] text-xs font-bold"
          >
            <span>دعم واتساب</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </section>

      {/* 8. تسجيل الخروج في الأسفل بلون تحذيري */}
      <section className="bg-[#1A1B1D] border border-[#F87171]/35 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-bold text-[#F87171]">تسجيل الخروج</h3>
          <p className="text-xs text-[#A6ABB2] mt-1">
            يُحفظ تقدمك ودرجاتك وأكوادك بأمان في حسابك عند العودة.
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="min-h-[44px] px-5 rounded-xl bg-[#F87171]/15 border border-[#F87171]/50 hover:bg-[#F87171] hover:text-[#131314] text-[#F87171] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors shrink-0"
        >
          <LogOut className="w-4 h-4" />
          <span>تسجيل الخروج</span>
        </button>
      </section>
    </div>
  );
};
