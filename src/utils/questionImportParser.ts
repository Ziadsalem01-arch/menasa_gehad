import { GRADE_DESCRIPTORS, isSafeHttpUrl } from '../data/defaults';
import { AccessType, DifficultyLevel, ExamScopeType, GradeName } from '../types/platform';

export type ImportDestinationKind = 'bank' | 'exam' | 'lesson';

export interface ImportDefaults {
  targetGrade?: GradeName | '';
  chapter?: number | '';
  lesson?: number | '';
  difficulty?: DifficultyLevel | '';
}

export interface ParsedExamHeaderMeta {
  title?: string;
  targetGrade?: GradeName;
  scope?: ExamScopeType;
  chapter?: number;
  durationMin?: number;
  access?: AccessType;
  scheduledAt?: string;
}

export interface ParseQuestionsOptions {
  ignoreLevel?: boolean;
  lockGrade?: boolean;
  lockChapter?: boolean;
  lockLesson?: boolean;
  destinationName?: string;
}

export interface ParsedQuestionDraft {
  targetGrade: GradeName;
  chapter: number;
  lesson: number;
  difficulty: DifficultyLevel;
  q: string;
  imageUrl?: string;
  options: [string, string, string, string];
  correct: number;
  exp: string;
}

export interface ParsedQuestionItem {
  index: number;
  status: 'valid' | 'error' | 'duplicate';
  qPreview: string;
  errors: string[];
  duplicateReason?: string;
  question?: ParsedQuestionDraft;
}

export interface QuestionImportAnalysis {
  items: ParsedQuestionItem[];
  validCount: number;
  errorCount: number;
  duplicateCount: number;
  totalParsedCount: number;
  headerDefaults: ImportDefaults;
  examMeta?: ParsedExamHeaderMeta;
}

const VALID_GRADES = new Set<string>(GRADE_DESCRIPTORS.map((g) => g.name));

const LEVEL_MAP: Record<string, DifficultyLevel> = {
  سهل: 'easy',
  easy: 'easy',
  متوسط: 'medium',
  medium: 'medium',
  صعب: 'hard',
  hard: 'hard',
};

const ANSWER_MAP: Record<string, number> = {
  A: 0,
  B: 1,
  C: 2,
  D: 3,
  أ: 0,
  ا: 0,
  ب: 1,
  ج: 2,
  د: 3,
};

const KEY_LINE_RE =
  /^(TITLE|SCOPE|DURATION|ACCESS|SCHEDULED|GRADE|CHAPTER|LESSON|LEVEL|Q|A|B|C|D|ANSWER|EXPLAIN|IMAGE)\s*:\s*(.*)$/i;

function normalizeExamScope(raw: string): ExamScopeType | null {
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  if (s === 'full_curriculum' || s.includes('منهج') || s.includes('كامل') || s.includes('شامل')) {
    return 'full_curriculum';
  }
  if (s === 'multi_chapter' || s.includes('عدة') || s.includes('أبواب') || s.includes('فصول')) {
    return 'multi_chapter';
  }
  if (s === 'chapter' || s.includes('باب') || s.includes('فصل')) {
    return 'chapter';
  }
  return null;
}

function normalizeExamAccess(raw: string): AccessType | null {
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  if (s === 'free' || s.includes('مجاني') || s.includes('مجان')) return 'free';
  if (s === 'paid' || s.includes('مدفوع') || s.includes('كود') || s.includes('اشتراك')) return 'paid';
  return null;
}

function normalizeArabicDigits(raw: string): string {
  return raw
    .replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0));
}

function normalizeGradeValue(raw: string): GradeName | null {
  const cleaned = normalizeArabicDigits(raw)
    .trim()
    .replace(/^الصف\s+/, '');
  if (VALID_GRADES.has(cleaned)) return cleaned as GradeName;
  const trimmed = raw.trim();
  if (VALID_GRADES.has(trimmed)) return trimmed as GradeName;
  return null;
}

function parseBoundedInt(raw: string, min: number, max: number): number | null {
  const digits = normalizeArabicDigits(raw).replace(/[^\d]/g, '');
  if (!digits) return null;
  const num = Number(digits);
  if (!Number.isInteger(num) || num < min || num > max) return null;
  return num;
}

function parseAnswerChoice(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Strip surrounding parens/brackets/punctuation such as "B)", "b.", "(B)", "- B"
  const cleaned = trimmed
    .replace(/^[\s()[\]{}<>\-–—•*.:]+/, '')
    .replace(/[\s()[\]{}<>\-–—•*.:،]+$/, '')
    .toUpperCase();

  if (ANSWER_MAP[cleaned] !== undefined) {
    return ANSWER_MAP[cleaned];
  }

  // Fallback: single letter at start followed by separator like "B) النص" or "ب."
  const leadingMatch = /^([ABCDأابجد])(?:\s*[).:\-–—]|$)/i.exec(trimmed);
  if (leadingMatch) {
    const ch = leadingMatch[1].toUpperCase();
    if (ANSWER_MAP[ch] !== undefined) return ANSWER_MAP[ch];
  }

  return null;
}

function stripOptionalCodeFence(rawText: string): string {
  const lines = rawText.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  let start = 0;
  let end = lines.length - 1;
  while (start <= end && lines[start].trim() === '') start++;
  while (end >= start && lines[end].trim() === '') end--;
  if (start > end) return '';

  // Find opening fence if input starts with ``` OR only contains conversational text before the single code block
  let fenceStart = -1;
  if (/^```/.test(lines[start].trim())) {
    fenceStart = start;
  } else {
    for (let i = start; i <= end; i++) {
      const trimmed = lines[i].trim();
      if (KEY_LINE_RE.test(trimmed)) break;
      if (/^```/.test(trimmed)) {
        fenceStart = i;
        break;
      }
    }
  }

  if (fenceStart !== -1) {
    let fenceEnd = -1;
    for (let i = fenceStart + 1; i <= end; i++) {
      if (/^```\s*$/.test(lines[i].trim())) {
        fenceEnd = i;
        break;
      }
    }
    if (fenceEnd !== -1) {
      return lines.slice(fenceStart + 1, fenceEnd).join('\n');
    }
    return lines.slice(fenceStart + 1, end + 1).join('\n');
  }

  return lines.join('\n');
}

export function normalizeQuestionKey(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function parseQuestionsBatchText(
  rawText: string,
  uiDefaults: ImportDefaults,
  existingQuestions: { q: string }[],
  options: ParseQuestionsOptions = {}
): QuestionImportAnalysis {
  const cleanText = stripOptionalCodeFence(rawText);
  const lines = cleanText.split('\n');

  // Split blocks by a line containing only "---" (allowing extra whitespace)
  const rawBlocks: string[][] = [];
  let currentBlock: string[] = [];
  for (const line of lines) {
    if (line.trim() === '---') {
      rawBlocks.push(currentBlock);
      currentBlock = [];
    } else {
      currentBlock.push(line);
    }
  }
  rawBlocks.push(currentBlock);

  // Filter out empty or comment-only blocks
  const nonEmptyBlocks = rawBlocks.filter((blk) =>
    blk.some((l) => l.trim() !== '' && !l.trim().startsWith('#'))
  );

  if (nonEmptyBlocks.length === 0) {
    return {
      items: [],
      validCount: 0,
      errorCount: 0,
      duplicateCount: 0,
      totalParsedCount: 0,
      headerDefaults: {},
    };
  }

  // Optional file header (contains only header metadata keys, no Q/A/B/C/D/ANSWER/EXPLAIN/IMAGE)
  const headerDefaults: ImportDefaults = {};
  const examMeta: ParsedExamHeaderMeta = {};
  let startIndex = 0;

  const firstBlockFields = extractBlockFields(nonEmptyBlocks[0], false);
  const firstHasQuestionKeys = Boolean(
    firstBlockFields.Q ||
      firstBlockFields.A ||
      firstBlockFields.B ||
      firstBlockFields.C ||
      firstBlockFields.D ||
      firstBlockFields.ANSWER ||
      firstBlockFields.EXPLAIN ||
      firstBlockFields.IMAGE
  );

  const applyExamFields = (f: Record<string, string>) => {
    if (f.TITLE) examMeta.title = f.TITLE.trim();
    if (f.SCOPE) {
      const sc = normalizeExamScope(f.SCOPE);
      if (sc) examMeta.scope = sc;
    }
    if (f.DURATION) {
      const dur = parseBoundedInt(f.DURATION, 1, 300);
      if (dur !== null) examMeta.durationMin = dur;
    }
    if (f.ACCESS) {
      const acc = normalizeExamAccess(f.ACCESS);
      if (acc) examMeta.access = acc;
    }
    if (f.SCHEDULED) {
      examMeta.scheduledAt = f.SCHEDULED.trim();
    }
  };

  if (
    !firstHasQuestionKeys &&
    (firstBlockFields.GRADE ||
      firstBlockFields.CHAPTER ||
      firstBlockFields.LESSON ||
      firstBlockFields.LEVEL ||
      firstBlockFields.TITLE ||
      firstBlockFields.SCOPE ||
      firstBlockFields.DURATION ||
      firstBlockFields.ACCESS ||
      firstBlockFields.SCHEDULED)
  ) {
    if (firstBlockFields.GRADE) {
      const g = normalizeGradeValue(firstBlockFields.GRADE);
      if (g) {
        headerDefaults.targetGrade = g;
        examMeta.targetGrade = g;
      }
    }
    if (firstBlockFields.CHAPTER !== undefined && firstBlockFields.CHAPTER !== '') {
      const ch = parseBoundedInt(firstBlockFields.CHAPTER, 0, 30);
      if (ch !== null) {
        headerDefaults.chapter = ch;
        examMeta.chapter = ch;
      }
    }
    if (firstBlockFields.LESSON !== undefined && firstBlockFields.LESSON !== '') {
      const ls = parseBoundedInt(firstBlockFields.LESSON, 0, 50);
      if (ls !== null) headerDefaults.lesson = ls;
    }
    if (!options.ignoreLevel && firstBlockFields.LEVEL) {
      const lv =
        LEVEL_MAP[firstBlockFields.LEVEL.trim().toLowerCase()] ||
        LEVEL_MAP[firstBlockFields.LEVEL.trim()];
      if (lv) headerDefaults.difficulty = lv;
    }
    applyExamFields(firstBlockFields);
    startIndex = 1;
  } else {
    if (firstBlockFields.GRADE) {
      const g = normalizeGradeValue(firstBlockFields.GRADE);
      if (g) {
        headerDefaults.targetGrade = g;
        examMeta.targetGrade = g;
      }
    }
    if (firstBlockFields.CHAPTER !== undefined && firstBlockFields.CHAPTER !== '') {
      const ch = parseBoundedInt(firstBlockFields.CHAPTER, 0, 30);
      if (ch !== null) examMeta.chapter = ch;
    }
    applyExamFields(firstBlockFields);
  }

  const existingNormalized = new Set(
    existingQuestions.map((item) => normalizeQuestionKey(item.q))
  );
  const batchNormalized = new Set<string>();

  const items: ParsedQuestionItem[] = [];
  let validCount = 0;
  let errorCount = 0;
  let duplicateCount = 0;

  const dupLocationLabel = options.destinationName || 'هذه الوجهة';

  for (let i = startIndex; i < nonEmptyBlocks.length; i++) {
    const fields = extractBlockFields(nonEmptyBlocks[i], true);
    const questionIndex = items.length + 1;
    const errors: string[] = [];

    // Resolve Grade
    let resolvedGrade: GradeName | undefined;
    if (options.lockGrade && uiDefaults.targetGrade) {
      resolvedGrade = uiDefaults.targetGrade;
    } else if (fields.GRADE) {
      const g = normalizeGradeValue(fields.GRADE);
      if (!g) {
        errors.push('الصف الدراسي غير معروف');
      } else {
        resolvedGrade = g;
      }
    } else if (headerDefaults.targetGrade) {
      resolvedGrade = headerDefaults.targetGrade;
    } else if (uiDefaults.targetGrade) {
      resolvedGrade = uiDefaults.targetGrade;
    } else {
      errors.push('الصف الدراسي غير محدد');
    }

    // Resolve Chapter (0 = المنهج كله, 1..30 = رقم الباب)
    let resolvedChapter: number = 1;
    if (options.lockChapter && uiDefaults.chapter !== '' && uiDefaults.chapter !== undefined) {
      resolvedChapter = Number(uiDefaults.chapter);
    } else if (fields.CHAPTER !== undefined && fields.CHAPTER !== '') {
      const ch = parseBoundedInt(fields.CHAPTER, 0, 30);
      if (ch === null) {
        errors.push('رقم الباب غير صالح (المطلوب 0 للمنهج كله أو من 1 إلى 30)');
      } else {
        resolvedChapter = ch;
      }
    } else if (headerDefaults.chapter !== '' && headerDefaults.chapter !== undefined) {
      resolvedChapter = Number(headerDefaults.chapter);
    } else if (uiDefaults.chapter !== '' && uiDefaults.chapter !== undefined) {
      resolvedChapter = Number(uiDefaults.chapter);
    }

    // Resolve Lesson (0 = الفصل/الباب كامل, 1..50 = رقم الدرس)
    let resolvedLesson: number = resolvedChapter === 0 ? 0 : 1;
    if (resolvedChapter === 0) {
      resolvedLesson = 0;
    } else if (options.lockLesson && uiDefaults.lesson !== '' && uiDefaults.lesson !== undefined) {
      resolvedLesson = Number(uiDefaults.lesson);
    } else if (fields.LESSON !== undefined && fields.LESSON !== '') {
      const ls = parseBoundedInt(fields.LESSON, 0, 50);
      if (ls === null) {
        errors.push('رقم الدرس غير صالح (المطلوب 0 للباب كامل أو من 1 إلى 50)');
      } else {
        resolvedLesson = ls;
      }
    } else if (headerDefaults.lesson !== '' && headerDefaults.lesson !== undefined) {
      resolvedLesson = Number(headerDefaults.lesson);
    } else if (uiDefaults.lesson !== '' && uiDefaults.lesson !== undefined) {
      resolvedLesson = Number(uiDefaults.lesson);
    }

    // Resolve Difficulty (optional & ignored for exams)
    let resolvedLevel: DifficultyLevel = 'medium';
    if (!options.ignoreLevel) {
      if (fields.LEVEL) {
        const rawLv = fields.LEVEL.trim();
        const lv = LEVEL_MAP[rawLv] || LEVEL_MAP[rawLv.toLowerCase()];
        if (!lv) {
          errors.push('مستوى الصعوبة غير صالح (سهل | متوسط | صعب)');
        } else {
          resolvedLevel = lv;
        }
      } else if (headerDefaults.difficulty) {
        resolvedLevel = headerDefaults.difficulty;
      } else if (uiDefaults.difficulty) {
        resolvedLevel = uiDefaults.difficulty;
      }
    }

    // Question text
    const qText = (fields.Q || '').trim();
    if (!qText) {
      errors.push('نص السؤال (Q) غير موجود');
    }

    // Options A, B, C, D
    const optA = (fields.A || '').trim();
    const optB = (fields.B || '').trim();
    const optC = (fields.C || '').trim();
    const optD = (fields.D || '').trim();
    if (!optA) errors.push('ناقص خيار A');
    if (!optB) errors.push('ناقص خيار B');
    if (!optC) errors.push('ناقص خيار C');
    if (!optD) errors.push('ناقص خيار D');

    // Answer (accepts A/B/C/D, lowercase, trailing ) or ., and أ/ب/ج/د)
    let correctIdx = -1;
    const rawAns = (fields.ANSWER || '').trim();
    if (!rawAns) {
      errors.push('الإجابة غير موجودة');
    } else {
      const parsedAns = parseAnswerChoice(rawAns);
      if (parsedAns === null) {
        errors.push('الإجابة يجب أن تكون حرفاً واحداً (A أو B أو C أو D)');
      } else {
        correctIdx = parsedAns;
      }
    }

    // Image (optional)
    const rawImage = (fields.IMAGE || '').trim();
    if (rawImage && !isSafeHttpUrl(rawImage)) {
      errors.push('رابط الصورة (IMAGE) غير صالح');
    }

    const qPreview = qText || fields.A || `سؤال رقم ${questionIndex}`;

    if (errors.length > 0 || !resolvedGrade) {
      errorCount++;
      items.push({
        index: questionIndex,
        status: 'error',
        qPreview,
        errors,
      });
      continue;
    }

    const normalizedQ = normalizeQuestionKey(qText);
    if (existingNormalized.has(normalizedQ)) {
      duplicateCount++;
      items.push({
        index: questionIndex,
        status: 'duplicate',
        qPreview,
        errors: [],
        duplicateReason: `مكرر — موجود مسبقاً في ${dupLocationLabel}`,
      });
      continue;
    }
    if (batchNormalized.has(normalizedQ)) {
      duplicateCount++;
      items.push({
        index: questionIndex,
        status: 'duplicate',
        qPreview,
        errors: [],
        duplicateReason: 'مكرر داخل نفس النص المستورد',
      });
      continue;
    }

    batchNormalized.add(normalizedQ);
    validCount++;
    items.push({
      index: questionIndex,
      status: 'valid',
      qPreview,
      errors: [],
      question: {
        targetGrade: resolvedGrade,
        chapter: resolvedChapter,
        lesson: resolvedLesson,
        difficulty: resolvedLevel,
        q: qText,
        imageUrl: rawImage || undefined,
        options: [optA, optB, optC, optD],
        correct: correctIdx,
        exp: (fields.EXPLAIN || '').trim(),
      },
    });
  }

  return {
    items,
    validCount,
    errorCount,
    duplicateCount,
    totalParsedCount: items.length,
    headerDefaults,
    examMeta: Object.keys(examMeta).length > 0 ? examMeta : undefined,
  };
}

function extractBlockFields(
  lines: string[],
  skipComments: boolean
): Record<string, string> {
  const fields: Record<string, string> = {};
  let activeKey: string | null = null;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if ((skipComments || trimmed.startsWith('#')) && trimmed.startsWith('#')) continue;

    const match = KEY_LINE_RE.exec(trimmed);
    if (match) {
      const key = match[1].toUpperCase();
      const value = match[2].trim();
      fields[key] = value;
      activeKey = key;
    } else if (
      activeKey &&
      (activeKey === 'Q' ||
        activeKey === 'EXPLAIN' ||
        activeKey === 'A' ||
        activeKey === 'B' ||
        activeKey === 'C' ||
        activeKey === 'D')
    ) {
      fields[activeKey] = fields[activeKey] ? `${fields[activeKey]}\n${trimmed}` : trimmed;
    }
  }

  return fields;
}

export function buildSampleQuestionsTxt(params: {
  destinationKind: ImportDestinationKind;
  defaults: ImportDefaults;
}): string {
  const gradeLine = `GRADE: ${params.defaults.targetGrade || 'الثالث الثانوي'}`;
  const chVal = params.defaults.chapter === '' || params.defaults.chapter === undefined ? 1 : Number(params.defaults.chapter);
  const lsVal = chVal === 0 ? 0 : params.defaults.lesson === '' || params.defaults.lesson === undefined ? 1 : Number(params.defaults.lesson);
  const chapterLine = `CHAPTER: ${chVal}`;
  const lessonLine = `LESSON: ${lsVal}`;
  const levelVal =
    params.defaults.difficulty === 'easy'
      ? 'سهل'
      : params.defaults.difficulty === 'hard'
      ? 'صعب'
      : 'متوسط';
  const headerLines =
    params.destinationKind === 'exam'
      ? [gradeLine, chapterLine, lessonLine]
      : [gradeLine, chapterLine, lessonLine, `LEVEL: ${levelVal}`];

  return `${headerLines.join('\n')}
---
# سؤال نموذج 1
Q: أي من الأيونات الآتية يكون محلوله المائي ملوناً؟
(علماً بأن العدد الذري للتيتانيوم Ti = 22)
A: Ti⁴⁺
B: Ti³⁺
C: Sc³⁺
D: Zn²⁺
ANSWER: B
EXPLAIN: أيون Ti³⁺ يحتوي على إلكترون مفرد في المستوى الفرعي 3d¹ مما يجعله ملوناً وبارامغناطيسياً.${params.destinationKind === 'exam' ? '' : `\nLEVEL: ${levelVal}`}
---
# سؤال نموذج 2
Q: عند إذابة كبريتات النحاس اللامائية البيضاء في الماء H₂O يتكون محلول لونه:
A: أخضر
B: أصفر
C: أزرق
D: عديم اللون
ANSWER: C
EXPLAIN: أيونات النحاس المتهدرتة [Cu(H₂O)₆]²⁺ تمتص الضوء الأحمر وتظهر باللون الأزرق.${params.destinationKind === 'exam' ? '' : '\nLEVEL: سهل'}
`;
}

export function buildAiImportPrompt(params: {
  destinationKind: ImportDestinationKind;
  destinationLabel: string;
  defaults: ImportDefaults;
}): string {
  const gradeStr = params.defaults.targetGrade || 'الثالث الثانوي';
  const chNum = params.defaults.chapter === '' || params.defaults.chapter === undefined ? 1 : Number(params.defaults.chapter);
  const lsNum = chNum === 0 ? 0 : params.defaults.lesson === '' || params.defaults.lesson === undefined ? 1 : Number(params.defaults.lesson);
  const chStr = String(chNum);
  const lsStr = String(lsNum);
  const scopeDesc =
    chNum === 0
      ? 'المنهج كاملاً'
      : lsNum === 0
      ? `الباب ${chStr} كاملاً`
      : `الباب ${chStr} · الدرس ${lsStr}`;
  const diffAr =
    params.defaults.difficulty === 'easy'
      ? 'سهل'
      : params.defaults.difficulty === 'hard'
      ? 'صعب'
      : 'متوسط';

  const includeLevel = params.destinationKind !== 'exam';
  const headerSample = includeLevel
    ? `GRADE: ${gradeStr}\nCHAPTER: ${chStr}\nLESSON: ${lsStr}\nLEVEL: ${diffAr}`
    : `GRADE: ${gradeStr}\nCHAPTER: ${chStr}\nLESSON: ${lsStr}`;

  const levelFieldLine = includeLevel
    ? `\nLEVEL: ${diffAr} (اختياري: سهل | متوسط | صعب)`
    : '';

  return `حوّل الأسئلة التالية إلى التنسيق النصي الدقيق لاستيرادها مباشرة في المنصة.
الوجهة المستهدفة: ${params.destinationLabel}
الصف المستهدف: ${gradeStr} · ${scopeDesc}

القواعد الإلزامية (يجب الالتزام بها بدقة):
1) أخرج النتيجة كاملة داخل كتلة كود واحدة فقط (Single Code Block) بدون أي كلام قبلها، وإذا أردت كتابة أي ملاحظات اكتبها بعد إغلاق كتلة الكود وليس بداخلها.
2) كل سؤال يجب أن يحتوي على 4 خيارات بالضبط: A و B و C و D فقط.
3) حقل ANSWER يجب أن يكون حرفاً واحداً فقط (A أو B أو C أو D) وبدون أقواس أو علامات ترقيم.
4) وزّع الإجابات الصحيحة توزيعاً متوازناً بين A و B و C و D ولا تكرر نفس الحرف دائماً.
5) اكتب جميع الصيغ والرموز والأيونات الكيميائية بصيغة Unicode (مثل: H₂O و Ti³⁺ و SO₄²⁻ و Fe²⁺ و → و ⇌) بدون استخدام LaTeX نهائياً (ممنوع $ أو \\frac) وبدون Markdown (ممنوع ** أو \` داخل الأسئلة أو الخيارات).
6) افصل بين كل سؤال والذي يليه بسطر يحتوي على --- فقط.

النموذج المعتمد داخل كتلة الكود:
\`\`\`txt
${headerSample}
---
Q: نص السؤال بالعربية
A: الاختيار الأول
B: الاختيار الثاني
C: الاختيار الثالث
D: الاختيار الرابع
ANSWER: A
EXPLAIN: التفسير العلمي الواضح للإجابة${levelFieldLine}
---
\`\`\`

اكتب الآن الأسئلة المطلوبة وفقاً لهذه القواعد:`;
}
