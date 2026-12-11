import test from 'node:test';
import assert from 'node:assert/strict';
import { getPublishedChaptersForGrade, getPublishedLessonsForGrade } from '../data/defaults';
import { LessonItem } from '../types/platform';
import { parseQuestionsBatchText } from './questionImportParser';

test('parseQuestionsBatchText supports CHAPTER: 0 (whole curriculum) and LESSON: 0 (whole chapter)', () => {
  const txt = `GRADE: الثالث الثانوي
CHAPTER: 0
LESSON: 0
LEVEL: صعب
---
Q: سؤال شامل على المنهج كله
A: أ
B: ب
C: ج
D: د
ANSWER: B
EXPLAIN: تفسير شامل
---
CHAPTER: 3
LESSON: 0
Q: سؤال شامل على الباب الثالث
A: 1
B: 2
C: 3
D: 4
ANSWER: C
EXPLAIN: تفسير الباب الثالث`;

  const res = parseQuestionsBatchText(
    txt,
    { targetGrade: 'الثالث الثانوي', chapter: 0, lesson: 0, difficulty: 'medium' },
    []
  );

  assert.equal(res.errorCount, 0);
  assert.equal(res.validCount, 2);
  assert.equal(res.headerDefaults.chapter, 0);
  assert.equal(res.headerDefaults.lesson, 0);

  assert.equal(res.items[0]?.question?.chapter, 0);
  assert.equal(res.items[0]?.question?.lesson, 0);
  assert.equal(res.items[0]?.question?.difficulty, 'hard');

  assert.equal(res.items[1]?.question?.chapter, 3);
  assert.equal(res.items[1]?.question?.lesson, 0);
});

test('parseQuestionsBatchText supports dynamic chapter > 5 and lesson > 5', () => {
  const txt = `GRADE: الثاني الثانوي
CHAPTER: 8
LESSON: 12
---
Q: سؤال متقدم في الباب الثامن
A: صواب 1
B: خطأ 2
C: خطأ 3
D: خطأ 4
ANSWER: A
EXPLAIN: توضيح`;

  const res = parseQuestionsBatchText(txt, {}, []);
  assert.equal(res.errorCount, 0);
  assert.equal(res.validCount, 1);
  assert.equal(res.items[0]?.question?.chapter, 8);
  assert.equal(res.items[0]?.question?.lesson, 12);
});

test('getPublishedChaptersForGrade & getPublishedLessonsForGrade extract only uploaded lessons per grade', () => {
  const lessons: Record<string, LessonItem> = {
    sec_g3_ch1_ls1: {
      title: 'مقدمة العناصر الانتقالية',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      access: 'paid',
      targetGrade: 'الثالث الثانوي',
    },
    sec_g3_ch7_ls2: {
      title: 'باب جديد غير تقليدي',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      access: 'free',
      targetGrade: 'الثالث الثانوي',
    },
    found_sec_g3_1: {
      title: 'تأسيس كيمياء',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      access: 'free',
      targetGrade: 'الثالث الثانوي',
    },
    sec_g2_ch2_ls1: {
      title: 'درس الصف الثاني',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      access: 'paid',
      targetGrade: 'الثاني الثانوي',
    },
  };

  assert.deepEqual(getPublishedChaptersForGrade(lessons, 'الثالث الثانوي'), [1, 7]);
  assert.deepEqual(getPublishedChaptersForGrade(lessons, 'الثاني الثانوي'), [2]);
  assert.deepEqual(getPublishedChaptersForGrade(lessons, 'الأول الثانوي'), []);

  const ch7Lessons = getPublishedLessonsForGrade(lessons, 'الثالث الثانوي', 7);
  assert.equal(ch7Lessons.length, 1);
  assert.equal(ch7Lessons[0]?.key, 'sec_g3_ch7_ls2');
  assert.equal(ch7Lessons[0]?.lessonNum, 2);

  const foundationOnly = getPublishedLessonsForGrade(lessons, 'الثالث الثانوي', 0);
  assert.equal(foundationOnly.length, 1);
  assert.equal(foundationOnly[0]?.isFoundation, true);
});

test('parseQuestionsBatchText extracts exam header metadata (TITLE, GRADE, SCOPE, CHAPTER, DURATION, ACCESS)', () => {
  const txt = `TITLE: امتحان شامل الباب الثاني
GRADE: الثالث الثانوي
SCOPE: امتحان باب
CHAPTER: 2
DURATION: 45
ACCESS: يحتاج كود
---
Q: أي من الكواشف الآتية يستخدم للكشف عن كاتيونات المجموعة التحليلية الأولى؟
A: حمض الهيدروكلوريك المخفف
B: حمض الكبريتيك المركز
C: هيدروكسيد الأمونيوم
D: كربونات الأمونيوم
ANSWER: A
EXPLAIN: كاشف المجموعة الأولى هو HCl المخفف لترسيب الكلوريدات شحيحة الذوبان.`;

  const res = parseQuestionsBatchText(txt, {}, [], { ignoreLevel: true });
  assert.equal(res.errorCount, 0);
  assert.equal(res.validCount, 1);
  assert.equal(res.examMeta?.title, 'امتحان شامل الباب الثاني');
  assert.equal(res.examMeta?.targetGrade, 'الثالث الثانوي');
  assert.equal(res.examMeta?.scope, 'chapter');
  assert.equal(res.examMeta?.chapter, 2);
  assert.equal(res.examMeta?.durationMin, 45);
  assert.equal(res.examMeta?.access, 'paid');
});

