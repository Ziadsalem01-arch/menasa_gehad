import type {
  AccessType,
  AdminDashboardState,
  BankQuestion,
  CodeActivationRecord,
  ExamAttemptResult,
  GradeDescriptor,
  GradeName,
  QaItem,
  StudentEntitlement,
  StudentHomePayload,
  StudentNotificationsConfig,
  StudentProfile,
  StudentQuestionsHubPayload,
  StudentSettingsPayload,
  StudentTeacherHubPayload,
  StructuredCode,
} from '../types/platform';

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

const STUDENT_TOKEN_KEY = 'gehad_local_student_token';
const ADMIN_TOKEN_KEY = 'gehad_local_admin_token';

export function getStoredStudentToken(): string | null {
  try {
    return window.localStorage.getItem(STUDENT_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredStudentToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(STUDENT_TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(STUDENT_TOKEN_KEY);
    }
  } catch {
    // Ignore storage restriction
  }
}

export function getStoredAdminToken(): string | null {
  try {
    return window.localStorage.getItem(ADMIN_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredAdminToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(ADMIN_TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(ADMIN_TOKEN_KEY);
    }
  } catch {
    // Ignore storage restriction
  }
}

async function apiRequest<T>(
  url: string,
  options: {
    method?: string;
    body?: unknown;
    token?: string | null;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }

  const res = await fetch(url, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    const err = new Error(
      (data as { error?: string }).error || 'تعذر إتمام الطلب مع قاعدة البيانات المحلية.'
    ) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data;
}

/* ==================== Auth & Public ==================== */

export function getPublicTeacher(): Promise<PublicTeacherResponse> {
  return apiRequest<PublicTeacherResponse>('/api/public/teacher');
}

export async function loginStudentWithPhone(payload: {
  whatsapp: string;
  password: string;
}): Promise<{ token: string; student: StudentProfile }> {
  const res = await apiRequest<{ token: string; student: StudentProfile }>(
    '/api/auth/student/login',
    { method: 'POST', body: payload }
  );
  setStoredStudentToken(res.token);
  return res;
}

export async function registerStudentWithPhone(payload: {
  name: string;
  grade: GradeName;
  gov: string;
  whatsapp: string;
  password: string;
}): Promise<{ token: string; student: StudentProfile; alreadyRegistered?: boolean }> {
  const res = await apiRequest<{
    token: string;
    student: StudentProfile;
    alreadyRegistered?: boolean;
  }>('/api/auth/student/register', { method: 'POST', body: payload });
  setStoredStudentToken(res.token);
  return res;
}

export async function signOutStudent(token?: string | null): Promise<void> {
  const t = token || getStoredStudentToken();
  setStoredStudentToken(null);
  if (t) {
    await apiRequest('/api/auth/logout', { method: 'POST', token: t }).catch(() => {});
  }
}

export function getAdminAuthStatus(): Promise<{ isPasswordConfigured: boolean }> {
  return apiRequest<{ isPasswordConfigured: boolean }>('/api/auth/admin/status');
}

export async function loginAdminWithPassword(
  password: string
): Promise<{ token: string; isFirstTimeSetup: boolean }> {
  const res = await apiRequest<{ token: string; isFirstTimeSetup: boolean }>(
    '/api/auth/admin/login',
    { method: 'POST', body: { password } }
  );
  setStoredAdminToken(res.token);
  return res;
}

export async function signOutAdmin(token?: string | null): Promise<void> {
  const t = token || getStoredAdminToken();
  setStoredAdminToken(null);
  if (t) {
    await apiRequest('/api/auth/logout', { method: 'POST', token: t }).catch(() => {});
  }
}

/* ==================== Student APIs ==================== */

export function loadFullStudentBundle(token?: string | null): Promise<FullStudentBundle> {
  const t = token || getStoredStudentToken();
  return apiRequest<FullStudentBundle>('/api/student/bundle', { token: t });
}

export function reportLessonProgress(
  payload: { lessonKey: string; watchedPct: number },
  token?: string | null
): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>('/api/student/lesson-progress', {
    method: 'POST',
    body: payload,
    token: token || getStoredStudentToken(),
  });
}

export function getStudentLessonQuestions(
  lessonKey: string,
  token?: string | null
): Promise<{ lessonKey: string; title: string; questions: BankQuestion[] }> {
  return apiRequest<{ lessonKey: string; title: string; questions: BankQuestion[] }>(
    `/api/student/lesson-questions/${encodeURIComponent(lessonKey)}`,
    { token: token || getStoredStudentToken() }
  );
}

export function checkPracticeAnswer(
  payload: { questionId: string; selectedIndex: number },
  token?: string | null
): Promise<{ isCorrect: boolean; correctIndex: number; exp: string }> {
  return apiRequest<{ isCorrect: boolean; correctIndex: number; exp: string }>(
    '/api/student/practice/check',
    {
      method: 'POST',
      body: payload,
      token: token || getStoredStudentToken(),
    }
  );
}

export function toggleBookmark(
  questionId: string,
  token?: string | null
): Promise<{ saved: boolean; savedQuestionIds: string[] }> {
  return apiRequest<{ saved: boolean; savedQuestionIds: string[] }>(
    '/api/student/bookmark',
    {
      method: 'POST',
      body: { questionId },
      token: token || getStoredStudentToken(),
    }
  );
}

export function resolveWrongQuestion(
  wrongId: string,
  token?: string | null
): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>(
    `/api/student/wrong-questions/${encodeURIComponent(wrongId)}/resolve`,
    {
      method: 'POST',
      token: token || getStoredStudentToken(),
    }
  );
}

export function submitPracticeQuiz(
  payload: {
    mode: 'bank' | 'mistakes' | 'lesson';
    lessonKey?: string;
    title?: string;
    questionIds: string[];
    answers: Record<string, number>;
    durationSec: number;
  },
  token?: string | null
): Promise<{ result: ExamAttemptResult }> {
  return apiRequest<{ result: ExamAttemptResult }>('/api/student/practice/submit', {
    method: 'POST',
    body: payload,
    token: token || getStoredStudentToken(),
  });
}

export function submitExam(
  payload: { examId: string; answers: Record<number, number>; durationSec: number },
  token?: string | null
): Promise<{
  result: ExamAttemptResult;
  updatedPoints: number;
  updatedRank: number;
  totalStudentsInGrade: number;
}> {
  return apiRequest('/api/student/exams/submit', {
    method: 'POST',
    body: payload,
    token: token || getStoredStudentToken(),
  });
}

export function redeemCode(
  code: string,
  token?: string | null
): Promise<{
  ok: boolean;
  message: string;
  entitlement: StudentEntitlement;
  record: CodeActivationRecord;
}> {
  return apiRequest('/api/student/codes/redeem', {
    method: 'POST',
    body: { code },
    token: token || getStoredStudentToken(),
  });
}

export function askTeacher(
  question: string,
  token?: string | null
): Promise<{ item: QaItem }> {
  return apiRequest<{ item: QaItem }>('/api/student/qa', {
    method: 'POST',
    body: { question },
    token: token || getStoredStudentToken(),
  });
}

export function updateStudentSettings(
  payload: {
    name?: string;
    gov?: string;
    whatsapp?: string;
    notifications?: StudentNotificationsConfig;
  },
  token?: string | null
): Promise<{ ok: boolean; student: StudentProfile }> {
  return apiRequest<{ ok: boolean; student: StudentProfile }>('/api/student/settings', {
    method: 'PATCH',
    body: payload,
    token: token || getStoredStudentToken(),
  });
}

/* ==================== Admin APIs ==================== */

export function getAdminState(token?: string | null): Promise<AdminDashboardState> {
  return apiRequest<AdminDashboardState>('/api/admin/state', {
    token: token || getStoredAdminToken(),
  });
}

export function saveAdminLesson(
  key: string,
  payload: {
    title: string;
    url: string;
    access: AccessType;
    code?: string;
    targetGrade?: GradeName;
  },
  token?: string | null
): Promise<{ ok: boolean }> {
  return apiRequest(`/api/admin/lessons/${encodeURIComponent(key)}`, {
    method: 'PUT',
    body: payload,
    token: token || getStoredAdminToken(),
  });
}

export async function uploadAdminFile(
  file: File,
  token?: string | null
): Promise<{ ok: boolean; url: string; filename: string; size: number }> {
  const t = token || getStoredAdminToken();
  const headers: Record<string, string> = {
    'x-file-name': encodeURIComponent(file.name),
    'Content-Type': file.type || 'application/octet-stream',
  };
  if (t) {
    headers['Authorization'] = `Bearer ${t}`;
  }

  const res = await fetch('/api/admin/upload', {
    method: 'POST',
    headers,
    body: file,
  });

  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    url?: string;
    filename?: string;
    size?: number;
    error?: string;
  };
  if (!res.ok || !data.url) {
    const err = new Error(data.error || 'تعذر رفع الملف إلى الخادم المحلي.') as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }
  return {
    ok: true,
    url: data.url,
    filename: data.filename || file.name,
    size: Number(data.size || file.size || 0),
  };
}

export function deleteAdminLesson(key: string, token?: string | null): Promise<{ ok: boolean }> {
  return apiRequest(`/api/admin/lessons/${encodeURIComponent(key)}`, {
    method: 'DELETE',
    token: token || getStoredAdminToken(),
  });
}

export function addLessonQuestion(
  lessonKey: string,
  payload: Record<string, unknown>,
  token?: string | null
): Promise<{ ok: boolean; question: BankQuestion }> {
  return apiRequest(`/api/admin/lessons/${encodeURIComponent(lessonKey)}/questions`, {
    method: 'POST',
    body: payload,
    token: token || getStoredAdminToken(),
  });
}

export function addLessonQuestionsBatch(
  lessonKey: string,
  questions: Record<string, unknown>[],
  token?: string | null
): Promise<{ ok: boolean; addedCount: number }> {
  return apiRequest(`/api/admin/lessons/${encodeURIComponent(lessonKey)}/questions/batch`, {
    method: 'POST',
    body: { questions },
    token: token || getStoredAdminToken(),
  });
}

export function updateLessonQuestion(
  lessonKey: string,
  questionId: string,
  payload: Record<string, unknown>,
  token?: string | null
): Promise<{ ok: boolean }> {
  return apiRequest(
    `/api/admin/lessons/${encodeURIComponent(lessonKey)}/questions/${encodeURIComponent(questionId)}`,
    {
      method: 'PATCH',
      body: payload,
      token: token || getStoredAdminToken(),
    }
  );
}

export function deleteLessonQuestion(
  lessonKey: string,
  questionId: string,
  token?: string | null
): Promise<{ ok: boolean }> {
  return apiRequest(
    `/api/admin/lessons/${encodeURIComponent(lessonKey)}/questions/${encodeURIComponent(questionId)}`,
    {
      method: 'DELETE',
      token: token || getStoredAdminToken(),
    }
  );
}

export function deleteAllLessonQuestions(
  lessonKey: string,
  token?: string | null
): Promise<{ ok: boolean; deletedCount: number }> {
  return apiRequest(`/api/admin/lessons/${encodeURIComponent(lessonKey)}/questions`, {
    method: 'DELETE',
    token: token || getStoredAdminToken(),
  });
}

export function addBankQuestion(
  payload: Record<string, unknown>,
  token?: string | null
): Promise<{ ok: boolean }> {
  return apiRequest('/api/admin/questions', {
    method: 'POST',
    body: payload,
    token: token || getStoredAdminToken(),
  });
}

export function addBankQuestionsBatch(
  questions: Record<string, unknown>[],
  token?: string | null
): Promise<{ ok: boolean; addedCount: number }> {
  return apiRequest('/api/admin/questions/batch', {
    method: 'POST',
    body: { questions },
    token: token || getStoredAdminToken(),
  });
}

export function updateBankQuestion(
  id: string,
  payload: Record<string, unknown>,
  token?: string | null
): Promise<{ ok: boolean }> {
  return apiRequest(`/api/admin/questions/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: payload,
    token: token || getStoredAdminToken(),
  });
}

export function deleteBankQuestion(id: string, token?: string | null): Promise<{ ok: boolean }> {
  return apiRequest(`/api/admin/questions/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    token: token || getStoredAdminToken(),
  });
}

export function saveAdminExam(
  payload: Record<string, unknown>,
  token?: string | null
): Promise<{ ok: boolean }> {
  return apiRequest('/api/admin/exams', {
    method: 'POST',
    body: payload,
    token: token || getStoredAdminToken(),
  });
}

export function deleteAdminExam(id: string, token?: string | null): Promise<{ ok: boolean }> {
  return apiRequest(`/api/admin/exams/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    token: token || getStoredAdminToken(),
  });
}

export function saveHtmlExam(
  payload: Record<string, unknown>,
  token?: string | null
): Promise<{ ok: boolean }> {
  return apiRequest('/api/admin/html-exams', {
    method: 'POST',
    body: payload,
    token: token || getStoredAdminToken(),
  });
}

export function deleteHtmlExam(id: string, token?: string | null): Promise<{ ok: boolean }> {
  return apiRequest(`/api/admin/html-exams/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    token: token || getStoredAdminToken(),
  });
}

export function createCode(
  payload: Record<string, unknown>,
  token?: string | null
): Promise<{ ok: boolean; code: StructuredCode }> {
  return apiRequest('/api/admin/codes', {
    method: 'POST',
    body: payload,
    token: token || getStoredAdminToken(),
  });
}

export function toggleCodeActive(
  id: string,
  active: boolean,
  token?: string | null
): Promise<{ ok: boolean }> {
  return apiRequest(`/api/admin/codes/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: { active },
    token: token || getStoredAdminToken(),
  });
}

export function deleteCode(id: string, token?: string | null): Promise<{ ok: boolean }> {
  return apiRequest(`/api/admin/codes/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    token: token || getStoredAdminToken(),
  });
}

export function createLiveSession(
  payload: Record<string, unknown>,
  token?: string | null
): Promise<{ ok: boolean }> {
  return apiRequest('/api/admin/live-sessions', {
    method: 'POST',
    body: payload,
    token: token || getStoredAdminToken(),
  });
}

export function deleteLiveSession(id: string, token?: string | null): Promise<{ ok: boolean }> {
  return apiRequest(`/api/admin/live-sessions/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    token: token || getStoredAdminToken(),
  });
}

export function createAnnouncement(
  payload: Record<string, unknown>,
  token?: string | null
): Promise<{ ok: boolean }> {
  return apiRequest('/api/admin/announcements', {
    method: 'POST',
    body: payload,
    token: token || getStoredAdminToken(),
  });
}

export function updateAnnouncement(
  id: string,
  payload: Record<string, unknown>,
  token?: string | null
): Promise<{ ok: boolean }> {
  return apiRequest(`/api/admin/announcements/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: payload,
    token: token || getStoredAdminToken(),
  });
}

export function deleteAnnouncement(id: string, token?: string | null): Promise<{ ok: boolean }> {
  return apiRequest(`/api/admin/announcements/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    token: token || getStoredAdminToken(),
  });
}

export function saveNote(
  payload: Record<string, unknown>,
  token?: string | null
): Promise<{ ok: boolean }> {
  return apiRequest('/api/admin/notes', {
    method: 'POST',
    body: payload,
    token: token || getStoredAdminToken(),
  });
}

export function deleteNote(id: string, token?: string | null): Promise<{ ok: boolean }> {
  return apiRequest(`/api/admin/notes/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    token: token || getStoredAdminToken(),
  });
}

export function replyQa(
  id: string,
  answer: string,
  token?: string | null
): Promise<{ ok: boolean }> {
  return apiRequest(`/api/admin/qa/${encodeURIComponent(id)}/reply`, {
    method: 'POST',
    body: { answer },
    token: token || getStoredAdminToken(),
  });
}

export function deleteQa(id: string, token?: string | null): Promise<{ ok: boolean }> {
  return apiRequest(`/api/admin/qa/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    token: token || getStoredAdminToken(),
  });
}

export function saveHonor(
  payload: Record<string, unknown>,
  token?: string | null
): Promise<{ ok: boolean }> {
  return apiRequest('/api/admin/honor', {
    method: 'POST',
    body: payload,
    token: token || getStoredAdminToken(),
  });
}

export function deleteHonor(id: string, token?: string | null): Promise<{ ok: boolean }> {
  return apiRequest(`/api/admin/honor/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    token: token || getStoredAdminToken(),
  });
}

export function saveAdminSettings(
  payload: Record<string, unknown>,
  token?: string | null
): Promise<{ ok: boolean }> {
  return apiRequest('/api/admin/settings', {
    method: 'POST',
    body: payload,
    token: token || getStoredAdminToken(),
  });
}

/* ==================== Real-Time SSE Subscription ==================== */

export function subscribeLocalRealtime(
  scope: 'student' | 'admin',
  onChange: () => void
): () => void {
  if (typeof window === 'undefined' || typeof EventSource === 'undefined') {
    return () => {};
  }

  let timer: number | undefined;
  const es = new EventSource('/api/events');

  es.onmessage = (ev) => {
    try {
      const parsed = JSON.parse(ev.data) as { scope?: string };
      if (parsed.scope === 'connected') return;
      if (parsed.scope === 'all' || parsed.scope === scope) {
        if (timer) window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          onChange();
        }, 250);
      }
    } catch {
      // Ignore malformed SSE event
    }
  };

  return () => {
    if (timer) window.clearTimeout(timer);
    es.close();
  };
}
