import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  CHAPTER_NAMES,
  DEFAULT_SCHEDULE_TEXT,
  GRADE_DESCRIPTORS,
  POINTS_RULE_SUMMARY,
  TEACHER_QUALIFICATIONS,
  VODAFONE_PRIMARY,
  VODAFONE_SECONDARY,
  getGradeDescriptor,
  getStudentRankTitle,
} from '../src/data/defaults.ts';
import type {
  AccessType,
  AdminDashboardState,
  AdminStudentResultRecord,
  AnnouncementItem,
  AnswerReviewDetail,
  BankQuestion,
  CodeActivationRecord,
  CodeSubscriptionType,
  DifficultyLevel,
  ExamAttemptResult,
  ExamItem,
  ExamQuestion,
  ExamScopeType,
  GradeDescriptor,
  GradeName,
  GradeRankingEntry,
  HonorStudent,
  HtmlExamItem,
  LessonItem,
  LessonProgressEntry,
  LiveSessionItem,
  NoteCategory,
  NoteItem,
  QaItem,
  StageType,
  StructuredCode,
  StudentActivityLog,
  StudentChapterView,
  StudentEntitlement,
  StudentExamView,
  StudentHomePayload,
  StudentLessonView,
  StudentNotificationsConfig,
  StudentProfile,
  StudentQuestionsHubPayload,
  StudentSettingsPayload,
  StudentTeacherHubPayload,
  SubscriberRecord,
  WrongQuestionRecord,
} from '../src/types/platform.ts';
import { normalizeDigits } from '../src/utils/platformHelpers.ts';

export interface PublicTeacherResponse {
  brand: string;
  subtitle: string;
  tagline: string;
  teacherName: string;
  teacherPhoto: string;
  location: string;
  vodafonePrimary: string;
  vodafoneSecondary: string;
  qualifications: string[];
  grades: GradeDescriptor[];
}

export interface FullStudentBundle {
  student: StudentProfile;
  home: StudentHomePayload;
  questions: StudentQuestionsHubPayload;
  teacher: StudentTeacherHubPayload;
  settings: StudentSettingsPayload;
}

const VALID_GRADES = new Set<GradeName>(GRADE_DESCRIPTORS.map((g) => g.name));

const DEFAULT_NOTIFICATIONS: StudentNotificationsConfig = {
  announcements: true,
  exams: true,
  liveSessions: true,
  teacherReplies: true,
};

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export class AppError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out as T;
}

function makeSafeId(prefix: string, raw?: string, maxLen = 120): string {
  const cleanRaw = (raw || `${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`)
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/^_+|_+$/g, '');
  const combined = `${prefix ? `${prefix}_` : ''}${cleanRaw || Date.now().toString(36)}`;
  return combined.slice(0, maxLen);
}

function isValidEntityId(id: string, maxLen = 128): boolean {
  return id.length >= 1 && id.length <= maxLen && /^[a-zA-Z0-9_-]+$/.test(id);
}

function normalizeCodeId(raw: string): string {
  return raw.trim().toUpperCase();
}

function formatArabicDateTime(d: Date = new Date()): string {
  try {
    return d.toLocaleString('ar-EG', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  } catch {
    return d.toISOString();
  }
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function getPerfLevel(pct: number): string {
  if (pct >= 90) return 'ممتاز';
  if (pct >= 75) return 'جيد جداً';
  if (pct >= 60) return 'جيد';
  if (pct >= 50) return 'مقبول';
  return 'يحتاج مراجعة';
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, hashHex] = parts;
  if (!salt || !hashHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hashHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function timingSafeTextEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function parseLessonKeyMeta(
  lessonKey: string,
  targetGrade?: GradeName
): {
  grade: GradeName;
  chapterNum?: number;
  lessonNum?: number;
} {
  const gd = GRADE_DESCRIPTORS.find((g) => lessonKey.startsWith(`${g.stage}_g${g.gradeNum}_`));
  const grade: GradeName =
    (targetGrade && VALID_GRADES.has(targetGrade) ? targetGrade : undefined) ||
    gd?.name ||
    'الثالث الثانوي';
  const chMatch = /_ch(\d+)_/.exec(lessonKey);
  const lsMatch = /_ls(\d+)/.exec(lessonKey);
  const chapterNum = chMatch ? Math.min(30, Math.max(1, Number(chMatch[1]) || 1)) : undefined;
  const lessonNum = lsMatch ? Math.min(50, Math.max(1, Number(lsMatch[1]) || 1)) : undefined;
  return {
    grade,
    chapterNum,
    lessonNum,
  };
}

function parseBankChapter(val: unknown, fallback = 1): number {
  if (val === undefined || val === null || val === '') return fallback;
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(30, Math.max(0, Math.trunc(num)));
}

function parseBankLesson(val: unknown, chapterVal: number, fallback = 1): number {
  if (chapterVal === 0) return 0;
  if (val === undefined || val === null || val === '') return fallback;
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(50, Math.max(0, Math.trunc(num)));
}

function isEntitlementActive(ent: StudentEntitlement): boolean {
  if (!ent.expiresAt) return true;
  const ms = Date.parse(ent.expiresAt);
  if (Number.isNaN(ms)) return true;
  return ms >= Date.now();
}

function getActiveEntitlements(
  rawList: StudentEntitlement[] | undefined,
  grade: GradeName
): StudentEntitlement[] {
  return (Array.isArray(rawList) ? rawList : []).filter(
    (e) => e && e.targetGrade === grade && isEntitlementActive(e)
  );
}

function isLessonUnlocked(
  lessonKey: string,
  lesson: LessonItem,
  chapterNum: number | undefined,
  entitlements: StudentEntitlement[]
): boolean {
  if (lesson.access === 'free') return true;
  return entitlements.some(
    (e) =>
      e.subscriptionType === 'full_grade' ||
      (typeof chapterNum === 'number' &&
        chapterNum >= 1 &&
        e.subscriptionType === 'chapter' &&
        String(e.targetId) === String(chapterNum)) ||
      (e.subscriptionType === 'lesson' && e.targetId === lessonKey)
  );
}

function isExamUnlocked(exam: ExamItem, entitlements: StudentEntitlement[]): boolean {
  if (exam.access === 'free') return true;
  return entitlements.some(
    (e) =>
      e.subscriptionType === 'full_grade' ||
      (e.subscriptionType === 'exam' && e.targetId === exam.id) ||
      (e.subscriptionType === 'chapter' && String(e.targetId) === String(exam.chapter))
  );
}

function isHtmlExamUnlocked(exam: HtmlExamItem, entitlements: StudentEntitlement[]): boolean {
  if (exam.access === 'free') return true;
  return entitlements.some(
    (e) =>
      e.subscriptionType === 'full_grade' ||
      (e.subscriptionType === 'exam' && e.targetId === exam.id) ||
      (e.subscriptionType === 'chapter' && String(e.targetId) === String(exam.chapter))
  );
}

function isNoteUnlocked(note: NoteItem, entitlements: StudentEntitlement[]): boolean {
  if (note.access === 'free') return true;
  return entitlements.some(
    (e) =>
      e.subscriptionType === 'full_grade' ||
      (e.subscriptionType === 'note' && e.targetId === note.id) ||
      (e.subscriptionType === 'chapter' && String(e.targetId) === String(note.chapter))
  );
}

export function createLocalPlatformDb(
  dbPath: string,
  options?: { envAdminPassword?: string }
) {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      role TEXT NOT NULL DEFAULT 'student',
      name TEXT NOT NULL,
      grade TEXT NOT NULL,
      gov TEXT NOT NULL,
      whatsapp TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      registered_at TEXT NOT NULL,
      last_active TEXT NOT NULL,
      points INTEGER NOT NULL DEFAULT 0,
      notifications_json TEXT NOT NULL,
      entitlements_json TEXT NOT NULL DEFAULT '[]',
      code_history_json TEXT NOT NULL DEFAULT '[]',
      saved_question_ids_json TEXT NOT NULL DEFAULT '[]',
      last_lesson_key TEXT,
      last_result_id TEXT,
      last_code_redemption_id TEXT,
      activities_json TEXT NOT NULL DEFAULT '[]',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      role TEXT NOT NULL,
      user_id TEXT,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS courses (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      target_grade TEXT NOT NULL,
      chapters_json TEXT NOT NULL DEFAULT '[]',
      access TEXT NOT NULL DEFAULT 'paid',
      track TEXT NOT NULL DEFAULT 'both',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lessons (
      id TEXT PRIMARY KEY,
      lesson_key TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      url TEXT NOT NULL DEFAULT '',
      access TEXT NOT NULL DEFAULT 'paid',
      code TEXT,
      is_trial INTEGER NOT NULL DEFAULT 0,
      target_grade TEXT NOT NULL,
      course_id TEXT,
      chapter_num INTEGER,
      lesson_num INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lesson_questions (
      id TEXT PRIMARY KEY,
      lesson_key TEXT NOT NULL,
      target_grade TEXT NOT NULL,
      chapter INTEGER NOT NULL DEFAULT 1,
      lesson INTEGER NOT NULL DEFAULT 1,
      difficulty TEXT NOT NULL DEFAULT 'medium',
      q TEXT NOT NULL,
      image_url TEXT,
      options_json TEXT NOT NULL DEFAULT '[]',
      correct INTEGER NOT NULL DEFAULT 0,
      exp TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS questions (
      id TEXT PRIMARY KEY,
      target_grade TEXT NOT NULL,
      chapter INTEGER NOT NULL DEFAULT 1,
      lesson INTEGER NOT NULL DEFAULT 1,
      difficulty TEXT NOT NULL DEFAULT 'medium',
      q TEXT NOT NULL,
      image_url TEXT,
      options_json TEXT NOT NULL DEFAULT '[]',
      correct INTEGER NOT NULL DEFAULT 0,
      exp TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS exams (
      id TEXT PRIMARY KEY,
      target_grade TEXT NOT NULL,
      stage TEXT NOT NULL DEFAULT 'sec',
      grade INTEGER NOT NULL DEFAULT 3,
      chapter INTEGER NOT NULL DEFAULT 1,
      chapters_json TEXT,
      lesson INTEGER NOT NULL DEFAULT 1,
      scope TEXT NOT NULL DEFAULT 'chapter',
      title TEXT NOT NULL,
      duration_min INTEGER NOT NULL DEFAULT 20,
      access TEXT NOT NULL DEFAULT 'paid',
      code TEXT,
      scheduled_at TEXT,
      upcoming_status TEXT NOT NULL DEFAULT 'open',
      challenge_points INTEGER,
      questions_json TEXT NOT NULL DEFAULT '[]',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS html_exams (
      id TEXT PRIMARY KEY,
      target_grade TEXT NOT NULL,
      stage TEXT NOT NULL DEFAULT 'sec',
      grade INTEGER NOT NULL DEFAULT 3,
      chapter INTEGER NOT NULL DEFAULT 1,
      lesson INTEGER NOT NULL DEFAULT 1,
      title TEXT NOT NULL,
      html_code TEXT NOT NULL DEFAULT '',
      access TEXT NOT NULL DEFAULT 'paid',
      code TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notes (
      id TEXT PRIMARY KEY,
      cat TEXT NOT NULL DEFAULT 'explanation',
      target_grade TEXT NOT NULL,
      stage TEXT NOT NULL DEFAULT 'sec',
      grade INTEGER NOT NULL DEFAULT 3,
      chapter INTEGER NOT NULL DEFAULT 1,
      title TEXT NOT NULL,
      url TEXT NOT NULL DEFAULT '',
      access TEXT NOT NULL DEFAULT 'paid',
      code TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS whale_bank (
      id TEXT PRIMARY KEY,
      target_grade TEXT NOT NULL,
      grade INTEGER NOT NULL DEFAULT 3,
      chapter INTEGER NOT NULL DEFAULT 1,
      title TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'url',
      url TEXT,
      html_code TEXT,
      access TEXT NOT NULL DEFAULT 'paid',
      code TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS codes (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      target_grade TEXT NOT NULL,
      subscription_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      target_label TEXT NOT NULL,
      expires_at TEXT NOT NULL DEFAULT '',
      max_uses INTEGER NOT NULL DEFAULT 1,
      used_count INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      created_at_str TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS code_redemptions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      code_id TEXT NOT NULL,
      target_grade TEXT NOT NULL,
      redeemed_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS live_sessions (
      id TEXT PRIMARY KEY,
      target_grade TEXT NOT NULL,
      title TEXT NOT NULL,
      day_time TEXT NOT NULL,
      join_url TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'upcoming',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id TEXT PRIMARY KEY,
      target_grade TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      published_at TEXT NOT NULL,
      published_at_iso TEXT,
      duration_hours INTEGER,
      expires_at_iso TEXT,
      is_published INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS honor_list (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      grade TEXT NOT NULL,
      target_grade TEXT,
      badge TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS qa_list (
      id TEXT PRIMARY KEY,
      student_id TEXT,
      student TEXT NOT NULL,
      target_grade TEXT NOT NULL,
      question TEXT NOT NULL,
      answer TEXT NOT NULL DEFAULT '',
      created_at_str TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS progress (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      target_grade TEXT NOT NULL,
      lesson_key TEXT NOT NULL,
      title TEXT NOT NULL,
      course_id TEXT,
      watched_pct INTEGER NOT NULL DEFAULT 0,
      completed INTEGER NOT NULL DEFAULT 0,
      updated_at_str TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS results (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      exam_id TEXT NOT NULL,
      exam_title TEXT NOT NULL,
      scope TEXT NOT NULL,
      target_grade TEXT NOT NULL,
      score INTEGER NOT NULL,
      total INTEGER NOT NULL,
      percentage INTEGER NOT NULL,
      points_earned INTEGER NOT NULL DEFAULT 0,
      duration_sec INTEGER NOT NULL DEFAULT 0,
      submitted_at TEXT NOT NULL,
      performance_level TEXT NOT NULL,
      answers_detail_json TEXT NOT NULL DEFAULT '[]',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS wrong_questions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      question_id TEXT NOT NULL,
      target_grade TEXT NOT NULL,
      chapter INTEGER NOT NULL DEFAULT 1,
      lesson INTEGER NOT NULL DEFAULT 1,
      source_title TEXT NOT NULL DEFAULT '',
      q TEXT NOT NULL,
      image_url TEXT,
      options_json TEXT NOT NULL DEFAULT '[]',
      selected_index INTEGER NOT NULL DEFAULT -1,
      correct_index INTEGER NOT NULL DEFAULT 0,
      exp TEXT NOT NULL DEFAULT '',
      recorded_at TEXT NOT NULL,
      resolved INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS leaderboard (
      uid TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      grade TEXT NOT NULL,
      points INTEGER NOT NULL DEFAULT 0,
      exams_count INTEGER NOT NULL DEFAULT 0,
      avg_pct INTEGER NOT NULL DEFAULT 0,
      registered_at TEXT NOT NULL,
      last_result_id TEXT,
      updated_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
    CREATE INDEX IF NOT EXISTS idx_courses_grade ON courses(target_grade);
    CREATE INDEX IF NOT EXISTS idx_lessons_grade ON lessons(target_grade);
    CREATE INDEX IF NOT EXISTS idx_lq_grade_key ON lesson_questions(target_grade, lesson_key);
    CREATE INDEX IF NOT EXISTS idx_questions_grade ON questions(target_grade);
    CREATE INDEX IF NOT EXISTS idx_exams_grade ON exams(target_grade);
    CREATE INDEX IF NOT EXISTS idx_progress_user ON progress(user_id);
    CREATE INDEX IF NOT EXISTS idx_results_user ON results(user_id);
    CREATE INDEX IF NOT EXISTS idx_wrong_user ON wrong_questions(user_id);
    CREATE INDEX IF NOT EXISTS idx_leaderboard_grade ON leaderboard(grade);

    DELETE FROM lesson_questions WHERE lesson_key LIKE 'trial_%';
    DELETE FROM progress WHERE lesson_key LIKE 'trial_%';
    DELETE FROM lessons WHERE lesson_key LIKE 'trial_%' OR is_trial = 1;
    DELETE FROM courses;
    DELETE FROM whale_bank;
    DELETE FROM exams WHERE scope = 'challenge';
    DELETE FROM codes WHERE subscription_type IN ('course', 'challenge', 'whaleBank');
  `);

  const runTransaction = <T>(fn: () => T): T => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // Ignore rollback failure
      }
      throw err;
    }
  };

  const getSetting = (key: string): string | null => {
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as
      | { value: string }
      | undefined;
    return row ? String(row.value) : null;
  };

  const setSetting = (key: string, value: string): void => {
    const now = Date.now();
    db.prepare(
      `INSERT INTO settings (key, value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    ).run(key, value, now);
  };

  const mapUserRowToProfile = (row: Record<string, unknown>): StudentProfile => {
    const rawNotifs = safeJsonParse<Partial<StudentNotificationsConfig>>(
      row.notifications_json,
      {}
    );
    return {
      id: String(row.id),
      name: String(row.name || ''),
      grade: (VALID_GRADES.has(row.grade as GradeName)
        ? row.grade
        : 'الثالث الثانوي') as GradeName,
      gov: String(row.gov || ''),
      whatsapp: String(row.whatsapp || ''),
      registeredAt: String(row.registered_at || ''),
      lastActive: String(row.last_active || ''),
      points: Number(row.points || 0),
      notifications: {
        announcements: Boolean(rawNotifs.announcements ?? true),
        exams: Boolean(rawNotifs.exams ?? true),
        liveSessions: Boolean(rawNotifs.liveSessions ?? true),
        teacherReplies: Boolean(rawNotifs.teacherReplies ?? true),
      },
    };
  };

  const createSession = (role: 'student' | 'admin', userId: string | null): string => {
    const token = crypto.randomBytes(32).toString('hex');
    const now = Date.now();
    db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);
    db.prepare(
      'INSERT INTO sessions (token, role, user_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?)'
    ).run(token, role, userId, now, now + SESSION_TTL_MS);
    return token;
  };

  const verifyStudentToken = (token?: string | null): string => {
    const clean = (token || '').trim();
    if (!clean) {
      throw new AppError('يرجى تسجيل الدخول برقم الهاتف أولاً.', 401);
    }
    const row = db
      .prepare('SELECT user_id, expires_at FROM sessions WHERE token = ? AND role = ?')
      .get(clean, 'student') as { user_id: string | null; expires_at: number } | undefined;
    if (!row || !row.user_id || Number(row.expires_at) < Date.now()) {
      throw new AppError('انتهت جلسة الطالب. يرجى تسجيل الدخول مجدداً.', 401);
    }
    return row.user_id;
  };

  const verifyAdminToken = (token?: string | null): boolean => {
    const clean = (token || '').trim();
    if (!clean) {
      throw new AppError('يرجى تسجيل الدخول إلى لوحة الإدارة أولاً.', 401);
    }
    const row = db
      .prepare('SELECT expires_at FROM sessions WHERE token = ? AND role = ?')
      .get(clean, 'admin') as { expires_at: number } | undefined;
    if (!row || Number(row.expires_at) < Date.now()) {
      throw new AppError('انتهت جلسة الإدارة. يرجى تسجيل الدخول مجدداً.', 401);
    }
    return true;
  };

  const revokeToken = (token?: string | null): void => {
    const clean = (token || '').trim();
    if (!clean) return;
    db.prepare('DELETE FROM sessions WHERE token = ?').run(clean);
  };

  /* ==================== Auth & Settings ==================== */

  const getAdminAuthStatus = (): { isPasswordConfigured: boolean } => {
    const envPass = (options?.envAdminPassword ?? '').trim();
    const storedHash = getSetting('adminPasswordHash');
    return {
      isPasswordConfigured: Boolean(envPass || storedHash),
    };
  };

  const loginOrSetupAdmin = (
    password: string
  ): { token: string; isFirstTimeSetup: boolean } => {
    const cleanPass = String(password || '');
    const envPass = (options?.envAdminPassword ?? '').trim();
    const storedHash = getSetting('adminPasswordHash');

    if (envPass) {
      if (!timingSafeTextEqual(cleanPass, envPass)) {
        throw new AppError('كلمة مرور الإدارة غير صحيحة.', 401);
      }
      return { token: createSession('admin', null), isFirstTimeSetup: false };
    }

    if (storedHash) {
      if (!verifyPassword(cleanPass, storedHash)) {
        throw new AppError('كلمة مرور الإدارة غير صحيحة.', 401);
      }
      return { token: createSession('admin', null), isFirstTimeSetup: false };
    }

    // First-time setup: save local hashed admin password in SQLite
    if (cleanPass.trim().length < 6) {
      throw new AppError('يرجى تعيين كلمة مرور للإدارة من 6 أحرف أو أرقام على الأقل.', 400);
    }
    setSetting('adminPasswordHash', hashPassword(cleanPass));
    return { token: createSession('admin', null), isFirstTimeSetup: true };
  };

  const getPublicTeacher = (): PublicTeacherResponse => {
    const teacherPhoto = getSetting('teacherPhoto') || '';
    return {
      brand: 'Gehad EL-Masry | حيتان الكيمياء والعلوم',
      subtitle: 'منصة أ/ جهاد المصري لتدريس الكيمياء والعلوم المتكاملة',
      tagline: 'على قدر أهدافنا .. تتسع الأرض لنا',
      teacherName: 'أ/ جهاد المصري',
      teacherPhoto,
      location: 'الفيوم - جمهورية مصر العربية',
      vodafonePrimary: VODAFONE_PRIMARY,
      vodafoneSecondary: VODAFONE_SECONDARY,
      qualifications: TEACHER_QUALIFICATIONS,
      grades: GRADE_DESCRIPTORS,
    };
  };

  const ensureLeaderboardEntry = (userRow: Record<string, unknown>) => {
    const uid = String(userRow.id);
    const exists = db.prepare('SELECT uid FROM leaderboard WHERE uid = ?').get(uid);
    if (!exists) {
      db.prepare(
        `INSERT INTO leaderboard (uid, name, grade, points, exams_count, avg_pct, registered_at, updated_at)
         VALUES (?, ?, ?, ?, 0, 0, ?, ?)`
      ).run(
        uid,
        String(userRow.name || ''),
        String(userRow.grade || 'الثالث الثانوي'),
        Number(userRow.points || 0),
        String(userRow.registered_at || formatArabicDateTime()),
        Date.now()
      );
    }
  };

  const loginStudentWithPhone = (payload: {
    whatsapp: string;
    password: string;
  }): { token: string; student: StudentProfile } => {
    const cleanPhone = normalizeDigits(payload.whatsapp);
    const cleanPassword = payload.password || '';

    if (!/^[0-9]{11}$/.test(cleanPhone)) {
      throw new AppError('يجب أن يتكون رقم الهاتف من 11 رقماً صحيحاً (مثال: 010xxxxxxxx).', 400);
    }
    if (!cleanPassword || cleanPassword.length < 6) {
      throw new AppError('كلمة المرور يجب أن تكون 6 أحرف أو أرقام على الأقل.', 400);
    }

    const row = db
      .prepare('SELECT * FROM users WHERE whatsapp = ?')
      .get(cleanPhone) as Record<string, unknown> | undefined;
    if (!row || !verifyPassword(cleanPassword, String(row.password_hash || ''))) {
      throw new AppError('رقم الهاتف أو كلمة المرور غير صحيحة. تأكد من البيانات وحاول مرة أخرى.', 401);
    }

    const nowStr = formatArabicDateTime();
    db.prepare('UPDATE users SET last_active = ?, updated_at = ? WHERE id = ?').run(
      nowStr,
      Date.now(),
      String(row.id)
    );
    ensureLeaderboardEntry(row);

    const profile = mapUserRowToProfile({ ...row, last_active: nowStr });
    const token = createSession('student', profile.id);
    return { token, student: profile };
  };

  const registerStudentWithPhone = (payload: {
    name: string;
    grade: GradeName;
    gov: string;
    whatsapp: string;
    password: string;
  }): { token: string; student: StudentProfile; alreadyRegistered?: boolean } => {
    const cleanName = payload.name.trim();
    const cleanGov = payload.gov.trim();
    const cleanPhone = normalizeDigits(payload.whatsapp);
    const cleanPassword = payload.password || '';

    if (cleanName.length < 4) {
      throw new AppError('يرجى إدخال اسم الطالب ثلاثي (4 أحرف على الأقل).', 400);
    }
    if (!VALID_GRADES.has(payload.grade)) {
      throw new AppError('يرجى اختيار الصف الدراسي الصحيح.', 400);
    }
    if (cleanGov.length < 2) {
      throw new AppError('يرجى اختيار المحافظة.', 400);
    }
    if (!/^[0-9]{11}$/.test(cleanPhone)) {
      throw new AppError('يجب أن يتكون رقم الهاتف من 11 رقماً صحيحاً (مثال: 010xxxxxxxx).', 400);
    }
    if (!cleanPassword || cleanPassword.length < 6) {
      throw new AppError('يرجى اختيار كلمة مرور من 6 أحرف أو أرقام على الأقل.', 400);
    }

    const existing = db
      .prepare('SELECT * FROM users WHERE whatsapp = ?')
      .get(cleanPhone) as Record<string, unknown> | undefined;

    if (existing) {
      if (verifyPassword(cleanPassword, String(existing.password_hash || ''))) {
        ensureLeaderboardEntry(existing);
        const student = mapUserRowToProfile(existing);
        const token = createSession('student', student.id);
        return { token, student, alreadyRegistered: true };
      }
      throw new AppError(
        'رقم الهاتف مسجل بالفعل على المنصة. يرجى تسجيل الدخول برقم الهاتف وكلمة المرور.',
        409
      );
    }

    const uid = makeSafeId('stu');
    const nowStr = formatArabicDateTime();
    const nowMs = Date.now();
    const passHash = hashPassword(cleanPassword);
    const initialActivities: StudentActivityLog[] = [
      { text: `تم إنشاء الحساب في صف ${payload.grade}`, time: nowStr },
    ];

    runTransaction(() => {
      db.prepare(
        `INSERT INTO users (
          id, role, name, grade, gov, whatsapp, password_hash,
          registered_at, last_active, points,
          notifications_json, entitlements_json, code_history_json,
          saved_question_ids_json, activities_json, created_at, updated_at
        ) VALUES (?, 'student', ?, ?, ?, ?, ?, ?, ?, 0, ?, '[]', '[]', '[]', ?, ?, ?)`
      ).run(
        uid,
        cleanName,
        payload.grade,
        cleanGov,
        cleanPhone,
        passHash,
        nowStr,
        nowStr,
        JSON.stringify(DEFAULT_NOTIFICATIONS),
        JSON.stringify(initialActivities),
        nowMs,
        nowMs
      );

      db.prepare(
        `INSERT INTO leaderboard (uid, name, grade, points, exams_count, avg_pct, registered_at, updated_at)
         VALUES (?, ?, ?, 0, 0, 0, ?, ?)`
      ).run(uid, cleanName, payload.grade, nowStr, nowMs);
    });

    const student: StudentProfile = {
      id: uid,
      name: cleanName,
      grade: payload.grade,
      gov: cleanGov,
      whatsapp: cleanPhone,
      registeredAt: nowStr,
      lastActive: nowStr,
      points: 0,
      notifications: { ...DEFAULT_NOTIFICATIONS },
    };

    const token = createSession('student', uid);
    return { token, student };
  };

  /* ==================== Student Read & Builders ==================== */

  const loadFullStudentBundle = (userId: string): FullStudentBundle => {
    const userRow = db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(userId) as Record<string, unknown> | undefined;
    if (!userRow) {
      throw new AppError('لم يتم العثور على بيانات حساب الطالب. يرجى التسجيل أولاً.', 404);
    }

    const profile = mapUserRowToProfile(userRow);
    const grade = profile.grade;
    const entitlements = getActiveEntitlements(
      safeJsonParse<StudentEntitlement[]>(userRow.entitlements_json, []),
      grade
    );
    const codeHistory = safeJsonParse<CodeActivationRecord[]>(userRow.code_history_json, []);
    const savedQuestionIds = safeJsonParse<string[]>(userRow.saved_question_ids_json, []);
    const lastLessonKey =
      typeof userRow.last_lesson_key === 'string' && userRow.last_lesson_key
        ? userRow.last_lesson_key
        : null;

    const lessonsRows = db
      .prepare("SELECT * FROM lessons WHERE target_grade = ? AND lesson_key NOT LIKE 'trial_%' AND is_trial = 0")
      .all(grade) as Record<string, unknown>[];
    const lessonsMap: Record<
      string,
      LessonItem & { chapterNum?: number; lessonNum?: number }
    > = {};
    for (const v of lessonsRows) {
      const key = String(v.lesson_key || v.id);
      lessonsMap[key] = {
        title: String(v.title || key),
        url: String(v.url || ''),
        access: (v.access === 'free' ? 'free' : 'paid') as AccessType,
        code: typeof v.code === 'string' && v.code ? v.code : undefined,
        targetGrade: v.target_grade as GradeName,
        chapterNum: typeof v.chapter_num === 'number' ? v.chapter_num : undefined,
        lessonNum: typeof v.lesson_num === 'number' ? v.lesson_num : undefined,
      };
    }

    const lqRows = db
      .prepare('SELECT * FROM lesson_questions WHERE target_grade = ? ORDER BY created_at ASC')
      .all(grade) as Record<string, unknown>[];
    const lessonQuestionsByKey: Record<string, BankQuestion[]> = {};
    for (const v of lqRows) {
      const lk = String(v.lesson_key || '');
      if (!lk) continue;
      if (!lessonQuestionsByKey[lk]) lessonQuestionsByKey[lk] = [];
      lessonQuestionsByKey[lk].push({
        id: String(v.id),
        targetGrade: v.target_grade as GradeName,
        chapter: Number(v.chapter ?? 1),
        lesson: Number(v.lesson ?? 1),
        difficulty: (v.difficulty as DifficultyLevel) || 'medium',
        q: String(v.q || ''),
        imageUrl: typeof v.image_url === 'string' && v.image_url ? v.image_url : undefined,
        options: safeJsonParse<string[]>(v.options_json, []).map(String),
        correct: typeof v.correct === 'number' ? v.correct : 0,
        exp: String(v.exp || ''),
      });
    }

    const qRows = db
      .prepare('SELECT * FROM questions WHERE target_grade = ? ORDER BY created_at ASC')
      .all(grade) as Record<string, unknown>[];
    const bankQuestions: BankQuestion[] = qRows.map((v) => ({
      id: String(v.id),
      targetGrade: v.target_grade as GradeName,
      chapter: v.chapter !== null && v.chapter !== undefined ? Number(v.chapter) : 1,
      lesson: v.lesson !== null && v.lesson !== undefined ? Number(v.lesson) : 1,
      difficulty: (v.difficulty as DifficultyLevel) || 'medium',
      q: String(v.q || ''),
      imageUrl: typeof v.image_url === 'string' && v.image_url ? v.image_url : undefined,
      options: safeJsonParse<string[]>(v.options_json, []).map(String),
      correct: typeof v.correct === 'number' ? v.correct : 0,
      exp: String(v.exp || ''),
    }));

    const examRows = db
      .prepare("SELECT * FROM exams WHERE target_grade = ? AND scope != 'challenge' ORDER BY created_at DESC")
      .all(grade) as Record<string, unknown>[];
    const exams: ExamItem[] = examRows.map((v) => ({
      id: String(v.id),
      targetGrade: v.target_grade as GradeName,
      stage: (v.stage === 'prep' ? 'prep' : 'sec') as StageType,
      grade: Number(v.grade || 1),
      chapter: Number(v.chapter || 1),
      chapters: v.chapters_json ? safeJsonParse<number[]>(v.chapters_json, []) : undefined,
      lesson: Number(v.lesson || 1),
      scope: (v.scope as ExamScopeType) || 'chapter',
      title: String(v.title || ''),
      durationMin: Number(v.duration_min || 20),
      access: (v.access === 'free' ? 'free' : 'paid') as AccessType,
      code: typeof v.code === 'string' && v.code ? v.code : undefined,
      scheduledAt:
        typeof v.scheduled_at === 'string' && v.scheduled_at ? v.scheduled_at : undefined,
      upcomingStatus: (v.upcoming_status === 'upcoming' ? 'upcoming' : 'open') as
        | 'upcoming'
        | 'open',
      questions: safeJsonParse<ExamQuestion[]>(v.questions_json, []),
    }));

    const htmlExamRows = db
      .prepare('SELECT * FROM html_exams WHERE target_grade = ? ORDER BY created_at DESC')
      .all(grade) as Record<string, unknown>[];
    const htmlExams: HtmlExamItem[] = htmlExamRows.map((v) => ({
      id: String(v.id),
      targetGrade: v.target_grade as GradeName,
      stage: (v.stage === 'prep' ? 'prep' : 'sec') as StageType,
      grade: Number(v.grade || 1),
      chapter: Number(v.chapter || 1),
      lesson: Number(v.lesson || 1),
      title: String(v.title || ''),
      htmlCode: String(v.html_code || ''),
      access: (v.access === 'free' ? 'free' : 'paid') as AccessType,
      code: typeof v.code === 'string' && v.code ? v.code : undefined,
    }));

    const notesRows = db
      .prepare('SELECT * FROM notes WHERE target_grade = ? ORDER BY created_at DESC')
      .all(grade) as Record<string, unknown>[];
    const notes: NoteItem[] = notesRows.map((v) => ({
      id: String(v.id),
      cat: (v.cat as NoteCategory) || 'explanation',
      targetGrade: v.target_grade as GradeName,
      stage: (v.stage === 'prep' ? 'prep' : 'sec') as StageType,
      grade: Number(v.grade || 1),
      chapter: Number(v.chapter || 1),
      title: String(v.title || ''),
      url: String(v.url || ''),
      access: (v.access === 'free' ? 'free' : 'paid') as AccessType,
      code: typeof v.code === 'string' && v.code ? v.code : undefined,
    }));

    const liveRows = db
      .prepare('SELECT * FROM live_sessions WHERE target_grade = ? ORDER BY created_at DESC')
      .all(grade) as Record<string, unknown>[];
    const liveSessions: LiveSessionItem[] = liveRows.map((v) => ({
      id: String(v.id),
      targetGrade: v.target_grade as GradeName,
      title: String(v.title || ''),
      dayTime: String(v.day_time || ''),
      joinUrl: String(v.join_url || ''),
      status: (v.status as 'upcoming' | 'live' | 'recorded') || 'upcoming',
    }));

    const annRows = db
      .prepare(
        "SELECT * FROM announcements WHERE target_grade IN (?, 'الكل') ORDER BY created_at DESC"
      )
      .all(grade) as Record<string, unknown>[];
    const announcements: AnnouncementItem[] = annRows.map((v) => ({
      id: String(v.id),
      targetGrade: (v.target_grade as GradeName | 'الكل') || 'الكل',
      title: String(v.title || ''),
      body: String(v.body || ''),
      publishedAt: String(v.published_at || ''),
      publishedAtIso:
        typeof v.published_at_iso === 'string' && v.published_at_iso
          ? v.published_at_iso
          : undefined,
      durationHours: typeof v.duration_hours === 'number' ? v.duration_hours : undefined,
      expiresAtIso:
        typeof v.expires_at_iso === 'string' && v.expires_at_iso ? v.expires_at_iso : undefined,
      isPublished: Boolean(v.is_published),
    }));

    const qaRows = db
      .prepare('SELECT * FROM qa_list WHERE target_grade = ? ORDER BY created_at DESC')
      .all(grade) as Record<string, unknown>[];
    const qaList: QaItem[] = qaRows.map((v) => ({
      id: String(v.id),
      studentId: typeof v.student_id === 'string' && v.student_id ? v.student_id : undefined,
      student: String(v.student || ''),
      targetGrade: v.target_grade as GradeName,
      question: String(v.question || ''),
      answer: String(v.answer || ''),
      createdAt: String(v.created_at_str || ''),
    }));

    const progressRows = db
      .prepare('SELECT * FROM progress WHERE user_id = ?')
      .all(userId) as Record<string, unknown>[];
    const progressEntries: LessonProgressEntry[] = progressRows.map((v) => ({
      lessonKey: String(v.lesson_key || ''),
      title: String(v.title || v.lesson_key || ''),
      watchedPct: Number(v.watched_pct || 0),
      completed: Boolean(v.completed),
      updatedAt: String(v.updated_at_str || ''),
    }));

    const resultRows = db
      .prepare('SELECT * FROM results WHERE user_id = ? ORDER BY created_at DESC')
      .all(userId) as Record<string, unknown>[];
    const results: ExamAttemptResult[] = resultRows.map((v) => ({
      id: String(v.id),
      examId: String(v.exam_id || ''),
      examTitle: String(v.exam_title || ''),
      scope: (v.scope as ExamScopeType) || 'chapter',
      targetGrade: v.target_grade as GradeName,
      score: Number(v.score || 0),
      total: Number(v.total || 1),
      percentage: Number(v.percentage || 0),
      pointsEarned: Number(v.points_earned || 0),
      durationSec: Number(v.duration_sec || 0),
      submittedAt: String(v.submitted_at || ''),
      performanceLevel: String(v.performance_level || ''),
      answersDetail: safeJsonParse<AnswerReviewDetail[]>(v.answers_detail_json, []),
    }));

    const wrongRows = db
      .prepare('SELECT * FROM wrong_questions WHERE user_id = ? ORDER BY updated_at DESC')
      .all(userId) as Record<string, unknown>[];
    const wrongQuestions: WrongQuestionRecord[] = wrongRows.map((v) => ({
      id: String(v.id),
      questionId: String(v.question_id || ''),
      targetGrade: v.target_grade as GradeName,
      chapter: v.chapter !== null && v.chapter !== undefined ? Number(v.chapter) : 1,
      lesson: v.lesson !== null && v.lesson !== undefined ? Number(v.lesson) : 1,
      sourceTitle: String(v.source_title || ''),
      q: String(v.q || ''),
      imageUrl: typeof v.image_url === 'string' && v.image_url ? v.image_url : undefined,
      options: safeJsonParse<string[]>(v.options_json, []).map(String),
      selectedIndex: Number(v.selected_index ?? -1),
      correctIndex: Number(v.correct_index ?? 0),
      exp: String(v.exp || ''),
      recordedAt: String(v.recorded_at || ''),
      resolved: Boolean(v.resolved),
    }));

    const lbRows = db
      .prepare(
        'SELECT uid, name, points, exams_count, avg_pct FROM leaderboard WHERE grade = ? ORDER BY points DESC, avg_pct DESC, name ASC'
      )
      .all(grade) as {
      uid: string;
      name: string;
      points: number;
      exams_count: number;
      avg_pct: number;
    }[];

    const progressByKey = new Map<string, LessonProgressEntry>();
    progressEntries.forEach((p) => progressByKey.set(p.lessonKey, p));

    const latestAttemptByExam = new Map<string, ExamAttemptResult>();
    results.forEach((r) => {
      if (!latestAttemptByExam.has(r.examId)) {
        latestAttemptByExam.set(r.examId, r);
      }
    });

    const lessonsByChapter = new Map<number, StudentLessonView[]>();
    const foundationLessons: StudentLessonView[] = [];

    for (const [lKey, lesson] of Object.entries(lessonsMap)) {
      const meta = parseLessonKeyMeta(lKey, lesson.targetGrade);
      const prog = progressByKey.get(lKey);
      const watchedPct = prog?.watchedPct ?? 0;
      const completed = Boolean(prog?.completed);

      if (lKey.startsWith('found_')) {
        const lNum = lesson.lessonNum ?? meta.lessonNum ?? foundationLessons.length + 1;
        foundationLessons.push({
          key: lKey,
          lessonNum: lNum,
          title: lesson.title,
          url: lesson.url,
          access: lesson.access || 'paid',
          unlocked: isLessonUnlocked(lKey, lesson, undefined, entitlements),
          watchedPct,
          completed,
          questionCount: (lessonQuestionsByKey[lKey] || []).length,
          isFoundation: true,
        });
        continue;
      }

      const chNum = lesson.chapterNum ?? meta.chapterNum ?? 1;
      const lNum = lesson.lessonNum ?? meta.lessonNum ?? 1;
      const chapterName = CHAPTER_NAMES[chNum - 1] || `الباب ${chNum}`;
      const list = lessonsByChapter.get(chNum) || [];
      list.push({
        key: lKey,
        chapterNum: chNum,
        chapterName,
        lessonNum: lNum,
        title: lesson.title,
        url: lesson.url,
        access: lesson.access || 'paid',
        unlocked: isLessonUnlocked(lKey, lesson, chNum, entitlements),
        watchedPct,
        completed,
        questionCount: (lessonQuestionsByKey[lKey] || []).length,
        isFoundation: false,
      });
      lessonsByChapter.set(chNum, list);
    }

    foundationLessons.sort((a, b) => a.lessonNum - b.lessonNum || a.key.localeCompare(b.key));

    const chapterViews: StudentChapterView[] = Array.from(lessonsByChapter.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([chNum, chapterLessons]) => {
        chapterLessons.sort((a, b) => a.lessonNum - b.lessonNum || a.key.localeCompare(b.key));
        const totalLessons = chapterLessons.length;
        const completedLessons = chapterLessons.filter((l) => l.completed).length;
        const progressPct = totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;
        const unlocked = chapterLessons.some((l) => l.unlocked);
        return {
          chapterNum: chNum,
          chapterName: CHAPTER_NAMES[chNum - 1] || `الباب ${chNum}`,
          unlocked,
          completedLessons,
          totalLessons,
          progressPct,
          lessons: chapterLessons,
        };
      });

    const upcomingExams: StudentExamView[] = exams.map((ex) => ({
      ...ex,
      unlocked: isExamUnlocked(ex, entitlements),
      questionCount: ex.questions.length,
      completedAttempt: latestAttemptByExam.get(ex.id),
    }));

    const rankIdx = lbRows.findIndex((r) => r.uid === profile.id);
    const rank = rankIdx >= 0 ? rankIdx + 1 : 1;
    const totalStudentsInGrade = Math.max(lbRows.length, 1);

    const topEntries: GradeRankingEntry[] = lbRows.slice(0, 15).map((r, idx) => ({
      rank: idx + 1,
      studentId: r.uid,
      name: r.name,
      points: Number(r.points || 0),
      examsCount: Number(r.exams_count || 0),
      avgPct: Number(r.avg_pct || 0),
      isCurrentStudent: r.uid === profile.id,
    }));

    const totalLessonsCount =
      chapterViews.reduce((s, c) => s + c.totalLessons, 0) + foundationLessons.length;
    const completedLessonsCount =
      chapterViews.reduce((s, c) => s + c.completedLessons, 0) +
      foundationLessons.filter((l) => l.completed).length;
    const overallCompletionPct =
      totalLessonsCount > 0 ? Math.round((completedLessonsCount / totalLessonsCount) * 100) : 0;

    const lastLesson = lastLessonKey
      ? progressByKey.get(lastLessonKey) ||
        (lessonsMap[lastLessonKey]
          ? {
              lessonKey: lastLessonKey,
              title: lessonsMap[lastLessonKey].title,
              watchedPct: 0,
              completed: false,
              updatedAt: '',
            }
          : null)
      : null;

    const savedSet = new Set(savedQuestionIds);
    const teacherGmail = getSetting('teacherGmail') || '';
    const teacherPhoto = getSetting('teacherPhoto') || '';
    const scheduleText = getSetting('scheduleText') ?? DEFAULT_SCHEDULE_TEXT;

    return {
      student: profile,
      home: {
        student: profile,
        ranking: {
          rank,
          totalStudentsInGrade,
          points: profile.points,
          titleLabel: getStudentRankTitle(profile.points),
          pointsRuleSummary: POINTS_RULE_SUMMARY,
          topEntries,
        },
        chapters: chapterViews,
        foundationLessons,
        upcomingExams,
        progressSummary: {
          lastLesson,
          overallCompletionPct,
          completedLessonsCount,
          totalLessonsCount,
          lastExamResult: results[0] || null,
          wrongQuestionsCount: wrongQuestions.filter((w) => !w.resolved).length,
        },
        announcements,
        notes: notes.map((n) => ({
          ...n,
          unlocked: isNoteUnlocked(n, entitlements),
        })),
      },
      questions: {
        grade: profile.grade,
        bankQuestions: bankQuestions.map((q) => ({
          ...q,
          isSaved: savedSet.has(q.id),
        })),
        comprehensiveExams: upcomingExams,
        htmlExams: htmlExams.map((hx) => ({
          ...hx,
          unlocked: isHtmlExamUnlocked(hx, entitlements),
        })),
        savedQuestions: (() => {
          const out: BankQuestion[] = [];
          const seen = new Set<string>();
          for (const q of bankQuestions) {
            if (savedSet.has(q.id) && !seen.has(q.id)) {
              seen.add(q.id);
              out.push(q);
            }
          }
          for (const list of Object.values(lessonQuestionsByKey)) {
            for (const q of list) {
              if (savedSet.has(q.id) && !seen.has(q.id)) {
                seen.add(q.id);
                out.push(q);
              }
            }
          }
          return out;
        })(),
        wrongQuestions,
        examResults: results,
      },
      teacher: {
        grade: profile.grade,
        teacher: {
          name: 'أ/ جهاد المصري',
          brand: 'Gehad EL-Masry | حيتان الكيمياء والعلوم',
          tagline: 'على قدر أهدافنا .. تتسع الأرض لنا',
          photo: teacherPhoto,
          gmail: teacherGmail,
          location: 'الفيوم - جمهورية مصر العربية',
          vodafonePrimary: VODAFONE_PRIMARY,
          vodafoneSecondary: VODAFONE_SECONDARY,
          qualifications: TEACHER_QUALIFICATIONS,
        },
        liveSessions,
        qaList,
        announcements,
        notes: notes.map((n) => ({
          ...n,
          unlocked: isNoteUnlocked(n, entitlements),
        })),
        scheduleText,
      },
      settings: {
        student: profile,
        entitlements,
        codeHistory,
      },
    };
  };

  /* ==================== Student Actions ==================== */

  const reportLessonProgress = (
    userId: string,
    payload: { lessonKey: string; watchedPct: number }
  ): { ok: boolean } => {
    const safeKey = (payload.lessonKey || '').trim();
    if (!safeKey || safeKey.startsWith('live_')) return { ok: true };

    const clampedPct = Math.min(100, Math.max(0, Math.round(Number(payload.watchedPct || 0))));
    const progressId = makeSafeId('', `${userId}_${safeKey}`, 240);
    const nowStr = formatArabicDateTime();
    const nowMs = Date.now();

    const userRow = db
      .prepare('SELECT grade, last_lesson_key, activities_json FROM users WHERE id = ?')
      .get(userId) as
      | { grade: string; last_lesson_key: string | null; activities_json: string }
      | undefined;
    if (!userRow) return { ok: false };

    const lessonRow = db
      .prepare('SELECT title FROM lessons WHERE lesson_key = ?')
      .get(safeKey) as { title: string } | undefined;
    const lessonTitle = lessonRow?.title || safeKey;

    const progRow = db
      .prepare('SELECT watched_pct, completed FROM progress WHERE id = ?')
      .get(progressId) as { watched_pct: number; completed: number } | undefined;

    const prevPct = progRow ? Number(progRow.watched_pct || 0) : 0;
    const prevCompleted = Boolean(progRow?.completed);
    const nextPct = Math.max(prevPct, clampedPct);
    const nextCompleted = prevCompleted || nextPct >= 80;

    if (!progRow) {
      db.prepare(
        `INSERT INTO progress (id, user_id, target_grade, lesson_key, title, course_id, watched_pct, completed, updated_at_str, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)`
      ).run(
        progressId,
        userId,
        userRow.grade,
        safeKey,
        lessonTitle.slice(0, 240),
        nextPct,
        nextCompleted ? 1 : 0,
        nowStr,
        nowMs,
        nowMs
      );
    } else if (nextPct > prevPct || nextCompleted !== prevCompleted) {
      db.prepare(
        `UPDATE progress
         SET watched_pct = ?, completed = ?, title = ?, updated_at_str = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        nextPct,
        nextCompleted ? 1 : 0,
        lessonTitle.slice(0, 240),
        nowStr,
        nowMs,
        progressId
      );
    }

    const becameCompleted = !prevCompleted && nextCompleted;
    if (userRow.last_lesson_key !== safeKey || becameCompleted) {
      const existingActivities = safeJsonParse<StudentActivityLog[]>(userRow.activities_json, []);
      const nextActivities = becameCompleted
        ? [
            { text: `أتم مشاهدة: ${lessonTitle.slice(0, 80)}`, time: nowStr },
            ...existingActivities,
          ].slice(0, 45)
        : existingActivities;

      db.prepare(
        'UPDATE users SET last_lesson_key = ?, activities_json = ?, last_active = ?, updated_at = ? WHERE id = ?'
      ).run(safeKey, JSON.stringify(nextActivities), nowStr, nowMs, userId);
    }

    return { ok: true };
  };

  const getStudentLessonQuestions = (
    userId: string,
    lessonKey: string
  ): { lessonKey: string; title: string; questions: BankQuestion[] } => {
    const userRow = db.prepare('SELECT grade FROM users WHERE id = ?').get(userId) as
      | { grade: string }
      | undefined;
    if (!userRow) throw new AppError('حساب الطالب غير موجود.', 404);

    const lessonRow = db
      .prepare('SELECT title FROM lessons WHERE lesson_key = ?')
      .get(lessonKey) as { title: string } | undefined;
    const title = lessonRow?.title || lessonKey;

    const qRows = db
      .prepare(
        'SELECT * FROM lesson_questions WHERE target_grade = ? AND lesson_key = ? ORDER BY created_at ASC'
      )
      .all(userRow.grade, lessonKey) as Record<string, unknown>[];

    const questions: BankQuestion[] = qRows.map((v) => ({
      id: String(v.id),
      targetGrade: v.target_grade as GradeName,
      chapter: v.chapter !== null && v.chapter !== undefined ? Number(v.chapter) : 1,
      lesson: v.lesson !== null && v.lesson !== undefined ? Number(v.lesson) : 1,
      difficulty: (v.difficulty as DifficultyLevel) || 'medium',
      q: String(v.q || ''),
      imageUrl: typeof v.image_url === 'string' && v.image_url ? v.image_url : undefined,
      options: safeJsonParse<string[]>(v.options_json, []).map(String),
      correct: typeof v.correct === 'number' ? v.correct : 0,
      exp: String(v.exp || ''),
    }));

    return { lessonKey, title, questions };
  };

  const checkPracticeAnswer = (
    userId: string,
    payload: { questionId: string; selectedIndex: number }
  ): { isCorrect: boolean; correctIndex: number; exp: string } => {
    let qRow = db
      .prepare('SELECT * FROM questions WHERE id = ?')
      .get(payload.questionId) as Record<string, unknown> | undefined;
    let sourceLabel = 'بنك الأسئلة التدريبي';

    if (!qRow) {
      qRow = db
        .prepare('SELECT * FROM lesson_questions WHERE id = ?')
        .get(payload.questionId) as Record<string, unknown> | undefined;
      sourceLabel = 'تدريب نهاية الدرس';
    }
    if (!qRow) {
      throw new AppError('لم يتم العثور على السؤال في قاعدة البيانات.', 404);
    }

    const correctIndex = Number(qRow.correct ?? 0);
    const exp = String(qRow.exp || '');
    const isCorrect = payload.selectedIndex === correctIndex;
    const wqId = makeSafeId('wq', `${userId}_${payload.questionId}`, 124);
    const nowStr = formatArabicDateTime();
    const nowMs = Date.now();

    if (!isCorrect) {
      const existingWq = db.prepare('SELECT id FROM wrong_questions WHERE id = ?').get(wqId);
      if (existingWq) {
        db.prepare(
          'UPDATE wrong_questions SET resolved = 0, selected_index = ?, recorded_at = ?, updated_at = ? WHERE id = ?'
        ).run(payload.selectedIndex, nowStr, nowMs, wqId);
      } else {
        db.prepare(
          `INSERT INTO wrong_questions (
            id, user_id, question_id, target_grade, chapter, lesson, source_title,
            q, image_url, options_json, selected_index, correct_index, exp, recorded_at, resolved, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
        ).run(
          wqId,
          userId,
          payload.questionId,
          String(qRow.target_grade),
          qRow.chapter !== null && qRow.chapter !== undefined ? Number(qRow.chapter) : 1,
          qRow.lesson !== null && qRow.lesson !== undefined ? Number(qRow.lesson) : 1,
          sourceLabel,
          String(qRow.q || ''),
          typeof qRow.image_url === 'string' && qRow.image_url ? qRow.image_url : null,
          String(qRow.options_json || '[]'),
          payload.selectedIndex,
          correctIndex,
          exp,
          nowStr,
          nowMs,
          nowMs
        );
      }
    }

    return { isCorrect, correctIndex, exp };
  };

  const toggleBookmark = (
    userId: string,
    questionId: string
  ): { saved: boolean; savedQuestionIds: string[] } => {
    const userRow = db
      .prepare('SELECT saved_question_ids_json FROM users WHERE id = ?')
      .get(userId) as { saved_question_ids_json: string } | undefined;
    if (!userRow) throw new AppError('حساب الطالب غير موجود.', 404);

    const current = safeJsonParse<string[]>(userRow.saved_question_ids_json, []);
    const exists = current.includes(questionId);
    const next = exists
      ? current.filter((id) => id !== questionId)
      : [questionId, ...current].slice(0, 500);
    const nowStr = formatArabicDateTime();

    db.prepare(
      'UPDATE users SET saved_question_ids_json = ?, last_active = ?, updated_at = ? WHERE id = ?'
    ).run(JSON.stringify(next), nowStr, Date.now(), userId);

    return { saved: !exists, savedQuestionIds: next };
  };

  const resolveWrongQuestion = (userId: string, wrongId: string): { ok: boolean } => {
    const row = db
      .prepare('SELECT correct_index FROM wrong_questions WHERE id = ? AND user_id = ?')
      .get(wrongId, userId) as { correct_index: number } | undefined;
    if (!row) return { ok: true };

    db.prepare(
      'UPDATE wrong_questions SET resolved = 1, selected_index = ?, recorded_at = ?, updated_at = ? WHERE id = ? AND user_id = ?'
    ).run(Number(row.correct_index ?? 0), formatArabicDateTime(), Date.now(), wrongId, userId);

    return { ok: true };
  };

  const submitExam = (
    userId: string,
    payload: { examId: string; answers: Record<number, number>; durationSec: number }
  ): {
    result: ExamAttemptResult;
    updatedPoints: number;
    updatedRank: number;
    totalStudentsInGrade: number;
  } => {
    return runTransaction(() => {
      const userRow = db
        .prepare('SELECT * FROM users WHERE id = ?')
        .get(userId) as Record<string, unknown> | undefined;
      if (!userRow) throw new AppError('حساب الطالب غير موجود.', 404);

      const examRow = db
        .prepare('SELECT * FROM exams WHERE id = ?')
        .get(payload.examId) as Record<string, unknown> | undefined;
      if (!examRow) throw new AppError('الامتحان غير موجود في قاعدة البيانات.', 404);

      const examQuestions = safeJsonParse<ExamQuestion[]>(examRow.questions_json, []);
      if (examQuestions.length === 0) {
        throw new AppError('هذا الامتحان لا يحتوي على أسئلة للتصحيح.', 400);
      }

      const userGrade = userRow.grade as GradeName;
      const entitlements = getActiveEntitlements(
        safeJsonParse<StudentEntitlement[]>(userRow.entitlements_json, []),
        userGrade
      );

      const examObj: ExamItem = {
        id: String(examRow.id),
        targetGrade: examRow.target_grade as GradeName,
        stage: (examRow.stage === 'prep' ? 'prep' : 'sec') as StageType,
        grade: Number(examRow.grade || 1),
        chapter: Number(examRow.chapter || 1),
        lesson: Number(examRow.lesson || 1),
        scope: (examRow.scope as ExamScopeType) || 'chapter',
        title: String(examRow.title || ''),
        durationMin: Number(examRow.duration_min || 20),
        access: (examRow.access === 'free' ? 'free' : 'paid') as AccessType,
        questions: examQuestions,
      };

      if (!isExamUnlocked(examObj, entitlements)) {
        throw new AppError('هذا الامتحان مغلق حالياً. يرجى تفعيل كود الاشتراك أولاً.', 403);
      }

      let score = 0;
      const answersDetail: AnswerReviewDetail[] = [];
      const wrongToWrite: {
        wqId: string;
        questionId: string;
        q: ExamQuestion;
        selectedIndex: number;
        correctIndex: number;
      }[] = [];

      examQuestions.forEach((q, idx) => {
        const selected = typeof payload.answers[idx] === 'number' ? payload.answers[idx] : -1;
        const correctIdx = typeof q.correct === 'number' ? q.correct : 0;
        const isCorrect = selected === correctIdx;
        if (isCorrect) score += 1;
        const opts = Array.isArray(q.options) ? q.options : [];
        answersDetail.push({
          questionText: q.q,
          selectedIndex: selected,
          correctIndex: correctIdx,
          isCorrect,
          selectedText: selected >= 0 && opts[selected] ? opts[selected] : 'لم تتم الإجابة',
          correctText: opts[correctIdx] || '',
          exp: q.exp || '',
        });

        if (!isCorrect) {
          const qKey = q.id || `${payload.examId}_q${idx + 1}`;
          wrongToWrite.push({
            wqId: makeSafeId('wq', `${userId}_${qKey}`, 124),
            questionId: String(qKey).slice(0, 120),
            q,
            selectedIndex: selected,
            correctIndex: correctIdx,
          });
        }
      });

      const total = examQuestions.length;
      const percentage = Math.round((score / total) * 100);
      const nowStr = formatArabicDateTime();
      const nowMs = Date.now();

      const prevResults = db
        .prepare('SELECT exam_id, score, points_earned, percentage FROM results WHERE user_id = ?')
        .all(userId) as {
        exam_id: string;
        score: number;
        points_earned: number;
        percentage: number;
      }[];

      const sameExamPrev = prevResults.filter((r) => r.exam_id === payload.examId);
      const prevBestScore = sameExamPrev.reduce((mx, r) => Math.max(mx, Number(r.score || 0)), 0);
      const basePoints = Math.max(0, score - prevBestScore);
      const pointsEarned = Math.min(3000, Math.max(0, basePoints));

      const resId = makeSafeId('res');
      const durationSec = Math.min(86400, Math.max(0, Math.round(Number(payload.durationSec || 0))));
      const performanceLevel = getPerfLevel(percentage);

      db.prepare(
        `INSERT INTO results (
          id, user_id, exam_id, exam_title, scope, target_grade,
          score, total, percentage, points_earned, duration_sec,
          submitted_at, performance_level, answers_detail_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        resId,
        userId,
        payload.examId,
        examObj.title,
        examObj.scope,
        userGrade,
        score,
        total,
        percentage,
        pointsEarned,
        durationSec,
        nowStr,
        performanceLevel,
        JSON.stringify(answersDetail),
        nowMs
      );

      const newUserPoints = Number(userRow.points || 0) + pointsEarned;
      const lbRow = db
        .prepare('SELECT points FROM leaderboard WHERE uid = ?')
        .get(userId) as { points: number } | undefined;
      const newLbPoints = (lbRow ? Number(lbRow.points || 0) : 0) + pointsEarned;
      const totalExamsCount = prevResults.length + 1;
      const sumPct =
        prevResults.reduce((acc, r) => acc + Number(r.percentage || 0), 0) + percentage;
      const avgPct = Math.round(sumPct / totalExamsCount);

      const existingActivities = safeJsonParse<StudentActivityLog[]>(userRow.activities_json, []);
      const nextActivities: StudentActivityLog[] = [
        {
          text: `أدى "${examObj.title}" وحصل على ${score}/${total} (${percentage}%)`,
          time: nowStr,
        },
        ...existingActivities,
      ].slice(0, 45);

      db.prepare(
        `UPDATE users SET points = ?, last_result_id = ?, activities_json = ?, last_active = ?, updated_at = ?
         WHERE id = ?`
      ).run(newUserPoints, resId, JSON.stringify(nextActivities), nowStr, nowMs, userId);

      if (lbRow) {
        db.prepare(
          'UPDATE leaderboard SET points = ?, exams_count = ?, avg_pct = ?, last_result_id = ?, updated_at = ? WHERE uid = ?'
        ).run(newLbPoints, totalExamsCount, avgPct, resId, nowMs, userId);
      } else {
        db.prepare(
          `INSERT INTO leaderboard (uid, name, grade, points, exams_count, avg_pct, registered_at, last_result_id, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          userId,
          String(userRow.name || ''),
          userGrade,
          newUserPoints,
          totalExamsCount,
          avgPct,
          String(userRow.registered_at || nowStr),
          resId,
          nowMs
        );
      }

      for (const item of wrongToWrite.slice(0, 60)) {
        const existsWq = db
          .prepare('SELECT id FROM wrong_questions WHERE id = ?')
          .get(item.wqId);
        if (existsWq) {
          db.prepare(
            'UPDATE wrong_questions SET resolved = 0, selected_index = ?, recorded_at = ?, updated_at = ? WHERE id = ?'
          ).run(item.selectedIndex, nowStr, nowMs, item.wqId);
        } else {
          db.prepare(
            `INSERT INTO wrong_questions (
              id, user_id, question_id, target_grade, chapter, lesson, source_title,
              q, image_url, options_json, selected_index, correct_index, exp, recorded_at, resolved, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
          ).run(
            item.wqId,
            userId,
            item.questionId,
            userGrade,
            examObj.chapter || 1,
            examObj.lesson || 1,
            examObj.title.slice(0, 240),
            item.q.q || '',
            typeof item.q.imageUrl === 'string' && item.q.imageUrl ? item.q.imageUrl : null,
            JSON.stringify(Array.isArray(item.q.options) ? item.q.options.map(String) : ['-', '-']),
            item.selectedIndex,
            item.correctIndex,
            item.q.exp || '',
            nowStr,
            nowMs,
            nowMs
          );
        }
      }

      const lbEntries = db
        .prepare(
          'SELECT uid FROM leaderboard WHERE grade = ? ORDER BY points DESC, avg_pct DESC, name ASC'
        )
        .all(userGrade) as { uid: string }[];
      const rIdx = lbEntries.findIndex((r) => r.uid === userId);

      const publicResult: ExamAttemptResult = {
        id: resId,
        examId: payload.examId,
        examTitle: examObj.title,
        scope: examObj.scope,
        targetGrade: userGrade,
        score,
        total,
        percentage,
        pointsEarned,
        durationSec,
        submittedAt: nowStr,
        performanceLevel,
        answersDetail,
      };

      return {
        result: publicResult,
        updatedPoints: newUserPoints,
        updatedRank: rIdx >= 0 ? rIdx + 1 : 1,
        totalStudentsInGrade: Math.max(lbEntries.length, 1),
      };
    });
  };

  const submitPracticeQuiz = (
    userId: string,
    payload: {
      mode: 'bank' | 'mistakes' | 'lesson';
      lessonKey?: string;
      title?: string;
      questionIds: string[];
      answers: Record<string, number>;
      durationSec: number;
    }
  ): { result: ExamAttemptResult } => {
    return runTransaction(() => {
      const userRow = db
        .prepare('SELECT * FROM users WHERE id = ?')
        .get(userId) as Record<string, unknown> | undefined;
      if (!userRow) throw new AppError('حساب الطالب غير موجود.', 404);

      const qIds = Array.isArray(payload.questionIds)
        ? payload.questionIds.map((id) => String(id || '').trim()).filter(Boolean).slice(0, 200)
        : [];
      if (qIds.length === 0) {
        throw new AppError('لا توجد أسئلة لتصحيح هذا الاختبار.', 400);
      }

      const userGrade = userRow.grade as GradeName;
      const nowStr = formatArabicDateTime();
      const nowMs = Date.now();
      const isMistakes = payload.mode === 'mistakes';
      const isLesson = payload.mode === 'lesson';

      let resolvedTitle = String(payload.title || '').trim();
      if (!resolvedTitle) {
        if (isLesson && payload.lessonKey) {
          const lRow = db
            .prepare('SELECT title FROM lessons WHERE lesson_key = ?')
            .get(payload.lessonKey) as { title?: string } | undefined;
          resolvedTitle = `اختبر فهمك: ${lRow?.title || payload.lessonKey}`;
        } else if (isMistakes) {
          resolvedTitle = 'اختبار مراجعة الأخطاء';
        } else {
          resolvedTitle = 'اختبار بنك الأسئلة التدريبي';
        }
      }

      let score = 0;
      const answersDetail: AnswerReviewDetail[] = [];
      const wrongToWrite: {
        wqId: string;
        questionId: string;
        chapter: number;
        lesson: number;
        q: string;
        imageUrl: string | null;
        options: string[];
        selectedIndex: number;
        correctIndex: number;
        exp: string;
      }[] = [];

      for (const qId of qIds) {
        let qText = '';
        let options: string[] = [];
        let correctIdx = 0;
        let exp = '';
        let chapter = 1;
        let lesson = 1;
        let imageUrl: string | null = null;
        let underlyingQuestionId = qId;

        if (isMistakes) {
          const wRow = db
            .prepare('SELECT * FROM wrong_questions WHERE id = ? AND user_id = ?')
            .get(qId, userId) as Record<string, unknown> | undefined;
          if (!wRow) continue;
          underlyingQuestionId = String(wRow.question_id || qId);
          qText = String(wRow.q || '');
          options = safeJsonParse<string[]>(wRow.options_json, []).map(String);
          correctIdx = Number(wRow.correct_index ?? 0);
          exp = String(wRow.exp || '');
          chapter = wRow.chapter !== null && wRow.chapter !== undefined ? Number(wRow.chapter) : 1;
          lesson = wRow.lesson !== null && wRow.lesson !== undefined ? Number(wRow.lesson) : 1;
          imageUrl = typeof wRow.image_url === 'string' && wRow.image_url ? wRow.image_url : null;
        } else {
          let row = db
            .prepare('SELECT * FROM questions WHERE id = ?')
            .get(qId) as Record<string, unknown> | undefined;
          if (!row) {
            row = db
              .prepare('SELECT * FROM lesson_questions WHERE id = ?')
              .get(qId) as Record<string, unknown> | undefined;
          }
          if (!row) continue;
          qText = String(row.q || '');
          options = safeJsonParse<string[]>(row.options_json, []).map(String);
          correctIdx = Number(row.correct ?? 0);
          exp = String(row.exp || '');
          chapter = row.chapter !== null && row.chapter !== undefined ? Number(row.chapter) : 1;
          lesson = row.lesson !== null && row.lesson !== undefined ? Number(row.lesson) : 1;
          imageUrl = typeof row.image_url === 'string' && row.image_url ? row.image_url : null;
        }

        const rawSel = payload.answers?.[qId];
        const selected = typeof rawSel === 'number' && Number.isInteger(rawSel) ? rawSel : -1;
        const isCorrect = selected === correctIdx;
        if (isCorrect) score += 1;

        answersDetail.push({
          questionText: qText,
          selectedIndex: selected,
          correctIndex: correctIdx,
          isCorrect,
          selectedText: selected >= 0 && options[selected] ? options[selected] : 'لم تتم الإجابة',
          correctText: options[correctIdx] || '',
          exp,
        });

        if (!isCorrect && !isMistakes) {
          wrongToWrite.push({
            wqId: makeSafeId('wq', `${userId}_${underlyingQuestionId}`, 124),
            questionId: underlyingQuestionId.slice(0, 120),
            chapter,
            lesson,
            q: qText,
            imageUrl,
            options,
            selectedIndex: selected,
            correctIndex: correctIdx,
            exp,
          });
        }
      }

      const total = answersDetail.length;
      if (total === 0) {
        throw new AppError('لم يتم العثور على أسئلة صالحة للتصحيح.', 404);
      }

      const percentage = Math.round((score / total) * 100);
      const resId = makeSafeId('res');
      const durationSec = Math.min(86400, Math.max(1, Math.round(Number(payload.durationSec || 1))));
      const performanceLevel = getPerfLevel(percentage);
      const scope: ExamScopeType = isLesson ? 'lesson' : isMistakes ? 'mistakes' : 'practice';
      const examId = isLesson && payload.lessonKey
        ? `lesson_quiz:${String(payload.lessonKey).slice(0, 100)}`
        : isMistakes
        ? 'practice_mistakes'
        : 'practice_bank';
      const sourceTitle = isLesson
        ? resolvedTitle.slice(0, 240)
        : 'بنك الأسئلة التدريبي';

      db.prepare(
        `INSERT INTO results (
          id, user_id, exam_id, exam_title, scope, target_grade,
          score, total, percentage, points_earned, duration_sec,
          submitted_at, performance_level, answers_detail_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`
      ).run(
        resId,
        userId,
        examId,
        resolvedTitle.slice(0, 240),
        scope,
        userGrade,
        score,
        total,
        percentage,
        durationSec,
        nowStr,
        performanceLevel,
        JSON.stringify(answersDetail),
        nowMs
      );

      for (const item of wrongToWrite.slice(0, 60)) {
        const existsWq = db
          .prepare('SELECT id FROM wrong_questions WHERE id = ?')
          .get(item.wqId);
        if (existsWq) {
          db.prepare(
            'UPDATE wrong_questions SET resolved = 0, selected_index = ?, recorded_at = ?, updated_at = ? WHERE id = ?'
          ).run(item.selectedIndex, nowStr, nowMs, item.wqId);
        } else {
          db.prepare(
            `INSERT INTO wrong_questions (
              id, user_id, question_id, target_grade, chapter, lesson, source_title,
              q, image_url, options_json, selected_index, correct_index, exp, recorded_at, resolved, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
          ).run(
            item.wqId,
            userId,
            item.questionId,
            userGrade,
            item.chapter,
            item.lesson,
            sourceTitle,
            item.q,
            item.imageUrl,
            JSON.stringify(item.options.length > 0 ? item.options : ['-', '-']),
            item.selectedIndex,
            item.correctIndex,
            item.exp,
            nowStr,
            nowMs,
            nowMs
          );
        }
      }

      const existingActivities = safeJsonParse<StudentActivityLog[]>(userRow.activities_json, []);
      const nextActivities: StudentActivityLog[] = [
        {
          text: `أدى "${resolvedTitle.slice(0, 80)}" وحصل على ${score}/${total} (${percentage}%)`,
          time: nowStr,
        },
        ...existingActivities,
      ].slice(0, 45);

      db.prepare(
        `UPDATE users SET last_result_id = ?, activities_json = ?, last_active = ?, updated_at = ?
         WHERE id = ?`
      ).run(resId, JSON.stringify(nextActivities), nowStr, nowMs, userId);

      const publicResult: ExamAttemptResult = {
        id: resId,
        examId,
        examTitle: resolvedTitle,
        scope,
        targetGrade: userGrade,
        score,
        total,
        percentage,
        pointsEarned: 0,
        durationSec,
        submittedAt: nowStr,
        performanceLevel,
        answersDetail,
      };

      return { result: publicResult };
    });
  };

  const redeemCode = (
    userId: string,
    rawCode: string
  ): {
    ok: boolean;
    message: string;
    entitlement: StudentEntitlement;
    record: CodeActivationRecord;
  } => {
    const codeId = normalizeCodeId(rawCode);
    if (!codeId || codeId.length < 4 || !/^[A-Z0-9_-]+$/.test(codeId)) {
      throw new AppError('صيغة كود التفعيل غير صحيحة.', 400);
    }

    return runTransaction(() => {
      const userRow = db
        .prepare('SELECT * FROM users WHERE id = ?')
        .get(userId) as Record<string, unknown> | undefined;
      if (!userRow) throw new AppError('حساب الطالب غير موجود.', 404);

      const codeRow = db
        .prepare('SELECT * FROM codes WHERE id = ? OR code = ?')
        .get(codeId, codeId) as Record<string, unknown> | undefined;
      if (!codeRow) {
        throw new AppError('كود التفعيل غير موجود أو غير مخصص لصفك الدراسي.', 404);
      }

      const redemptionId = `${userId}_${codeId}`;
      const existingRedemption = db
        .prepare('SELECT id FROM code_redemptions WHERE id = ?')
        .get(redemptionId);
      if (existingRedemption) {
        throw new AppError('لقد قمت بتفعيل هذا الكود على حسابك من قبل.', 409);
      }

      const userGrade = userRow.grade as GradeName;
      if (Number(codeRow.active) !== 1) {
        throw new AppError('هذا الكود موقوف حالياً.', 400);
      }
      if (codeRow.target_grade !== userGrade) {
        throw new AppError(`هذا الكود مخصص لصف ${String(codeRow.target_grade)} وليس لصفك.`, 400);
      }
      if (typeof codeRow.expires_at === 'string' && codeRow.expires_at) {
        const expMs = Date.parse(codeRow.expires_at);
        if (!Number.isNaN(expMs) && expMs < Date.now()) {
          throw new AppError('انتهت صلاحية هذا الكود.', 400);
        }
      }
      const usedCount = Number(codeRow.used_count || 0);
      const maxUses = Number(codeRow.max_uses || 1);
      if (usedCount >= maxUses) {
        throw new AppError('تم استهلاك الحد الأقصى لاستخدام هذا الكود.', 400);
      }

      const nowStr = formatArabicDateTime();
      const nowMs = Date.now();
      const subType = codeRow.subscription_type as CodeSubscriptionType;
      const targetId = String(codeRow.target_id || 'ALL');
      const targetLabel = String(codeRow.target_label || codeId);
      const expiresAt =
        typeof codeRow.expires_at === 'string' && codeRow.expires_at ? codeRow.expires_at : undefined;

      const entitlement: StudentEntitlement = stripUndefined({
        id: makeSafeId('ent', codeId),
        targetGrade: userGrade,
        subscriptionType: subType,
        targetId,
        targetLabel,
        grantedAt: nowStr,
        expiresAt,
        sourceCode: codeId,
      });

      const record: CodeActivationRecord = stripUndefined({
        id: redemptionId,
        code: codeId,
        targetGrade: userGrade,
        subscriptionType: subType,
        targetLabel,
        activatedAt: nowStr,
        expiresAt,
      });

      const prevEnts = safeJsonParse<StudentEntitlement[]>(userRow.entitlements_json, []);
      const prevHist = safeJsonParse<CodeActivationRecord[]>(userRow.code_history_json, []);
      const prevActs = safeJsonParse<StudentActivityLog[]>(userRow.activities_json, []);

      db.prepare(
        'INSERT INTO code_redemptions (id, user_id, code_id, target_grade, redeemed_at) VALUES (?, ?, ?, ?, ?)'
      ).run(redemptionId, userId, String(codeRow.id), userGrade, nowMs);

      db.prepare('UPDATE codes SET used_count = ?, updated_at = ? WHERE id = ?').run(
        usedCount + 1,
        nowMs,
        String(codeRow.id)
      );

      db.prepare(
        `UPDATE users SET entitlements_json = ?, code_history_json = ?, last_code_redemption_id = ?,
         activities_json = ?, last_active = ?, updated_at = ? WHERE id = ?`
      ).run(
        JSON.stringify([entitlement, ...prevEnts].slice(0, 200)),
        JSON.stringify([record, ...prevHist].slice(0, 200)),
        redemptionId,
        JSON.stringify([{ text: `فعّل كود: ${targetLabel}`, time: nowStr }, ...prevActs].slice(0, 45)),
        nowStr,
        nowMs,
        userId
      );

      return {
        ok: true,
        message: `تم تفعيل الاشتراك بنجاح: ${targetLabel}`,
        entitlement,
        record,
      };
    });
  };

  const askTeacher = (userId: string, question: string): { item: QaItem } => {
    const cleanQ = question.trim();
    if (cleanQ.length < 4) {
      throw new AppError('يرجى كتابة سؤال واضح لا يقل عن 4 أحرف.', 400);
    }

    const userRow = db
      .prepare('SELECT name, grade FROM users WHERE id = ?')
      .get(userId) as { name: string; grade: GradeName } | undefined;
    if (!userRow) throw new AppError('حساب الطالب غير موجود.', 404);

    const studentName = `${String(userRow.name || 'طالب')} (${userRow.grade})`.slice(0, 155);
    const qaId = makeSafeId('qa');
    const nowStr = formatArabicDateTime();
    const nowMs = Date.now();

    db.prepare(
      `INSERT INTO qa_list (id, student_id, student, target_grade, question, answer, created_at_str, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, '', ?, ?, ?)`
    ).run(qaId, userId, studentName, userRow.grade, cleanQ.slice(0, 2000), nowStr, nowMs, nowMs);

    return {
      item: {
        id: qaId,
        studentId: userId,
        student: studentName,
        targetGrade: userRow.grade,
        question: cleanQ,
        answer: '',
        createdAt: nowStr,
      },
    };
  };

  const updateStudentSettings = (
    userId: string,
    payload: {
      name?: string;
      gov?: string;
      whatsapp?: string;
      notifications?: StudentNotificationsConfig;
    }
  ): { ok: boolean; student: StudentProfile } => {
    const row = db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(userId) as Record<string, unknown> | undefined;
    if (!row) throw new AppError('حساب الطالب غير موجود.', 404);

    const existingNotifs = safeJsonParse<StudentNotificationsConfig>(
      row.notifications_json,
      DEFAULT_NOTIFICATIONS
    );

    const nextName =
      payload.name !== undefined ? payload.name.trim() : String(row.name || '');
    const nextGov = payload.gov !== undefined ? payload.gov.trim() : String(row.gov || '');
    const nextPhone =
      payload.whatsapp !== undefined
        ? normalizeDigits(payload.whatsapp)
        : String(row.whatsapp || '');
    const nextNotifs = payload.notifications ?? existingNotifs;

    if (nextName.length < 4) {
      throw new AppError('يرجى إدخال اسم ثلاثي صحيح (4 أحرف على الأقل).', 400);
    }
    if (nextGov.length < 2) {
      throw new AppError('يرجى اختيار المحافظة.', 400);
    }
    if (!/^[0-9]{11}$/.test(nextPhone)) {
      throw new AppError('رقم الواتساب يجب أن يكون 11 رقماً.', 400);
    }

    if (nextPhone !== row.whatsapp) {
      const clash = db
        .prepare('SELECT id FROM users WHERE whatsapp = ? AND id != ?')
        .get(nextPhone, userId);
      if (clash) {
        throw new AppError('رقم الواتساب مسجل لحساب طالب آخر بالفعل.', 409);
      }
    }

    const sanitizedNotifs: StudentNotificationsConfig = {
      announcements: Boolean(nextNotifs.announcements),
      exams: Boolean(nextNotifs.exams),
      liveSessions: Boolean(nextNotifs.liveSessions),
      teacherReplies: Boolean(nextNotifs.teacherReplies),
    };

    const nowStr = formatArabicDateTime();
    const nowMs = Date.now();

    runTransaction(() => {
      db.prepare(
        `UPDATE users SET name = ?, gov = ?, whatsapp = ?, notifications_json = ?, last_active = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        nextName,
        nextGov,
        nextPhone,
        JSON.stringify(sanitizedNotifs),
        nowStr,
        nowMs,
        userId
      );

      if (nextName !== row.name) {
        db.prepare('UPDATE leaderboard SET name = ?, updated_at = ? WHERE uid = ?').run(
          nextName,
          nowMs,
          userId
        );
      }
    });

    const updated = mapUserRowToProfile({
      ...row,
      name: nextName,
      gov: nextGov,
      whatsapp: nextPhone,
      notifications_json: JSON.stringify(sanitizedNotifs),
      last_active: nowStr,
    });
    return { ok: true, student: updated };
  };

  /* ==================== Admin State & CRUD ==================== */

  const getAdminState = (): AdminDashboardState => {
    const lessonsRows = db
      .prepare("SELECT * FROM lessons WHERE lesson_key NOT LIKE 'trial_%' AND is_trial = 0 ORDER BY created_at ASC")
      .all() as Record<string, unknown>[];
    const lessons: Record<string, LessonItem> = {};
    for (const v of lessonsRows) {
      const key = String(v.lesson_key || v.id);
      lessons[key] = {
        title: String(v.title || key),
        url: String(v.url || ''),
        access: (v.access === 'free' ? 'free' : 'paid') as AccessType,
        code: typeof v.code === 'string' && v.code ? v.code : undefined,
        targetGrade: v.target_grade as GradeName,
      };
    }

    const lqRows = db
      .prepare('SELECT * FROM lesson_questions ORDER BY created_at ASC')
      .all() as Record<string, unknown>[];
    const lessonQuestions: Record<string, BankQuestion[]> = {};
    for (const v of lqRows) {
      const lk = String(v.lesson_key || '');
      if (!lk) continue;
      if (!lessonQuestions[lk]) lessonQuestions[lk] = [];
      lessonQuestions[lk].push({
        id: String(v.id),
        targetGrade: v.target_grade as GradeName,
        chapter: v.chapter !== null && v.chapter !== undefined ? Number(v.chapter) : 1,
        lesson: v.lesson !== null && v.lesson !== undefined ? Number(v.lesson) : 1,
        difficulty: (v.difficulty as DifficultyLevel) || 'medium',
        q: String(v.q || ''),
        imageUrl: typeof v.image_url === 'string' && v.image_url ? v.image_url : undefined,
        options: safeJsonParse<string[]>(v.options_json, []).map(String),
        correct: typeof v.correct === 'number' ? v.correct : 0,
        exp: String(v.exp || ''),
      });
    }

    const qRows = db
      .prepare('SELECT * FROM questions ORDER BY created_at ASC')
      .all() as Record<string, unknown>[];
    const questionBank: BankQuestion[] = qRows.map((v) => ({
      id: String(v.id),
      targetGrade: v.target_grade as GradeName,
      chapter: v.chapter !== null && v.chapter !== undefined ? Number(v.chapter) : 1,
      lesson: v.lesson !== null && v.lesson !== undefined ? Number(v.lesson) : 1,
      difficulty: (v.difficulty as DifficultyLevel) || 'medium',
      q: String(v.q || ''),
      imageUrl: typeof v.image_url === 'string' && v.image_url ? v.image_url : undefined,
      options: safeJsonParse<string[]>(v.options_json, []).map(String),
      correct: typeof v.correct === 'number' ? v.correct : 0,
      exp: String(v.exp || ''),
    }));

    const examRows = db
      .prepare("SELECT * FROM exams WHERE scope != 'challenge' ORDER BY created_at DESC")
      .all() as Record<string, unknown>[];
    const exams: ExamItem[] = examRows.map((v) => ({
      id: String(v.id),
      targetGrade: v.target_grade as GradeName,
      stage: (v.stage === 'prep' ? 'prep' : 'sec') as StageType,
      grade: Number(v.grade || 1),
      chapter: Number(v.chapter || 1),
      chapters: v.chapters_json ? safeJsonParse<number[]>(v.chapters_json, []) : undefined,
      lesson: Number(v.lesson || 1),
      scope: (v.scope as ExamScopeType) || 'chapter',
      title: String(v.title || ''),
      durationMin: Number(v.duration_min || 20),
      access: (v.access === 'free' ? 'free' : 'paid') as AccessType,
      code: typeof v.code === 'string' && v.code ? v.code : undefined,
      scheduledAt:
        typeof v.scheduled_at === 'string' && v.scheduled_at ? v.scheduled_at : undefined,
      upcomingStatus: (v.upcoming_status === 'upcoming' ? 'upcoming' : 'open') as
        | 'upcoming'
        | 'open',
      questions: safeJsonParse<ExamQuestion[]>(v.questions_json, []),
    }));

    const startedRows = db
      .prepare('SELECT DISTINCT exam_id FROM results WHERE exam_id IN (SELECT id FROM exams)')
      .all() as { exam_id: string }[];
    const startedExamIds = startedRows.map((r) => String(r.exam_id)).filter(Boolean);

    const examCountRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM results')
      .get() as { cnt: number };

    const adminResultRows = db
      .prepare(
        `SELECT r.*, u.name AS student_name, u.grade AS student_grade, u.whatsapp AS student_whatsapp
         FROM results r
         JOIN users u ON u.id = r.user_id
         ORDER BY r.created_at DESC
         LIMIT 500`
      )
      .all() as Record<string, unknown>[];
    const studentExamResults: AdminStudentResultRecord[] = adminResultRows.map((v) => ({
      id: String(v.id),
      studentId: String(v.user_id || ''),
      studentName: String(v.student_name || ''),
      studentGrade: (v.student_grade || v.target_grade) as GradeName,
      studentWhatsapp: String(v.student_whatsapp || ''),
      examId: String(v.exam_id || ''),
      examTitle: String(v.exam_title || ''),
      scope: (v.scope as ExamScopeType) || 'chapter',
      targetGrade: v.target_grade as GradeName,
      score: Number(v.score || 0),
      total: Number(v.total || 1),
      percentage: Number(v.percentage || 0),
      pointsEarned: Number(v.points_earned || 0),
      durationSec: Number(v.duration_sec || 0),
      submittedAt: String(v.submitted_at || ''),
      performanceLevel: String(v.performance_level || ''),
      answersDetail: safeJsonParse<AnswerReviewDetail[]>(v.answers_detail_json, []),
    }));

    const htmlExamRows = db
      .prepare('SELECT * FROM html_exams ORDER BY created_at DESC')
      .all() as Record<string, unknown>[];
    const htmlExams: HtmlExamItem[] = htmlExamRows.map((v) => ({
      id: String(v.id),
      targetGrade: v.target_grade as GradeName,
      stage: (v.stage === 'prep' ? 'prep' : 'sec') as StageType,
      grade: Number(v.grade || 1),
      chapter: Number(v.chapter || 1),
      lesson: Number(v.lesson || 1),
      title: String(v.title || ''),
      htmlCode: String(v.html_code || ''),
      access: (v.access === 'free' ? 'free' : 'paid') as AccessType,
      code: typeof v.code === 'string' && v.code ? v.code : undefined,
    }));

    const notesRows = db
      .prepare('SELECT * FROM notes ORDER BY created_at DESC')
      .all() as Record<string, unknown>[];
    const notes: NoteItem[] = notesRows.map((v) => ({
      id: String(v.id),
      cat: (v.cat as NoteCategory) || 'explanation',
      targetGrade: v.target_grade as GradeName,
      stage: (v.stage === 'prep' ? 'prep' : 'sec') as StageType,
      grade: Number(v.grade || 1),
      chapter: Number(v.chapter || 1),
      title: String(v.title || ''),
      url: String(v.url || ''),
      access: (v.access === 'free' ? 'free' : 'paid') as AccessType,
      code: typeof v.code === 'string' && v.code ? v.code : undefined,
    }));

    const codeRows = db
      .prepare('SELECT * FROM codes ORDER BY created_at DESC')
      .all() as Record<string, unknown>[];
    const codes: StructuredCode[] = codeRows.map((v) => ({
      id: String(v.id),
      code: String(v.code || v.id),
      targetGrade: v.target_grade as GradeName,
      subscriptionType: v.subscription_type as CodeSubscriptionType,
      targetId: String(v.target_id || 'ALL'),
      targetLabel: String(v.target_label || ''),
      expiresAt: String(v.expires_at || ''),
      maxUses: Number(v.max_uses || 1),
      usedCount: Number(v.used_count || 0),
      active: Boolean(v.active),
      createdAt: String(v.created_at_str || ''),
    }));

    const liveRows = db
      .prepare('SELECT * FROM live_sessions ORDER BY created_at DESC')
      .all() as Record<string, unknown>[];
    const liveSessions: LiveSessionItem[] = liveRows.map((v) => ({
      id: String(v.id),
      targetGrade: v.target_grade as GradeName,
      title: String(v.title || ''),
      dayTime: String(v.day_time || ''),
      joinUrl: String(v.join_url || ''),
      status: (v.status as 'upcoming' | 'live' | 'recorded') || 'upcoming',
    }));

    const annRows = db
      .prepare('SELECT * FROM announcements ORDER BY created_at DESC')
      .all() as Record<string, unknown>[];
    const announcements: AnnouncementItem[] = annRows.map((v) => ({
      id: String(v.id),
      targetGrade: (v.target_grade as GradeName | 'الكل') || 'الكل',
      title: String(v.title || ''),
      body: String(v.body || ''),
      publishedAt: String(v.published_at || ''),
      publishedAtIso:
        typeof v.published_at_iso === 'string' && v.published_at_iso
          ? v.published_at_iso
          : undefined,
      durationHours: typeof v.duration_hours === 'number' ? v.duration_hours : undefined,
      expiresAtIso:
        typeof v.expires_at_iso === 'string' && v.expires_at_iso ? v.expires_at_iso : undefined,
      isPublished: Boolean(v.is_published),
    }));

    const honorRows = db
      .prepare('SELECT * FROM honor_list ORDER BY created_at DESC')
      .all() as Record<string, unknown>[];
    const honorList: HonorStudent[] = honorRows.map((v) => ({
      id: String(v.id),
      name: String(v.name || ''),
      grade: String(v.grade || ''),
      targetGrade: (v.target_grade as GradeName) || undefined,
      badge: typeof v.badge === 'string' && v.badge ? v.badge : undefined,
    }));

    const qaRows = db
      .prepare('SELECT * FROM qa_list ORDER BY created_at DESC')
      .all() as Record<string, unknown>[];
    const qaList: QaItem[] = qaRows.map((v) => ({
      id: String(v.id),
      studentId: typeof v.student_id === 'string' && v.student_id ? v.student_id : undefined,
      student: String(v.student || ''),
      targetGrade: v.target_grade as GradeName,
      question: String(v.question || ''),
      answer: String(v.answer || ''),
      createdAt: String(v.created_at_str || ''),
    }));

    const examsCountRows = db
      .prepare('SELECT user_id, COUNT(*) AS cnt FROM results GROUP BY user_id')
      .all() as { user_id: string; cnt: number }[];
    const examsCountByUid = new Map<string, number>();
    examsCountRows.forEach((r) => examsCountByUid.set(r.user_id, Number(r.cnt || 0)));

    const userRows = db
      .prepare("SELECT * FROM users WHERE role = 'student' ORDER BY created_at DESC")
      .all() as Record<string, unknown>[];
    const subscribers: SubscriberRecord[] = userRows.map((v) => {
      const uid = String(v.id);
      const ents = safeJsonParse<StudentEntitlement[]>(v.entitlements_json, []);
      const acts = safeJsonParse<StudentActivityLog[]>(v.activities_json, []);
      return {
        id: uid,
        name: String(v.name || ''),
        grade: v.grade as GradeName,
        gov: String(v.gov || ''),
        whatsapp: String(v.whatsapp || ''),
        registeredAt: String(v.registered_at || ''),
        lastActive: String(v.last_active || ''),
        points: Number(v.points || 0),
        entitlementsCount: ents.length,
        examsTaken: examsCountByUid.get(uid) || 0,
        activities: acts,
      };
    });

    const lbRows = db
      .prepare('SELECT * FROM leaderboard ORDER BY points DESC, avg_pct DESC, name ASC')
      .all() as Record<string, unknown>[];
    const gradeRankings = {} as Record<GradeName, GradeRankingEntry[]>;
    for (const gd of GRADE_DESCRIPTORS) {
      gradeRankings[gd.name] = lbRows
        .filter((v) => v.grade === gd.name)
        .map((v, idx) => ({
          rank: idx + 1,
          studentId: String(v.uid || ''),
          name: String(v.name || ''),
          points: Number(v.points || 0),
          examsCount: Number(v.exams_count || 0),
          avgPct: Number(v.avg_pct || 0),
          isCurrentStudent: false,
        }));
    }

    return {
      teacherGmail: getSetting('teacherGmail') || '',
      teacherPhoto: getSetting('teacherPhoto') || '',
      scheduleText: getSetting('scheduleText') ?? DEFAULT_SCHEDULE_TEXT,
      lessons,
      lessonQuestions,
      questionBank,
      exams,
      startedExamIds,
      htmlExams,
      notes,
      codes,
      liveSessions,
      announcements,
      honorList,
      qaList,
      subscribers,
      examResultsCount: Number(examCountRow.cnt || 0),
      studentExamResults,
      gradeRankings,
    };
  };

  const saveAdminLesson = (
    key: string,
    payload: {
      title: string;
      url: string;
      access: AccessType;
      code?: string;
      targetGrade?: GradeName;
    }
  ): { ok: boolean } => {
    const cleanKey = key.trim();
    if (!isValidEntityId(cleanKey)) {
      throw new AppError(
        'معرّف الدرس يجب أن يحتوي على حروف إنجليزية أو أرقام أو _ أو - فقط.',
        400
      );
    }
    if (cleanKey.startsWith('trial_')) {
      throw new AppError('تم إلغاء الحصص التجريبية من المنصة.', 400);
    }
    const meta = parseLessonKeyMeta(cleanKey, payload.targetGrade);
    const nowMs = Date.now();
    const existing = db
      .prepare('SELECT created_at FROM lessons WHERE lesson_key = ?')
      .get(cleanKey) as { created_at: number } | undefined;

    db.prepare(
      `INSERT INTO lessons (
        id, lesson_key, title, url, access, code, is_trial, target_grade,
        chapter_num, lesson_num, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)
      ON CONFLICT(lesson_key) DO UPDATE SET
        title = excluded.title,
        url = excluded.url,
        access = excluded.access,
        code = excluded.code,
        is_trial = 0,
        target_grade = excluded.target_grade,
        chapter_num = excluded.chapter_num,
        lesson_num = excluded.lesson_num,
        updated_at = excluded.updated_at`
    ).run(
      cleanKey,
      cleanKey,
      (payload.title.trim() || cleanKey).slice(0, 240),
      payload.url.trim().slice(0, 2000),
      payload.access === 'free' ? 'free' : 'paid',
      payload.code ? payload.code.trim().slice(0, 80) : null,
      meta.grade,
      meta.chapterNum ?? null,
      meta.lessonNum ?? null,
      existing?.created_at ?? nowMs,
      nowMs
    );

    return { ok: true };
  };

  const deleteAdminLesson = (key: string): { ok: boolean } => {
    const cleanKey = key.trim();
    runTransaction(() => {
      db.prepare('DELETE FROM lesson_questions WHERE lesson_key = ?').run(cleanKey);
      db.prepare('DELETE FROM progress WHERE lesson_key = ?').run(cleanKey);
      db.prepare('DELETE FROM lessons WHERE lesson_key = ? OR id = ?').run(cleanKey, cleanKey);
    });
    return { ok: true };
  };

  const addLessonQuestion = (
    lessonKey: string,
    payload: Record<string, unknown>
  ): { ok: boolean; question: BankQuestion } => {
    const meta = parseLessonKeyMeta(lessonKey, payload.targetGrade as GradeName | undefined);
    const qId = makeSafeId('lq');
    const options = Array.isArray(payload.options)
      ? payload.options.map((o) => String(o).trim()).filter(Boolean).slice(0, 4)
      : [];
    if (options.length < 2) {
      throw new AppError('يجب إدخال اختيارين على الأقل للسؤال.', 400);
    }
    const chapter = Math.min(20, Math.max(1, Number(payload.chapter || meta.chapterNum || 1)));
    const lesson = Math.min(50, Math.max(1, Number(payload.lesson || meta.lessonNum || 1)));
    const difficulty = (
      ['easy', 'medium', 'hard'].includes(String(payload.difficulty))
        ? String(payload.difficulty)
        : 'medium'
    ) as DifficultyLevel;
    const q = String(payload.q || '').trim().slice(0, 3000);
    const imageUrl =
      typeof payload.imageUrl === 'string' && payload.imageUrl.trim()
        ? payload.imageUrl.trim().slice(0, 2000)
        : undefined;
    const correct = Math.min(options.length - 1, Math.max(0, Number(payload.correct || 0)));
    const exp = typeof payload.exp === 'string' ? payload.exp.trim().slice(0, 3000) : '';

    db.prepare(
      `INSERT INTO lesson_questions (
        id, lesson_key, target_grade, chapter, lesson, difficulty,
        q, image_url, options_json, correct, exp, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      qId,
      lessonKey,
      meta.grade,
      chapter,
      lesson,
      difficulty,
      q,
      imageUrl ?? null,
      JSON.stringify(options),
      correct,
      exp,
      Date.now()
    );

    return {
      ok: true,
      question: {
        id: qId,
        targetGrade: meta.grade,
        chapter,
        lesson,
        difficulty,
        q,
        imageUrl,
        options,
        correct,
        exp,
      },
    };
  };

  const addLessonQuestionsBatch = (
    lessonKey: string,
    questionsList: Record<string, unknown>[]
  ): { ok: boolean; addedCount: number } => {
    const meta = parseLessonKeyMeta(lessonKey);
    let addedCount = 0;

    runTransaction(() => {
      const stmt = db.prepare(
        `INSERT INTO lesson_questions (
          id, lesson_key, target_grade, chapter, lesson, difficulty,
          q, image_url, options_json, correct, exp, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const baseMs = Date.now();
      questionsList.forEach((item, idx) => {
        const qText = String(item.q || '').trim();
        const options = Array.isArray(item.options)
          ? item.options.map((o) => String(o).trim()).filter(Boolean).slice(0, 4)
          : [];
        if (!qText || options.length < 2) return;

        const qId = makeSafeId('lq');
        const grade = VALID_GRADES.has(item.targetGrade as GradeName)
          ? (item.targetGrade as GradeName)
          : meta.grade;

        stmt.run(
          qId,
          lessonKey,
          grade,
          Math.min(20, Math.max(1, Number(item.chapter || meta.chapterNum || 1))),
          Math.min(50, Math.max(1, Number(item.lesson || meta.lessonNum || 1))),
          ['easy', 'medium', 'hard'].includes(String(item.difficulty))
            ? String(item.difficulty)
            : 'medium',
          qText.slice(0, 3000),
          typeof item.imageUrl === 'string' && item.imageUrl.trim()
            ? item.imageUrl.trim().slice(0, 2000)
            : null,
          JSON.stringify(options),
          Math.min(options.length - 1, Math.max(0, Number(item.correct || 0))),
          typeof item.exp === 'string' ? item.exp.trim().slice(0, 3000) : '',
          baseMs + idx
        );
        addedCount++;
      });
    });

    return { ok: true, addedCount };
  };

  const updateLessonQuestion = (
    lessonKey: string,
    questionId: string,
    payload: Record<string, unknown>
  ): { ok: boolean } => {
    const row = db
      .prepare('SELECT * FROM lesson_questions WHERE id = ? AND lesson_key = ?')
      .get(questionId, lessonKey) as Record<string, unknown> | undefined;
    if (!row) {
      throw new AppError('لم يتم العثور على السؤال المطلوب تعديله.', 404);
    }

    const options = Array.isArray(payload.options)
      ? payload.options.map((o) => String(o).trim()).filter(Boolean).slice(0, 4)
      : safeJsonParse<string[]>(row.options_json, []);
    if (options.length < 2) {
      throw new AppError('يجب إدخال اختيارين على الأقل للسؤال.', 400);
    }

    const q =
      typeof payload.q === 'string' && payload.q.trim()
        ? payload.q.trim().slice(0, 3000)
        : String(row.q || '');
    const difficulty = (
      ['easy', 'medium', 'hard'].includes(String(payload.difficulty))
        ? String(payload.difficulty)
        : String(row.difficulty || 'medium')
    ) as DifficultyLevel;
    const imageUrl =
      typeof payload.imageUrl === 'string'
        ? payload.imageUrl.trim()
          ? payload.imageUrl.trim().slice(0, 2000)
          : null
        : (row.image_url as string | null);
    const correct =
      typeof payload.correct === 'number'
        ? Math.min(options.length - 1, Math.max(0, payload.correct))
        : Math.min(options.length - 1, Math.max(0, Number(row.correct || 0)));
    const exp =
      typeof payload.exp === 'string' ? payload.exp.trim().slice(0, 3000) : String(row.exp || '');

    db.prepare(
      `UPDATE lesson_questions
       SET q = ?, image_url = ?, options_json = ?, correct = ?, difficulty = ?, exp = ?
       WHERE id = ? AND lesson_key = ?`
    ).run(q, imageUrl, JSON.stringify(options), correct, difficulty, exp, questionId, lessonKey);

    return { ok: true };
  };

  const deleteLessonQuestion = (_lessonKey: string, questionId: string): { ok: boolean } => {
    db.prepare('DELETE FROM lesson_questions WHERE id = ?').run(questionId);
    return { ok: true };
  };

  const deleteAllLessonQuestions = (lessonKey: string): { ok: boolean; deletedCount: number } => {
    const cleanKey = (lessonKey || '').trim();
    if (!cleanKey) return { ok: true, deletedCount: 0 };
    const res = db.prepare('DELETE FROM lesson_questions WHERE lesson_key = ?').run(cleanKey);
    return { ok: true, deletedCount: Number(res.changes || 0) };
  };

  const addBankQuestion = (payload: Record<string, unknown>): { ok: boolean } => {
    const qId = makeSafeId('bq');
    const options = Array.isArray(payload.options)
      ? payload.options.map((o) => String(o).trim()).filter(Boolean).slice(0, 4)
      : [];
    if (options.length < 2) throw new AppError('يجب إدخال اختيارين على الأقل.', 400);
    const targetGrade = (VALID_GRADES.has(payload.targetGrade as GradeName)
      ? payload.targetGrade
      : 'الثالث الثانوي') as GradeName;
    const chapter = parseBankChapter(payload.chapter, 1);
    const lesson = parseBankLesson(payload.lesson, chapter, 1);

    db.prepare(
      `INSERT INTO questions (
        id, target_grade, chapter, lesson, difficulty, q, image_url, options_json, correct, exp, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      qId,
      targetGrade,
      chapter,
      lesson,
      ['easy', 'medium', 'hard'].includes(String(payload.difficulty))
        ? String(payload.difficulty)
        : 'medium',
      String(payload.q || '').trim().slice(0, 3000),
      typeof payload.imageUrl === 'string' && payload.imageUrl.trim()
        ? payload.imageUrl.trim().slice(0, 2000)
        : null,
      JSON.stringify(options),
      Math.min(options.length - 1, Math.max(0, Number(payload.correct || 0))),
      typeof payload.exp === 'string' ? payload.exp.trim().slice(0, 3000) : '',
      Date.now()
    );

    return { ok: true };
  };

  const addBankQuestionsBatch = (
    questionsList: Record<string, unknown>[]
  ): { ok: boolean; addedCount: number } => {
    let addedCount = 0;

    runTransaction(() => {
      const stmt = db.prepare(
        `INSERT INTO questions (
          id, target_grade, chapter, lesson, difficulty, q, image_url, options_json, correct, exp, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const baseMs = Date.now();
      questionsList.forEach((item, idx) => {
        const qText = String(item.q || '').trim();
        const options = Array.isArray(item.options)
          ? item.options.map((o) => String(o).trim()).filter(Boolean).slice(0, 4)
          : [];
        if (!qText || options.length < 2) return;

        const qId = makeSafeId('bq');
        const targetGrade = VALID_GRADES.has(item.targetGrade as GradeName)
          ? (item.targetGrade as GradeName)
          : 'الثالث الثانوي';
        const chapter = parseBankChapter(item.chapter, 1);
        const lesson = parseBankLesson(item.lesson, chapter, 1);

        stmt.run(
          qId,
          targetGrade,
          chapter,
          lesson,
          ['easy', 'medium', 'hard'].includes(String(item.difficulty))
            ? String(item.difficulty)
            : 'medium',
          qText.slice(0, 3000),
          typeof item.imageUrl === 'string' && item.imageUrl.trim()
            ? item.imageUrl.trim().slice(0, 2000)
            : null,
          JSON.stringify(options),
          Math.min(options.length - 1, Math.max(0, Number(item.correct || 0))),
          typeof item.exp === 'string' ? item.exp.trim().slice(0, 3000) : '',
          baseMs + idx
        );
        addedCount++;
      });
    });

    return { ok: true, addedCount };
  };

  const updateBankQuestion = (
    id: string,
    payload: Record<string, unknown>
  ): { ok: boolean } => {
    const row = db
      .prepare('SELECT * FROM questions WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    if (!row) {
      throw new AppError('لم يتم العثور على السؤال المطلوب تعديله.', 404);
    }

    const options = Array.isArray(payload.options)
      ? payload.options.map((o) => String(o).trim()).filter(Boolean).slice(0, 4)
      : safeJsonParse<string[]>(row.options_json, []);
    if (options.length < 2) {
      throw new AppError('يجب إدخال اختيارين على الأقل.', 400);
    }

    const targetGrade = (VALID_GRADES.has(payload.targetGrade as GradeName)
      ? payload.targetGrade
      : row.target_grade) as GradeName;
    const chapter = parseBankChapter(payload.chapter ?? row.chapter, 1);
    const lesson = parseBankLesson(payload.lesson ?? row.lesson, chapter, 1);
    const difficulty = ['easy', 'medium', 'hard'].includes(String(payload.difficulty))
      ? String(payload.difficulty)
      : String(row.difficulty || 'medium');
    const q =
      typeof payload.q === 'string' && payload.q.trim()
        ? payload.q.trim().slice(0, 3000)
        : String(row.q || '');
    const imageUrl =
      typeof payload.imageUrl === 'string'
        ? payload.imageUrl.trim()
          ? payload.imageUrl.trim().slice(0, 2000)
          : null
        : (row.image_url as string | null);
    const correct =
      typeof payload.correct === 'number'
        ? Math.min(options.length - 1, Math.max(0, payload.correct))
        : Math.min(options.length - 1, Math.max(0, Number(row.correct || 0)));
    const exp =
      typeof payload.exp === 'string' ? payload.exp.trim().slice(0, 3000) : String(row.exp || '');

    db.prepare(
      `UPDATE questions
       SET target_grade = ?, chapter = ?, lesson = ?, difficulty = ?, q = ?, image_url = ?, options_json = ?, correct = ?, exp = ?
       WHERE id = ?`
    ).run(targetGrade, chapter, lesson, difficulty, q, imageUrl, JSON.stringify(options), correct, exp, id);

    return { ok: true };
  };

  const deleteBankQuestion = (id: string): { ok: boolean } => {
    db.prepare('DELETE FROM questions WHERE id = ?').run(id);
    return { ok: true };
  };

  const saveAdminExam = (payload: Record<string, unknown>): { ok: boolean } => {
    const rawScope = String(payload.scope || 'chapter');
    if (rawScope === 'challenge') {
      throw new AppError('تم إلغاء تحدي الحيتان من المنصة.', 400);
    }
    const scope: ExamScopeType = ['lesson', 'chapter', 'multi_chapter', 'full_curriculum'].includes(
      rawScope
    )
      ? (rawScope as ExamScopeType)
      : 'chapter';
    const targetGrade = (VALID_GRADES.has(payload.targetGrade as GradeName)
      ? payload.targetGrade
      : 'الثالث الثانوي') as GradeName;
    const gd = getGradeDescriptor(targetGrade);
    const examId =
      typeof payload.id === 'string' && isValidEntityId(payload.id)
        ? payload.id
        : makeSafeId('ex');

    const rawQuestions = Array.isArray(payload.questions)
      ? (payload.questions as ExamQuestion[]).slice(0, 200)
      : [];
    const sanitizedQuestions = rawQuestions.map((q, idx) =>
      stripUndefined({
        id: q.id || `${examId}_q${idx + 1}`,
        q: String(q.q || '').trim(),
        imageUrl: typeof q.imageUrl === 'string' && q.imageUrl.trim() ? q.imageUrl.trim() : undefined,
        options: Array.isArray(q.options) ? q.options.map((o) => String(o).trim()) : [],
        correct: typeof q.correct === 'number' ? q.correct : 0,
        exp: typeof q.exp === 'string' ? q.exp.trim() : '',
      })
    );

    const nowMs = Date.now();
    const existing = db.prepare('SELECT created_at FROM exams WHERE id = ?').get(examId) as
      | { created_at: number }
      | undefined;

    db.prepare(
      `INSERT INTO exams (
        id, target_grade, stage, grade, chapter, chapters_json, lesson, scope, title,
        duration_min, access, code, scheduled_at, upcoming_status, challenge_points, questions_json,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        target_grade = excluded.target_grade,
        stage = excluded.stage,
        grade = excluded.grade,
        chapter = excluded.chapter,
        chapters_json = excluded.chapters_json,
        lesson = excluded.lesson,
        scope = excluded.scope,
        title = excluded.title,
        duration_min = excluded.duration_min,
        access = excluded.access,
        code = excluded.code,
        scheduled_at = excluded.scheduled_at,
        upcoming_status = excluded.upcoming_status,
        challenge_points = NULL,
        questions_json = excluded.questions_json,
        updated_at = excluded.updated_at`
    ).run(
      examId,
      targetGrade,
      gd.stage,
      gd.gradeNum,
      Math.min(30, Math.max(1, Number(payload.chapter || 1))),
      Array.isArray(payload.chapters) ? JSON.stringify(payload.chapters.map(Number)) : null,
      Math.min(50, Math.max(1, Number(payload.lesson || 1))),
      scope,
      String(payload.title || '').trim().slice(0, 240),
      Math.min(600, Math.max(1, Number(payload.durationMin || 20))),
      payload.access === 'free' ? 'free' : 'paid',
      typeof payload.code === 'string' && payload.code.trim() ? payload.code.trim() : null,
      typeof payload.scheduledAt === 'string' && payload.scheduledAt.trim()
        ? payload.scheduledAt.trim().slice(0, 120)
        : null,
      payload.upcomingStatus === 'upcoming' ? 'upcoming' : 'open',
      JSON.stringify(sanitizedQuestions),
      existing?.created_at ?? nowMs,
      nowMs
    );

    return { ok: true };
  };

  const deleteAdminExam = (id: string): { ok: boolean } => {
    db.prepare('DELETE FROM exams WHERE id = ?').run(id);
    return { ok: true };
  };

  const saveHtmlExam = (payload: Record<string, unknown>): { ok: boolean } => {
    const targetGrade = (VALID_GRADES.has(payload.targetGrade as GradeName)
      ? payload.targetGrade
      : 'الثالث الثانوي') as GradeName;
    const gd = getGradeDescriptor(targetGrade);
    const examId =
      typeof payload.id === 'string' && isValidEntityId(payload.id)
        ? payload.id
        : makeSafeId('hx');
    const existing = db.prepare('SELECT created_at FROM html_exams WHERE id = ?').get(examId) as
      | { created_at: number }
      | undefined;

    db.prepare(
      `INSERT INTO html_exams (
        id, target_grade, stage, grade, chapter, lesson, title, html_code, access, code, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        target_grade = excluded.target_grade,
        stage = excluded.stage,
        grade = excluded.grade,
        chapter = excluded.chapter,
        lesson = excluded.lesson,
        title = excluded.title,
        html_code = excluded.html_code,
        access = excluded.access,
        code = excluded.code`
    ).run(
      examId,
      targetGrade,
      gd.stage,
      gd.gradeNum,
      Math.min(30, Math.max(1, Number(payload.chapter || 1))),
      Math.min(50, Math.max(1, Number(payload.lesson || 1))),
      String(payload.title || '').trim().slice(0, 240),
      String(payload.htmlCode || '').slice(0, 350000),
      payload.access === 'free' ? 'free' : 'paid',
      typeof payload.code === 'string' && payload.code.trim() ? payload.code.trim() : null,
      existing?.created_at ?? Date.now()
    );

    return { ok: true };
  };

  const deleteHtmlExam = (id: string): { ok: boolean } => {
    db.prepare('DELETE FROM html_exams WHERE id = ?').run(id);
    return { ok: true };
  };

  const createCode = (
    payload: Record<string, unknown>
  ): { ok: boolean; code: StructuredCode } => {
    const codeId = normalizeCodeId(String(payload.code || ''));
    if (!/^[A-Z0-9_-]{4,80}$/.test(codeId)) {
      throw new AppError(
        'يجب أن يتكون الكود من حروف إنجليزية وأرقام أو (-) أو (_) بحد أدنى 4 أحرف.',
        400
      );
    }

    const existing = db
      .prepare('SELECT id FROM codes WHERE id = ? OR code = ?')
      .get(codeId, codeId);
    if (existing) {
      throw new AppError(`الكود "${codeId}" موجود بالفعل. يرجى اختيار كود مختلف.`, 409);
    }

    const rawSubType = String(payload.subscriptionType || '');
    if (!['full_grade', 'chapter', 'lesson', 'exam', 'note'].includes(rawSubType)) {
      throw new AppError('نوع الاشتراك غير مدعوم. المسموح: صف كامل، باب، حصة، امتحان، أو مذكرة.', 400);
    }
    const subType = rawSubType as CodeSubscriptionType;

    const targetGrade = (VALID_GRADES.has(payload.targetGrade as GradeName)
      ? payload.targetGrade
      : 'الثالث الثانوي') as GradeName;
    const targetId = String(payload.targetId || 'ALL').slice(0, 128);

    if (subType === 'chapter') {
      const chNum = Number(targetId);
      if (!Number.isInteger(chNum) || chNum < 1) {
        throw new AppError('رقم الباب المستهدف غير صالح.', 400);
      }
      const hasChapterLesson = db
        .prepare(
          `SELECT lesson_key FROM lessons
           WHERE target_grade = ? AND lesson_key NOT LIKE 'found_%' AND lesson_key NOT LIKE 'trial_%' AND is_trial = 0
             AND (chapter_num = ? OR lesson_key LIKE ?)
           LIMIT 1`
        )
        .get(targetGrade, chNum, `%_ch${chNum}_%`);
      if (!hasChapterLesson) {
        throw new AppError('لا يمكن إنشاء كود لباب غير مرفوعة دروسه لهذا الصف.', 400);
      }
    } else if (subType === 'lesson') {
      const lessonExists = db
        .prepare(
          `SELECT lesson_key FROM lessons
           WHERE lesson_key = ? AND target_grade = ? AND lesson_key NOT LIKE 'trial_%' AND is_trial = 0
           LIMIT 1`
        )
        .get(targetId, targetGrade);
      if (!lessonExists) {
        throw new AppError('الحصة المحددة غير مرفوعة لهذا الصف.', 400);
      }
    } else if (subType === 'exam') {
      const examExists =
        db.prepare('SELECT id FROM exams WHERE id = ? AND target_grade = ? LIMIT 1').get(targetId, targetGrade) ||
        db.prepare('SELECT id FROM html_exams WHERE id = ? AND target_grade = ? LIMIT 1').get(targetId, targetGrade);
      if (!examExists) {
        throw new AppError('الامتحان المحدد غير موجود لهذا الصف.', 400);
      }
    } else if (subType === 'note') {
      const noteExists = db
        .prepare('SELECT id FROM notes WHERE id = ? AND target_grade = ? LIMIT 1')
        .get(targetId, targetGrade);
      if (!noteExists) {
        throw new AppError('المذكرة المحددة غير موجودة لهذا الصف.', 400);
      }
    }

    const targetLabel = String(payload.targetLabel || codeId).trim().slice(0, 250);
    const expiresAt = String(payload.expiresAt || '').trim().slice(0, 60);
    const maxUses = Math.min(100000, Math.max(1, Number(payload.maxUses || 1)));
    const createdAtStr = formatArabicDateTime();
    const nowMs = Date.now();

    db.prepare(
      `INSERT INTO codes (
        id, code, target_grade, subscription_type, target_id, target_label,
        expires_at, max_uses, used_count, active, created_at_str, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?, ?)`
    ).run(
      codeId,
      codeId,
      targetGrade,
      subType,
      targetId,
      targetLabel,
      expiresAt,
      maxUses,
      createdAtStr,
      nowMs,
      nowMs
    );

    return {
      ok: true,
      code: {
        id: codeId,
        code: codeId,
        targetGrade,
        subscriptionType: subType,
        targetId,
        targetLabel,
        expiresAt,
        maxUses,
        usedCount: 0,
        active: true,
        createdAt: createdAtStr,
      },
    };
  };

  const toggleCodeActive = (id: string, active: boolean): { ok: boolean } => {
    db.prepare('UPDATE codes SET active = ?, updated_at = ? WHERE id = ?').run(
      active ? 1 : 0,
      Date.now(),
      id
    );
    return { ok: true };
  };

  const deleteCode = (id: string): { ok: boolean } => {
    db.prepare('DELETE FROM codes WHERE id = ?').run(id);
    return { ok: true };
  };

  const createLiveSession = (payload: Record<string, unknown>): { ok: boolean } => {
    const sessionId = makeSafeId('live');
    const targetGrade = (VALID_GRADES.has(payload.targetGrade as GradeName)
      ? payload.targetGrade
      : 'الثالث الثانوي') as GradeName;

    db.prepare(
      `INSERT INTO live_sessions (id, target_grade, title, day_time, join_url, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      sessionId,
      targetGrade,
      String(payload.title || '').trim().slice(0, 240),
      String(payload.dayTime || '').trim().slice(0, 160),
      String(payload.joinUrl || '').trim().slice(0, 2000),
      ['upcoming', 'live', 'recorded'].includes(String(payload.status))
        ? String(payload.status)
        : 'upcoming',
      Date.now()
    );

    return { ok: true };
  };

  const deleteLiveSession = (id: string): { ok: boolean } => {
    db.prepare('DELETE FROM live_sessions WHERE id = ?').run(id);
    return { ok: true };
  };

  const createAnnouncement = (payload: Record<string, unknown>): { ok: boolean } => {
    const annId = makeSafeId('ann');
    const targetGrade =
      payload.targetGrade === 'الكل' || VALID_GRADES.has(payload.targetGrade as GradeName)
        ? (payload.targetGrade as GradeName | 'الكل')
        : 'الكل';

    const startIso =
      typeof payload.publishedAtIso === 'string' && payload.publishedAtIso
        ? payload.publishedAtIso
        : new Date().toISOString();
    const durationHours = Math.min(8760, Math.max(1, Number(payload.durationHours || 72)));
    const startDate = new Date(startIso);
    const expiresAtIso = new Date(
      (Number.isNaN(startDate.getTime()) ? Date.now() : startDate.getTime()) +
        durationHours * 3600 * 1000
    ).toISOString();
    const nowMs = Date.now();

    db.prepare(
      `INSERT INTO announcements (
        id, target_grade, title, body, published_at, published_at_iso,
        duration_hours, expires_at_iso, is_published, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      annId,
      targetGrade,
      String(payload.title || '').trim().slice(0, 240),
      String(payload.body || '').trim().slice(0, 3000),
      formatArabicDateTime(Number.isNaN(startDate.getTime()) ? new Date() : startDate),
      startIso,
      durationHours,
      expiresAtIso,
      payload.isPublished !== false ? 1 : 0,
      nowMs,
      nowMs
    );

    return { ok: true };
  };

  const updateAnnouncement = (
    id: string,
    payload: Record<string, unknown>
  ): { ok: boolean } => {
    const row = db
      .prepare('SELECT * FROM announcements WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    if (!row) return { ok: true };

    const isPublished =
      typeof payload.isPublished === 'boolean'
        ? payload.isPublished
          ? 1
          : 0
        : Number(row.is_published);
    const title =
      typeof payload.title === 'string'
        ? payload.title.trim().slice(0, 240)
        : String(row.title);
    const body =
      typeof payload.body === 'string'
        ? payload.body.trim().slice(0, 3000)
        : String(row.body);
    const targetGrade =
      payload.targetGrade === 'الكل' || VALID_GRADES.has(payload.targetGrade as GradeName)
        ? (payload.targetGrade as GradeName | 'الكل')
        : ((row.target_grade as GradeName | 'الكل') || 'الكل');

    const startIso =
      typeof payload.publishedAtIso === 'string' && payload.publishedAtIso
        ? payload.publishedAtIso
        : String(row.published_at_iso || new Date().toISOString());
    const durationHours =
      payload.durationHours !== undefined
        ? Math.min(8760, Math.max(1, Number(payload.durationHours || 72)))
        : Number(row.duration_hours || 72);
    const startDate = new Date(startIso);
    const hasSchedulingEdit =
      typeof payload.publishedAtIso === 'string' || payload.durationHours !== undefined;
    const publishedAt = hasSchedulingEdit
      ? formatArabicDateTime(Number.isNaN(startDate.getTime()) ? new Date() : startDate)
      : String(row.published_at || '');
    const expiresAtIso = hasSchedulingEdit
      ? new Date(
          (Number.isNaN(startDate.getTime()) ? Date.now() : startDate.getTime()) +
            durationHours * 3600 * 1000
        ).toISOString()
      : (row.expires_at_iso as string | null);

    db.prepare(
      `UPDATE announcements
       SET target_grade = ?, is_published = ?, title = ?, body = ?, published_at = ?, published_at_iso = ?, duration_hours = ?, expires_at_iso = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      targetGrade,
      isPublished,
      title,
      body,
      publishedAt,
      startIso,
      durationHours,
      expiresAtIso,
      Date.now(),
      id
    );

    return { ok: true };
  };

  const deleteAnnouncement = (id: string): { ok: boolean } => {
    db.prepare('DELETE FROM announcements WHERE id = ?').run(id);
    return { ok: true };
  };

  const saveNote = (payload: Record<string, unknown>): { ok: boolean } => {
    const targetGrade = (VALID_GRADES.has(payload.targetGrade as GradeName)
      ? payload.targetGrade
      : 'الثالث الثانوي') as GradeName;
    const gd = getGradeDescriptor(targetGrade);
    const noteId =
      typeof payload.id === 'string' && isValidEntityId(payload.id)
        ? payload.id
        : makeSafeId('note');
    const existing = db.prepare('SELECT created_at FROM notes WHERE id = ?').get(noteId) as
      | { created_at: number }
      | undefined;
    const nowMs = Date.now();

    db.prepare(
      `INSERT INTO notes (
        id, cat, target_grade, stage, grade, chapter, title, url, access, code, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        cat = excluded.cat,
        target_grade = excluded.target_grade,
        stage = excluded.stage,
        grade = excluded.grade,
        chapter = excluded.chapter,
        title = excluded.title,
        url = excluded.url,
        access = excluded.access,
        code = excluded.code,
        updated_at = excluded.updated_at`
    ).run(
      noteId,
      ['explanation', 'homework', 'revision'].includes(String(payload.cat))
        ? String(payload.cat)
        : 'explanation',
      targetGrade,
      gd.stage,
      gd.gradeNum,
      Math.min(30, Math.max(1, Number(payload.chapter || 1))),
      String(payload.title || '').trim().slice(0, 240),
      String(payload.url || '').trim().slice(0, 2000),
      payload.access === 'free' ? 'free' : 'paid',
      typeof payload.code === 'string' && payload.code.trim() ? payload.code.trim() : null,
      existing?.created_at ?? nowMs,
      nowMs
    );

    return { ok: true };
  };

  const deleteNote = (id: string): { ok: boolean } => {
    db.prepare('DELETE FROM notes WHERE id = ?').run(id);
    return { ok: true };
  };

  const replyQa = (id: string, answer: string): { ok: boolean } => {
    db.prepare('UPDATE qa_list SET answer = ?, updated_at = ? WHERE id = ?').run(
      answer.trim().slice(0, 4000),
      Date.now(),
      id
    );
    return { ok: true };
  };

  const deleteQa = (id: string): { ok: boolean } => {
    db.prepare('DELETE FROM qa_list WHERE id = ?').run(id);
    return { ok: true };
  };

  const saveHonor = (payload: Record<string, unknown>): { ok: boolean } => {
    const honorId =
      typeof payload.id === 'string' && isValidEntityId(payload.id)
        ? payload.id
        : makeSafeId('hon');
    const validGrade = VALID_GRADES.has(payload.targetGrade as GradeName)
      ? (payload.targetGrade as GradeName)
      : null;
    const existing = db
      .prepare('SELECT created_at FROM honor_list WHERE id = ?')
      .get(honorId) as { created_at: number } | undefined;

    db.prepare(
      `INSERT INTO honor_list (id, name, grade, target_grade, badge, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         grade = excluded.grade,
         target_grade = excluded.target_grade,
         badge = excluded.badge`
    ).run(
      honorId,
      String(payload.name || '').trim().slice(0, 120),
      String(payload.grade || '').trim().slice(0, 80),
      validGrade,
      typeof payload.badge === 'string' && payload.badge.trim()
        ? payload.badge.trim().slice(0, 120)
        : null,
      existing?.created_at ?? Date.now()
    );

    return { ok: true };
  };

  const deleteHonor = (id: string): { ok: boolean } => {
    db.prepare('DELETE FROM honor_list WHERE id = ?').run(id);
    return { ok: true };
  };

  const saveAdminSettings = (payload: Record<string, unknown>): { ok: boolean } => {
    if (typeof payload.teacherGmail === 'string') {
      setSetting('teacherGmail', payload.teacherGmail.trim().slice(0, 200));
    }
    if (typeof payload.teacherPhoto === 'string') {
      setSetting('teacherPhoto', payload.teacherPhoto.slice(0, 250000));
    }
    if (typeof payload.scheduleText === 'string') {
      setSetting('scheduleText', payload.scheduleText.trim().slice(0, 1000));
    }
    return { ok: true };
  };

  const close = () => {
    db.close();
  };

  return {
    getSetting,
    verifyStudentToken,
    verifyAdminToken,
    revokeToken,
    getAdminAuthStatus,
    loginOrSetupAdmin,
    getPublicTeacher,
    loginStudentWithPhone,
    registerStudentWithPhone,
    loadFullStudentBundle,
    reportLessonProgress,
    getStudentLessonQuestions,
    checkPracticeAnswer,
    toggleBookmark,
    resolveWrongQuestion,
    submitExam,
    submitPracticeQuiz,
    redeemCode,
    askTeacher,
    updateStudentSettings,
    getAdminState,
    saveAdminLesson,
    deleteAdminLesson,
    addLessonQuestion,
    addLessonQuestionsBatch,
    updateLessonQuestion,
    deleteLessonQuestion,
    deleteAllLessonQuestions,
    addBankQuestion,
    addBankQuestionsBatch,
    updateBankQuestion,
    deleteBankQuestion,
    saveAdminExam,
    deleteAdminExam,
    saveHtmlExam,
    deleteHtmlExam,
    createCode,
    toggleCodeActive,
    deleteCode,
    createLiveSession,
    deleteLiveSession,
    createAnnouncement,
    updateAnnouncement,
    deleteAnnouncement,
    saveNote,
    deleteNote,
    replyQa,
    deleteQa,
    saveHonor,
    deleteHonor,
    saveAdminSettings,
    close,
  };
}

export type LocalPlatformDb = ReturnType<typeof createLocalPlatformDb>;
