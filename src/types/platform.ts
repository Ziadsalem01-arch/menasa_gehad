export type StageType = 'prep' | 'sec';
export type TrackType = 'general' | 'azhar';
export type AccessType = 'free' | 'paid';
export type NoteCategory = 'explanation' | 'homework' | 'revision';
export type DifficultyLevel = 'easy' | 'medium' | 'hard';

export type GradeName =
  | 'الأول الإعدادي'
  | 'الثاني الإعدادي'
  | 'الثالث الإعدادي'
  | 'الأول الثانوي'
  | 'الثاني الثانوي'
  | 'الثالث الثانوي';

export type MainTabId = 'home' | 'learn' | 'practice' | 'exams' | 'account';

export type LearnSubViewId = 'lessons' | 'notes' | 'lab';

export type PracticeSubViewId = 'bank' | 'saved' | 'mistakes';

export type ExamsSubViewId = 'comprehensive' | 'results';

export type AccountSectionTarget =
  | 'top'
  | 'profile'
  | 'subscriptions'
  | 'security';

export type AdminSectionId =
  | 'overview'
  | 'lessons'
  | 'questionBank'
  | 'exams'
  | 'codes'
  | 'liveSessions'
  | 'notes'
  | 'students'
  | 'honorBoard'
  | 'questions'
  | 'settings';

export type CodeSubscriptionType =
  | 'full_grade'
  | 'chapter'
  | 'lesson'
  | 'exam'
  | 'note';

export type ExamScopeType =
  | 'lesson'
  | 'chapter'
  | 'multi_chapter'
  | 'full_curriculum'
  | 'practice'
  | 'mistakes';

export interface GradeDescriptor {
  name: GradeName;
  label: string;
  stage: StageType;
  gradeNum: number;
  subject: string;
}

export interface StudentNotificationsConfig {
  announcements: boolean;
  exams: boolean;
  liveSessions: boolean;
  teacherReplies: boolean;
}

export interface StudentProfile {
  id: string;
  name: string;
  grade: GradeName;
  gov: string;
  whatsapp: string;
  registeredAt: string;
  lastActive: string;
  points: number;
  notifications: StudentNotificationsConfig;
}

export interface LessonProgressEntry {
  lessonKey: string;
  title: string;
  watchedPct: number;
  completed: boolean;
  updatedAt: string;
}

export interface LessonItem {
  title: string;
  url: string;
  code?: string;
  access?: AccessType;
  targetGrade?: GradeName;
}

export interface BankQuestion {
  id: string;
  targetGrade: GradeName;
  chapter: number;
  lesson: number;
  difficulty: DifficultyLevel;
  q: string;
  imageUrl?: string;
  options: string[];
  correct?: number;
  exp?: string;
}

export interface ExamQuestion {
  id?: string;
  q: string;
  imageUrl?: string;
  options: string[];
  correct?: number;
  exp?: string;
  difficulty?: DifficultyLevel;
}

export interface ExamItem {
  id: string;
  targetGrade: GradeName;
  stage: StageType;
  grade: number;
  chapter: number;
  chapters?: number[];
  lesson: number;
  scope: ExamScopeType;
  title: string;
  durationMin: number;
  access: AccessType;
  code?: string;
  scheduledAt?: string;
  upcomingStatus?: 'upcoming' | 'open';
  questions: ExamQuestion[];
}

export interface HtmlExamItem {
  id: string;
  targetGrade: GradeName;
  stage: StageType;
  grade: number;
  chapter: number;
  lesson: number;
  title: string;
  htmlCode: string;
  access: AccessType;
  code?: string;
}

export interface NoteItem {
  id: string;
  cat: NoteCategory;
  targetGrade: GradeName;
  stage: StageType;
  grade: number;
  chapter: number;
  title: string;
  url: string;
  access: AccessType;
  code?: string;
}

export interface StructuredCode {
  id: string;
  code: string;
  targetGrade: GradeName;
  subscriptionType: CodeSubscriptionType;
  targetId: string;
  targetLabel: string;
  expiresAt: string;
  maxUses: number;
  usedCount: number;
  active: boolean;
  createdAt: string;
}

export interface StudentEntitlement {
  id: string;
  targetGrade: GradeName;
  subscriptionType: CodeSubscriptionType;
  targetId: string;
  targetLabel: string;
  grantedAt: string;
  expiresAt?: string;
  sourceCode: string;
}

export interface CodeActivationRecord {
  id: string;
  code: string;
  targetGrade: GradeName;
  subscriptionType: CodeSubscriptionType;
  targetLabel: string;
  activatedAt: string;
  expiresAt?: string;
}

export interface AnswerReviewDetail {
  questionText: string;
  selectedIndex: number;
  correctIndex: number;
  isCorrect: boolean;
  selectedText: string;
  correctText: string;
  exp: string;
}

export interface ExamAttemptResult {
  id: string;
  examId: string;
  examTitle: string;
  scope: ExamScopeType;
  targetGrade: GradeName;
  score: number;
  total: number;
  percentage: number;
  pointsEarned: number;
  durationSec: number;
  submittedAt: string;
  performanceLevel: string;
  answersDetail: AnswerReviewDetail[];
}

export interface WrongQuestionRecord {
  id: string;
  questionId: string;
  targetGrade: GradeName;
  chapter: number;
  lesson: number;
  sourceTitle: string;
  q: string;
  imageUrl?: string;
  options: string[];
  selectedIndex: number;
  correctIndex: number;
  exp: string;
  recordedAt: string;
  resolved: boolean;
}

export interface LiveSessionItem {
  id: string;
  targetGrade: GradeName;
  title: string;
  dayTime: string;
  joinUrl: string;
  status: 'upcoming' | 'live' | 'recorded';
}

export interface AnnouncementItem {
  id: string;
  targetGrade: GradeName | 'الكل';
  title: string;
  body: string;
  publishedAt: string;
  publishedAtIso?: string;
  durationHours?: number;
  expiresAtIso?: string;
  isPublished?: boolean;
}

export interface HonorStudent {
  id: string;
  name: string;
  grade: string;
  targetGrade?: GradeName;
  badge?: string;
}

export interface QaItem {
  id: string;
  studentId?: string;
  student: string;
  targetGrade?: GradeName;
  question: string;
  answer?: string;
  createdAt?: string;
}

export interface StudentActivityLog {
  text: string;
  time: string;
}

export interface SubscriberRecord {
  id: string;
  name: string;
  grade: GradeName;
  gov: string;
  whatsapp: string;
  registeredAt: string;
  lastActive: string;
  points: number;
  entitlementsCount?: number;
  examsTaken?: number;
  activities: StudentActivityLog[];
}

export interface GradeRankingEntry {
  rank: number;
  studentId: string;
  name: string;
  points: number;
  examsCount: number;
  avgPct: number;
  isCurrentStudent: boolean;
}

export interface StudentLessonView {
  key: string;
  chapterNum?: number;
  chapterName?: string;
  lessonNum: number;
  title: string;
  url: string;
  access: AccessType;
  unlocked: boolean;
  watchedPct: number;
  completed: boolean;
  questionCount?: number;
  isFoundation?: boolean;
}

export interface StudentChapterView {
  chapterNum: number;
  chapterName: string;
  unlocked: boolean;
  completedLessons: number;
  totalLessons: number;
  progressPct: number;
  lessons: StudentLessonView[];
}

export interface StudentExamView extends ExamItem {
  unlocked: boolean;
  questionCount: number;
  completedAttempt?: ExamAttemptResult;
}

export interface StudentHomePayload {
  student: StudentProfile;
  ranking: {
    rank: number;
    totalStudentsInGrade: number;
    points: number;
    titleLabel: string;
    pointsRuleSummary: string;
    topEntries: GradeRankingEntry[];
  };
  chapters: StudentChapterView[];
  foundationLessons: StudentLessonView[];
  upcomingExams: StudentExamView[];
  progressSummary: {
    lastLesson: LessonProgressEntry | null;
    overallCompletionPct: number;
    completedLessonsCount: number;
    totalLessonsCount: number;
    lastExamResult: ExamAttemptResult | null;
    wrongQuestionsCount: number;
  };
  announcements: AnnouncementItem[];
  notes: (NoteItem & { unlocked: boolean })[];
}

export interface StudentQuestionsHubPayload {
  grade: GradeName;
  bankQuestions: (BankQuestion & { isSaved: boolean })[];
  comprehensiveExams: StudentExamView[];
  htmlExams: (HtmlExamItem & { unlocked: boolean })[];
  savedQuestions: BankQuestion[];
  wrongQuestions: WrongQuestionRecord[];
  examResults: ExamAttemptResult[];
}

export interface StudentTeacherHubPayload {
  grade: GradeName;
  teacher: {
    name: string;
    brand: string;
    tagline: string;
    photo: string;
    gmail: string;
    location: string;
    vodafonePrimary: string;
    vodafoneSecondary: string;
    qualifications: string[];
  };
  liveSessions: LiveSessionItem[];
  qaList: QaItem[];
  announcements: AnnouncementItem[];
  notes: (NoteItem & { unlocked: boolean })[];
  scheduleText: string;
}

export interface StudentSettingsPayload {
  student: StudentProfile;
  entitlements: StudentEntitlement[];
  codeHistory: CodeActivationRecord[];
}

export interface AdminStudentResultRecord extends ExamAttemptResult {
  studentId: string;
  studentName: string;
  studentGrade: GradeName;
  studentWhatsapp: string;
}

export interface AdminDashboardState {
  teacherGmail: string;
  teacherPhoto: string;
  scheduleText: string;
  lessons: Record<string, LessonItem>;
  lessonQuestions: Record<string, BankQuestion[]>;
  questionBank: BankQuestion[];
  exams: ExamItem[];
  startedExamIds: string[];
  htmlExams: HtmlExamItem[];
  notes: NoteItem[];
  codes: StructuredCode[];
  liveSessions: LiveSessionItem[];
  announcements: AnnouncementItem[];
  honorList: HonorStudent[];
  qaList: QaItem[];
  subscribers: SubscriberRecord[];
  examResultsCount: number;
  studentExamResults: AdminStudentResultRecord[];
  gradeRankings: Record<GradeName, GradeRankingEntry[]>;
}

export interface PeriodicElement {
  num: number;
  sym: string;
  name: string;
  mass: string;
  config: string;
  ox: string;
  category?: string;
}

export interface PrecipitateItem {
  formula: string;
  name: string;
  color: string;
  desc: string;
}
