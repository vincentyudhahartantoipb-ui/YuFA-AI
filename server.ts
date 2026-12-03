import 'dotenv/config';
import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  buildSystemPrompt,
  distillCompactMemoryAndReflection,
  isQuotaOrRateLimitError,
  isUpstreamAuthError,
  moderateUserMessage,
  streamYuFAResponse,
  type ChatTurnMessage,
} from './server/ai.ts';
import { isAdminEmail, SERVER_CONFIG, type AiLevelId, type AiMode } from './server/config.ts';
import { loadFirebaseAppletConfig, verifyFirebaseIdToken } from './server/firebaseAdmin.ts';
import {
  adminBanUser,
  adminCancelUserPlan,
  adminDeleteVoucher,
  adminExtendUserPlan,
  adminGenerateCodes,
  adminListCodes,
  adminListDeletionRequests,
  adminLookupUserByExactEmail,
  adminReviewDeletionRequest,
  adminSavePricingConfig,
  adminSearchUsersByEmail,
  adminUnbanUser,
  adminUpdateCodeStatus,
  adminUpsertVoucher,
  cancelAccountDeletionRequest,
  cancelOwnPlan,
  deleteUserMemoryItem,
  executeApprovedAccountDeletion,
  getAndNormalizeUserState,
  getNextJakartaMidnightIso,
  getPricingConfig,
  getStorageMode,
  getUsageToday,
  getUserDeletionRequest,
  incrementUsage,
  listVouchers,
  recordUserViolation,
  redeemUpgradeCode,
  saveUserProjectsAndMap,
  submitAccountDeletionRequest,
  syncUserProfileMetadata,
  updateChatLockSettings,
  updateUserMemoriesAndReflection,
  verifyUserChatLock,
} from './server/store.ts';

interface AuthenticatedRequest extends Request {
  authUser?: {
    uid: string;
    email: string;
    emailVerified: boolean;
    isAdmin: boolean;
  };
}

function isAdminUser(email: string, emailVerified: boolean): boolean {
  if (!emailVerified || !email) return false;
  return isAdminEmail(email);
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

  app.use((req, _res, next) => {
    if (req.url.includes('//')) {
      const [pathname, search] = req.url.split('?');
      const normalizedPath = pathname.replace(/\/{2,}/g, '/');
      req.url = search !== undefined ? `${normalizedPath}?${search}` : normalizedPath;
    }
    next();
  });

  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Get current user's server-verified plan, quota, settings, projects, memory, reflection & admin flag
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
        planCancelledPendingExpiry: Boolean(userState.planCancelledPendingExpiry),
        planCancelledAt: userState.planCancelledAt ?? null,
        fullName: userState.fullName ?? '',
        photoURL: userState.photoURL,
        themePreference: userState.themePreference,
        adaptationEnabled: userState.adaptationEnabled,
        adaptationLevel: userState.adaptationLevel ?? 'medium',
        adaptationStyle: userState.adaptationStyle,
        adaptationFocus: userState.adaptationFocus,
        learnFromChat: userState.learnFromChat,
        memoryEnabled: userState.memoryEnabled ?? true,
        sensitiveMemoryEnabled: userState.sensitiveMemoryEnabled ?? true,
        hapticEnabled: userState.hapticEnabled ?? true,
        memories: userState.memories ?? [],
        reflection30d: userState.reflection30d,
        reminders: userState.reminders,
        chatLockEnabled: Boolean(userState.chatLockEnabled),
        policyAcceptedAt: userState.policyAcceptedAt ?? null,
        projects: userState.projects ?? [],
        chatProjectMap: userState.chatProjectMap ?? {},
        warningCount: authUser.isAdmin ? 0 : (userState.warningCount ?? 0),
        bannedUntil: authUser.isAdmin ? null : (userState.bannedUntil ?? null),
        banReason: authUser.isAdmin ? null : (userState.banReason ?? null),
        banSource: authUser.isAdmin ? null : (userState.banSource ?? null),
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

  // Sync onboarding/profile metadata & preferences
  app.post('/api/profile/sync', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const authUser = req.authUser!;
      const body = req.body as Record<string, unknown>;
      const nickname = typeof body.nickname === 'string' ? body.nickname.trim().slice(0, 50) : '';
      const fullName =
        typeof body.fullName === 'string' ? body.fullName.trim().slice(0, 100) : undefined;
      const birthDate = typeof body.birthDate === 'string' ? body.birthDate.trim() : '';
      const gender = typeof body.gender === 'string' ? body.gender.trim().slice(0, 40) : '';
      const personality =
        typeof body.personality === 'string' ? body.personality.trim().slice(0, 200) : '';
      const rawPhoto =
        typeof body.photoURL === 'string' ? body.photoURL.trim().slice(0, 40000) : undefined;
      const photoURL =
        rawPhoto === undefined
          ? undefined
          : rawPhoto === '' ||
              rawPhoto.startsWith('https://') ||
              rawPhoto.startsWith('data:image/jpeg;base64,') ||
              rawPhoto.startsWith('data:image/png;base64,') ||
              rawPhoto.startsWith('data:image/webp;base64,')
            ? rawPhoto
            : undefined;
      const themePreference =
        body.themePreference === 'system' ||
        body.themePreference === 'light' ||
        body.themePreference === 'dark'
          ? body.themePreference
          : undefined;
      const adaptationEnabled =
        typeof body.adaptationEnabled === 'boolean' ? body.adaptationEnabled : undefined;
      const adaptationLevel =
        body.adaptationLevel === 'light' ||
        body.adaptationLevel === 'medium' ||
        body.adaptationLevel === 'deep'
          ? body.adaptationLevel
          : undefined;
      const adaptationStyle =
        body.adaptationStyle === 'balanced' ||
        body.adaptationStyle === 'empathetic' ||
        body.adaptationStyle === 'concise' ||
        body.adaptationStyle === 'analytical' ||
        body.adaptationStyle === 'creative'
          ? body.adaptationStyle
          : undefined;
      const adaptationFocus =
        typeof body.adaptationFocus === 'string'
          ? body.adaptationFocus.trim().slice(0, 300)
          : undefined;
      const learnFromChat =
        typeof body.learnFromChat === 'boolean' ? body.learnFromChat : undefined;
      const memoryEnabled =
        typeof body.memoryEnabled === 'boolean' ? body.memoryEnabled : undefined;
      const sensitiveMemoryEnabled =
        typeof body.sensitiveMemoryEnabled === 'boolean' ? body.sensitiveMemoryEnabled : undefined;
      const hapticEnabled =
        typeof body.hapticEnabled === 'boolean' ? body.hapticEnabled : undefined;

      let reminders:
        | { enabled: boolean; intervalMinutes: number; dailyTime: string; note: string }
        | undefined;
      if (body.reminders && typeof body.reminders === 'object') {
        const r = body.reminders as Record<string, unknown>;
        reminders = {
          enabled: Boolean(r.enabled),
          intervalMinutes: Math.max(15, Math.min(480, Math.round(Number(r.intervalMinutes ?? 60)))),
          dailyTime:
            typeof r.dailyTime === 'string' && /^\d{2}:\d{2}$/.test(r.dailyTime.trim())
              ? r.dailyTime.trim()
              : '',
          note: typeof r.note === 'string' ? r.note.trim().slice(0, 160) : '',
        };
      }

      const policyAcceptedAt =
        typeof body.policyAcceptedAt === 'string' && !Number.isNaN(new Date(body.policyAcceptedAt).getTime())
          ? body.policyAcceptedAt
          : undefined;

      if (!nickname || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
        res.status(400).json({ error: 'Nama panggilan dan tanggal lahir wajib valid.' });
        return;
      }

      await syncUserProfileMetadata(authUser.uid, authUser.email, {
        nickname,
        fullName,
        birthDate,
        gender,
        personality,
        photoURL,
        themePreference,
        adaptationEnabled,
        adaptationLevel,
        adaptationStyle,
        adaptationFocus,
        learnFromChat,
        memoryEnabled,
        sensitiveMemoryEnabled,
        hapticEnabled,
        reminders,
        policyAcceptedAt,
      });

      res.json({ ok: true });
    } catch (err) {
      console.error('[/api/profile/sync error]', err);
      res.status(500).json({ error: 'Gagal menyinkronkan profil.' });
    }
  });

  // === Chat Lock (6-char alphanumeric) ===
  app.post('/api/security/chat-lock', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const authUser = req.authUser!;
      const body = req.body as { enabled?: unknown; newCode?: unknown; currentCode?: unknown };
      const result = await updateChatLockSettings(authUser.uid, authUser.email, {
        enabled: Boolean(body.enabled),
        newCode: typeof body.newCode === 'string' ? body.newCode : undefined,
        currentCode: typeof body.currentCode === 'string' ? body.currentCode : undefined,
      });
      if (!result.ok) {
        res.status(400).json({ error: result.error || 'Gagal memperbarui Kunci Chat.' });
        return;
      }
      res.json({ ok: true, chatLockEnabled: result.chatLockEnabled });
    } catch (err) {
      console.error('[/api/security/chat-lock error]', err);
      res.status(500).json({ error: 'Gagal memperbarui Kunci Chat.' });
    }
  });

  app.post(
    '/api/security/chat-lock/verify',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const authUser = req.authUser!;
        const code = typeof req.body?.code === 'string' ? req.body.code : '';
        const valid = await verifyUserChatLock(authUser.uid, authUser.email, code);
        if (!valid) {
          res.status(403).json({ error: 'Kode kunci salah. Masukkan tepat 6 karakter yang sesuai.' });
          return;
        }
        res.json({ ok: true });
      } catch (err) {
        console.error('[/api/security/chat-lock/verify error]', err);
        res.status(500).json({ error: 'Gagal memverifikasi Kunci Chat.' });
      }
    }
  );

  // === Memory & 30-Day Reflection ===
  app.delete('/api/memory/:id?', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const authUser = req.authUser!;
      const id = typeof req.params.id === 'string' ? req.params.id : undefined;
      const memories = await deleteUserMemoryItem(authUser.uid, authUser.email, id);
      res.json({ ok: true, memories });
    } catch (err) {
      console.error('[DELETE /api/memory error]', err);
      res.status(500).json({ error: 'Gagal menghapus memori.' });
    }
  });

  app.post('/api/reflection/clear', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const authUser = req.authUser!;
      const result = await updateUserMemoriesAndReflection(authUser.uid, authUser.email, {
        reflectionSummary: '',
        topTopics: [],
      });
      res.json({ ok: true, reflection30d: result.reflection30d });
    } catch (err) {
      console.error('[POST /api/reflection/clear error]', err);
      res.status(500).json({ error: 'Gagal membersihkan refleksi.' });
    }
  });

  // === Proyek (Sidebar Folders) ===
  app.post('/api/projects', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const authUser = req.authUser!;
      const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 48) : '';
      if (!name) {
        res.status(400).json({ error: 'Nama proyek tidak boleh kosong.' });
        return;
      }
      const userState = await getAndNormalizeUserState(authUser.uid, authUser.email);
      const nowIso = new Date().toISOString();
      const newProj = {
        id: crypto.randomUUID().slice(0, 12),
        name,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const projects = [...(userState.projects ?? []), newProj].slice(0, 30);
      const saved = await saveUserProjectsAndMap(
        authUser.uid,
        authUser.email,
        projects,
        userState.chatProjectMap ?? {}
      );
      res.json({ ok: true, project: newProj, ...saved });
    } catch (err) {
      console.error('[POST /api/projects error]', err);
      res.status(500).json({ error: 'Gagal membuat folder proyek.' });
    }
  });

  app.patch('/api/projects/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const authUser = req.authUser!;
      const id = String(req.params.id ?? '').trim();
      const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 48) : '';
      if (!name) {
        res.status(400).json({ error: 'Nama proyek tidak boleh kosong.' });
        return;
      }
      const userState = await getAndNormalizeUserState(authUser.uid, authUser.email);
      const projects = (userState.projects ?? []).map((p) =>
        p.id === id ? { ...p, name, updatedAt: new Date().toISOString() } : p
      );
      const saved = await saveUserProjectsAndMap(
        authUser.uid,
        authUser.email,
        projects,
        userState.chatProjectMap ?? {}
      );
      res.json({ ok: true, ...saved });
    } catch (err) {
      console.error('[PATCH /api/projects error]', err);
      res.status(500).json({ error: 'Gagal mengubah nama proyek.' });
    }
  });

  app.delete('/api/projects/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const authUser = req.authUser!;
      const id = String(req.params.id ?? '').trim();
      const userState = await getAndNormalizeUserState(authUser.uid, authUser.email);
      const projects = (userState.projects ?? []).filter((p) => p.id !== id);
      const nextMap: Record<string, string> = {};
      for (const [chatId, projId] of Object.entries(userState.chatProjectMap ?? {})) {
        if (projId !== id) nextMap[chatId] = projId;
      }
      const saved = await saveUserProjectsAndMap(authUser.uid, authUser.email, projects, nextMap);
      res.json({ ok: true, ...saved });
    } catch (err) {
      console.error('[DELETE /api/projects error]', err);
      res.status(500).json({ error: 'Gagal menghapus folder proyek.' });
    }
  });

  app.put('/api/projects/assign', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const authUser = req.authUser!;
      const chatId = typeof req.body?.chatId === 'string' ? req.body.chatId.trim() : '';
      const projectId =
        typeof req.body?.projectId === 'string' && req.body.projectId.trim()
          ? req.body.projectId.trim()
          : null;
      if (!chatId) {
        res.status(400).json({ error: 'ID chat wajib diisi.' });
        return;
      }
      const userState = await getAndNormalizeUserState(authUser.uid, authUser.email);
      const nextMap = { ...(userState.chatProjectMap ?? {}) };
      if (projectId) {
        nextMap[chatId] = projectId;
      } else {
        delete nextMap[chatId];
      }
      const saved = await saveUserProjectsAndMap(
        authUser.uid,
        authUser.email,
        userState.projects ?? [],
        nextMap
      );
      res.json({ ok: true, ...saved });
    } catch (err) {
      console.error('[PUT /api/projects/assign error]', err);
      res.status(500).json({ error: 'Gagal memindahkan chat ke proyek.' });
    }
  });

  // === Billing Catalog & Voucher Preview ===
  app.get('/api/billing/catalog', requireAuth, async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const pricing = await getPricingConfig();
      res.json({ pricing });
    } catch (err) {
      console.error('[GET /api/billing/catalog error]', err);
      res.status(500).json({ error: 'Gagal memuat daftar paket langganan.' });
    }
  });

  app.post(
    '/api/billing/voucher/preview',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const code =
          typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
        const plan = req.body?.plan === 'Ultra' ? 'Ultra' : 'Max';
        if (!code) {
          res.status(400).json({ error: 'Masukkan kode voucher terlebih dahulu.' });
          return;
        }
        const [pricing, vouchers] = await Promise.all([getPricingConfig(), listVouchers()]);
        const voucher = vouchers.find((v) => v.code === code && v.active);
        if (!voucher) {
          res.status(404).json({ error: 'Kode voucher tidak ditemukan atau sudah tidak aktif.' });
          return;
        }
        if (voucher.applicablePlan !== 'all' && voucher.applicablePlan !== plan) {
          res.status(400).json({
            error: `Voucher ${voucher.code} hanya berlaku untuk paket ${voucher.applicablePlan}.`,
          });
          return;
        }
        const entry = pricing.plans[plan];
        const afterPlanDiscount = Math.round(
          entry.basePriceIdr * (1 - (entry.discountPercent || 0) / 100)
        );
        const finalPriceIdr = Math.max(
          0,
          Math.round(afterPlanDiscount * (1 - voucher.discountPercent / 100))
        );
        res.json({
          ok: true,
          voucher,
          basePriceIdr: entry.basePriceIdr,
          afterPlanDiscount,
          finalPriceIdr,
        });
      } catch (err) {
        console.error('[POST /api/billing/voucher/preview error]', err);
        res.status(500).json({ error: 'Gagal memeriksa kode voucher.' });
      }
    }
  );

  // Streaming chat endpoint (SSE)
  app.post('/api/chat', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const authUser = req.authUser!;
    const body = req.body as {
      messages?: unknown;
      mode?: unknown;
      level?: unknown;
      language?: unknown;
      isTemporary?: unknown;
      profileHint?: {
        nickname?: unknown;
        fullName?: unknown;
        birthDate?: unknown;
        personality?: unknown;
        adaptationEnabled?: unknown;
        adaptationLevel?: unknown;
        adaptationStyle?: unknown;
        adaptationFocus?: unknown;
        learnFromChat?: unknown;
      };
    };

    const isTemporary = Boolean(body.isTemporary);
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

      // Enforce active ban (admin bypasses self-lockout, though admins shouldn't be banned)
      if (!authUser.isAdmin && userState.bannedUntil) {
        const banExpMs = new Date(userState.bannedUntil).getTime();
        if (Number.isFinite(banExpMs) && banExpMs > Date.now()) {
          const formattedExp = new Intl.DateTimeFormat('id-ID', {
            timeZone: 'Asia/Jakarta',
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          }).format(new Date(userState.bannedUntil));
          const resolvedReason =
            userState.banReason || 'Pelanggaran kebijakan penggunaan YuFA.';
          const resolvedSource = userState.banSource ?? 'system';
          res.status(403).json({
            error: `Akun Anda sedang dibatasi hingga ${formattedExp} WIB. ${resolvedReason}`,
            banInfo: {
              bannedUntil: userState.bannedUntil,
              banReason: resolvedReason,
              banSource: resolvedSource,
              warningCount: userState.warningCount ?? 0,
            },
          });
          return;
        }
      }

      // Run message moderation check (auto-warning 1..10 & auto-ban)
      const latestUserMessage = cleanMessages[cleanMessages.length - 1].content;
      if (!authUser.isAdmin) {
        const mod = moderateUserMessage(latestUserMessage);
        if (mod.violation) {
          const outcome = await recordUserViolation(authUser.uid, authUser.email, {
            severe: mod.severe,
            category: mod.category,
            reason: mod.reason,
          });
          if (outcome.justBanned && outcome.bannedUntil) {
            const resolvedReason =
              outcome.banReason || 'Pembatasan otomatis oleh Sistem Moderasi YuFA.';
            res.status(403).json({
              error: resolvedReason,
              banInfo: {
                bannedUntil: outcome.bannedUntil,
                banReason: resolvedReason,
                banSource: 'system',
                warningCount: outcome.warningCount,
              },
            });
            return;
          }
          res.status(400).json({
            error: outcome.warningMessage,
            warningCount: outcome.warningCount,
          });
          return;
        }
      }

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

      const nickname =
        userState.nickname ||
        (typeof body.profileHint?.nickname === 'string'
          ? body.profileHint.nickname.slice(0, 50)
          : 'Teman');
      const fullName =
        userState.fullName ||
        (typeof body.profileHint?.fullName === 'string'
          ? body.profileHint.fullName.slice(0, 100)
          : '');
      const birthDate =
        userState.birthDate ||
        (typeof body.profileHint?.birthDate === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(body.profileHint.birthDate)
          ? body.profileHint.birthDate
          : '');
      const personality =
        (typeof body.profileHint?.personality === 'string'
          ? body.profileHint.personality.slice(0, 200)
          : '') || userState.personality;

      const adaptationEnabled =
        typeof body.profileHint?.adaptationEnabled === 'boolean'
          ? body.profileHint.adaptationEnabled
          : userState.adaptationEnabled;
      const adaptationLevel =
        body.profileHint?.adaptationLevel === 'light' ||
        body.profileHint?.adaptationLevel === 'medium' ||
        body.profileHint?.adaptationLevel === 'deep'
          ? body.profileHint.adaptationLevel
          : userState.adaptationLevel;
      const adaptationStyle =
        body.profileHint?.adaptationStyle === 'balanced' ||
        body.profileHint?.adaptationStyle === 'empathetic' ||
        body.profileHint?.adaptationStyle === 'concise' ||
        body.profileHint?.adaptationStyle === 'analytical' ||
        body.profileHint?.adaptationStyle === 'creative'
          ? body.profileHint.adaptationStyle
          : userState.adaptationStyle;
      const adaptationFocus =
        typeof body.profileHint?.adaptationFocus === 'string'
          ? body.profileHint.adaptationFocus.slice(0, 300)
          : userState.adaptationFocus;
      const learnFromChat =
        typeof body.profileHint?.learnFromChat === 'boolean'
          ? body.profileHint.learnFromChat
          : userState.learnFromChat;

      const systemPrompt = buildSystemPrompt({
        nickname,
        fullName,
        birthDate,
        personality,
        mode,
        level,
        language,
        adaptationEnabled,
        adaptationLevel,
        adaptationStyle,
        adaptationFocus,
        learnFromChat,
        memoryEnabled: isTemporary ? false : (userState.memoryEnabled ?? true),
        sensitiveMemoryEnabled: userState.sensitiveMemoryEnabled ?? true,
        memories: userState.memories ?? [],
        reminders: userState.reminders,
      });

      req.socket?.setTimeout(0);
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      let clientDisconnected = false;
      const keepaliveTimer = setInterval(() => {
        if (!clientDisconnected && !res.destroyed && !res.writableEnded) {
          res.write(': keepalive\n\n');
        }
      }, 10_000);

      res.on('close', () => {
        clearInterval(keepaliveTimer);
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

        clearInterval(keepaliveTimer);
        if (clientDisconnected || res.destroyed || res.writableEnded) {
          return;
        }

        const updatedUsage = await incrementUsage(authUser.uid, level);
        sendEvent({
          type: 'done',
          sources: result.sources,
          usageToday: updatedUsage,
        });
        if (!res.writableEnded) {
          res.end();
        }

        // Background lightweight memory & 30-day reflection distillation (never on temporary chat)
        if (!isTemporary) {
          const memoryOn = userState.memoryEnabled ?? true;
          const sensitiveOn = userState.sensitiveMemoryEnabled ?? true;
          void distillCompactMemoryAndReflection({
            userMessage: latestUserMessage,
            assistantReply: result.fullText,
            existingMemories: userState.memories ?? [],
            existingReflection: userState.reflection30d?.summary ?? '',
            memoryEnabled: memoryOn,
            sensitiveMemoryEnabled: sensitiveOn,
          }).then((distilled) => {
            if (!distilled) return;
            return updateUserMemoriesAndReflection(authUser.uid, authUser.email, {
              newMemories: memoryOn ? distilled.newMemories : [],
              reflectionSummary: distilled.reflectionSummary,
              topTopics: distilled.topTopics,
            });
          }).catch(() => undefined);
        }
      } catch (aiErr) {
        clearInterval(keepaliveTimer);
        const isQuota = isQuotaOrRateLimitError(aiErr);
        const isAuth = isUpstreamAuthError(aiErr);
        const errStatus = (aiErr as { status?: number })?.status;
        const errName = aiErr instanceof Error ? aiErr.name : 'Error';
        if (isAuth) {
          console.log(
            `[/api/chat] ${mode === 'galaxy' ? 'Galaxy' : 'Earth'} API key is missing or invalid in Settings > Secrets.`
          );
        } else if (isQuota) {
          console.log(
            '[/api/chat] Upstream API credit or quota limit reached across exclusive brain pool.'
          );
        } else {
          console.log(
            `[/api/chat] Upstream AI call could not complete (${errName}${errStatus ? ` status=${errStatus}` : ''}).`
          );
        }
        const friendly = isAuth
          ? `Konfigurasi kunci layanan ${mode === 'galaxy' ? 'YuFA Galaxy 1.2' : 'YuFA Earth 1.0'} belum valid atau belum diisi. Kuota Anda tidak terpotong; silakan periksa kunci API di Settings > Secrets.`
          : isQuota
          ? 'Kredit atau kuota API server pada otak mode ini saat ini habis atau mencapai batas. Kuota chat Anda tidak terpotong—silakan periksa saldo billing/kredit API key di Settings > Secrets atau tunggu sebentar lalu coba lagi.'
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

  // Cancel own active plan: keeps validity remaining until planExpiresAt!
  app.post('/api/plan/cancel', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const authUser = req.authUser!;
      const result = await cancelOwnPlan(authUser.uid, authUser.email);
      res.json({ ok: true, ...result });
    } catch (err) {
      console.error('[/api/plan/cancel error]', err);
      res.status(500).json({ error: 'Gagal membatalkan perpanjangan paket.' });
    }
  });

  // === ACCOUNT DELETION WORKFLOW ===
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

  app.get(
    '/api/admin/users/lookup',
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const email = typeof req.query.email === 'string' ? req.query.email : '';
        if (!email.trim()) {
          res.status(400).json({ error: 'Masukkan alamat email yang ingin diperiksa.' });
          return;
        }
        const user = await adminLookupUserByExactEmail(email);
        if (!user) {
          res.status(404).json({ error: `Email "${email.trim()}" tidak terdaftar pada YuFA.` });
          return;
        }
        res.json({ ok: true, user });
      } catch (err) {
        console.error('[/api/admin/users/lookup error]', err);
        res.status(500).json({ error: 'Gagal memverifikasi email pengguna.' });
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

  app.post(
    '/api/admin/users/:uid/ban',
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const uid = String(req.params.uid ?? '').trim();
        const days = Number(req.body?.days);
        const reason = typeof req.body?.reason === 'string' ? req.body.reason : '';
        if (!uid || !Number.isInteger(days) || days < 1 || days > 3650) {
          res.status(400).json({ error: 'Lama hari banned harus antara 1 hingga 3650 hari.' });
          return;
        }
        const banResult = await adminBanUser(uid, days, reason, req.authUser!.email);
        if (banResult.status === 'not_found') {
          res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
          return;
        }
        if (banResult.status === 'admin_immune') {
          res.status(403).json({
            error: 'Akun admin tidak dapat dibanned dan kebal terhadap aturan pembatasan.',
          });
          return;
        }
        res.json({ ok: true, user: banResult.user });
      } catch (err) {
        console.error('[/api/admin/users/ban error]', err);
        res.status(500).json({ error: 'Gagal membatasi akun pengguna.' });
      }
    }
  );

  app.post(
    '/api/admin/users/:uid/unban',
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const uid = String(req.params.uid ?? '').trim();
        const updated = await adminUnbanUser(uid);
        if (!updated) {
          res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
          return;
        }
        res.json({ ok: true, user: updated });
      } catch (err) {
        console.error('[/api/admin/users/unban error]', err);
        res.status(500).json({ error: 'Gagal mencabut pembatasan akun.' });
      }
    }
  );

  app.get(
    '/api/admin/billing',
    requireAuth,
    requireAdmin,
    async (_req: AuthenticatedRequest, res: Response) => {
      try {
        const [pricing, vouchers] = await Promise.all([getPricingConfig(), listVouchers()]);
        res.json({ pricing, vouchers });
      } catch (err) {
        console.error('[GET /api/admin/billing error]', err);
        res.status(500).json({ error: 'Gagal memuat konfigurasi harga dan voucher.' });
      }
    }
  );

  app.put(
    '/api/admin/billing/pricing',
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const body = req.body as { pricing?: Parameters<typeof adminSavePricingConfig>[0] };
        if (!body?.pricing?.plans?.Max || !body?.pricing?.plans?.Ultra) {
          res.status(400).json({ error: 'Data konfigurasi harga plan tidak lengkap.' });
          return;
        }
        const saved = await adminSavePricingConfig(body.pricing);
        res.json({ ok: true, pricing: saved });
      } catch (err) {
        console.error('[PUT /api/admin/billing/pricing error]', err);
        res.status(500).json({ error: 'Gagal menyimpan konfigurasi harga plan.' });
      }
    }
  );

  app.post(
    '/api/admin/billing/vouchers',
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const body = req.body as Record<string, unknown>;
        const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
        const discountPercent = Number(body.discountPercent);
        const applicablePlan =
          body.applicablePlan === 'Max' || body.applicablePlan === 'Ultra'
            ? body.applicablePlan
            : 'all';
        const active = typeof body.active === 'boolean' ? body.active : true;
        const note = typeof body.note === 'string' ? body.note : '';

        if (!/^[A-Z0-9_-]{3,24}$/.test(code)) {
          res.status(400).json({
            error: 'Kode voucher harus 3-24 karakter huruf kapital, angka, tanda hubung, atau garis bawah.',
          });
          return;
        }
        if (!Number.isFinite(discountPercent) || discountPercent < 1 || discountPercent > 99) {
          res.status(400).json({ error: 'Diskon voucher harus antara 1% hingga 99%.' });
          return;
        }
        const voucher = await adminUpsertVoucher({
          code,
          discountPercent,
          applicablePlan,
          active,
          note,
        });
        res.json({ ok: true, voucher });
      } catch (err) {
        console.error('[POST /api/admin/billing/vouchers error]', err);
        res.status(500).json({ error: 'Gagal menyimpan kode voucher.' });
      }
    }
  );

  app.delete(
    '/api/admin/billing/vouchers/:code',
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const code = String(req.params.code ?? '').trim().toUpperCase();
        await adminDeleteVoucher(code);
        res.json({ ok: true });
      } catch (err) {
        console.error('[DELETE /api/admin/billing/vouchers error]', err);
        res.status(500).json({ error: 'Gagal menghapus voucher.' });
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
  app.use('/api', (req, res) => {
    console.warn('[API 404]', req.method, req.originalUrl);
    res.status(404).json({
      error: 'Layanan API tidak tersedia untuk rute ini. Silakan muat ulang halaman.',
    });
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
