import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { AppError, createLocalPlatformDb } from './server/localDb.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const DB_PATH = process.env.LOCAL_DB_PATH
  ? path.resolve(__dirname, process.env.LOCAL_DB_PATH)
  : path.join(__dirname, 'data', 'platform.sqlite');

function extractBearerToken(req: Request): string {
  const header = req.headers.authorization;
  if (typeof header === 'string' && header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  return '';
}

async function startServer() {
  const localDb = createLocalPlatformDb(DB_PATH, {
    envAdminPassword: process.env.ADMIN_PASSWORD || '',
  });

  const uploadsDir = path.join(path.dirname(DB_PATH), 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });

  const app = express();
  app.use('/uploads', express.static(uploadsDir));
  app.use(express.json({ limit: '5mb' }));

  // Lightweight SSE subscribers for instant cross-tab/local updates
  const sseClients = new Set<Response>();
  const broadcastChange = (scope: 'student' | 'admin' | 'all', grade?: string) => {
    const payload = JSON.stringify({ scope, grade: grade || null, ts: Date.now() });
    for (const client of sseClients) {
      try {
        client.write(`data: ${payload}\n\n`);
      } catch {
        sseClients.delete(client);
      }
    }
  };

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, mode: 'local-sqlite' });
  });

  app.get('/api/events', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    res.write(`data: ${JSON.stringify({ scope: 'connected', ts: Date.now() })}\n\n`);
    sseClients.add(res);

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  const withHandler =
    (fn: (req: Request, res: Response) => Promise<void> | void) =>
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        await fn(req, res);
      } catch (err) {
        next(err);
      }
    };

  const requireStudent = (req: Request): string => {
    const token = extractBearerToken(req);
    return localDb.verifyStudentToken(token);
  };

  const requireAdmin = (req: Request): void => {
    const token = extractBearerToken(req);
    localDb.verifyAdminToken(token);
  };

  /* ==================== Public & Auth Routes ==================== */

  app.get(
    '/api/public/teacher',
    withHandler((_req, res) => {
      res.json(localDb.getPublicTeacher());
    })
  );

  app.post(
    '/api/auth/student/login',
    withHandler((req, res) => {
      const result = localDb.loginStudentWithPhone({
        whatsapp: String(req.body?.whatsapp || ''),
        password: String(req.body?.password || ''),
      });
      res.json(result);
    })
  );

  app.post(
    '/api/auth/student/register',
    withHandler((req, res) => {
      const result = localDb.registerStudentWithPhone({
        name: String(req.body?.name || ''),
        grade: req.body?.grade,
        gov: String(req.body?.gov || ''),
        whatsapp: String(req.body?.whatsapp || ''),
        password: String(req.body?.password || ''),
      });
      broadcastChange('admin');
      res.json(result);
    })
  );

  app.post(
    '/api/auth/logout',
    withHandler((req, res) => {
      localDb.revokeToken(extractBearerToken(req));
      res.json({ ok: true });
    })
  );

  app.get(
    '/api/auth/admin/status',
    withHandler((_req, res) => {
      res.json(localDb.getAdminAuthStatus());
    })
  );

  app.post(
    '/api/auth/admin/login',
    withHandler((req, res) => {
      const result = localDb.loginOrSetupAdmin(String(req.body?.password || ''));
      res.json(result);
    })
  );

  /* ==================== Student Routes ==================== */

  app.get(
    '/api/student/bundle',
    withHandler((req, res) => {
      const uid = requireStudent(req);
      res.json(localDb.loadFullStudentBundle(uid));
    })
  );

  app.post(
    '/api/student/lesson-progress',
    withHandler((req, res) => {
      const uid = requireStudent(req);
      const out = localDb.reportLessonProgress(uid, {
        lessonKey: String(req.body?.lessonKey || ''),
        watchedPct: Number(req.body?.watchedPct || 0),
      });
      broadcastChange('admin');
      res.json(out);
    })
  );

  app.get(
    '/api/student/lesson-questions/:lessonKey',
    withHandler((req, res) => {
      const uid = requireStudent(req);
      const lessonKey = decodeURIComponent(String(req.params.lessonKey || ''));
      res.json(localDb.getStudentLessonQuestions(uid, lessonKey));
    })
  );

  app.post(
    '/api/student/practice/check',
    withHandler((req, res) => {
      const uid = requireStudent(req);
      res.json(
        localDb.checkPracticeAnswer(uid, {
          questionId: String(req.body?.questionId || ''),
          selectedIndex: Number(req.body?.selectedIndex ?? -1),
        })
      );
    })
  );

  app.post(
    '/api/student/bookmark',
    withHandler((req, res) => {
      const uid = requireStudent(req);
      res.json(localDb.toggleBookmark(uid, String(req.body?.questionId || '')));
    })
  );

  app.post(
    '/api/student/wrong-questions/:wrongId/resolve',
    withHandler((req, res) => {
      const uid = requireStudent(req);
      res.json(localDb.resolveWrongQuestion(uid, String(req.params.wrongId || '')));
    })
  );

  app.post(
    '/api/student/practice/submit',
    withHandler((req, res) => {
      const uid = requireStudent(req);
      const rawMode = String(req.body?.mode || 'bank');
      const mode: 'bank' | 'mistakes' | 'lesson' =
        rawMode === 'mistakes' ? 'mistakes' : rawMode === 'lesson' ? 'lesson' : 'bank';
      const out = localDb.submitPracticeQuiz(uid, {
        mode,
        lessonKey:
          typeof req.body?.lessonKey === 'string' ? req.body.lessonKey : undefined,
        title: typeof req.body?.title === 'string' ? req.body.title : undefined,
        questionIds: Array.isArray(req.body?.questionIds)
          ? (req.body.questionIds as string[])
          : [],
        answers:
          req.body?.answers && typeof req.body.answers === 'object'
            ? (req.body.answers as Record<string, number>)
            : {},
        durationSec: Number(req.body?.durationSec || 1),
      });
      broadcastChange('all');
      res.json(out);
    })
  );

  app.post(
    '/api/student/exams/submit',
    withHandler((req, res) => {
      const uid = requireStudent(req);
      const out = localDb.submitExam(uid, {
        examId: String(req.body?.examId || ''),
        answers:
          req.body?.answers && typeof req.body.answers === 'object'
            ? (req.body.answers as Record<number, number>)
            : {},
        durationSec: Number(req.body?.durationSec || 0),
      });
      broadcastChange('all');
      res.json(out);
    })
  );

  app.post(
    '/api/student/codes/redeem',
    withHandler((req, res) => {
      const uid = requireStudent(req);
      const out = localDb.redeemCode(uid, String(req.body?.code || ''));
      broadcastChange('admin');
      res.json(out);
    })
  );

  app.post(
    '/api/student/qa',
    withHandler((req, res) => {
      const uid = requireStudent(req);
      const out = localDb.askTeacher(uid, String(req.body?.question || ''));
      broadcastChange('all');
      res.json(out);
    })
  );

  app.patch(
    '/api/student/settings',
    withHandler((req, res) => {
      const uid = requireStudent(req);
      const out = localDb.updateStudentSettings(uid, req.body || {});
      broadcastChange('admin');
      res.json(out);
    })
  );

  /* ==================== Admin Routes ==================== */

  app.get(
    '/api/admin/state',
    withHandler((req, res) => {
      requireAdmin(req);
      res.json(localDb.getAdminState());
    })
  );

  const ALLOWED_UPLOAD_EXTS = new Set([
    '.pdf',
    '.png',
    '.jpg',
    '.jpeg',
    '.webp',
    '.gif',
    '.mp4',
    '.m4v',
    '.webm',
    '.ogg',
    '.ogv',
    '.mov',
    '.html',
    '.htm',
    '.txt',
  ]);

  app.post(
    '/api/admin/upload',
    express.raw({ type: '*/*', limit: '150mb' }),
    withHandler((req, res) => {
      requireAdmin(req);
      const rawHeaderName = String(req.headers['x-file-name'] || 'file');
      let originalName = 'file';
      try {
        originalName = decodeURIComponent(rawHeaderName);
      } catch {
        originalName = rawHeaderName;
      }
      const ext = path.extname(originalName).toLowerCase();
      if (!ALLOWED_UPLOAD_EXTS.has(ext)) {
        throw new AppError(
          'صيغة الملف غير مدعومة. المسموح: PDF، صور (PNG/JPG/WEBP/GIF)، فيديو (MP4/WebM/MOV/OGG)، أو HTML.',
          400
        );
      }
      const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (buf.length === 0) {
        throw new AppError('الملف المرفوع فارغ.', 400);
      }
      const safeStem = path
        .basename(originalName, ext)
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 48);
      const fileName = `${Date.now()}_${crypto.randomBytes(5).toString('hex')}${
        safeStem ? `_${safeStem}` : ''
      }${ext}`;
      const targetPath = path.join(uploadsDir, fileName);
      fs.writeFileSync(targetPath, buf);
      res.json({
        ok: true,
        url: `/uploads/${fileName}`,
        filename: originalName,
        size: buf.length,
      });
    })
  );

  app.put(
    '/api/admin/lessons/:key',
    withHandler((req, res) => {
      requireAdmin(req);
      const key = decodeURIComponent(String(req.params.key || ''));
      const out = localDb.saveAdminLesson(key, req.body || {});
      broadcastChange('all');
      res.json(out);
    })
  );

  app.delete(
    '/api/admin/lessons/:key',
    withHandler((req, res) => {
      requireAdmin(req);
      const key = decodeURIComponent(String(req.params.key || ''));
      const out = localDb.deleteAdminLesson(key);
      broadcastChange('all');
      res.json(out);
    })
  );

  app.post(
    '/api/admin/lessons/:key/questions',
    withHandler((req, res) => {
      requireAdmin(req);
      const key = decodeURIComponent(String(req.params.key || ''));
      const out = localDb.addLessonQuestion(key, req.body || {});
      broadcastChange('all');
      res.json(out);
    })
  );

  app.post(
    '/api/admin/lessons/:key/questions/batch',
    withHandler((req, res) => {
      requireAdmin(req);
      const key = decodeURIComponent(String(req.params.key || ''));
      const questions = Array.isArray(req.body?.questions) ? req.body.questions : [];
      const out = localDb.addLessonQuestionsBatch(key, questions);
      broadcastChange('all');
      res.json(out);
    })
  );

  app.patch(
    '/api/admin/lessons/:key/questions/:questionId',
    withHandler((req, res) => {
      requireAdmin(req);
      const key = decodeURIComponent(String(req.params.key || ''));
      const qId = decodeURIComponent(String(req.params.questionId || ''));
      const out = localDb.updateLessonQuestion(key, qId, req.body || {});
      broadcastChange('all');
      res.json(out);
    })
  );

  app.delete(
    '/api/admin/lessons/:key/questions',
    withHandler((req, res) => {
      requireAdmin(req);
      const key = decodeURIComponent(String(req.params.key || ''));
      const out = localDb.deleteAllLessonQuestions(key);
      broadcastChange('all');
      res.json(out);
    })
  );

  app.delete(
    '/api/admin/lessons/:key/questions/:questionId',
    withHandler((req, res) => {
      requireAdmin(req);
      const key = decodeURIComponent(String(req.params.key || ''));
      const qId = decodeURIComponent(String(req.params.questionId || ''));
      const out = localDb.deleteLessonQuestion(key, qId);
      broadcastChange('all');
      res.json(out);
    })
  );

  app.post(
    '/api/admin/questions',
    withHandler((req, res) => {
      requireAdmin(req);
      const out = localDb.addBankQuestion(req.body || {});
      broadcastChange('all');
      res.json(out);
    })
  );

  app.post(
    '/api/admin/questions/batch',
    withHandler((req, res) => {
      requireAdmin(req);
      const questions = Array.isArray(req.body?.questions) ? req.body.questions : [];
      const out = localDb.addBankQuestionsBatch(questions);
      broadcastChange('all');
      res.json(out);
    })
  );

  app.patch(
    '/api/admin/questions/:id',
    withHandler((req, res) => {
      requireAdmin(req);
      const out = localDb.updateBankQuestion(String(req.params.id || ''), req.body || {});
      broadcastChange('all');
      res.json(out);
    })
  );

  app.delete(
    '/api/admin/questions/:id',
    withHandler((req, res) => {
      requireAdmin(req);
      const out = localDb.deleteBankQuestion(String(req.params.id || ''));
      broadcastChange('all');
      res.json(out);
    })
  );

  app.post(
    '/api/admin/exams',
    withHandler((req, res) => {
      requireAdmin(req);
      const out = localDb.saveAdminExam(req.body || {});
      broadcastChange('all');
      res.json(out);
    })
  );

  app.delete(
    '/api/admin/exams/:id',
    withHandler((req, res) => {
      requireAdmin(req);
      const out = localDb.deleteAdminExam(String(req.params.id || ''));
      broadcastChange('all');
      res.json(out);
    })
  );

  app.post(
    '/api/admin/html-exams',
    withHandler((req, res) => {
      requireAdmin(req);
      const out = localDb.saveHtmlExam(req.body || {});
      broadcastChange('all');
      res.json(out);
    })
  );

  app.delete(
    '/api/admin/html-exams/:id',
    withHandler((req, res) => {
      requireAdmin(req);
      const out = localDb.deleteHtmlExam(String(req.params.id || ''));
      broadcastChange('all');
      res.json(out);
    })
  );

  app.post(
    '/api/admin/codes',
    withHandler((req, res) => {
      requireAdmin(req);
      const out = localDb.createCode(req.body || {});
      broadcastChange('all');
      res.json(out);
    })
  );

  app.patch(
    '/api/admin/codes/:id',
    withHandler((req, res) => {
      requireAdmin(req);
      const out = localDb.toggleCodeActive(String(req.params.id || ''), Boolean(req.body?.active));
      broadcastChange('all');
      res.json(out);
    })
  );

  app.delete(
    '/api/admin/codes/:id',
    withHandler((req, res) => {
      requireAdmin(req);
      const out = localDb.deleteCode(String(req.params.id || ''));
      broadcastChange('all');
      res.json(out);
    })
  );

  app.post(
    '/api/admin/live-sessions',
    withHandler((req, res) => {
      requireAdmin(req);
      const out = localDb.createLiveSession(req.body || {});
      broadcastChange('all');
      res.json(out);
    })
  );

  app.delete(
    '/api/admin/live-sessions/:id',
    withHandler((req, res) => {
      requireAdmin(req);
      const out = localDb.deleteLiveSession(String(req.params.id || ''));
      broadcastChange('all');
      res.json(out);
    })
  );

  app.post(
    '/api/admin/announcements',
    withHandler((req, res) => {
      requireAdmin(req);
      const out = localDb.createAnnouncement(req.body || {});
      broadcastChange('all');
      res.json(out);
    })
  );

  app.patch(
    '/api/admin/announcements/:id',
    withHandler((req, res) => {
      requireAdmin(req);
      const out = localDb.updateAnnouncement(String(req.params.id || ''), req.body || {});
      broadcastChange('all');
      res.json(out);
    })
  );

  app.delete(
    '/api/admin/announcements/:id',
    withHandler((req, res) => {
      requireAdmin(req);
      const out = localDb.deleteAnnouncement(String(req.params.id || ''));
      broadcastChange('all');
      res.json(out);
    })
  );

  app.post(
    '/api/admin/notes',
    withHandler((req, res) => {
      requireAdmin(req);
      const out = localDb.saveNote(req.body || {});
      broadcastChange('all');
      res.json(out);
    })
  );

  app.delete(
    '/api/admin/notes/:id',
    withHandler((req, res) => {
      requireAdmin(req);
      const out = localDb.deleteNote(String(req.params.id || ''));
      broadcastChange('all');
      res.json(out);
    })
  );

  app.post(
    '/api/admin/qa/:id/reply',
    withHandler((req, res) => {
      requireAdmin(req);
      const out = localDb.replyQa(String(req.params.id || ''), String(req.body?.answer || ''));
      broadcastChange('all');
      res.json(out);
    })
  );

  app.delete(
    '/api/admin/qa/:id',
    withHandler((req, res) => {
      requireAdmin(req);
      const out = localDb.deleteQa(String(req.params.id || ''));
      broadcastChange('all');
      res.json(out);
    })
  );

  app.post(
    '/api/admin/honor',
    withHandler((req, res) => {
      requireAdmin(req);
      const out = localDb.saveHonor(req.body || {});
      broadcastChange('all');
      res.json(out);
    })
  );

  app.delete(
    '/api/admin/honor/:id',
    withHandler((req, res) => {
      requireAdmin(req);
      const out = localDb.deleteHonor(String(req.params.id || ''));
      broadcastChange('all');
      res.json(out);
    })
  );

  app.post(
    '/api/admin/settings',
    withHandler((req, res) => {
      requireAdmin(req);
      const out = localDb.saveAdminSettings(req.body || {});
      broadcastChange('all');
      res.json(out);
    })
  );

  // Error handler for API routes
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api/')) {
      next(err);
      return;
    }
    if (err instanceof AppError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    console.error('API Error:', err);
    res.status(500).json({ error: 'حدث خطأ داخلي في الخادم المحلي.' });
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.join(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) {
          next();
          return;
        }
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT} (SQLite: ${DB_PATH})`);
  });
}

startServer();
