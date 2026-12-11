import { DifficultyLevel, ExamScopeType } from '../types/platform';

export interface SavedPracticeAnswer {
  selectedIndex: number;
  isCorrect: boolean;
  correctIndex: number;
  exp: string;
}

export interface SavedPracticeSession {
  version: 1;
  studentId: string;
  filters: {
    chapter: number;
    lesson: number;
    difficulty: 'all' | DifficultyLevel;
  };
  questionIds: string[];
  currentIndex: number;
  answers: Record<string, SavedPracticeAnswer>;
  updatedAtMs: number;
}

export interface SavedExamSession {
  version: 1;
  studentId: string;
  examId: string;
  examTitle: string;
  scope: ExamScopeType;
  totalQuestions: number;
  questionIds?: string[];
  currentQuestionIndex: number;
  answers: Record<number, number>;
  durationSecTotal: number;
  startedAtMs: number;
  endsAtMs: number;
  updatedAtMs: number;
}

let activeRunningExamId: string | null = null;

export function setActiveRunningExamId(examId: string | null): void {
  activeRunningExamId = examId;
}

export function getActiveRunningExamId(): string | null {
  return activeRunningExamId;
}

export type PracticeSessionMode = 'bank' | 'saved' | 'mistakes' | `lesson:${string}`;

const practiceKey = (studentId: string, mode: PracticeSessionMode = 'bank') =>
  mode === 'bank'
    ? `gehad_practice_session_v1_${studentId}`
    : `gehad_practice_session_v1_${studentId}_${mode}`;
const examsMapKey = (studentId: string) => `gehad_exam_sessions_v1_${studentId}`;

export function loadPracticeSession(
  studentId: string,
  mode: PracticeSessionMode = 'bank'
): SavedPracticeSession | null {
  try {
    const raw = window.localStorage.getItem(practiceKey(studentId, mode));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedPracticeSession;
    if (
      !parsed ||
      parsed.version !== 1 ||
      parsed.studentId !== studentId ||
      !Array.isArray(parsed.questionIds) ||
      parsed.questionIds.length === 0
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function savePracticeSession(
  session: SavedPracticeSession,
  mode: PracticeSessionMode = 'bank'
): void {
  try {
    window.localStorage.setItem(practiceKey(session.studentId, mode), JSON.stringify(session));
  } catch {
    // Ignore storage quota / privacy restrictions
  }
}

export function clearPracticeSession(
  studentId: string,
  mode: PracticeSessionMode = 'bank'
): void {
  try {
    window.localStorage.removeItem(practiceKey(studentId, mode));
  } catch {
    // Ignore
  }
}

export function loadExamSessionsMap(studentId: string): Record<string, SavedExamSession> {
  try {
    const raw = window.localStorage.getItem(examsMapKey(studentId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, SavedExamSession>;
    if (!parsed || typeof parsed !== 'object') return {};
    const clean: Record<string, SavedExamSession> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v && v.version === 1 && v.studentId === studentId && typeof v.endsAtMs === 'number') {
        clean[k] = v;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function loadExamSession(studentId: string, examId: string): SavedExamSession | null {
  const map = loadExamSessionsMap(studentId);
  return map[examId] || null;
}

export function saveExamSession(session: SavedExamSession): void {
  try {
    const map = loadExamSessionsMap(session.studentId);
    map[session.examId] = session;
    window.localStorage.setItem(examsMapKey(session.studentId), JSON.stringify(map));
    window.dispatchEvent(new CustomEvent('gehad:exam-sessions-updated'));
  } catch {
    // Ignore
  }
}

export function clearExamSession(studentId: string, examId: string): void {
  try {
    const map = loadExamSessionsMap(studentId);
    if (examId in map) {
      delete map[examId];
      window.localStorage.setItem(examsMapKey(studentId), JSON.stringify(map));
      window.dispatchEvent(new CustomEvent('gehad:exam-sessions-updated'));
    }
  } catch {
    // Ignore
  }
}

export function computeRemainingExamSeconds(session: SavedExamSession, nowMs: number = Date.now()): number {
  return Math.max(0, Math.ceil((session.endsAtMs - nowMs) / 1000));
}
