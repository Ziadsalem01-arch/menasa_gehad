import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import assert from 'node:assert/strict';
import { AppError, createLocalPlatformDb } from './localDb.ts';

test('student registration, duplicate guard, login, and settings update work locally', () => {
  const db = createLocalPlatformDb(':memory:');
  try {
    const reg = db.registerStudentWithPhone({
      name: 'أحمد محمد محمود',
      grade: 'الثالث الثانوي',
      gov: 'الفيوم',
      whatsapp: '٠١٠١٢٣٤٥٦٧٨',
      password: 'secret123',
    });

    assert.equal(reg.student.whatsapp, '01012345678');
    assert.equal(reg.student.grade, 'الثالث الثانوي');
    assert.ok(reg.token.length > 20);
    assert.equal(db.verifyStudentToken(reg.token), reg.student.id);

    // Re-registering with wrong password rejects
    assert.throws(
      () =>
        db.registerStudentWithPhone({
          name: 'شخص آخر',
          grade: 'الثالث الثانوي',
          gov: 'الجيزة',
          whatsapp: '01012345678',
          password: 'wrongpassword',
        }),
      AppError
    );

    // Login works with normalized phone
    const logged = db.loginStudentWithPhone({
      whatsapp: '01012345678',
      password: 'secret123',
    });
    assert.equal(logged.student.id, reg.student.id);

    // Update student settings updates leaderboard name too
    const updated = db.updateStudentSettings(reg.student.id, {
      name: 'أحمد محمد علي',
      gov: 'القاهرة',
      notifications: {
        announcements: false,
        exams: true,
        liveSessions: true,
        teacherReplies: false,
      },
    });
    assert.equal(updated.student.name, 'أحمد محمد علي');
    assert.equal(updated.student.notifications.announcements, false);

    const bundle = db.loadFullStudentBundle(reg.student.id);
    assert.equal(bundle.home.ranking.topEntries[0]?.name, 'أحمد محمد علي');
  } finally {
    db.close();
  }
});

test('admin first-time password setup and subsequent login enforce authentication', () => {
  const db = createLocalPlatformDb(':memory:');
  try {
    assert.equal(db.getAdminAuthStatus().isPasswordConfigured, false);

    // Too short fails
    assert.throws(() => db.loginOrSetupAdmin('123'), AppError);

    // First-time setup sets password
    const setup = db.loginOrSetupAdmin('admin1234');
    assert.equal(setup.isFirstTimeSetup, true);
    assert.equal(db.verifyAdminToken(setup.token), true);
    assert.equal(db.getAdminAuthStatus().isPasswordConfigured, true);

    // Wrong password fails
    assert.throws(() => db.loginOrSetupAdmin('wrongpass'), AppError);

    // Correct password succeeds
    const login = db.loginOrSetupAdmin('admin1234');
    assert.equal(login.isFirstTimeSetup, false);
    assert.equal(db.verifyAdminToken(login.token), true);

    // Revoke token invalidates session
    db.revokeToken(login.token);
    assert.throws(() => db.verifyAdminToken(login.token), AppError);
  } finally {
    db.close();
  }
});

test('fresh DB starts with zero demo/trial data and purges legacy trial rows on reopen', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gehad-db-test-'));
  const dbFile = path.join(tmpDir, 'test.sqlite');

  try {
    // 1. Fresh DB should have zero seeded content
    let db = createLocalPlatformDb(dbFile);
    let state = db.getAdminState();
    assert.equal(Object.keys(state.lessons).length, 0);
    assert.equal(state.questionBank.length, 0);
    assert.equal(state.exams.length, 0);
    assert.equal(state.notes.length, 0);
    assert.equal(state.announcements.length, 0);
    assert.equal(state.subscribers.length, 0);

    // Attempting to save a trial_* lesson throws AppError
    assert.throws(
      () =>
        db.saveAdminLesson('trial_1', {
          title: 'حصة تجريبية',
          url: 'https://example.com/v.mp4',
          access: 'free',
          targetGrade: 'الثالث الثانوي',
        }),
      AppError
    );
    db.close();

    // 2. Inject legacy trial rows directly into SQLite and ensure reopen cleans them
    const raw = new DatabaseSync(dbFile);
    const now = Date.now();
    raw
      .prepare(
        `INSERT INTO lessons (id, lesson_key, title, url, access, is_trial, target_grade, created_at, updated_at)
         VALUES ('trial_legacy', 'trial_legacy', 'قديمة', 'https://example.com/t.mp4', 'free', 1, 'الثالث الثانوي', ?, ?)`
      )
      .run(now, now);
    raw
      .prepare(
        `INSERT INTO lesson_questions (id, lesson_key, target_grade, chapter, lesson, difficulty, q, options_json, correct, exp, created_at)
         VALUES ('lq_legacy', 'trial_legacy', 'الثالث الثانوي', 1, 1, 'easy', 'سؤال قديم', '["أ","ب"]', 0, '', ?)`
      )
      .run(now);
    raw.close();

    db = createLocalPlatformDb(dbFile);
    state = db.getAdminState();
    assert.equal(Object.keys(state.lessons).length, 0);
    db.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('CRUD editing, upload paths, and lesson delete cascade persist across SQLite reopen', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gehad-crud-test-'));
  const dbFile = path.join(tmpDir, 'crud.sqlite');

  try {
    let db = createLocalPlatformDb(dbFile);

    // Lesson with YouTube URL + question create & edit
    db.saveAdminLesson('sec_g3_general_ch1_ls1', {
      title: 'الدرس الأول',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      access: 'free',
      targetGrade: 'الثالث الثانوي',
    });
    const addedLq = db.addLessonQuestion('sec_g3_general_ch1_ls1', {
      targetGrade: 'الثالث الثانوي',
      chapter: 1,
      lesson: 1,
      difficulty: 'easy',
      q: 'نص قديم',
      options: ['أ', 'ب'],
      correct: 0,
      exp: 'تفسير قديم',
    });
    db.updateLessonQuestion('sec_g3_general_ch1_ls1', addedLq.question.id, {
      q: 'نص محدث',
      imageUrl: '/uploads/1700000001_diagram.png',
      options: ['خيار 1', 'خيار 2', 'خيار 3'],
      correct: 2,
      difficulty: 'hard',
      exp: 'تفسير محدث',
    });

    // Bank question create & edit
    db.addBankQuestion({
      targetGrade: 'الثالث الثانوي',
      chapter: 1,
      lesson: 1,
      difficulty: 'easy',
      q: 'سؤال بنك أولي',
      options: ['1', '2'],
      correct: 0,
      exp: 'قديم',
    });
    const bqId = db.getAdminState().questionBank[0]!.id;
    db.updateBankQuestion(bqId, {
      q: 'سؤال بنك محدث',
      imageUrl: '/uploads/1700000002_bank.png',
      options: ['صح', 'خطأ'],
      correct: 1,
      difficulty: 'medium',
      exp: 'تفسير محدث',
    });

    // Note create + edit with /uploads/... PDF path
    db.saveNote({
      id: 'note_edit_1',
      cat: 'explanation',
      targetGrade: 'الثالث الثانوي',
      chapter: 1,
      title: 'مذكرة قبل',
      url: 'https://example.com/old.pdf',
      access: 'paid',
    });
    db.saveNote({
      id: 'note_edit_1',
      cat: 'revision',
      targetGrade: 'الثالث الثانوي',
      chapter: 2,
      title: 'مذكرة بعد',
      url: '/uploads/1700000003_note.pdf',
      access: 'free',
    });

    // Announcement create + edit
    db.createAnnouncement({
      targetGrade: 'الكل',
      title: 'إعلان قبل',
      body: 'نص قبل',
      durationHours: 24,
    });
    const annId = db.getAdminState().announcements[0]!.id;
    db.updateAnnouncement(annId, {
      targetGrade: 'الثالث الثانوي',
      title: 'إعلان بعد',
      body: 'نص بعد',
      durationHours: 72,
      isPublished: true,
    });

    db.close();

    // Reopen and verify all edits persisted in SQLite
    db = createLocalPlatformDb(dbFile);
    const reloaded = db.getAdminState();
    assert.equal(
      reloaded.lessons['sec_g3_general_ch1_ls1']?.url,
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
    );
    assert.equal(reloaded.lessonQuestions['sec_g3_general_ch1_ls1']?.[0]?.q, 'نص محدث');
    assert.equal(
      reloaded.lessonQuestions['sec_g3_general_ch1_ls1']?.[0]?.imageUrl,
      '/uploads/1700000001_diagram.png'
    );
    assert.equal(reloaded.lessonQuestions['sec_g3_general_ch1_ls1']?.[0]?.correct, 2);
    assert.equal(reloaded.questionBank[0]?.q, 'سؤال بنك محدث');
    assert.equal(reloaded.questionBank[0]?.imageUrl, '/uploads/1700000002_bank.png');
    assert.equal(reloaded.notes[0]?.title, 'مذكرة بعد');
    assert.equal(reloaded.notes[0]?.url, '/uploads/1700000003_note.pdf');
    assert.equal(reloaded.announcements[0]?.title, 'إعلان بعد');
    assert.equal(reloaded.announcements[0]?.targetGrade, 'الثالث الثانوي');

    // Delete lesson cascades cleanly
    db.deleteAdminLesson('sec_g3_general_ch1_ls1');
    const afterDelete = db.getAdminState();
    assert.equal(afterDelete.lessons['sec_g3_general_ch1_ls1'], undefined);
    assert.equal(afterDelete.lessonQuestions['sec_g3_general_ch1_ls1'], undefined);

    db.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('full end-to-end curriculum, exam scoring, code redemption, mistakes, and QA persist in SQLite', () => {
  const db = createLocalPlatformDb(':memory:', { envAdminPassword: 'env-secret' });
  try {
    const adm = db.loginOrSetupAdmin('env-secret');
    assert.equal(db.verifyAdminToken(adm.token), true);

    db.saveAdminLesson('sec_g3_ch1_ls1', {
      title: 'مقدمة العناصر الانتقالية',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      access: 'paid',
      targetGrade: 'الثالث الثانوي',
    });

    const addedLessonQ = db.addLessonQuestion('sec_g3_ch1_ls1', {
      targetGrade: 'الثالث الثانوي',
      chapter: 1,
      lesson: 1,
      difficulty: 'easy',
      q: 'العنصر الذي ينتهي تركيبه بـ 3d1 هو؟',
      options: ['السكانديوم', 'التيتانيوم', 'الحديد'],
      correct: 0,
      exp: 'السكانديوم عدده الذري 21',
    });

    db.addBankQuestion({
      targetGrade: 'الثالث الثانوي',
      chapter: 1,
      lesson: 1,
      difficulty: 'medium',
      q: 'أعلى حالة تأكسد للمنجنيز هي؟',
      options: ['+4', '+7', '+2'],
      correct: 1,
      exp: 'يفقد جميع إلكترونات 4s و 3d',
    });

    db.saveAdminExam({
      id: 'ex_ch1_test',
      title: 'امتحان الباب الأول',
      targetGrade: 'الثالث الثانوي',
      chapter: 1,
      lesson: 1,
      scope: 'chapter',
      durationMin: 15,
      access: 'paid',
      questions: [
        { q: 'سؤال 1', options: ['أ', 'ب'], correct: 0, exp: 'تفسير 1' },
        { q: 'سؤال 2', options: ['ج', 'د'], correct: 1, exp: 'تفسير 2' },
      ],
    });

    const codeCreated = db.createCode({
      code: 'HOUT-SEC3-TEST',
      targetGrade: 'الثالث الثانوي',
      subscriptionType: 'full_grade',
      targetId: 'ALL',
      targetLabel: 'اشتراك الصف الثالث الثانوي كامل',
      maxUses: 1,
    });
    assert.equal(codeCreated.code.code, 'HOUT-SEC3-TEST');

    // Student registers
    const st = db.registerStudentWithPhone({
      name: 'ياسمين خالد علي',
      grade: 'الثالث الثانوي',
      gov: 'الفيوم',
      whatsapp: '01099887766',
      password: 'password123',
    });

    // Before code redemption, paid exam is locked
    assert.throws(
      () =>
        db.submitExam(st.student.id, {
          examId: 'ex_ch1_test',
          answers: { 0: 0, 1: 1 },
          durationSec: 45,
        }),
      AppError
    );

    // Redeem code unlocks everything for grade
    const redeemed = db.redeemCode(st.student.id, 'hout-sec3-test');
    assert.equal(redeemed.ok, true);

    // Redeeming again fails
    assert.throws(() => db.redeemCode(st.student.id, 'HOUT-SEC3-TEST'), AppError);

    // Student views bundle -> chapter & lesson & exam unlocked
    let bundle = db.loadFullStudentBundle(st.student.id);
    assert.equal(bundle.home.chapters[0]?.unlocked, true);
    assert.equal(bundle.home.chapters[0]?.lessons[0]?.unlocked, true);
    assert.equal(bundle.home.upcomingExams[0]?.unlocked, true);

    // Practice wrong answer records wrong question
    const bankQId = bundle.questions.bankQuestions[0]!.id;
    const check = db.checkPracticeAnswer(st.student.id, {
      questionId: bankQId,
      selectedIndex: 0,
    });
    assert.equal(check.isCorrect, false);
    assert.equal(check.correctIndex, 1);

    // First exam attempt: 1/2
    const attempt1 = db.submitExam(st.student.id, {
      examId: 'ex_ch1_test',
      answers: { 0: 0, 1: 0 },
      durationSec: 60,
    });
    assert.equal(attempt1.result.score, 1);
    assert.equal(attempt1.result.pointsEarned, 1);
    assert.equal(attempt1.updatedPoints, 1);

    // Second attempt: 2/2 -> only delta (+1 point)
    const attempt2 = db.submitExam(st.student.id, {
      examId: 'ex_ch1_test',
      answers: { 0: 0, 1: 1 },
      durationSec: 50,
    });
    assert.equal(attempt2.result.score, 2);
    assert.equal(attempt2.result.pointsEarned, 1);
    assert.equal(attempt2.updatedPoints, 2);

    // Ask teacher & reply
    const qaRes = db.askTeacher(st.student.id, 'ما سبب شذوذ الكتلة الذرية للنيكل؟');
    db.replyQa(qaRes.item.id, 'بسبب وجود خمسة نظائر مستقرة للنيكل.');

    // Resolve wrong question
    bundle = db.loadFullStudentBundle(st.student.id);
    assert.ok(bundle.questions.wrongQuestions.length >= 1);
    db.resolveWrongQuestion(st.student.id, bundle.questions.wrongQuestions[0]!.id);

    // Bookmarking both bank question and lesson question populates savedQuestions
    const lessonQId = addedLessonQ.question.id;
    assert.ok(lessonQId);
    db.toggleBookmark(st.student.id, bankQId);
    db.toggleBookmark(st.student.id, lessonQId);
    bundle = db.loadFullStudentBundle(st.student.id);
    const savedIds = bundle.questions.savedQuestions.map((s) => s.id);
    assert.ok(savedIds.includes(bankQId));
    assert.ok(savedIds.includes(lessonQId));

    const adminState = db.getAdminState();
    assert.equal(adminState.subscribers.length, 1);
    assert.equal(adminState.examResultsCount, 2);
    assert.equal(adminState.qaList[0]?.answer, 'بسبب وجود خمسة نظائر مستقرة للنيكل.');
  } finally {
    db.close();
  }
});

test('bank questions append cumulatively, preserve 0-scope, and codes enforce published chapters/lessons & banned types', () => {
  const db = createLocalPlatformDb(':memory:');
  try {
    // 1. Bank question append + 0-scope preservation
    db.addBankQuestionsBatch([
      {
        targetGrade: 'الثالث الثانوي',
        chapter: 0,
        lesson: 0,
        difficulty: 'medium',
        q: 'سؤال على المنهج كله',
        options: ['أ', 'ب', 'ج', 'د'],
        correct: 0,
        exp: 'تفسير 1',
      },
    ]);
    db.addBankQuestionsBatch([
      {
        targetGrade: 'الثالث الثانوي',
        chapter: 2,
        lesson: 0,
        difficulty: 'hard',
        q: 'سؤال على الباب الثاني كاملاً',
        options: ['1', '2', '3', '4'],
        correct: 2,
        exp: 'تفسير 2',
      },
    ]);

    const bankAfterAppend = db.getAdminState().questionBank;
    assert.equal(bankAfterAppend.length, 2);
    const fullCurr = bankAfterAppend.find((q) => q.q === 'سؤال على المنهج كله');
    const fullCh = bankAfterAppend.find((q) => q.q === 'سؤال على الباب الثاني كاملاً');
    assert.equal(fullCurr?.chapter, 0);
    assert.equal(fullCurr?.lesson, 0);
    assert.equal(fullCh?.chapter, 2);
    assert.equal(fullCh?.lesson, 0);

    // 2. Deprecated exam scope & deprecated code types are rejected
    assert.throws(
      () =>
        db.saveAdminExam({
          title: 'تحدي ملغى',
          targetGrade: 'الثالث الثانوي',
          scope: 'challenge',
          questions: [{ q: 'س', options: ['أ', 'ب'], correct: 0 }],
        }),
      AppError
    );

    for (const bannedType of ['course', 'challenge', 'whaleBank']) {
      assert.throws(
        () =>
          db.createCode({
            code: `BAN-${bannedType.toUpperCase()}`,
            targetGrade: 'الثالث الثانوي',
            subscriptionType: bannedType,
            targetId: 'X',
            targetLabel: 'ممنوع',
          }),
        AppError
      );
    }

    // 3. Chapter and lesson codes fail when no lesson is uploaded for that chapter/lesson
    assert.throws(
      () =>
        db.createCode({
          code: 'CH1-MISSING',
          targetGrade: 'الثالث الثانوي',
          subscriptionType: 'chapter',
          targetId: '1',
          targetLabel: 'الباب الأول',
        }),
      AppError
    );
    assert.throws(
      () =>
        db.createCode({
          code: 'LS1-MISSING',
          targetGrade: 'الثالث الثانوي',
          subscriptionType: 'lesson',
          targetId: 'sec_g3_ch1_ls1',
          targetLabel: 'الدرس الأول',
        }),
      AppError
    );

    // 4. Upload lesson in Chapter 6 -> chapter & lesson codes succeed and unlock only uploaded lesson
    db.saveAdminLesson('sec_g3_ch6_ls1', {
      title: 'درس في الباب السادس',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      access: 'paid',
      targetGrade: 'الثالث الثانوي',
    });

    const chCode = db.createCode({
      code: 'CH6-OK',
      targetGrade: 'الثالث الثانوي',
      subscriptionType: 'chapter',
      targetId: '6',
      targetLabel: 'الباب السادس',
    });
    assert.equal(chCode.code.targetId, '6');

    const lsCode = db.createCode({
      code: 'LS6-OK',
      targetGrade: 'الثالث الثانوي',
      subscriptionType: 'lesson',
      targetId: 'sec_g3_ch6_ls1',
      targetLabel: 'درس في الباب السادس',
    });
    assert.equal(lsCode.code.targetId, 'sec_g3_ch6_ls1');

    const stu = db.registerStudentWithPhone({
      name: 'كريم أحمد حسن',
      grade: 'الثالث الثانوي',
      gov: 'القاهرة',
      whatsapp: '01055443322',
      password: 'password123',
    });
    let stuBundle = db.loadFullStudentBundle(stu.student.id);
    assert.equal(stuBundle.home.chapters[0]?.chapterNum, 6);
    assert.equal(stuBundle.home.chapters[0]?.lessons[0]?.unlocked, false);

    db.redeemCode(stu.student.id, 'CH6-OK');
    stuBundle = db.loadFullStudentBundle(stu.student.id);
    assert.equal(stuBundle.home.chapters[0]?.lessons[0]?.unlocked, true);

    // 5. Wrong answer on 0-scope bank question preserves chapter=0 & lesson=0
    assert.ok(fullCurr);
    const wrong0Check = db.checkPracticeAnswer(stu.student.id, {
      questionId: fullCurr.id,
      selectedIndex: 2,
    });
    assert.equal(wrong0Check.isCorrect, false);
    stuBundle = db.loadFullStudentBundle(stu.student.id);
    const wq0 = stuBundle.questions.wrongQuestions.find((w) => w.questionId === fullCurr.id);
    assert.equal(wq0?.chapter, 0);
    assert.equal(wq0?.lesson, 0);
  } finally {
    db.close();
  }
});

test('submitPracticeQuiz grades bank and lesson quizzes on submit, saves results, logs wrongs, and exposes scores to admin', () => {
  const db = createLocalPlatformDb(':memory:');
  try {
    db.saveAdminLesson('sec_g3_ch1_ls1', {
      title: 'الدرس الأول',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      access: 'free',
      targetGrade: 'الثالث الثانوي',
    });

    const lq1 = db.addLessonQuestion('sec_g3_ch1_ls1', {
      targetGrade: 'الثالث الثانوي',
      chapter: 1,
      lesson: 1,
      difficulty: 'easy',
      q: 'سؤال درس 1',
      options: ['صحيح', 'خطأ'],
      correct: 0,
      exp: 'تفسير الدرس 1',
    });
    const lq2 = db.addLessonQuestion('sec_g3_ch1_ls1', {
      targetGrade: 'الثالث الثانوي',
      chapter: 1,
      lesson: 1,
      difficulty: 'medium',
      q: 'سؤال درس 2',
      options: ['أ', 'ب'],
      correct: 1,
      exp: 'تفسير الدرس 2',
    });

    db.addBankQuestionsBatch([
      {
        targetGrade: 'الثالث الثانوي',
        chapter: 1,
        lesson: 1,
        difficulty: 'easy',
        q: 'سؤال بنك 1',
        options: ['1', '2'],
        correct: 0,
        exp: 'تفسير بنك 1',
      },
      {
        targetGrade: 'الثالث الثانوي',
        chapter: 1,
        lesson: 1,
        difficulty: 'hard',
        q: 'سؤال بنك 2',
        options: ['3', '4'],
        correct: 1,
        exp: 'تفسير بنك 2',
      },
    ]);

    const stu = db.registerStudentWithPhone({
      name: 'مريم طارق علي',
      grade: 'الثالث الثانوي',
      gov: 'الإسكندرية',
      whatsapp: '01122334455',
      password: 'password123',
    });

    let bundle = db.loadFullStudentBundle(stu.student.id);
    const bankQIds = bundle.questions.bankQuestions.map((q) => q.id);
    assert.equal(bankQIds.length, 2);

    // Bank practice: 1 right, 1 wrong
    const bankSubmit = db.submitPracticeQuiz(stu.student.id, {
      mode: 'bank',
      title: 'تدريب الباب الأول',
      questionIds: bankQIds,
      answers: { [bankQIds[0]!]: 0, [bankQIds[1]!]: 0 },
      durationSec: 42,
    });
    assert.equal(bankSubmit.result.score, 1);
    assert.equal(bankSubmit.result.total, 2);
    assert.equal(bankSubmit.result.percentage, 50);
    assert.equal(bankSubmit.result.scope, 'practice');
    assert.equal(bankSubmit.result.answersDetail.length, 2);
    assert.equal(bankSubmit.result.answersDetail[1]?.isCorrect, false);
    assert.equal(bankSubmit.result.answersDetail[1]?.exp, 'تفسير بنك 2');

    // Lesson quiz: 2 right
    const lessonSubmit = db.submitPracticeQuiz(stu.student.id, {
      mode: 'lesson',
      lessonKey: 'sec_g3_ch1_ls1',
      questionIds: [lq1.question.id, lq2.question.id],
      answers: { [lq1.question.id]: 0, [lq2.question.id]: 1 },
      durationSec: 30,
    });
    assert.equal(lessonSubmit.result.score, 2);
    assert.equal(lessonSubmit.result.total, 2);
    assert.equal(lessonSubmit.result.percentage, 100);
    assert.equal(lessonSubmit.result.scope, 'lesson');

    // Student bundle reflects saved results & wrong question from bank practice
    bundle = db.loadFullStudentBundle(stu.student.id);
    assert.equal(bundle.questions.examResults.length, 2);
    assert.equal(bundle.questions.wrongQuestions.length, 1);
    assert.equal(bundle.questions.wrongQuestions[0]?.questionId, bankQIds[1]);

    // Admin sees both saved scores with student info
    const adminState = db.getAdminState();
    assert.equal(adminState.examResultsCount, 2);
    assert.equal(adminState.studentExamResults.length, 2);
    assert.equal(adminState.studentExamResults[0]?.studentName, 'مريم طارق علي');
    assert.equal(adminState.studentExamResults[0]?.studentGrade, 'الثالث الثانوي');
  } finally {
    db.close();
  }
});

