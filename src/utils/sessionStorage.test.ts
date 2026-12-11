import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeRemainingExamSeconds,
  getActiveRunningExamId,
  SavedExamSession,
  setActiveRunningExamId,
} from './sessionStorage';

test('computeRemainingExamSeconds computes non-negative ceil countdown seconds', () => {
  const session: SavedExamSession = {
    version: 1,
    studentId: 'stu-1',
    examId: 'exam-1',
    examTitle: 'امتحان تجريبي',
    scope: 'chapter',
    totalQuestions: 10,
    currentQuestionIndex: 0,
    answers: {},
    durationSecTotal: 600,
    startedAtMs: 1_000_000,
    endsAtMs: 1_600_000,
    updatedAtMs: 1_000_000,
  };

  assert.equal(computeRemainingExamSeconds(session, 1_590_000), 10);
  assert.equal(computeRemainingExamSeconds(session, 1_590_001), 10);
  assert.equal(computeRemainingExamSeconds(session, 1_600_000), 0);
  assert.equal(computeRemainingExamSeconds(session, 1_700_000), 0);
});

test('active running exam id tracker stores and clears active exam id', () => {
  setActiveRunningExamId('exam-42');
  assert.equal(getActiveRunningExamId(), 'exam-42');

  setActiveRunningExamId(null);
  assert.equal(getActiveRunningExamId(), null);
});
