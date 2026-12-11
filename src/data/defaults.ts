import {
  AnnouncementItem,
  GradeDescriptor,
  GradeName,
  LessonItem,
  PeriodicElement,
  PrecipitateItem,
} from '../types/platform';

export const VODAFONE_PRIMARY = '01090026997';
export const VODAFONE_SECONDARY = '01091314237';

export const DEFAULT_SCHEDULE_TEXT =
  'يتم نشر حصص الشرح والمراجعات والامتحانات الأسبوعية بانتظام حسب جدول كل صف دراسي.';

export const POINTS_RULE_SUMMARY =
  'تُحتسب النقاط تلقائياً من نتائج الامتحانات وإتمام مشاهدة دروس المنهج.';

export const TEACHER_QUALIFICATIONS: string[] = [
  'الباحثة في المناهج وطرق التدريس الحديثة.',
  'حاصلة على ماجستير المناهج وطرق التدريس – جامعة الفيوم.',
  'حاصلة على الدبلوم التربوي المهني والخاص في طرق التدريس للكيمياء والعلوم – جامعة الفيوم.',
  'حاصلة على شهادة مدرب دولي معتمد (TOT).',
  'متخصصة في برامج التفوق الدراسي والبرمجة اللغوية العصبية (NLP).',
  'مؤلفة لعدة كتب في التخصص وتبسيط الكيمياء والعلوم المتكاملة.',
];

export const EGYPT_GOVERNORATES: string[] = [
  'القاهرة',
  'الجيزة',
  'الإسكندرية',
  'الدقهلية',
  'الشرقية',
  'المنوفية',
  'القليوبية',
  'البحيرة',
  'الغربية',
  'بورسعيد',
  'دمياط',
  'الإسماعيلية',
  'السويس',
  'كفر الشيخ',
  'الفيوم',
  'بني سويف',
  'المنيا',
  'أسيوط',
  'سوهاج',
  'قنا',
  'الأقصر',
  'أسوان',
  'البحر الأحمر',
  'الوادي الجديد',
  'مطروح',
  'شمال سيناء',
  'جنوب سيناء',
];

export const GRADE_DESCRIPTORS: GradeDescriptor[] = [
  {
    name: 'الأول الإعدادي',
    label: 'الصف الأول الإعدادي',
    stage: 'prep',
    gradeNum: 1,
    subject: 'العلوم',
  },
  {
    name: 'الثاني الإعدادي',
    label: 'الصف الثاني الإعدادي',
    stage: 'prep',
    gradeNum: 2,
    subject: 'العلوم',
  },
  {
    name: 'الثالث الإعدادي',
    label: 'الصف الثالث الإعدادي',
    stage: 'prep',
    gradeNum: 3,
    subject: 'العلوم',
  },
  {
    name: 'الأول الثانوي',
    label: 'الصف الأول الثانوي',
    stage: 'sec',
    gradeNum: 1,
    subject: 'العلوم المتكاملة',
  },
  {
    name: 'الثاني الثانوي',
    label: 'الصف الثاني الثانوي',
    stage: 'sec',
    gradeNum: 2,
    subject: 'الكيمياء',
  },
  {
    name: 'الثالث الثانوي',
    label: 'الصف الثالث الثانوي',
    stage: 'sec',
    gradeNum: 3,
    subject: 'الكيمياء',
  },
];

export function getGradeDescriptor(grade: GradeName): GradeDescriptor {
  return (
    GRADE_DESCRIPTORS.find((item) => item.name === grade) ||
    GRADE_DESCRIPTORS[GRADE_DESCRIPTORS.length - 1]
  );
}

export const CHAPTER_NAMES: string[] = [
  'الباب الأول',
  'الباب الثاني',
  'الباب الثالث',
  'الباب الرابع',
  'الباب الخامس',
];

export const LESSON_NAMES: string[] = [
  'الدرس الأول',
  'الدرس الثاني',
  'الدرس الثالث',
  'الدرس الرابع',
  'الدرس الخامس',
];

export function formatChapterLabel(ch: number): string {
  if (!Number.isFinite(ch) || ch <= 0) return 'المنهج كاملاً';
  return CHAPTER_NAMES[ch - 1] || `الباب ${ch}`;
}

export function getStudentRankTitle(points: number): string {
  const safePoints = Math.max(0, Number(points || 0));
  if (safePoints >= 1000) return 'أسطورة الكيمياء';
  if (safePoints >= 500) return 'بطل التفوق العلمي';
  if (safePoints >= 200) return 'باحث متميز';
  if (safePoints >= 50) return 'طالب مجتهد';
  return 'طالب جديد';
}

export function isSafeHttpUrl(rawUrl: string): boolean {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/uploads/') && !trimmed.includes('..') && !trimmed.includes('\\')) {
    return /^\/uploads\/[a-zA-Z0-9._/-]+$/.test(trimmed);
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export interface DetectedVideoSource {
  kind: 'youtube' | 'direct' | 'external' | 'none';
  url: string;
  videoId?: string;
}

const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{6,20}$/;

export function detectVideoSource(rawUrl: string): DetectedVideoSource {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || !isSafeHttpUrl(trimmed)) {
    return { kind: 'none', url: '' };
  }

  if (trimmed.startsWith('/uploads/')) {
    return { kind: 'direct', url: trimmed };
  }

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');

    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0] || '';
      if (YOUTUBE_ID_RE.test(id)) {
        return { kind: 'youtube', url: trimmed, videoId: id };
      }
    }

    if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'youtube-nocookie.com'
    ) {
      const vParam = parsed.searchParams.get('v') || '';
      if (YOUTUBE_ID_RE.test(vParam)) {
        return { kind: 'youtube', url: trimmed, videoId: vParam };
      }
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (
        parts.length >= 2 &&
        (parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live') &&
        YOUTUBE_ID_RE.test(parts[1] || '')
      ) {
        return { kind: 'youtube', url: trimmed, videoId: parts[1] };
      }
    }

    if (/\.(mp4|webm|ogg|mov|m3u8)(\?.*)?$/i.test(parsed.pathname)) {
      return { kind: 'direct', url: trimmed };
    }

    return { kind: 'external', url: trimmed };
  } catch {
    return { kind: 'none', url: '' };
  }
}

export type AnnouncementLifecycleStatus = 'active' | 'scheduled' | 'expired' | 'draft';

export function getAnnouncementStatus(ann: AnnouncementItem): AnnouncementLifecycleStatus {
  if (ann.isPublished === false) return 'draft';
  const now = Date.now();
  if (ann.publishedAtIso) {
    const startMs = Date.parse(ann.publishedAtIso);
    if (!Number.isNaN(startMs) && startMs > now) {
      return 'scheduled';
    }
  }
  if (ann.expiresAtIso) {
    const endMs = Date.parse(ann.expiresAtIso);
    if (!Number.isNaN(endMs) && endMs <= now) {
      return 'expired';
    }
  }
  return 'active';
}

export function isAnnouncementActive(ann: AnnouncementItem): boolean {
  return getAnnouncementStatus(ann) === 'active';
}

function inferGradeFromLessonKey(key: string): GradeName {
  const m = /^(prep|sec)_g([1-3])_/.exec(key) || /^found_(prep|sec)_g([1-3])_/.exec(key);
  if (m) {
    const stage = m[1];
    const gNum = Number(m[2]);
    const match = GRADE_DESCRIPTORS.find((g) => g.stage === stage && g.gradeNum === gNum);
    if (match) return match.name;
  }
  return 'الثالث الثانوي';
}

export interface PublishedLessonEntry {
  key: string;
  title: string;
  lessonNum: number;
  chapterNum: number;
  isFoundation: boolean;
  access: 'free' | 'paid';
  url: string;
}

export function getPublishedChaptersForGrade(
  lessons: Record<string, LessonItem>,
  grade: GradeName
): number[] {
  const set = new Set<number>();
  for (const [key, item] of Object.entries(lessons || {})) {
    if (!item || key.startsWith('found_')) continue;
    const itemGrade = item.targetGrade || inferGradeFromLessonKey(key);
    if (itemGrade !== grade) continue;
    const m = /_ch(\d+)_ls(\d+)$/.exec(key);
    if (!m) continue;
    const chNum = Number(m[1]);
    if (Number.isInteger(chNum) && chNum >= 1) {
      set.add(chNum);
    }
  }
  return Array.from(set).sort((a, b) => a - b);
}

export function getPublishedLessonsForGrade(
  lessons: Record<string, LessonItem>,
  grade: GradeName,
  chapterNum: number
): PublishedLessonEntry[] {
  const entries: PublishedLessonEntry[] = [];
  for (const [key, item] of Object.entries(lessons || {})) {
    if (!item) continue;
    const itemGrade = item.targetGrade || inferGradeFromLessonKey(key);
    if (itemGrade !== grade) continue;

    if (chapterNum === 0) {
      if (!key.startsWith('found_')) continue;
      const fm = /_(\d+)$/.exec(key);
      const lessonNum = fm ? Number(fm[1]) : entries.length + 1;
      entries.push({
        key,
        title: item.title || `درس تأهيلي ${lessonNum}`,
        lessonNum,
        chapterNum: 0,
        isFoundation: true,
        access: item.access === 'free' ? 'free' : 'paid',
        url: item.url || '',
      });
      continue;
    }

    if (key.startsWith('found_')) continue;
    const cm = /_ch(\d+)_ls(\d+)$/.exec(key);
    if (!cm) continue;
    const ch = Number(cm[1]);
    const ls = Number(cm[2]);
    if (ch !== chapterNum) continue;

    entries.push({
      key,
      title: item.title || `الدرس ${ls}`,
      lessonNum: ls,
      chapterNum: ch,
      isFoundation: false,
      access: item.access === 'free' ? 'free' : 'paid',
      url: item.url || '',
    });
  }

  return entries.sort((a, b) => a.lessonNum - b.lessonNum);
}

export const ELEMENTS_DATA: PeriodicElement[] = [
  { num: 1, sym: 'H', name: 'الهيدروجين', mass: '1.008', config: '1s¹', ox: '+1, -1', category: 'لافلز' },
  { num: 6, sym: 'C', name: 'الكربون', mass: '12.011', config: '[He] 2s² 2p²', ox: '+4, +2, -4', category: 'لافلز' },
  { num: 7, sym: 'N', name: 'النيتروجين', mass: '14.007', config: '[He] 2s² 2p³', ox: '+5, +3, -3', category: 'لافلز' },
  { num: 8, sym: 'O', name: 'الأكسجين', mass: '15.999', config: '[He] 2s² 2p⁴', ox: '-2, -1', category: 'لافلز' },
  { num: 11, sym: 'Na', name: 'الصوديوم', mass: '22.990', config: '[Ne] 3s¹', ox: '+1', category: 'فلز قلوي' },
  { num: 12, sym: 'Mg', name: 'المغنيسيوم', mass: '24.305', config: '[Ne] 3s²', ox: '+2', category: 'قلوي أرضي' },
  { num: 13, sym: 'Al', name: 'الألومنيوم', mass: '26.982', config: '[Ne] 3s² 3p¹', ox: '+3', category: 'فلز' },
  { num: 16, sym: 'S', name: 'الكبريت', mass: '32.06', config: '[Ne] 3s² 3p⁴', ox: '-2, +4, +6', category: 'لافلز' },
  { num: 17, sym: 'Cl', name: 'الكلور', mass: '35.45', config: '[Ne] 3s² 3p⁵', ox: '-1, +1, +5, +7', category: 'هالوجين' },
  { num: 19, sym: 'K', name: 'البوتاسيوم', mass: '39.098', config: '[Ar] 4s¹', ox: '+1', category: 'فلز قلوي' },
  { num: 20, sym: 'Ca', name: 'الكالسيوم', mass: '40.078', config: '[Ar] 4s²', ox: '+2', category: 'قلوي أرضي' },
  { num: 21, sym: 'Sc', name: 'السكانديوم', mass: '44.956', config: '[Ar] 4s² 3d¹', ox: '+3', category: 'عنصر انتقالي' },
  { num: 22, sym: 'Ti', name: 'التيتانيوم', mass: '47.867', config: '[Ar] 4s² 3d²', ox: '+2, +3, +4', category: 'عنصر انتقالي' },
  { num: 26, sym: 'Fe', name: 'الحديد', mass: '55.845', config: '[Ar] 4s² 3d⁶', ox: '+2, +3, +6', category: 'عنصر انتقالي' },
  { num: 23, sym: 'V', name: 'الفاناديوم', mass: '50.942', config: '[Ar] 4s² 3d³', ox: '+2, +3, +4, +5', category: 'عنصر انتقالي' },
  { num: 24, sym: 'Cr', name: 'الكروم', mass: '51.996', config: '[Ar] 4s¹ 3d⁵', ox: '+2, +3, +6', category: 'عنصر انتقالي' },
  { num: 25, sym: 'Mn', name: 'المنجنيز', mass: '54.938', config: '[Ar] 4s² 3d⁵', ox: '+2, +3, +4, +6, +7', category: 'عنصر انتقالي' },
  { num: 27, sym: 'Co', name: 'الكوبلت', mass: '58.933', config: '[Ar] 4s² 3d⁷', ox: '+2, +3, +4', category: 'عنصر انتقالي' },
  { num: 28, sym: 'Ni', name: 'النيكل', mass: '58.693', config: '[Ar] 4s² 3d⁸', ox: '+2, +3, +4', category: 'عنصر انتقالي' },
  { num: 29, sym: 'Cu', name: 'النحاس', mass: '63.546', config: '[Ar] 4s¹ 3d¹⁰', ox: '+1, +2', category: 'عنصر انتقالي' },
  { num: 30, sym: 'Zn', name: 'الخارصين', mass: '65.38', config: '[Ar] 4s² 3d¹⁰', ox: '+2', category: 'عنصر غير انتقالي' },
];

export const PRECIPITATES_DATA: PrecipitateItem[] = [
  {
    formula: 'AgCl',
    name: 'كلوريد الفضة',
    color: '#F3F4F6',
    desc: 'راسب أبيض يصبح بنفسجياً عند تعرضه للضوء ويذوب في محلول النشادر المركز.',
  },
  {
    formula: 'AgBr',
    name: 'بروميد الفضة',
    color: '#FDE68A',
    desc: 'راسب أبيض مصفر يغمق لونه في الضوء ويذوب ببطء في محلول النشادر المركز.',
  },
  {
    formula: 'AgI',
    name: 'يوديد الفضة',
    color: '#FACC15',
    desc: 'راسب أصفر لا يذوب في محلول النشادر المركز.',
  },
  {
    formula: 'Fe(OH)₂',
    name: 'هيدروكسيد الحديد (II)',
    color: '#D9F99D',
    desc: 'راسب أبيض مخضر يزداد اخضراراً عند تعرضه للهواء نتيجة الأكسدة الجزئية.',
  },
  {
    formula: 'Fe(OH)₃',
    name: 'هيدروكسيد الحديد (III)',
    color: '#9A3412',
    desc: 'راسب جيلاتيني بني محمر يذوب في الأحماض المعدنية المخففة.',
  },
  {
    formula: 'Al(OH)₃',
    name: 'هيدروكسيد الألومنيوم',
    color: '#E5E7EB',
    desc: 'راسب أبيض جيلاتيني يذوب في الأحماض المخففة وفي الزيادة من هيدروكسيد الصوديوم.',
  },
  {
    formula: 'BaSO₄',
    name: 'كبريتات الباريوم',
    color: '#FFFFFF',
    desc: 'راسب أبيض لا يذوب في حمض الهيدروكلوريك المخفف (مميز لأنيون الكبريتات).',
  },
  {
    formula: 'CuS',
    name: 'كبريتيد النحاس (II)',
    color: '#1F2937',
    desc: 'راسب أسود يذوب في حمض النيتريك الساخن.',
  },
  {
    formula: 'CaCO₃',
    name: 'كربونات الكالسيوم',
    color: '#F9FAFB',
    desc: 'راسب أبيض يتكون عند إمرار ثاني أكسيد الكربون في ماء الجير لفترة قصيرة.',
  },
];
