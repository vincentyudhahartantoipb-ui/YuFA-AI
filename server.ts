import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  buildSystemPrompt,
  isQuotaOrRateLimitError,
  isUpstreamAuthError,
  streamYuFAResponse,
  type ChatTurnMessage,
} from './server/ai.ts';
import { SERVER_CONFIG, type AiLevelId, type AiMode } from './server/config.ts';
import { loadFirebaseAppletConfig, verifyFirebaseIdToken } from './server/firebaseAdmin.ts';
import {
  adminCancelUserPlan,
  adminExtendUserPlan,
  adminGenerateCodes,
  adminListCodes,
  adminListDeletionRequests,
  adminReviewDeletionRequest,
  adminSearchUsersByEmail,
  adminUpdateCodeStatus,
  cancelAccountDeletionRequest,
  cancelOwnPlan,
  executeApprovedAccountDeletion,
  getAndNormalizeUserState,
  getNextJakartaMidnightIso,
  getStorageMode,
  getUsageToday,
  getUserDeletionRequest,
  incrementUsage,
  redeemUpgradeCode,
  submitAccountDeletionRequest,
  syncUserProfileMetadata,
} from './server/store.ts';

interface AuthenticatedRequest extends Request {
  authUser?: {
    uid: string;
    email: string;
    emailVerified: boolean;
    isAdmin: boolean;
  };
}

function getAdminEmailSet(): Set<string> {
  const raw = process.env.ADMIN_EMAILS ?? '';
  return new Set(
    raw
      .replace(/^['"]|['"]$/g, '')
      .split(/[,;\s]+/)
      .map((s) => s.trim().replace(/^['"]|['"]$/g, '').toLowerCase())
      .filter(Boolean)
  );
}

function isAdminUser(email: string, emailVerified: boolean): boolean {
  if (!emailVerified || !email) return false;
  return getAdminEmailSet().has(email.toLowerCase());
}

// Per-user sliding window rate limiter
const userRateBuckets = new Map<string, number[]>();

function checkUserRateLimit(uid: string): boolean {
  const now = Date.now();
  const windowStart = now - SERVER_CONFIG.RATE_LIMIT.windowMs;
  const timestamps = (userRateBuckets.get(uid) ?? []).filter((t) => t > windowStart);
  if (timestamps.length >= SERVER_CONFIG.RATE_LIMIT.maxRequests) {
    userRateBuckets.set(uid, timestamps);
    return false;
  }
  timestamps.push(now);
  userRateBuckets.set(uid, timestamps);
  return true;
}

async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Sesi tidak valid. Silakan masuk kembali dengan Google.' });
      return;
    }
    const token = header.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({ error: 'Token otentikasi kosong.' });
      return;
    }
    const decoded = await verifyFirebaseIdToken(token);
    const email = typeof decoded.email === 'string' ? decoded.email : '';
    const emailVerified = Boolean(decoded.email_verified);
    if (!emailVerified) {
      res.status(403).json({ error: 'Email akun Google harus terverifikasi.' });
      return;
    }
    if (!checkUserRateLimit(decoded.uid)) {
      res.status(429).json({
        error: 'Terlalu banyak permintaan dalam satu menit. Silakan tunggu sebentar.',
      });
      return;
    }
    req.authUser = {
      uid: decoded.uid,
      email,
      emailVerified,
      isAdmin: isAdminUser(email, emailVerified),
    };
    next();
  } catch {
    res.status(401).json({ error: 'Verifikasi sesi gagal. Silakan muat ulang atau masuk ulang.' });
  }
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.authUser?.isAdmin) {
    res.status(403).json({ error: 'Akses ditolak. Fitur ini khusus admin.' });
    return;
  }
  next();
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Get current user's server-verified plan, quota, and admin flag
  app.get('/api/me', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const authUser = req.authUser!;
      const [userState, usageToday, deletionRequest] = await Promise.all([
        getAndNormalizeUserState(authUser.uid, authUser.email),
        getUsageToday(authUser.uid),
        authUser.isAdmin ? Promise.resolve(null) : getUserDeletionRequest(authUser.uid),
      ]);
      const limits = SERVER_CONFIG.QUOTA_TABLE[userState.plan];
      const fbCfg = authUser.isAdmin ? loadFirebaseAppletConfig() : null;

      res.json({
        uid: authUser.uid,
        email: authUser.email,
        isAdmin: authUser.isAdmin,
        plan: userState.plan,
        planExpiresAt: userState.planExpiresAt,
        usageToday,
        limits,
        resetAtIso: getNextJakartaMidnightIso(),
        timezone: SERVER_CONFIG.TIMEZONE,
        storageMode: authUser.isAdmin ? getStorageMode() : undefined,
        firestoreProjectId: fbCfg?.projectId,
        firestoreDatabaseId: fbCfg?.firestoreDatabaseId,
        deletionRequest,
      });
    } catch (err) {
      console.error('[/api/me error]', err);
      res.status(500).json({ error: 'Gagal memuat status akun.' });
    }
  });

  // Sync onboarding/profile metadata for server-side age check and admin email lookup
  app.post('/api/profile/sync', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const authUser = req.authUser!;
      const body = req.body as Record<string, unknown>;
      const nickname = typeof body.nickname === 'string' ? body.nickname.trim().slice(0, 50) : '';
      const birthDate = typeof body.birthDate === 'string' ? body.birthDate.trim() : '';
      const gender = typeof body.gender === 'string' ? body.gender.trim().slice(0, 40) : '';
      const personality =
        typeof body.personality === 'string' ? body.personality.trim().slice(0, 200) : '';

      if (!nickname || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
        res.status(400).json({ error: 'Nama panggilan dan tanggal lahir wajib valid.' });
        return;
      }

      await syncUserProfileMetadata(authUser.uid, authUser.email, {
        nickname,
        birthDate,
        gender,
        personality,
      });

      res.json({ ok: true });
    } catch (err) {
      console.error('[/api/profile/sync error]', err);
      res.status(500).json({ error: 'Gagal menyinkronkan profil.' });
    }
  });

  // Streaming chat endpoint (SSE)
  app.post('/api/chat', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const authUser = req.authUser!;
    const body = req.body as {
      messages?: unknown;
      mode?: unknown;
      level?: unknown;
      language?: unknown;
      profileHint?: { nickname?: unknown; birthDate?: unknown; personality?: unknown };
    };

    const language =
      body.language === 'en' || body.language === 'zh' || body.language === 'id'
        ? body.language
        : 'id';

    const mode: AiMode | null =
      body.mode === 'earth' || body.mode === 'galaxy' ? body.mode : null;
    const levelNum = Number(body.level);
    const level: AiLevelId | null =
      levelNum === 1 || levelNum === 2 || levelNum === 3 || levelNum === 4 || levelNum === 5
        ? (levelNum as AiLevelId)
        : null;

    if (!mode || !level) {
      res.status(400).json({ error: 'Mode atau level percakapan tidak valid.' });
      return;
    }

    const levelCfg = SERVER_CONFIG.LEVELS[level];
    if (levelCfg.mode !== mode) {
      res.status(400).json({ error: 'Kombinasi mode dan level tidak sesuai.' });
      return;
    }

    if (!Array.isArray(body.messages) || body.messages.length === 0) {
      res.status(400).json({ error: 'Pesan tidak boleh kosong.' });
      return;
    }

    const cleanMessages: ChatTurnMessage[] = [];
    for (const item of body.messages.slice(-SERVER_CONFIG.LIMITS.MAX_HISTORY_MESSAGES)) {
      if (!item || typeof item !== 'object') continue;
      const role = (item as { role?: unknown }).role;
      const content = (item as { content?: unknown }).content;
      if (
        (role === 'user' || role === 'assistant') &&
        typeof content === 'string' &&
        content.trim().length > 0
      ) {
        cleanMessages.push({
          role,
          content: content.slice(0, SERVER_CONFIG.LIMITS.MAX_MESSAGE_CHARS),
        });
      }
    }

    if (cleanMessages.length === 0 || cleanMessages[cleanMessages.length - 1].role !== 'user') {
      res.status(400).json({ error: 'Pesan terakhir harus berasal dari pengguna.' });
      return;
    }

    try {
      const userState = await getAndNormalizeUserState(authUser.uid, authUser.email);
      const userPlanRank = SERVER_CONFIG.PLAN_RANK[userState.plan];
      const requiredPlanRank = SERVER_CONFIG.PLAN_RANK[levelCfg.minPlan];

      if (userPlanRank < requiredPlanRank) {
        res.status(403).json({
          error: `Level "${levelCfg.name}" memerlukan paket ${levelCfg.minPlan}. Silakan upgrade paket Anda di Pengaturan.`,
        });
        return;
      }

      const usageToday = await getUsageToday(authUser.uid);
      const dailyLimit = SERVER_CONFIG.QUOTA_TABLE[userState.plan][level];
      const usedCount = usageToday[String(level) as keyof typeof usageToday] ?? 0;

      if (dailyLimit !== null && usedCount >= dailyLimit) {
        res.status(429).json({
          error: `Kuota harian level ${levelCfg.name} (${dailyLimit} chat/hari) sudah habis. Kuota akan direset pukul 00:00 WIB.`,
        });
        return;
      }

      // Prefer server-persisted profile metadata; fall back to hint only if missing
      const nickname =
        userState.nickname ||
        (typeof body.profileHint?.nickname === 'string' ? body.profileHint.nickname.slice(0, 50) : 'Teman');
      const birthDate =
        userState.birthDate ||
        (typeof body.profileHint?.birthDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.profileHint.birthDate)
          ? body.profileHint.birthDate
          : '');
      const personality =
        userState.personality ||
        (typeof body.profileHint?.personality === 'string'
          ? body.profileHint.personality.slice(0, 200)
          : '');

      const systemPrompt = buildSystemPrompt({
        nickname,
        birthDate,
        personality,
        mode,
        level,
        language,
      });

      // Set SSE headers
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      let clientDisconnected = false;
      res.on('close', () => {
        if (!res.writableEnded) {
          clientDisconnected = true;
        }
      });

      const sendEvent = (payload: Record<string, unknown>) => {
        if (!clientDisconnected && !res.destroyed && !res.writableEnded) {
          res.write(`data: ${JSON.stringify(payload)}\n\n`);
        }
      };

      try {
        const result = await streamYuFAResponse({
          mode,
          level,
          systemPrompt,
          messages: cleanMessages,
          callbacks: {
            onDelta: (text) => {
              sendEvent({ type: 'delta', text });
            },
          },
        });

        if (clientDisconnected || res.destroyed || res.writableEnded) {
          return;
        }

        // Only deduct quota on successful completion while client is connected
        const updatedUsage = await incrementUsage(authUser.uid, level);
        sendEvent({
          type: 'done',
          sources: result.sources,
          usageToday: updatedUsage,
        });
        if (!res.writableEnded) {
          res.end();
        }
      } catch (aiErr) {
        const isQuota = isQuotaOrRateLimitError(aiErr);
        const isAuth = isUpstreamAuthError(aiErr);
        if (isAuth) {
          console.log(
            '[/api/chat] Galaxy OpenRouter API key is missing or invalid in Settings > Secrets.'
          );
        } else if (isQuota) {
          console.log('[/api/chat] Upstream API credit or quota limit reached across fallback chain.');
        } else {
          console.log('[/api/chat] Upstream AI call could not complete.');
        }
        const friendly = isAuth
          ? 'Konfigurasi kunci layanan YuFA Galaxy 1.2 belum valid atau belum diisi. Kuota Anda tidak terpotong; silakan periksa kunci API di Settings > Secrets.'
          : isQuota
          ? 'Kredit atau kuota API server saat ini habis atau mencapai batas. Kuota chat Anda tidak terpotong—silakan periksa saldo billing/kredit API key di Settings > Secrets atau tunggu sebentar lalu coba lagi.'
          : mode === 'galaxy'
          ? 'Maaf, YuFA Galaxy 1.2 sedang mengalami gangguan sementara. Kuota Anda tidak terpotong, silakan coba kembali beberapa saat lagi.'
          : 'Maaf, layanan sedang sibuk atau mengalami gangguan sementara. Kuota Anda tidak terpotong, silakan coba lagi.';
        sendEvent({ type: 'error', message: friendly });
        if (!res.writableEnded) {
          res.end();
        }
      }
    } catch (err) {
      console.error('[/api/chat preflight error]', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Terjadi kesalahan saat memproses permintaan.' });
      } else {
        res.write(
          `data: ${JSON.stringify({ type: 'error', message: 'Terjadi kesalahan jaringan.' })}\n\n`
        );
        res.end();
      }
    }
  });

  // Redeem 8-character upgrade code
  app.post('/api/codes/redeem', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const authUser = req.authUser!;
      const rawCode = typeof req.body?.code === 'string' ? req.body.code : '';
      const result = await redeemUpgradeCode(authUser.uid, authUser.email, rawCode);
      if (!result.ok) {
        res.status(result.statusCode).json({
          error: result.message,
          errorType: result.errorType,
        });
        return;
      }
      res.json({
        ok: true,
        message: result.message,
        plan: result.plan,
        planExpiresAt: result.planExpiresAt,
      });
    } catch (err) {
      console.error('[/api/codes/redeem error]', err);
      res.status(500).json({ error: 'Gagal memvalidasi kode upgrade.' });
    }
  });

  // Cancel own active plan back to Basic
  app.post('/api/plan/cancel', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const authUser = req.authUser!;
      await cancelOwnPlan(authUser.uid);
      res.json({ ok: true, plan: 'Basic', planExpiresAt: null });
    } catch (err) {
      console.error('[/api/plan/cancel error]', err);
      res.status(500).json({ error: 'Gagal membatalkan paket.' });
    }
  });

  // === ACCOUNT DELETION WORKFLOW (Non-admin only; requires Admin ACC) ===
  app.post(
    '/api/account/delete-request',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.authUser!;
        if (authUser.isAdmin) {
          res.status(403).json({ error: 'Akun admin tidak memiliki fitur hapus akun.' });
          return;
        }
        const userState = await getAndNormalizeUserState(authUser.uid, authUser.email);
        const hintNickname =
          typeof req.body?.nickname === 'string' ? req.body.nickname.trim().slice(0, 50) : '';
        const nickname = userState.nickname || hintNickname || 'Pengguna YuFA';

        const requestRecord = await submitAccountDeletionRequest(
          authUser.uid,
          authUser.email,
          nickname
        );
        res.json({ ok: true, deletionRequest: requestRecord });
      } catch (err) {
        console.error('[POST /api/account/delete-request error]', err);
        res.status(500).json({ error: 'Gagal mengajukan penghapusan akun.' });
      }
    }
  );

  app.delete(
    '/api/account/delete-request',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.authUser!;
        if (authUser.isAdmin) {
          res.status(403).json({ error: 'Akun admin tidak memiliki fitur hapus akun.' });
          return;
        }
        await cancelAccountDeletionRequest(authUser.uid);
        res.json({ ok: true });
      } catch (err) {
        console.error('[DELETE /api/account/delete-request error]', err);
        res.status(500).json({ error: 'Gagal membatalkan pengajuan hapus akun.' });
      }
    }
  );

  app.post(
    '/api/account/confirm-delete',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.authUser!;
        if (authUser.isAdmin) {
          res.status(403).json({ error: 'Akun admin tidak dapat dihapus.' });
          return;
        }
        const result = await executeApprovedAccountDeletion(authUser.uid);
        if (!result.ok) {
          res.status(403).json({
            error: result.error ?? 'Penghapusan akun belum di-ACC oleh admin.',
          });
          return;
        }
        res.json({ ok: true });
      } catch (err) {
        console.error('[POST /api/account/confirm-delete error]', err);
        res.status(500).json({ error: 'Gagal memproses penghapusan akun.' });
      }
    }
  );

  // === ADMIN ROUTES (Strictly enforced on server) ===
  app.post(
    '/api/admin/codes/generate',
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const body = req.body as Record<string, unknown>;
        const plan = body.plan === 'Ultra' ? 'Ultra' : body.plan === 'Max' ? 'Max' : null;
        const durationDays = Number(body.durationDays);
        const count = Number(body.count);
        const note = typeof body.note === 'string' ? body.note.trim().slice(0, 200) : '';
        const redeemDeadline =
          typeof body.redeemDeadline === 'string' && body.redeemDeadline.trim()
            ? body.redeemDeadline.trim()
            : null;

        if (!plan) {
          res.status(400).json({ error: 'Plan kode harus Max atau Ultra.' });
          return;
        }
        if (
          !Number.isInteger(durationDays) ||
          durationDays < SERVER_CONFIG.REDEEM.minDurationDays ||
          durationDays > SERVER_CONFIG.REDEEM.maxDurationDays
        ) {
          res.status(400).json({ error: 'Durasi hari tidak valid.' });
          return;
        }
        if (
          !Number.isInteger(count) ||
          count < 1 ||
          count > SERVER_CONFIG.REDEEM.maxBatchGenerate
        ) {
          res.status(400).json({ error: 'Jumlah kode harus antara 1 sampai 100.' });
          return;
        }
        if (redeemDeadline && Number.isNaN(new Date(redeemDeadline).getTime())) {
          res.status(400).json({ error: 'Format batas tanggal penukaran tidak valid.' });
          return;
        }

        const codes = await adminGenerateCodes({
          plan,
          durationDays,
          count,
          note,
          redeemDeadline,
          createdBy: req.authUser!.email,
        });

        res.json({ ok: true, codes });
      } catch (err) {
        console.error('[/api/admin/codes/generate error]', err);
        res.status(500).json({ error: 'Gagal membuat kode upgrade.' });
      }
    }
  );

  app.get(
    '/api/admin/codes',
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const plan = typeof req.query.plan === 'string' ? req.query.plan : 'all';
        const status = typeof req.query.status === 'string' ? req.query.status : 'all';
        const q = typeof req.query.q === 'string' ? req.query.q : '';
        const codes = await adminListCodes({ plan, status, q });
        res.json({ codes });
      } catch (err) {
        console.error('[/api/admin/codes error]', err);
        res.status(500).json({ error: 'Gagal memuat daftar kode.' });
      }
    }
  );

  app.patch(
    '/api/admin/codes/:code',
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const code = String(req.params.code ?? '').trim().toUpperCase();
        const status = req.body?.status;
        if (status !== 'available' && status !== 'revoked') {
          res.status(400).json({ error: 'Status kode tidak valid.' });
          return;
        }
        const updated = await adminUpdateCodeStatus(code, status);
        if (!updated) {
          res.status(404).json({ error: 'Kode tidak ditemukan.' });
          return;
        }
        res.json({ ok: true, code: updated });
      } catch (err) {
        console.error('[PATCH /api/admin/codes error]', err);
        res.status(500).json({ error: 'Gagal memperbarui status kode.' });
      }
    }
  );

  app.get(
    '/api/admin/users/search',
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const email = typeof req.query.email === 'string' ? req.query.email : '';
        const users = await adminSearchUsersByEmail(email);
        res.json({ users });
      } catch (err) {
        console.error('[/api/admin/users/search error]', err);
        res.status(500).json({ error: 'Gagal mencari pengguna.' });
      }
    }
  );

  app.post(
    '/api/admin/users/:uid/extend',
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const uid = String(req.params.uid ?? '').trim();
        const addDays = Number(req.body?.addDays);
        const targetPlan =
          req.body?.plan === 'Ultra' ? 'Ultra' : req.body?.plan === 'Max' ? 'Max' : undefined;

        if (!uid || !Number.isInteger(addDays) || addDays < 1 || addDays > 3650) {
          res.status(400).json({ error: 'Jumlah hari perpanjangan tidak valid (1–3650).' });
          return;
        }

        const updated = await adminExtendUserPlan(uid, addDays, targetPlan);
        if (!updated) {
          res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
          return;
        }
        res.json({ ok: true, user: updated });
      } catch (err) {
        console.error('[/api/admin/users/extend error]', err);
        res.status(500).json({ error: 'Gagal memperpanjang masa berlaku paket.' });
      }
    }
  );

  app.post(
    '/api/admin/users/:uid/cancel',
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const uid = String(req.params.uid ?? '').trim();
        const updated = await adminCancelUserPlan(uid);
        if (!updated) {
          res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
          return;
        }
        res.json({ ok: true, user: updated });
      } catch (err) {
        console.error('[/api/admin/users/cancel error]', err);
        res.status(500).json({ error: 'Gagal membatalkan paket pengguna.' });
      }
    }
  );

  app.get(
    '/api/admin/deletion-requests',
    requireAuth,
    requireAdmin,
    async (_req: AuthenticatedRequest, res: Response) => {
      try {
        const requests = await adminListDeletionRequests();
        res.json({ requests });
      } catch (err) {
        console.error('[GET /api/admin/deletion-requests error]', err);
        res.status(500).json({ error: 'Gagal memuat daftar permintaan hapus akun.' });
      }
    }
  );

  app.post(
    '/api/admin/deletion-requests/:uid/review',
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const uid = String(req.params.uid ?? '').trim();
        if (!/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
          res.status(400).json({ error: 'ID pengguna tidak valid.' });
          return;
        }
        const decision = req.body?.decision;
        if (decision !== 'approved' && decision !== 'rejected') {
          res.status(400).json({ error: 'Keputusan harus approved atau rejected.' });
          return;
        }
        const updated = await adminReviewDeletionRequest(uid, decision, req.authUser!.email);
        if (!updated) {
          res.status(404).json({ error: 'Permintaan hapus akun tidak ditemukan.' });
          return;
        }
        res.json({ ok: true, request: updated });
      } catch (err) {
        console.error('[POST /api/admin/deletion-requests/review error]', err);
        res.status(500).json({ error: 'Gagal memproses keputusan permintaan hapus akun.' });
      }
    }
  );

  // Ensure unmatched /api/* routes always return JSON instead of SPA HTML
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  // Vite middleware in dev, static serving in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT || 3000);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`YuFA server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
