import type {
  AccessType,
  GradeName,
  StudentNotificationsConfig,
} from '../types/platform';
import * as localService from './localPlatformService';

export type { PublicTeacherResponse } from './localPlatformService';

export const platformApi = {
  getPublicTeacher: () => localService.getPublicTeacher(),

  loginStudent: (payload: { whatsapp: string; password: string }) =>
    localService.loginStudentWithPhone(payload),

  registerStudent: (payload: {
    name: string;
    grade: GradeName;
    gov: string;
    whatsapp: string;
    password: string;
  }) => localService.registerStudentWithPhone(payload),

  logoutStudent: (token?: string | null) => localService.signOutStudent(token),

  reportLessonProgress: (
    payload: { lessonKey: string; watchedPct: number },
    token: string
  ) => localService.reportLessonProgress(payload, token),

  getStudentLessonQuestions: (lessonKey: string, token: string) =>
    localService.getStudentLessonQuestions(lessonKey, token),

  checkPracticeAnswer: (
    payload: { questionId: string; selectedIndex: number },
    token: string
  ) => localService.checkPracticeAnswer(payload, token),

  toggleBookmark: (questionId: string, token: string) =>
    localService.toggleBookmark(questionId, token),

  resolveWrongQuestion: (wrongId: string, token: string) =>
    localService.resolveWrongQuestion(wrongId, token),

  submitPracticeQuiz: (
    payload: {
      mode: 'bank' | 'mistakes' | 'lesson';
      lessonKey?: string;
      title?: string;
      questionIds: string[];
      answers: Record<string, number>;
      durationSec: number;
    },
    token: string
  ) => localService.submitPracticeQuiz(payload, token),

  submitExam: (
    payload: { examId: string; answers: Record<number, number>; durationSec: number },
    token: string
  ) => localService.submitExam(payload, token),

  askTeacher: (question: string, token: string) =>
    localService.askTeacher(question, token),

  redeemCode: (code: string, token: string) => localService.redeemCode(code, token),

  updateStudentSettings: (
    payload: {
      name?: string;
      gov?: string;
      whatsapp?: string;
      notifications?: StudentNotificationsConfig;
    },
    token: string
  ) => localService.updateStudentSettings(payload, token),

  /* ---------- Admin APIs ---------- */
  logoutAdmin: (token?: string | null) => localService.signOutAdmin(token),

  getAdminState: (token: string) => localService.getAdminState(token),

  saveAdminLesson: (
    key: string,
    payload: {
      title: string;
      url: string;
      access: AccessType;
      code?: string;
      targetGrade?: GradeName;
    },
    token: string
  ) => localService.saveAdminLesson(key, payload, token),

  uploadAdminFile: (file: File, token?: string) => localService.uploadAdminFile(file, token),

  deleteAdminLesson: (key: string, token: string) => localService.deleteAdminLesson(key, token),

  addLessonQuestion: (lessonKey: string, payload: Record<string, unknown>, token: string) =>
    localService.addLessonQuestion(lessonKey, payload, token),

  addLessonQuestionsBatch: (
    lessonKey: string,
    questions: Record<string, unknown>[],
    token: string
  ) => localService.addLessonQuestionsBatch(lessonKey, questions, token),

  updateLessonQuestion: (
    lessonKey: string,
    questionId: string,
    payload: Record<string, unknown>,
    token: string
  ) => localService.updateLessonQuestion(lessonKey, questionId, payload, token),

  deleteLessonQuestion: (lessonKey: string, questionId: string, token: string) =>
    localService.deleteLessonQuestion(lessonKey, questionId, token),

  deleteAllLessonQuestions: (lessonKey: string, token: string) =>
    localService.deleteAllLessonQuestions(lessonKey, token),

  addBankQuestion: (payload: Record<string, unknown>, token: string) =>
    localService.addBankQuestion(payload, token),

  addBankQuestionsBatch: (questions: Record<string, unknown>[], token: string) =>
    localService.addBankQuestionsBatch(questions, token),

  updateBankQuestion: (id: string, payload: Record<string, unknown>, token: string) =>
    localService.updateBankQuestion(id, payload, token),

  deleteBankQuestion: (id: string, token: string) => localService.deleteBankQuestion(id, token),

  saveAdminExam: (payload: Record<string, unknown>, token: string) =>
    localService.saveAdminExam(payload, token),

  deleteAdminExam: (id: string, token: string) => localService.deleteAdminExam(id, token),

  saveHtmlExam: (payload: Record<string, unknown>, token: string) =>
    localService.saveHtmlExam(payload, token),

  deleteHtmlExam: (id: string, token: string) => localService.deleteHtmlExam(id, token),

  createCode: (payload: Record<string, unknown>, token: string) =>
    localService.createCode(payload, token),

  toggleCodeActive: (id: string, active: boolean, token: string) =>
    localService.toggleCodeActive(id, active, token),

  deleteCode: (id: string, token: string) => localService.deleteCode(id, token),

  createLiveSession: (payload: Record<string, unknown>, token: string) =>
    localService.createLiveSession(payload, token),

  deleteLiveSession: (id: string, token: string) => localService.deleteLiveSession(id, token),

  createAnnouncement: (payload: Record<string, unknown>, token: string) =>
    localService.createAnnouncement(payload, token),

  updateAnnouncement: (id: string, payload: Record<string, unknown>, token: string) =>
    localService.updateAnnouncement(id, payload, token),

  deleteAnnouncement: (id: string, token: string) => localService.deleteAnnouncement(id, token),

  saveNote: (payload: Record<string, unknown>, token: string) =>
    localService.saveNote(payload, token),

  deleteNote: (id: string, token: string) => localService.deleteNote(id, token),

  replyQa: (id: string, answer: string, token: string) =>
    localService.replyQa(id, answer, token),

  deleteQa: (id: string, token: string) => localService.deleteQa(id, token),

  saveHonor: (payload: Record<string, unknown>, token: string) =>
    localService.saveHonor(payload, token),

  deleteHonor: (id: string, token: string) => localService.deleteHonor(id, token),

  saveAdminSettings: (payload: Record<string, unknown>, token: string) =>
    localService.saveAdminSettings(payload, token),
};
