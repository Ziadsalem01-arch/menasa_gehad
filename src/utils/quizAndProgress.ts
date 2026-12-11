import { formatChapterLabel, LESSON_NAMES } from '../data/defaults';
import {
  BankQuestion,
  CodeSubscriptionType,
  DifficultyLevel,
  GradeName,
  StudentChapterView,
} from '../types/platform';

/**
 * Fisher-Yates shuffle that guarantees a different permutation from `previousIds`
 * (or from the original array order) whenever `items.length >= 2`.
 */
export function shuffleQuizItems<T extends { id: string }>(
  items: readonly T[],
  previousIds?: readonly string[],
  rng: () => number = Math.random
): T[] {
  const copy = [...items];
  if (copy.length <= 1) return copy;

  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }

  const matchesOriginal = copy.every((item, idx) => item.id === items[idx]?.id);
  const matchesPrevious =
    Boolean(previousIds && previousIds.length === copy.length) &&
    copy.every((item, idx) => item.id === previousIds?.[idx]);

  if (matchesOriginal || matchesPrevious) {
    // Rotate by 1 so the order is strictly different from both where possible
    const first = copy.shift();
    if (first !== undefined) copy.push(first);
    if (
      copy.length >= 3 &&
      ((previousIds && copy.every((item, idx) => item.id === previousIds[idx])) ||
        copy.every((item, idx) => item.id === items[idx]?.id))
    ) {
      [copy[0], copy[1]] = [copy[1], copy[0]];
    }
  }

  return copy;
}

/**
 * Computes real integer watch percentage (0..100) from playback timestamps without any artificial minimum floor.
 */
export function computeWatchProgressPct(currentTimeSec: number, durationSec: number): number {
  if (!Number.isFinite(currentTimeSec) || !Number.isFinite(durationSec) || durationSec <= 0) {
    return 0;
  }
  const raw = (Math.max(0, currentTimeSec) / durationSec) * 100;
  return Math.min(100, Math.max(0, Math.round(raw)));
}

/**
 * Determines whether watch progress should be synced to the server now.
 */
export function shouldReportWatchProgress(
  lastSyncedPct: number,
  currentPct: number,
  forceFlush = false
): boolean {
  const safeLast = Math.min(100, Math.max(0, Math.round(lastSyncedPct || 0)));
  const safeCur = Math.min(100, Math.max(0, Math.round(currentPct || 0)));
  if (safeCur <= 0 || safeCur <= safeLast) return false;
  if (forceFlush) return true;
  if (safeCur >= 100 && safeLast < 100) return true;
  if (safeLast < 80 && safeCur >= 80) return true;
  return safeCur - safeLast >= 5;
}

export interface CodeSubscriptionTypeOption {
  value: CodeSubscriptionType;
  label: string;
}

export function getAvailableCodeSubscriptionTypes(params: {
  hasPublishedChapters: boolean;
  hasPublishedLessons: boolean;
  hasExams: boolean;
  hasNotes: boolean;
}): CodeSubscriptionTypeOption[] {
  const options: CodeSubscriptionTypeOption[] = [
    { value: 'full_grade', label: 'فتح الصف بالكامل' },
  ];
  if (params.hasPublishedChapters) {
    options.push({ value: 'chapter', label: 'باب محدد (مرفوع)' });
  }
  if (params.hasPublishedLessons) {
    options.push({ value: 'lesson', label: 'درس محدد (مرفوع)' });
  }
  if (params.hasExams) {
    options.push({ value: 'exam', label: 'امتحان محدد' });
  }
  if (params.hasNotes) {
    options.push({ value: 'note', label: 'مذكرة محددة' });
  }
  return options;
}

export function resolveGradeContentAvailability(params: {
  targetGrade: GradeName;
  publishedChaptersCount: number;
  foundationLessonsCount: number;
  exams: ReadonlyArray<{ targetGrade: GradeName }>;
  notes: ReadonlyArray<{ targetGrade: GradeName }>;
}) {
  return getAvailableCodeSubscriptionTypes({
    hasPublishedChapters: params.publishedChaptersCount > 0,
    hasPublishedLessons: params.publishedChaptersCount > 0 || params.foundationLessonsCount > 0,
    hasExams: params.exams.some((e) => e.targetGrade === params.targetGrade),
    hasNotes: params.notes.some((n) => n.targetGrade === params.targetGrade),
  });
}

export function buildContentOnlyChapterOptions(
  items: ReadonlyArray<{ chapter: number }>,
  chapters: readonly StudentChapterView[] = [],
  allLabel = 'جميع الأبواب'
): { value: string; label: string }[] {
  const options: { value: string; label: string }[] = [{ value: '0', label: allLabel }];
  if (items.some((item) => item.chapter === 0)) {
    options.push({ value: '-1', label: 'أسئلة عامة على المنهج كله' });
  }
  const uniqueChapters = Array.from(
    new Set(items.map((item) => item.chapter).filter((ch) => Number.isInteger(ch) && ch >= 1))
  ).sort((a, b) => a - b);

  for (const ch of uniqueChapters) {
    const chItem = chapters.find((c) => c.chapterNum === ch && c.chapterName);
    options.push({
      value: String(ch),
      label: chItem?.chapterName || formatChapterLabel(ch),
    });
  }
  return options;
}

export function buildContentOnlyLessonOptions(
  items: ReadonlyArray<{ chapter: number; lesson: number }>,
  selectedChapter: number,
  chapters: readonly StudentChapterView[] = []
): { value: string; label: string }[] {
  if (selectedChapter === -1) {
    return [{ value: '0', label: 'على المنهج كله' }];
  }
  if (selectedChapter === 0) {
    return [{ value: '0', label: 'اختر الباب أولاً أو جميع الدروس' }];
  }

  const chapterLessonsMap = new Map<number, string>();
  const matchingChapter = chapters.find((ch) => ch.chapterNum === selectedChapter);
  if (matchingChapter) {
    for (const ls of matchingChapter.lessons) {
      if (!chapterLessonsMap.has(ls.lessonNum) && ls.title) {
        chapterLessonsMap.set(ls.lessonNum, ls.title);
      }
    }
  }

  const chapterItems = items.filter((q) => q.chapter === selectedChapter);
  const options: { value: string; label: string }[] = [{ value: '0', label: 'جميع دروس الباب' }];
  if (chapterItems.some((q) => q.lesson === 0)) {
    options.push({ value: '-1', label: 'أسئلة شاملة على الباب كاملاً' });
  }

  const uniqueLessons = Array.from(
    new Set(chapterItems.map((q) => q.lesson).filter((ls) => Number.isInteger(ls) && ls >= 1))
  ).sort((a, b) => a - b);

  for (const ls of uniqueLessons) {
    const defaultName = LESSON_NAMES[ls - 1] || `الدرس ${ls}`;
    const customTitle = chapterLessonsMap.get(ls);
    options.push({
      value: String(ls),
      label: customTitle ? `${defaultName} — ${customTitle}` : defaultName,
    });
  }
  return options;
}

export function getMatchingSavedQuestions(
  savedQuestions: readonly BankQuestion[],
  filters: {
    chapter: number;
    lesson: number;
    difficulty: 'all' | DifficultyLevel;
  }
): BankQuestion[] {
  return savedQuestions.filter((q) => {
    if (filters.chapter === -1 && q.chapter !== 0) return false;
    if (filters.chapter > 0 && q.chapter !== filters.chapter) return false;
    if (filters.chapter > 0 && filters.lesson !== 0) {
      if (filters.lesson === -1 && q.lesson !== 0) return false;
      if (filters.lesson > 0 && q.lesson !== filters.lesson) return false;
    }
    if (filters.difficulty !== 'all' && q.difficulty !== filters.difficulty) return false;
    return true;
  });
}

export function filterPracticeBankQuestions(
  bankQuestions: readonly BankQuestion[],
  savedQuestions: readonly BankQuestion[],
  filters: {
    chapter: number;
    lesson: number;
    difficulty: 'all' | DifficultyLevel;
    savedOnly: boolean;
  }
): BankQuestion[] {
  const useSaved = filters.savedOnly && savedQuestions.length > 0;
  const pool = useSaved ? savedQuestions : bankQuestions;
  return pool.filter((q) => {
    if (filters.chapter === -1 && q.chapter !== 0) return false;
    if (filters.chapter > 0 && q.chapter !== filters.chapter) return false;
    if (filters.chapter > 0 && filters.lesson !== 0) {
      if (filters.lesson === -1 && q.lesson !== 0) return false;
      if (filters.lesson > 0 && q.lesson !== filters.lesson) return false;
    }
    if (filters.difficulty !== 'all' && q.difficulty !== filters.difficulty) return false;
    return true;
  });
}

