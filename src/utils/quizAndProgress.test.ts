import assert from 'node:assert/strict';
import test from 'node:test';
import type { BankQuestion } from '../types/platform';
import {
  buildContentOnlyChapterOptions,
  buildContentOnlyLessonOptions,
  computeWatchProgressPct,
  filterPracticeBankQuestions,
  getAvailableCodeSubscriptionTypes,
  getMatchingSavedQuestions,
  resolveGradeContentAvailability,
  shouldReportWatchProgress,
  shuffleQuizItems,
} from './quizAndProgress';

test('shuffleQuizItems preserves all items and alters order when >= 2 items exist', () => {
  const items = [{ id: 'q1' }, { id: 'q2' }, { id: 'q3' }, { id: 'q4' }];
  // Even with a deterministic rng that would yield identity order, guarantee a different order
  const zeroRng = () => 0.999;
  const shuffled = shuffleQuizItems(items, ['q1', 'q2', 'q3', 'q4'], zeroRng);
  assert.equal(shuffled.length, 4);
  assert.deepEqual(shuffled.map((x) => x.id).sort(), ['q1', 'q2', 'q3', 'q4']);
  assert.notDeepEqual(
    shuffled.map((x) => x.id),
    ['q1', 'q2', 'q3', 'q4']
  );

  // Single item stays single item
  assert.deepEqual(shuffleQuizItems([{ id: 'only' }]), [{ id: 'only' }]);
});

test('computeWatchProgressPct returns true 0..100 percentages with no artificial 20% floor', () => {
  assert.equal(computeWatchProgressPct(0, 23034), 0);
  assert.equal(computeWatchProgressPct(60, 23034), 0);
  assert.equal(computeWatchProgressPct(230.34, 23034), 1);
  assert.equal(computeWatchProgressPct(11517, 23034), 50);
  assert.equal(computeWatchProgressPct(25000, 23034), 100);
  assert.equal(computeWatchProgressPct(10, 0), 0);
});

test('shouldReportWatchProgress syncs on 5% steps, 80%, 100%, or explicit flush', () => {
  assert.equal(shouldReportWatchProgress(0, 0, true), false);
  assert.equal(shouldReportWatchProgress(0, 2, false), false);
  assert.equal(shouldReportWatchProgress(0, 2, true), true);
  assert.equal(shouldReportWatchProgress(0, 5, false), true);
  assert.equal(shouldReportWatchProgress(76, 80, false), true);
  assert.equal(shouldReportWatchProgress(98, 100, false), true);
  assert.equal(shouldReportWatchProgress(40, 35, true), false);
});

test('getAvailableCodeSubscriptionTypes hides unavailable content types', () => {
  const emptyGrade = getAvailableCodeSubscriptionTypes({
    hasPublishedChapters: false,
    hasPublishedLessons: false,
    hasExams: false,
    hasNotes: false,
  });
  assert.deepEqual(
    emptyGrade.map((o) => o.value),
    ['full_grade']
  );

  const partialGrade = resolveGradeContentAvailability({
    targetGrade: 'الثالث الثانوي',
    publishedChaptersCount: 1,
    foundationLessonsCount: 0,
    exams: [{ targetGrade: 'الثاني الثانوي' }],
    notes: [{ targetGrade: 'الثالث الثانوي' }],
  });
  assert.deepEqual(
    partialGrade.map((o) => o.value),
    ['full_grade', 'chapter', 'lesson', 'note']
  );
});

test('filterPracticeBankQuestions narrows by chapter, lesson, difficulty, and savedOnly', () => {
  const mk = (id: string, chapter: number, lesson: number, difficulty: 'easy' | 'medium' | 'hard'): BankQuestion => ({
    id,
    targetGrade: 'الثالث الثانوي',
    chapter,
    lesson,
    difficulty,
    q: id,
    options: ['a', 'b', 'c', 'd'],
    correct: 0,
    exp: '',
  });
  const bank = [mk('q1', 1, 1, 'easy'), mk('q2', 1, 2, 'hard'), mk('q3', 2, 1, 'medium')];
  const saved = [mk('q2', 1, 2, 'hard'), mk('lq1', 1, 1, 'easy')];

  assert.deepEqual(
    filterPracticeBankQuestions(bank, saved, { chapter: 0, lesson: 0, difficulty: 'all', savedOnly: false }).map((q) => q.id),
    ['q1', 'q2', 'q3']
  );
  assert.deepEqual(
    filterPracticeBankQuestions(bank, saved, { chapter: 1, lesson: 0, difficulty: 'all', savedOnly: true }).map((q) => q.id),
    ['q2', 'lq1']
  );
  assert.deepEqual(
    filterPracticeBankQuestions(bank, saved, { chapter: 1, lesson: 1, difficulty: 'easy', savedOnly: true }).map((q) => q.id),
    ['lq1']
  );
  // If no saved questions exist, savedOnly ignores toggle cleanly
  assert.deepEqual(
    filterPracticeBankQuestions(bank, [], { chapter: 0, lesson: 0, difficulty: 'all', savedOnly: true }).map((q) => q.id),
    ['q1', 'q2', 'q3']
  );
});

test('content-only filter builders exclude empty chapters and lessons and cascade saved questions', () => {
  const mk = (id: string, chapter: number, lesson: number, difficulty: 'easy' | 'medium' | 'hard'): BankQuestion => ({
    id,
    targetGrade: 'الثالث الثانوي',
    chapter,
    lesson,
    difficulty,
    q: id,
    options: ['a', 'b'],
    correct: 0,
    exp: '',
  });
  const items = [mk('q1', 2, 3, 'easy'), mk('q2', 4, 1, 'hard')];

  const chapterOpts = buildContentOnlyChapterOptions(items);
  assert.deepEqual(
    chapterOpts.map((o) => o.value),
    ['0', '2', '4']
  );

  const lessonOptsCh2 = buildContentOnlyLessonOptions(items, 2);
  assert.deepEqual(
    lessonOptsCh2.map((o) => o.value),
    ['0', '3']
  );

  // Saved question only exists in chapter 2
  const saved = [mk('q1', 2, 3, 'easy')];
  assert.equal(
    getMatchingSavedQuestions(saved, { chapter: 0, lesson: 0, difficulty: 'all' }).length,
    1
  );
  assert.equal(
    getMatchingSavedQuestions(saved, { chapter: 1, lesson: 0, difficulty: 'all' }).length,
    0
  );
  assert.equal(
    getMatchingSavedQuestions(saved, { chapter: 2, lesson: 3, difficulty: 'hard' }).length,
    0
  );
  assert.equal(
    getMatchingSavedQuestions(saved, { chapter: 2, lesson: 3, difficulty: 'easy' }).length,
    1
  );
});

