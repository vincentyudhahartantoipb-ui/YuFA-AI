import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { isAdminEmail, SERVER_CONFIG, type AiLevelId, type PlanType } from './config.ts';
import { getAdminFirestore } from './firebaseAdmin.ts';

export type AdaptationLevel = 'light' | 'medium' | 'deep';
export type AdaptationStyle =
  | 'balanced'
  | 'empathetic'
  | 'concise'
  | 'analytical'
  | 'creative';

export type ThemePreference = 'system' | 'light' | 'dark';

export interface MemoryItem {
  id: string;
  text: string;
  sensitive: boolean;
  updatedAt: string;
}

export interface ReflectionSummary {
  summary: string;
  topTopics: string[];
  updatedAt: string | null;
  windowDays: number;
}

export interface RestReminderSettings {
  enabled: boolean;
  intervalMinutes: number;
  dailyTime: string;
  note: string;
}

export interface ChatProject {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface PlanPriceEntry {
  plan: 'Max' | 'Ultra';
  label: string;
  durationDays: number;
  basePriceIdr: number;
  discountPercent: number;
  visible: boolean;
  note: string;
}

export interface PlanPricingConfig {
  comingSoon: boolean;
  plans: Record<'Max' | 'Ultra', PlanPriceEntry>;
  updatedAt: string;
}

export interface VoucherCodeRecord {
  code: string;
  discountPercent: number;
  applicablePlan: 'all' | 'Max' | 'Ultra';
  active: boolean;
  note: string;
  createdAt: string;
}

export interface ServerUserRecord {
  uid: string;
  email: string;
  isAdmin?: boolean;
  photoURL?: string;
  nickname: string;
  fullName?: string;
  birthDate: string;
  gender: string;
  personality: string;
  themePreference?: ThemePreference;
  adaptationEnabled?: boolean;
  adaptationLevel?: AdaptationLevel;
  adaptationStyle?: AdaptationStyle;
  adaptationFocus?: string;
  learnFromChat?: boolean;
  memoryEnabled?: boolean;
  sensitiveMemoryEnabled?: boolean;
  hapticEnabled?: boolean;
  memories?: MemoryItem[];
  reflection30d?: ReflectionSummary;
  reminders?: RestReminderSettings;
  chatLockEnabled?: boolean;
  chatLockCodeHash?: string | null;
  policyAcceptedAt?: string | null;
  projects?: ChatProject[];
  chatProjectMap?: Record<string, string>;
  warningCount?: number;
  bannedUntil?: string | null;
  banReason?: string | null;
  bannedBy?: string | null;
  banSource?: 'system' | 'admin' | null;
  plan: PlanType;
  planExpiresAt: string | null; // ISO string or null
  planCancelledPendingExpiry?: boolean;
  planCancelledAt?: string | null;
  updatedAt: string;
}

export type CodeStatus = 'available' | 'used' | 'revoked';

export interface UpgradeCodeRecord {
  code: string;
  plan: 'Max' | 'Ultra';
  durationDays: number;
  status: CodeStatus;
  note: string;
  redeemDeadline: string | null;
  createdBy: string;
  createdAt: string;
  usedByUid: string | null;
  usedByEmail: string | null;
  usedAt: string | null;
}

export type DeletionRequestStatus = 'pending' | 'approved' | 'rejected';

export interface DeletionRequestRecord {
  uid: string;
  email: string;
  nickname: string;
  status: DeletionRequestStatus;
  requestedAt: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
}

export type UsageCounts = Record<'1' | '2' | '3' | '4' | '5', number>;

interface LocalStoreSchema {
  users: Record<string, ServerUserRecord>;
  usage: Record<string, { userId: string; dateKey: string; counts: UsageCounts; updatedAt: string }>;
  codes: Record<string, UpgradeCodeRecord>;
  redeemAttempts: Record<string, { userId: string; timestamps: number[]; updatedAt: string }>;
  deletionRequests: Record<string, DeletionRequestRecord>;
  pricing?: PlanPricingConfig;
  vouchers?: Record<string, VoucherCodeRecord>;
}

const LOCAL_STORE_PATH = path.resolve(process.cwd(), '.yufa-server-data.json');
let localFallbackUntilMs = 0;
let fallbackWarned = false;
const FALLBACK_COOLDOWN_MS = 30 * 1000;

function isLocalFallbackActive(): boolean {
  return Date.now() < localFallbackUntilMs;
}

// Simple async mutex to keep file fallback atomic
let mutexChain: Promise<unknown> = Promise.resolve();
function withMutex<T>(fn: () => Promise<T>): Promise<T> {
  const next = mutexChain.then(fn, fn);
  mutexChain = next.catch(() => undefined);
  return next;
}

function isFirestorePermissionOrCredError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const code = (err as { code?: unknown })?.code;
  return (
    code === 7 ||
    code === 16 ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('Could not load the default credentials') ||
    msg.includes('UNAUTHENTICATED') ||
    msg.includes('Missing or insufficient permissions')
  );
}

function markFallback(err: unknown) {
  localFallbackUntilMs = Date.now() + FALLBACK_COOLDOWN_MS;
  if (!fallbackWarned) {
    fallbackWarned = true;
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(
      `[YuFA Store] Firestore Admin IAM unavailable (${msg}). Using atomic server-side store until Firestore IAM role is configured.`
    );
  }
}

export function getDefaultPricingConfig(): PlanPricingConfig {
  return {
    comingSoon: true,
    updatedAt: new Date().toISOString(),
    plans: {
      Max: {
        plan: 'Max',
        label: 'YuFA Max (30 Hari)',
        durationDays: 30,
        basePriceIdr: 49000,
        discountPercent: 0,
        visible: true,
        note: 'Membuka level Kecepatan (750 chat/hari) dan Kepintaran (300 chat/hari).',
      },
      Ultra: {
        plan: 'Ultra',
        label: 'YuFA Ultra (30 Hari)',
        durationDays: 30,
        basePriceIdr: 129000,
        discountPercent: 0,
        visible: true,
        note: 'Akses penuh YuFA Galaxy 1.2 (Penalaran & Research Mendalam) serta seluruh fitur Max.',
      },
    },
  };
}

export function getDefaultReminders(): RestReminderSettings {
  return {
    enabled: false,
    intervalMinutes: 60,
    dailyTime: '',
    note: '',
  };
}

export function getDefaultReflection(): ReflectionSummary {
  return {
    summary: '',
    topTopics: [],
    updatedAt: null,
    windowDays: 30,
  };
}

function readLocalStore(): LocalStoreSchema {
  try {
    if (!fs.existsSync(LOCAL_STORE_PATH)) {
      return {
        users: {},
        usage: {},
        codes: {},
        redeemAttempts: {},
        deletionRequests: {},
        pricing: getDefaultPricingConfig(),
        vouchers: {},
      };
    }
    const raw = fs.readFileSync(LOCAL_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LocalStoreSchema>;
    return {
      users: parsed.users ?? {},
      usage: parsed.usage ?? {},
      codes: parsed.codes ?? {},
      redeemAttempts: parsed.redeemAttempts ?? {},
      deletionRequests: parsed.deletionRequests ?? {},
      pricing: parsed.pricing ?? getDefaultPricingConfig(),
      vouchers: parsed.vouchers ?? {},
    };
  } catch {
    return {
      users: {},
      usage: {},
      codes: {},
      redeemAttempts: {},
      deletionRequests: {},
      pricing: getDefaultPricingConfig(),
      vouchers: {},
    };
  }
}

function writeLocalStore(data: LocalStoreSchema) {
  const tmpPath = `${LOCAL_STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, LOCAL_STORE_PATH);
}

export function getJakartaDateKey(date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: SERVER_CONFIG.TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function getNextJakartaMidnightIso(date = new Date()): string {
  const dateKey = getJakartaDateKey(date);
  const todayMidnightJakarta = new Date(`${dateKey}T00:00:00+07:00`);
  const nextMidnight = new Date(todayMidnightJakarta.getTime() + 24 * 60 * 60 * 1000);
  return nextMidnight.toISOString();
}

export function emptyUsageCounts(): UsageCounts {
  return { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
}

function toIsoOrNull(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'string') return val;
  if (typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return null;
}

export function getStorageMode(): 'firestore' | 'local-fallback' {
  return isLocalFallbackActive() ? 'local-fallback' : 'firestore';
}

function normalizeUserRecordFields(d: Record<string, unknown>, uid: string, email: string): ServerUserRecord {
  const now = Date.now();
  const finalEmail = typeof d.email === 'string' && d.email ? d.email : email;
  const adminAccount = isAdminEmail(finalEmail);
  let plan: PlanType = d.plan === 'Max' || d.plan === 'Ultra' ? d.plan : 'Basic';
  let planExpiresAt = toIsoOrNull(d.planExpiresAt);
  let planCancelledPendingExpiry = Boolean(d.planCancelledPendingExpiry);
  let planCancelledAt = toIsoOrNull(d.planCancelledAt);

  if (plan !== 'Basic' && planExpiresAt) {
    const expMs = new Date(planExpiresAt).getTime();
    if (Number.isFinite(expMs) && expMs <= now) {
      plan = 'Basic';
      planExpiresAt = null;
      planCancelledPendingExpiry = false;
      planCancelledAt = null;
    }
  }

  let bannedUntil = adminAccount ? null : toIsoOrNull(d.bannedUntil);
  let banReason = adminAccount ? null : (typeof d.banReason === 'string' && d.banReason ? d.banReason : null);
  let bannedBy = adminAccount ? null : (typeof d.bannedBy === 'string' && d.bannedBy ? d.bannedBy : null);
  if (bannedUntil) {
    const banMs = new Date(bannedUntil).getTime();
    if (Number.isFinite(banMs) && banMs <= now) {
      bannedUntil = null;
      banReason = null;
      bannedBy = null;
    }
  }
  const banSource: 'system' | 'admin' | null =
    !adminAccount && bannedUntil
      ? !bannedBy || bannedBy.toLowerCase().startsWith('sistem')
        ? 'system'
        : 'admin'
      : null;

  const adaptationStyle: AdaptationStyle =
    d.adaptationStyle === 'empathetic' ||
    d.adaptationStyle === 'concise' ||
    d.adaptationStyle === 'analytical' ||
    d.adaptationStyle === 'creative'
      ? d.adaptationStyle
      : 'balanced';

  const adaptationLevel: AdaptationLevel =
    d.adaptationLevel === 'light' || d.adaptationLevel === 'deep' ? d.adaptationLevel : 'medium';

  const themePreference: ThemePreference | undefined =
    d.themePreference === 'light' ||
    d.themePreference === 'dark' ||
    d.themePreference === 'system'
      ? d.themePreference
      : undefined;

  const rawMemories = Array.isArray(d.memories) ? d.memories : [];
  const memories: MemoryItem[] = rawMemories
    .filter((m): m is MemoryItem => Boolean(m && typeof m === 'object' && typeof (m as MemoryItem).text === 'string'))
    .slice(-SERVER_CONFIG.LIMITS.MAX_MEMORIES)
    .map((m) => ({
      id: String(m.id || crypto.randomUUID()),
      text: String(m.text).slice(0, SERVER_CONFIG.LIMITS.MAX_MEMORY_CHARS),
      sensitive: Boolean(m.sensitive),
      updatedAt: typeof m.updatedAt === 'string' ? m.updatedAt : new Date().toISOString(),
    }));

  const rawRefl = d.reflection30d as Partial<ReflectionSummary> | undefined;
  const reflection30d: ReflectionSummary = {
    summary: typeof rawRefl?.summary === 'string' ? rawRefl.summary.slice(0, SERVER_CONFIG.LIMITS.MAX_REFLECTION_CHARS) : '',
    topTopics: Array.isArray(rawRefl?.topTopics)
      ? rawRefl.topTopics.filter((t): t is string => typeof t === 'string').slice(0, 5)
      : [],
    updatedAt: typeof rawRefl?.updatedAt === 'string' ? rawRefl.updatedAt : null,
    windowDays: 30,
  };

  const rawRem = d.reminders as Partial<RestReminderSettings> | undefined;
  const reminders: RestReminderSettings = {
    enabled: Boolean(rawRem?.enabled),
    intervalMinutes:
      typeof rawRem?.intervalMinutes === 'number' && rawRem.intervalMinutes >= 15 && rawRem.intervalMinutes <= 480
        ? Math.round(rawRem.intervalMinutes)
        : 60,
    dailyTime: typeof rawRem?.dailyTime === 'string' ? rawRem.dailyTime.slice(0, 5) : '',
    note: typeof rawRem?.note === 'string' ? rawRem.note.slice(0, 160) : '',
  };

  const rawProjects = Array.isArray(d.projects) ? d.projects : [];
  const projects: ChatProject[] = rawProjects
    .filter((p): p is ChatProject => Boolean(p && typeof p === 'object' && typeof (p as ChatProject).name === 'string'))
    .map((p) => ({
      id: String(p.id),
      name: String(p.name).slice(0, 48),
      createdAt: typeof p.createdAt === 'string' ? p.createdAt : new Date().toISOString(),
      updatedAt: typeof p.updatedAt === 'string' ? p.updatedAt : new Date().toISOString(),
    }));

  const rawMap = d.chatProjectMap && typeof d.chatProjectMap === 'object' ? (d.chatProjectMap as Record<string, unknown>) : {};
  const chatProjectMap: Record<string, string> = {};
  const validProjectIds = new Set(projects.map((p) => p.id));
  for (const [chatId, projId] of Object.entries(rawMap)) {
    if (typeof projId === 'string' && validProjectIds.has(projId)) {
      chatProjectMap[chatId] = projId;
    }
  }

  return {
    uid,
    email: finalEmail,
    isAdmin: adminAccount,
    photoURL: typeof d.photoURL === 'string' ? d.photoURL : undefined,
    nickname: typeof d.nickname === 'string' ? d.nickname : '',
    fullName: typeof d.fullName === 'string' ? d.fullName : '',
    birthDate: typeof d.birthDate === 'string' ? d.birthDate : '',
    gender: typeof d.gender === 'string' ? d.gender : '',
    personality: typeof d.personality === 'string' ? d.personality : '',
    themePreference,
    adaptationEnabled: typeof d.adaptationEnabled === 'boolean' ? d.adaptationEnabled : true,
    adaptationLevel,
    adaptationStyle,
    adaptationFocus: typeof d.adaptationFocus === 'string' ? d.adaptationFocus : '',
    learnFromChat: typeof d.learnFromChat === 'boolean' ? d.learnFromChat : true,
    memoryEnabled: typeof d.memoryEnabled === 'boolean' ? d.memoryEnabled : true,
    sensitiveMemoryEnabled:
      typeof d.sensitiveMemoryEnabled === 'boolean' ? d.sensitiveMemoryEnabled : true,
    hapticEnabled: typeof d.hapticEnabled === 'boolean' ? d.hapticEnabled : true,
    memories,
    reflection30d,
    reminders,
    chatLockEnabled: Boolean(d.chatLockEnabled && d.chatLockCodeHash),
    chatLockCodeHash: typeof d.chatLockCodeHash === 'string' ? d.chatLockCodeHash : null,
    policyAcceptedAt: toIsoOrNull(d.policyAcceptedAt),
    projects,
    chatProjectMap,
    warningCount: adminAccount
      ? 0
      : Math.max(0, Math.min(SERVER_CONFIG.MODERATION.MAX_WARNINGS, Number(d.warningCount ?? 0))),
    bannedUntil,
    banReason,
    bannedBy,
    banSource,
    plan,
    planExpiresAt,
    planCancelledPendingExpiry,
    planCancelledAt,
    updatedAt: toIsoOrNull(d.updatedAt) ?? new Date().toISOString(),
  };
}

export async function getAndNormalizeUserState(
  uid: string,
  email: string
): Promise<ServerUserRecord> {
  const now = Date.now();
  if (!isLocalFallbackActive()) {
    try {
      const db = getAdminFirestore();
      const userRef = db.collection('users').doc(uid);
      const snap = await userRef.get();
      if (!snap.exists) {
        return normalizeUserRecordFields({}, uid, email);
      }
      const d = snap.data() ?? {};
      const normalized = normalizeUserRecordFields(d, uid, email);

      if (d.plan !== 'Basic' && normalized.plan === 'Basic') {
        await userRef
          .update({
            plan: 'Basic',
            planExpiresAt: null,
            planCancelledPendingExpiry: false,
            planCancelledAt: null,
            updatedAt: FieldValue.serverTimestamp(),
          })
          .catch(() => undefined);
      }

      if (email && !d.email) {
        await userRef.update({ email }).catch(() => undefined);
      }
      return normalized;
    } catch (err) {
      if (!isFirestorePermissionOrCredError(err)) throw err;
      markFallback(err);
    }
  }

  return withMutex(async () => {
    const store = readLocalStore();
    const existing = store.users[uid];
    if (!existing) {
      const created = normalizeUserRecordFields({}, uid, email);
      store.users[uid] = created;
      writeLocalStore(store);
      return created;
    }

    let changed = false;
    if (email && existing.email !== email) {
      existing.email = email;
      changed = true;
    }
    if (existing.plan !== 'Basic' && existing.planExpiresAt) {
      const expMs = new Date(existing.planExpiresAt).getTime();
      if (Number.isFinite(expMs) && expMs <= now) {
        existing.plan = 'Basic';
        existing.planExpiresAt = null;
        existing.planCancelledPendingExpiry = false;
        existing.planCancelledAt = null;
        existing.updatedAt = new Date().toISOString();
        changed = true;
      }
    }
    if (existing.bannedUntil) {
      const banMs = new Date(existing.bannedUntil).getTime();
      if (Number.isFinite(banMs) && banMs <= now) {
        existing.bannedUntil = null;
        existing.banReason = null;
        existing.bannedBy = null;
        changed = true;
      }
    }
    const normalized = normalizeUserRecordFields(existing as unknown as Record<string, unknown>, uid, email);
    if (changed) {
      store.users[uid] = normalized;
      writeLocalStore(store);
    }
    return normalized;
  });
}

export async function syncUserProfileMetadata(
  uid: string,
  email: string,
  profile: {
    nickname: string;
    fullName?: string;
    birthDate: string;
    gender: string;
    personality: string;
    photoURL?: string;
    themePreference?: ThemePreference;
    adaptationEnabled?: boolean;
    adaptationLevel?: AdaptationLevel;
    adaptationStyle?: AdaptationStyle;
    adaptationFocus?: string;
    learnFromChat?: boolean;
    memoryEnabled?: boolean;
    sensitiveMemoryEnabled?: boolean;
    hapticEnabled?: boolean;
    reminders?: RestReminderSettings;
    policyAcceptedAt?: string | null;
  }
): Promise<void> {
  if (!isLocalFallbackActive()) {
    try {
      const db = getAdminFirestore();
      const userRef = db.collection('users').doc(uid);
      const snap = await userRef.get();
      if (snap.exists) {
        const existingData = snap.data() ?? {};
        const patch: Record<string, unknown> = {};
        if (email && !existingData.email) patch.email = email;
        if (typeof profile.photoURL === 'string') patch.photoURL = profile.photoURL;
        if (profile.themePreference) patch.themePreference = profile.themePreference;
        if (profile.nickname) patch.nickname = profile.nickname;
        if (typeof profile.fullName === 'string') patch.fullName = profile.fullName;
        if (profile.birthDate) patch.birthDate = profile.birthDate;
        if (profile.gender) patch.gender = profile.gender;
        if (profile.personality) patch.personality = profile.personality;
        if (typeof profile.adaptationEnabled === 'boolean') {
          patch.adaptationEnabled = profile.adaptationEnabled;
        }
        if (profile.adaptationLevel) patch.adaptationLevel = profile.adaptationLevel;
        if (profile.adaptationStyle) patch.adaptationStyle = profile.adaptationStyle;
        if (typeof profile.adaptationFocus === 'string') {
          patch.adaptationFocus = profile.adaptationFocus;
        }
        if (typeof profile.learnFromChat === 'boolean') {
          patch.learnFromChat = profile.learnFromChat;
        }
        if (typeof profile.memoryEnabled === 'boolean') {
          patch.memoryEnabled = profile.memoryEnabled;
        }
        if (typeof profile.sensitiveMemoryEnabled === 'boolean') {
          patch.sensitiveMemoryEnabled = profile.sensitiveMemoryEnabled;
        }
        if (typeof profile.hapticEnabled === 'boolean') {
          patch.hapticEnabled = profile.hapticEnabled;
        }
        if (profile.reminders) {
          patch.reminders = profile.reminders;
        }
        if (profile.policyAcceptedAt && !existingData.policyAcceptedAt) {
          patch.policyAcceptedAt = profile.policyAcceptedAt;
        }
        if (Object.keys(patch).length > 0) {
          patch.updatedAt = FieldValue.serverTimestamp();
          await userRef.update(patch);
        }
        return;
      }

      await userRef.set(
        {
          uid,
          email,
          photoURL: typeof profile.photoURL === 'string' ? profile.photoURL : '',
          nickname: profile.nickname,
          fullName: profile.fullName ?? '',
          birthDate: profile.birthDate,
          gender: profile.gender,
          personality: profile.personality,
          themePreference: profile.themePreference ?? 'system',
          adaptationEnabled:
            typeof profile.adaptationEnabled === 'boolean' ? profile.adaptationEnabled : true,
          adaptationLevel: profile.adaptationLevel ?? 'medium',
          adaptationStyle: profile.adaptationStyle ?? 'balanced',
          adaptationFocus: profile.adaptationFocus ?? '',
          learnFromChat: typeof profile.learnFromChat === 'boolean' ? profile.learnFromChat : true,
          memoryEnabled: typeof profile.memoryEnabled === 'boolean' ? profile.memoryEnabled : true,
          sensitiveMemoryEnabled:
            typeof profile.sensitiveMemoryEnabled === 'boolean'
              ? profile.sensitiveMemoryEnabled
              : true,
          hapticEnabled: typeof profile.hapticEnabled === 'boolean' ? profile.hapticEnabled : true,
          reminders: profile.reminders ?? getDefaultReminders(),
          policyAcceptedAt: profile.policyAcceptedAt ?? null,
          plan: 'Basic',
          planExpiresAt: null,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      return;
    } catch (err) {
      if (!isFirestorePermissionOrCredError(err)) throw err;
      markFallback(err);
    }
  }

  await withMutex(async () => {
    const store = readLocalStore();
    const existing = store.users[uid] ?? normalizeUserRecordFields({}, uid, email);
    store.users[uid] = {
      ...existing,
      email: email || existing.email,
      photoURL:
        typeof profile.photoURL === 'string' ? profile.photoURL : existing.photoURL,
      nickname: profile.nickname || existing.nickname,
      fullName:
        typeof profile.fullName === 'string' ? profile.fullName : (existing.fullName ?? ''),
      birthDate: profile.birthDate || existing.birthDate,
      gender: profile.gender || existing.gender,
      personality: profile.personality || existing.personality,
      themePreference: profile.themePreference ?? existing.themePreference,
      adaptationEnabled:
        typeof profile.adaptationEnabled === 'boolean'
          ? profile.adaptationEnabled
          : (existing.adaptationEnabled ?? true),
      adaptationLevel: profile.adaptationLevel ?? existing.adaptationLevel ?? 'medium',
      adaptationStyle: profile.adaptationStyle ?? existing.adaptationStyle ?? 'balanced',
      adaptationFocus:
        typeof profile.adaptationFocus === 'string'
          ? profile.adaptationFocus
          : (existing.adaptationFocus ?? ''),
      learnFromChat:
        typeof profile.learnFromChat === 'boolean'
          ? profile.learnFromChat
          : (existing.learnFromChat ?? true),
      memoryEnabled:
        typeof profile.memoryEnabled === 'boolean'
          ? profile.memoryEnabled
          : (existing.memoryEnabled ?? true),
      sensitiveMemoryEnabled:
        typeof profile.sensitiveMemoryEnabled === 'boolean'
          ? profile.sensitiveMemoryEnabled
          : (existing.sensitiveMemoryEnabled ?? true),
      hapticEnabled:
        typeof profile.hapticEnabled === 'boolean'
          ? profile.hapticEnabled
          : (existing.hapticEnabled ?? true),
      reminders: profile.reminders ?? existing.reminders ?? getDefaultReminders(),
      policyAcceptedAt: existing.policyAcceptedAt ?? profile.policyAcceptedAt ?? null,
      updatedAt: new Date().toISOString(),
    };
    writeLocalStore(store);
  });
}

// === Chat Lock (6-character alphanumeric passcode) ===
function hashChatLockCode(uid: string, code: string): string {
  return crypto.createHash('sha256').update(`yufa_chatlock_v1:${uid}:${code}`).digest('hex');
}

export async function updateChatLockSettings(
  uid: string,
  email: string,
  params: { enabled: boolean; newCode?: string; currentCode?: string }
): Promise<{ ok: boolean; error?: string; chatLockEnabled?: boolean }> {
  const userState = await getAndNormalizeUserState(uid, email);
  const currentlyEnabled = Boolean(userState.chatLockEnabled && userState.chatLockCodeHash);

  // If lock is already enabled, changing or disabling requires current 6-char code
  if (currentlyEnabled) {
    const providedCurrent = (params.currentCode ?? '').trim();
    if (!providedCurrent || hashChatLockCode(uid, providedCurrent) !== userState.chatLockCodeHash) {
      return {
        ok: false,
        error: 'Kode kunci saat ini salah. Masukkan kode 6 karakter Anda untuk mengubah pengaturan kunci.',
      };
    }
  }

  let nextHash = userState.chatLockCodeHash ?? null;
  if (params.newCode !== undefined && params.newCode.trim().length > 0) {
    const cleanNew = params.newCode.trim();
    if (!/^[a-zA-Z0-9]{6}$/.test(cleanNew)) {
      return {
        ok: false,
        error: 'Kode kunci harus tepat 6 karakter berupa angka, huruf, atau kombinasi alfanumerik.',
      };
    }
    nextHash = hashChatLockCode(uid, cleanNew);
  }

  if (params.enabled && !nextHash) {
    return {
      ok: false,
      error: 'Buat kode 6 karakter terlebih dahulu untuk mengaktifkan Kunci Chat.',
    };
  }

  const nextEnabled = params.enabled && Boolean(nextHash);

  if (!isLocalFallbackActive()) {
    try {
      const db = getAdminFirestore();
      await db.collection('users').doc(uid).set(
        {
          chatLockEnabled: nextEnabled,
          chatLockCodeHash: nextHash,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      return { ok: true, chatLockEnabled: nextEnabled };
    } catch (err) {
      if (!isFirestorePermissionOrCredError(err)) throw err;
      markFallback(err);
    }
  }

  return withMutex(async () => {
    const store = readLocalStore();
    const u = store.users[uid] ?? normalizeUserRecordFields({}, uid, email);
    u.chatLockEnabled = nextEnabled;
    u.chatLockCodeHash = nextHash;
    u.updatedAt = new Date().toISOString();
    store.users[uid] = u;
    writeLocalStore(store);
    return { ok: true, chatLockEnabled: nextEnabled };
  });
}

export async function verifyUserChatLock(
  uid: string,
  email: string,
  code: string
): Promise<boolean> {
  const userState = await getAndNormalizeUserState(uid, email);
  if (!userState.chatLockEnabled || !userState.chatLockCodeHash) return true;
  return hashChatLockCode(uid, code.trim()) === userState.chatLockCodeHash;
}

// === Memory & 30-Day Lightweight Reflection ===
export async function updateUserMemoriesAndReflection(
  uid: string,
  email: string,
  params: {
    newMemories?: Array<{ text: string; sensitive: boolean }>;
    reflectionSummary?: string;
    topTopics?: string[];
  }
): Promise<{ memories: MemoryItem[]; reflection30d: ReflectionSummary }> {
  const userState = await getAndNormalizeUserState(uid, email);
  const nowIso = new Date().toISOString();

  let memories = [...(userState.memories ?? [])];
  if (Array.isArray(params.newMemories) && params.newMemories.length > 0) {
    for (const item of params.newMemories) {
      const clean = item.text.replace(/\s+/g, ' ').trim().slice(0, SERVER_CONFIG.LIMITS.MAX_MEMORY_CHARS);
      if (!clean || clean.length < 4) continue;
      if (item.sensitive && userState.sensitiveMemoryEnabled === false) continue;

      const lower = clean.toLowerCase();
      const existsIdx = memories.findIndex((m) => m.text.toLowerCase() === lower);
      if (existsIdx >= 0) {
        memories[existsIdx] = {
          ...memories[existsIdx],
          updatedAt: nowIso,
        };
      } else {
        memories.push({
          id: crypto.randomUUID().slice(0, 12),
          text: clean,
          sensitive: Boolean(item.sensitive),
          updatedAt: nowIso,
        });
      }
    }
    if (memories.length > SERVER_CONFIG.LIMITS.MAX_MEMORIES) {
      memories = memories.slice(-SERVER_CONFIG.LIMITS.MAX_MEMORIES);
    }
  }

  const currentRefl = userState.reflection30d ?? getDefaultReflection();
  const reflection30d: ReflectionSummary = {
    summary:
      typeof params.reflectionSummary === 'string' && params.reflectionSummary.trim()
        ? params.reflectionSummary.trim().slice(0, SERVER_CONFIG.LIMITS.MAX_REFLECTION_CHARS)
        : currentRefl.summary,
    topTopics: Array.isArray(params.topTopics) && params.topTopics.length > 0
      ? params.topTopics.map((t) => t.trim().slice(0, 32)).filter(Boolean).slice(0, 5)
      : currentRefl.topTopics,
    updatedAt:
      typeof params.reflectionSummary === 'string' && params.reflectionSummary.trim()
        ? nowIso
        : currentRefl.updatedAt,
    windowDays: 30,
  };

  if (!isLocalFallbackActive()) {
    try {
      const db = getAdminFirestore();
      await db.collection('users').doc(uid).set(
        {
          memories,
          reflection30d,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      return { memories, reflection30d };
    } catch (err) {
      if (!isFirestorePermissionOrCredError(err)) throw err;
      markFallback(err);
    }
  }

  return withMutex(async () => {
    const store = readLocalStore();
    const u = store.users[uid] ?? normalizeUserRecordFields({}, uid, email);
    u.memories = memories;
    u.reflection30d = reflection30d;
    u.updatedAt = nowIso;
    store.users[uid] = u;
    writeLocalStore(store);
    return { memories, reflection30d };
  });
}

export async function deleteUserMemoryItem(
  uid: string,
  email: string,
  memoryId?: string
): Promise<MemoryItem[]> {
  const userState = await getAndNormalizeUserState(uid, email);
  const nextMemories = memoryId
    ? (userState.memories ?? []).filter((m) => m.id !== memoryId)
    : [];

  if (!isLocalFallbackActive()) {
    try {
      const db = getAdminFirestore();
      await db.collection('users').doc(uid).set(
        {
          memories: nextMemories,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      return nextMemories;
    } catch (err) {
      if (!isFirestorePermissionOrCredError(err)) throw err;
      markFallback(err);
    }
  }

  return withMutex(async () => {
    const store = readLocalStore();
    const u = store.users[uid] ?? normalizeUserRecordFields({}, uid, email);
    u.memories = nextMemories;
    u.updatedAt = new Date().toISOString();
    store.users[uid] = u;
    writeLocalStore(store);
    return nextMemories;
  });
}

// === Proyek (Sidebar Folders) ===
export async function saveUserProjectsAndMap(
  uid: string,
  email: string,
  projects: ChatProject[],
  chatProjectMap: Record<string, string>
): Promise<{ projects: ChatProject[]; chatProjectMap: Record<string, string> }> {
  const validIds = new Set(projects.map((p) => p.id));
  const cleanMap: Record<string, string> = {};
  for (const [chatId, projId] of Object.entries(chatProjectMap)) {
    if (validIds.has(projId)) cleanMap[chatId] = projId;
  }

  if (!isLocalFallbackActive()) {
    try {
      const db = getAdminFirestore();
      await db.collection('users').doc(uid).set(
        {
          projects,
          chatProjectMap: cleanMap,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      return { projects, chatProjectMap: cleanMap };
    } catch (err) {
      if (!isFirestorePermissionOrCredError(err)) throw err;
      markFallback(err);
    }
  }

  return withMutex(async () => {
    const store = readLocalStore();
    const u = store.users[uid] ?? normalizeUserRecordFields({}, uid, email);
    u.projects = projects;
    u.chatProjectMap = cleanMap;
    u.updatedAt = new Date().toISOString();
    store.users[uid] = u;
    writeLocalStore(store);
    return { projects, chatProjectMap: cleanMap };
  });
}

// === Usage Quota ===
export async function getUsageToday(uid: string): Promise<UsageCounts> {
  const dateKey = getJakartaDateKey();
  const usageId = `${uid}_${dateKey}`;

  if (!isLocalFallbackActive()) {
    try {
      const db = getAdminFirestore();
      const snap = await db.collection('usage').doc(usageId).get();
      if (!snap.exists) return emptyUsageCounts();
      const counts = (snap.data()?.counts ?? {}) as Partial<UsageCounts>;
      return {
        '1': Number(counts['1'] ?? 0),
        '2': Number(counts['2'] ?? 0),
        '3': Number(counts['3'] ?? 0),
        '4': Number(counts['4'] ?? 0),
        '5': Number(counts['5'] ?? 0),
      };
    } catch (err) {
      if (!isFirestorePermissionOrCredError(err)) throw err;
      markFallback(err);
    }
  }

  return withMutex(async () => {
    const store = readLocalStore();
    const rec = store.usage[usageId];
    if (!rec) return emptyUsageCounts();
    return { ...emptyUsageCounts(), ...rec.counts };
  });
}

export async function incrementUsage(uid: string, level: AiLevelId): Promise<UsageCounts> {
  const dateKey = getJakartaDateKey();
  const usageId = `${uid}_${dateKey}`;
  const key = String(level) as keyof UsageCounts;

  if (!isLocalFallbackActive()) {
    try {
      const db = getAdminFirestore();
      const ref = db.collection('usage').doc(usageId);
      const updated = await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const base = emptyUsageCounts();
        if (snap.exists) {
          const existingCounts = (snap.data()?.counts ?? {}) as Partial<UsageCounts>;
          base['1'] = Number(existingCounts['1'] ?? 0);
          base['2'] = Number(existingCounts['2'] ?? 0);
          base['3'] = Number(existingCounts['3'] ?? 0);
          base['4'] = Number(existingCounts['4'] ?? 0);
          base['5'] = Number(existingCounts['5'] ?? 0);
        }
        base[key] += 1;
        tx.set(ref, {
          userId: uid,
          dateKey,
          counts: base,
          updatedAt: FieldValue.serverTimestamp(),
        });
        return base;
      });
      return updated;
    } catch (err) {
      if (!isFirestorePermissionOrCredError(err)) throw err;
      markFallback(err);
    }
  }

  return withMutex(async () => {
    const store = readLocalStore();
    const rec = store.usage[usageId] ?? {
      userId: uid,
      dateKey,
      counts: emptyUsageCounts(),
      updatedAt: new Date().toISOString(),
    };
    rec.counts[key] = (rec.counts[key] ?? 0) + 1;
    rec.updatedAt = new Date().toISOString();
    store.usage[usageId] = rec;
    writeLocalStore(store);
    return { ...rec.counts };
  });
}

// === User Plan Cancellation (keeps validity active until planExpiresAt) ===
export async function cancelOwnPlan(
  uid: string,
  email: string
): Promise<{ plan: PlanType; planExpiresAt: string | null; planCancelledPendingExpiry: boolean }> {
  const current = await getAndNormalizeUserState(uid, email);
  if (current.plan === 'Basic') {
    return { plan: 'Basic', planExpiresAt: null, planCancelledPendingExpiry: false };
  }

  const nowIso = new Date().toISOString();

  if (!isLocalFallbackActive()) {
    try {
      const db = getAdminFirestore();
      await db.collection('users').doc(uid).set(
        {
          planCancelledPendingExpiry: true,
          planCancelledAt: nowIso,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      return {
        plan: current.plan,
        planExpiresAt: current.planExpiresAt,
        planCancelledPendingExpiry: true,
      };
    } catch (err) {
      if (!isFirestorePermissionOrCredError(err)) throw err;
      markFallback(err);
    }
  }

  return withMutex(async () => {
    const store = readLocalStore();
    const u = store.users[uid] ?? current;
    u.planCancelledPendingExpiry = true;
    u.planCancelledAt = nowIso;
    u.updatedAt = nowIso;
    store.users[uid] = u;
    writeLocalStore(store);
    return {
      plan: u.plan,
      planExpiresAt: u.planExpiresAt,
      planCancelledPendingExpiry: true,
    };
  });
}

// === Warnings & Auto-Ban / Admin Ban (Non-Admin Only) ===
function buildUniqueSystemWarningText(
  warningCount: number,
  maxWarnings: number,
  banDaysOnLimit: number,
  reason: string
): string {
  const remaining = Math.max(0, maxWarnings - warningCount);
  if (warningCount <= 3) {
    return `Peringatan Sistem (${warningCount}/${maxWarnings}): ${reason} Mohon gunakan bahasa yang sopan dan sesuai ketentuan agar akun tetap nyaman digunakan.`;
  }
  if (warningCount <= 7) {
    return `Perhatian Sistem (${warningCount}/${maxWarnings}): ${reason} Tersisa ${remaining} kali batas toleransi sebelum akses akun dibatasi secara otomatis.`;
  }
  return `Peringatan Kritis (${warningCount}/${maxWarnings}): ${reason} Pelanggaran berikutnya (${remaining} kali tersisa) akan memicu pembatasan akun otomatis selama ${banDaysOnLimit} hari.`;
}

function buildUniqueSystemBanReason(params: {
  severe: boolean;
  category?: 'none' | 'severe_safety' | 'profane_abuse';
  reason: string;
  banDays: number;
  maxWarnings: number;
}): string {
  const detail = params.reason.trim();
  if (params.severe || params.category === 'severe_safety') {
    return `${detail || 'Pelanggaran keamanan tingkat tinggi terdeteksi oleh sistem.'} Demi menjaga keamanan platform, akses percakapan akun Anda dibatasi otomatis oleh Sistem YuFA selama ${params.banDays} hari.`;
  }
  if (params.category === 'profane_abuse') {
    return `Batas ${params.maxWarnings} kali peringatan telah terlewati akibat penggunaan kata kasar atau ujaran tidak pantas yang terdeteksi sistem. Akun Anda dibatasi otomatis selama ${params.banDays} hari.`;
  }
  return `${detail || `Batas ${params.maxWarnings} kali peringatan pelanggaran telah tercapai.`} Sistem Moderasi YuFA membatasi sementara akun ini selama ${params.banDays} hari.`;
}

export async function recordUserViolation(
  uid: string,
  email: string,
  params: { severe: boolean; category?: 'none' | 'severe_safety' | 'profane_abuse'; reason: string }
): Promise<{
  warningCount: number;
  bannedUntil: string | null;
  banReason: string | null;
  banSource: 'system' | null;
  justBanned: boolean;
  warningMessage: string;
}> {
  if (isAdminEmail(email)) {
    return {
      warningCount: 0,
      bannedUntil: null,
      banReason: null,
      banSource: null,
      justBanned: false,
      warningMessage: '',
    };
  }
  const current = await getAndNormalizeUserState(uid, email);
  if (isAdminEmail(current.email)) {
    return {
      warningCount: 0,
      bannedUntil: null,
      banReason: null,
      banSource: null,
      justBanned: false,
      warningMessage: '',
    };
  }
  const nextWarnings = Math.min(
    SERVER_CONFIG.MODERATION.MAX_WARNINGS,
    (current.warningCount ?? 0) + (params.severe ? 3 : 1)
  );
  const shouldAutoBan =
    params.severe || nextWarnings >= SERVER_CONFIG.MODERATION.MAX_WARNINGS;

  const banDays = params.severe
    ? SERVER_CONFIG.MODERATION.AUTO_BAN_DAYS_SEVERE
    : SERVER_CONFIG.MODERATION.AUTO_BAN_DAYS_WARNING_LIMIT;
  const bannedUntil = shouldAutoBan
    ? new Date(Date.now() + banDays * 24 * 60 * 60 * 1000).toISOString()
    : current.bannedUntil ?? null;
  const banReason = shouldAutoBan
    ? buildUniqueSystemBanReason({
        severe: params.severe,
        category: params.category,
        reason: params.reason,
        banDays,
        maxWarnings: SERVER_CONFIG.MODERATION.MAX_WARNINGS,
      })
    : current.banReason ?? null;
  const bannedBy = shouldAutoBan ? 'Sistem Moderasi YuFA' : current.bannedBy ?? null;
  const warningMessage = shouldAutoBan
    ? banReason ?? ''
    : buildUniqueSystemWarningText(
        nextWarnings,
        SERVER_CONFIG.MODERATION.MAX_WARNINGS,
        SERVER_CONFIG.MODERATION.AUTO_BAN_DAYS_WARNING_LIMIT,
        params.reason
      );

  if (!isLocalFallbackActive()) {
    try {
      const db = getAdminFirestore();
      await db.collection('users').doc(uid).set(
        {
          warningCount: nextWarnings,
          bannedUntil,
          banReason,
          bannedBy,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      return {
        warningCount: nextWarnings,
        bannedUntil,
        banReason,
        banSource: shouldAutoBan ? 'system' : null,
        justBanned: shouldAutoBan,
        warningMessage,
      };
    } catch (err) {
      if (!isFirestorePermissionOrCredError(err)) throw err;
      markFallback(err);
    }
  }

  return withMutex(async () => {
    const store = readLocalStore();
    const u = store.users[uid] ?? current;
    u.warningCount = nextWarnings;
    u.bannedUntil = bannedUntil;
    u.banReason = banReason;
    u.bannedBy = bannedBy;
    u.updatedAt = new Date().toISOString();
    store.users[uid] = u;
    writeLocalStore(store);
    return {
      warningCount: nextWarnings,
      bannedUntil,
      banReason,
      banSource: shouldAutoBan ? ('system' as const) : null,
      justBanned: shouldAutoBan,
      warningMessage,
    };
  });
}

export type AdminBanResult =
  | { status: 'ok'; user: ServerUserRecord }
  | { status: 'not_found' }
  | { status: 'admin_immune' };

export async function adminBanUser(
  uid: string,
  days: number,
  reason: string,
  adminEmail: string
): Promise<AdminBanResult> {
  const bannedUntil = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
  const cleanReason =
    reason.trim().slice(0, 200) || `Pembatasan akun selama ${days} hari oleh Admin.`;

  if (!isLocalFallbackActive()) {
    try {
      const db = getAdminFirestore();
      const ref = db.collection('users').doc(uid);
      const snap = await ref.get();
      if (!snap.exists) return { status: 'not_found' };
      const existingData = snap.data() ?? {};
      if (isAdminEmail(typeof existingData.email === 'string' ? existingData.email : '')) {
        return { status: 'admin_immune' };
      }
      await ref.update({
        bannedUntil,
        banReason: cleanReason,
        bannedBy: adminEmail,
        updatedAt: FieldValue.serverTimestamp(),
      });
      const updated = (await ref.get()).data() ?? {};
      return {
        status: 'ok',
        user: normalizeUserRecordFields(updated, uid, String(updated.email ?? '')),
      };
    } catch (err) {
      if (!isFirestorePermissionOrCredError(err)) throw err;
      markFallback(err);
    }
  }

  return withMutex(async () => {
    const store = readLocalStore();
    const u = store.users[uid];
    if (!u) return { status: 'not_found' as const };
    if (isAdminEmail(u.email)) return { status: 'admin_immune' as const };
    u.bannedUntil = bannedUntil;
    u.banReason = cleanReason;
    u.bannedBy = adminEmail;
    u.updatedAt = new Date().toISOString();
    store.users[uid] = u;
    writeLocalStore(store);
    return {
      status: 'ok' as const,
      user: normalizeUserRecordFields(u as unknown as Record<string, unknown>, uid, u.email),
    };
  });
}

export async function adminUnbanUser(uid: string): Promise<ServerUserRecord | null> {
  if (!isLocalFallbackActive()) {
    try {
      const db = getAdminFirestore();
      const ref = db.collection('users').doc(uid);
      const snap = await ref.get();
      if (!snap.exists) return null;
      await ref.update({
        bannedUntil: null,
        banReason: null,
        bannedBy: null,
        warningCount: 0,
        updatedAt: FieldValue.serverTimestamp(),
      });
      const updated = (await ref.get()).data() ?? {};
      return normalizeUserRecordFields(updated, uid, String(updated.email ?? ''));
    } catch (err) {
      if (!isFirestorePermissionOrCredError(err)) throw err;
      markFallback(err);
    }
  }

  return withMutex(async () => {
    const store = readLocalStore();
    const u = store.users[uid];
    if (!u) return null;
    u.bannedUntil = null;
    u.banReason = null;
    u.bannedBy = null;
    u.warningCount = 0;
    u.updatedAt = new Date().toISOString();
    store.users[uid] = u;
    writeLocalStore(store);
    return u;
  });
}

// === Pricing & Vouchers (Admin Configurable) ===
export async function getPricingConfig(): Promise<PlanPricingConfig> {
  if (!isLocalFallbackActive()) {
    try {
      const db = getAdminFirestore();
      const snap = await db.collection('systemConfig').doc('billingPricing').get();
      if (!snap.exists) return getDefaultPricingConfig();
      const data = snap.data() as Partial<PlanPricingConfig>;
      const def = getDefaultPricingConfig();
      return {
        comingSoon: typeof data.comingSoon === 'boolean' ? data.comingSoon : true,
        updatedAt: toIsoOrNull(data.updatedAt) ?? def.updatedAt,
        plans: {
          Max: { ...def.plans.Max, ...(data.plans?.Max ?? {}) },
          Ultra: { ...def.plans.Ultra, ...(data.plans?.Ultra ?? {}) },
        },
      };
    } catch (err) {
      if (!isFirestorePermissionOrCredError(err)) throw err;
      markFallback(err);
    }
  }

  const store = readLocalStore();
  const def = getDefaultPricingConfig();
  return {
    comingSoon: store.pricing?.comingSoon ?? true,
    updatedAt: store.pricing?.updatedAt ?? def.updatedAt,
    plans: {
      Max: { ...def.plans.Max, ...(store.pricing?.plans?.Max ?? {}) },
      Ultra: { ...def.plans.Ultra, ...(store.pricing?.plans?.Ultra ?? {}) },
    },
  };
}

export async function adminSavePricingConfig(config: PlanPricingConfig): Promise<PlanPricingConfig> {
  const nowIso = new Date().toISOString();
  const clean: PlanPricingConfig = {
    comingSoon: config.comingSoon,
    updatedAt: nowIso,
    plans: {
      Max: {
        plan: 'Max',
        label: String(config.plans.Max.label || 'YuFA Max').slice(0, 60),
        durationDays: Math.max(1, Math.min(3650, Math.round(Number(config.plans.Max.durationDays || 30)))),
        basePriceIdr: Math.max(0, Math.round(Number(config.plans.Max.basePriceIdr || 0))),
        discountPercent: Math.max(0, Math.min(99, Math.round(Number(config.plans.Max.discountPercent || 0)))),
        visible: Boolean(config.plans.Max.visible),
        note: String(config.plans.Max.note || '').slice(0, 180),
      },
      Ultra: {
        plan: 'Ultra',
        label: String(config.plans.Ultra.label || 'YuFA Ultra').slice(0, 60),
        durationDays: Math.max(1, Math.min(3650, Math.round(Number(config.plans.Ultra.durationDays || 30)))),
        basePriceIdr: Math.max(0, Math.round(Number(config.plans.Ultra.basePriceIdr || 0))),
        discountPercent: Math.max(0, Math.min(99, Math.round(Number(config.plans.Ultra.discountPercent || 0)))),
        visible: Boolean(config.plans.Ultra.visible),
        note: String(config.plans.Ultra.note || '').slice(0, 180),
      },
    },
  };

  if (!isLocalFallbackActive()) {
    try {
      const db = getAdminFirestore();
      await db.collection('systemConfig').doc('billingPricing').set(clean);
      return clean;
    } catch (err) {
      if (!isFirestorePermissionOrCredError(err)) throw err;
      markFallback(err);
    }
  }

  return withMutex(async () => {
    const store = readLocalStore();
    store.pricing = clean;
    writeLocalStore(store);
    return clean;
  });
}

export async function listVouchers(): Promise<VoucherCodeRecord[]> {
  if (!isLocalFallbackActive()) {
    try {
      const db = getAdminFirestore();
      const snap = await db.collection('vouchers').get();
      return snap.docs
        .map((doc) => {
          const d = doc.data();
          return {
            code: String(d.code ?? doc.id).toUpperCase(),
            discountPercent: Math.max(1, Math.min(99, Number(d.discountPercent ?? 10))),
            applicablePlan: (d.applicablePlan === 'Max' || d.applicablePlan === 'Ultra'
              ? d.applicablePlan
              : 'all') as 'all' | 'Max' | 'Ultra',
            active: Boolean(d.active),
            note: typeof d.note === 'string' ? d.note : '',
            createdAt: toIsoOrNull(d.createdAt) ?? new Date().toISOString(),
          };
        })
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } catch (err) {
      if (!isFirestorePermissionOrCredError(err)) throw err;
      markFallback(err);
    }
  }

  const store = readLocalStore();
  return Object.values(store.vouchers ?? {}).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export async function adminUpsertVoucher(
  voucher: Omit<VoucherCodeRecord, 'createdAt'>
): Promise<VoucherCodeRecord> {
  const code = voucher.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);
  const record: VoucherCodeRecord = {
    code,
    discountPercent: Math.max(1, Math.min(99, Math.round(Number(voucher.discountPercent)))),
    applicablePlan: voucher.applicablePlan,
    active: Boolean(voucher.active),
    note: voucher.note.trim().slice(0, 120),
    createdAt: new Date().toISOString(),
  };

  if (!isLocalFallbackActive()) {
    try {
      const db = getAdminFirestore();
      await db.collection('vouchers').doc(code).set(record);
      return record;
    } catch (err) {
      if (!isFirestorePermissionOrCredError(err)) throw err;
      markFallback(err);
    }
  }

  return withMutex(async () => {
    const store = readLocalStore();
    store.vouchers = store.vouchers ?? {};
    store.vouchers[code] = record;
    writeLocalStore(store);
    return record;
  });
}

export async function adminDeleteVoucher(code: string): Promise<void> {
  const normalized = code.trim().toUpperCase();
  if (!isLocalFallbackActive()) {
    try {
      const db = getAdminFirestore();
      await db.collection('vouchers').doc(normalized).delete();
      return;
    } catch (err) {
      if (!isFirestorePermissionOrCredError(err)) throw err;
      markFallback(err);
    }
  }

  await withMutex(async () => {
    const store = readLocalStore();
    if (store.vouchers) {
      delete store.vouchers[normalized];
      writeLocalStore(store);
    }
  });
}

// === Upgrade Codes ===
export interface RedeemResult {
  ok: boolean;
  statusCode: number;
  errorType?: 'RATE_LIMITED' | 'NOT_FOUND' | 'ALREADY_USED' | 'REVOKED' | 'EXPIRED' | 'INVALID';
  message: string;
  plan?: PlanType;
  planExpiresAt?: string | null;
}

export async function redeemUpgradeCode(
  uid: string,
  email: string,
  rawCode: string
): Promise<RedeemResult> {
  const code = rawCode.trim().toUpperCase();
  if (code.length !== SERVER_CONFIG.REDEEM.codeLength || !/^[A-Z0-9]{8}$/.test(code)) {
    return {
      ok: false,
      statusCode: 400,
      errorType: 'INVALID',
      message: 'Format kode harus tepat 8 karakter huruf kapital dan angka.',
    };
  }

  const now = Date.now();
  const cutoff = now - SERVER_CONFIG.REDEEM.windowMs;

  if (!isLocalFallbackActive()) {
    try {
      const db = getAdminFirestore();
      const attemptRef = db.collection('redeemAttempts').doc(uid);
      const codeRef = db.collection('codes').doc(code);
      const userRef = db.collection('users').doc(uid);

      return await db.runTransaction(async (tx) => {
        const attemptSnap = await tx.get(attemptRef);
        const rawTs = attemptSnap.exists ? ((attemptSnap.data()?.timestamps as number[]) ?? []) : [];
        const recentAttempts = rawTs.filter((t) => typeof t === 'number' && t > cutoff);

        if (recentAttempts.length >= SERVER_CONFIG.REDEEM.maxFailedAttempts) {
          return {
            ok: false,
            statusCode: 429,
            errorType: 'RATE_LIMITED' as const,
            message:
              'Terlalu banyak percobaan kode yang salah. Silakan tunggu 15 menit sebelum mencoba lagi.',
          };
        }

        const codeSnap = await tx.get(codeRef);
        const recordFailure = () => {
          tx.set(attemptRef, {
            userId: uid,
            timestamps: [...recentAttempts, now],
            updatedAt: FieldValue.serverTimestamp(),
          });
        };

        if (!codeSnap.exists) {
          recordFailure();
          return {
            ok: false,
            statusCode: 404,
            errorType: 'NOT_FOUND' as const,
            message: 'Kode tidak ditemukan. Periksa kembali 8 karakter yang Anda masukkan.',
          };
        }

        const codeData = codeSnap.data() ?? {};
        if (codeData.status === 'used') {
          recordFailure();
          return {
            ok: false,
            statusCode: 409,
            errorType: 'ALREADY_USED' as const,
            message:
              'KODE SUDAH PERNAH DIGUNAKAN! Kode upgrade ini telah diklaim sebelumnya dan tidak dapat dipakai ulang.',
          };
        }

        if (codeData.status === 'revoked') {
          recordFailure();
          return {
            ok: false,
            statusCode: 403,
            errorType: 'REVOKED' as const,
            message: 'Kode ini telah dibatalkan oleh admin dan tidak lagi berlaku.',
          };
        }

        const deadlineIso = toIsoOrNull(codeData.redeemDeadline);
        if (deadlineIso && new Date(deadlineIso).getTime() <= now) {
          recordFailure();
          return {
            ok: false,
            statusCode: 410,
            errorType: 'EXPIRED' as const,
            message: 'Batas waktu penukaran kode ini sudah kedaluwarsa.',
          };
        }

        const plan: 'Max' | 'Ultra' = codeData.plan === 'Ultra' ? 'Ultra' : 'Max';
        const durationDays = Number(codeData.durationDays || 30);
        const expiresAt = new Date(now + durationDays * 24 * 60 * 60 * 1000);

        tx.update(codeRef, {
          status: 'used',
          usedByUid: uid,
          usedByEmail: email,
          usedAt: FieldValue.serverTimestamp(),
        });

        tx.set(
          userRef,
          {
            uid,
            ...(email ? { email } : {}),
            plan,
            planExpiresAt: Timestamp.fromDate(expiresAt),
            planCancelledPendingExpiry: false,
            planCancelledAt: null,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );

        return {
          ok: true,
          statusCode: 200,
          message: `Berhasil! Akun Anda kini aktif pada paket ${plan} selama ${durationDays} hari.`,
          plan,
          planExpiresAt: expiresAt.toISOString(),
        };
      });
    } catch (err) {
      if (!isFirestorePermissionOrCredError(err)) throw err;
      markFallback(err);
    }
  }

  return withMutex(async () => {
    const store = readLocalStore();
    const attemptRec = store.redeemAttempts[uid] ?? {
      userId: uid,
      timestamps: [],
      updatedAt: new Date().toISOString(),
    };
    const recent = attemptRec.timestamps.filter((t) => t > cutoff);

    if (recent.length >= SERVER_CONFIG.REDEEM.maxFailedAttempts) {
      return {
        ok: false,
        statusCode: 429,
        errorType: 'RATE_LIMITED',
        message:
          'Terlalu banyak percobaan kode yang salah. Silakan tunggu 15 menit sebelum mencoba lagi.',
      };
    }

    const recordFailure = () => {
      store.redeemAttempts[uid] = {
        userId: uid,
        timestamps: [...recent, now],
        updatedAt: new Date().toISOString(),
      };
      writeLocalStore(store);
    };

    const codeRec = store.codes[code];
    if (!codeRec) {
      recordFailure();
      return {
        ok: false,
        statusCode: 404,
        errorType: 'NOT_FOUND',
        message: 'Kode tidak ditemukan. Periksa kembali 8 karakter yang Anda masukkan.',
      };
    }

    if (codeRec.status === 'used') {
      recordFailure();
      return {
        ok: false,
        statusCode: 409,
        errorType: 'ALREADY_USED',
        message:
          'KODE SUDAH PERNAH DIGUNAKAN! Kode upgrade ini telah diklaim sebelumnya dan tidak dapat dipakai ulang.',
      };
    }

    if (codeRec.status === 'revoked') {
      recordFailure();
      return {
        ok: false,
        statusCode: 403,
        errorType: 'REVOKED',
        message: 'Kode ini telah dibatalkan oleh admin dan tidak lagi berlaku.',
      };
    }

    if (codeRec.redeemDeadline && new Date(codeRec.redeemDeadline).getTime() <= now) {
      recordFailure();
      return {
        ok: false,
        statusCode: 410,
        errorType: 'EXPIRED',
        message: 'Batas waktu penukaran kode ini sudah kedaluwarsa.',
      };
    }

    const expiresAt = new Date(now + codeRec.durationDays * 24 * 60 * 60 * 1000).toISOString();
    codeRec.status = 'used';
    codeRec.usedByUid = uid;
    codeRec.usedByEmail = email;
    codeRec.usedAt = new Date().toISOString();
    store.codes[code] = codeRec;

    const u = store.users[uid] ?? normalizeUserRecordFields({}, uid, email);
    u.plan = codeRec.plan;
    u.planExpiresAt = expiresAt;
    u.planCancelledPendingExpiry = false;
    u.planCancelledAt = null;
    u.updatedAt = new Date().toISOString();
    store.users[uid] = u;
    writeLocalStore(store);

    return {
      ok: true,
      statusCode: 200,
      message: `Berhasil! Akun Anda kini aktif pada paket ${codeRec.plan} selama ${codeRec.durationDays} hari.`,
      plan: codeRec.plan,
      planExpiresAt: expiresAt,
    };
  });
}

function generateCryptoCode(): string {
  const chars = SERVER_CONFIG.REDEEM.charset;
  const len = SERVER_CONFIG.REDEEM.codeLength;
  let out = '';
  for (let i = 0; i < len; i++) {
    out += chars[crypto.randomInt(0, chars.length)];
  }
  return out;
}

export async function adminGenerateCodes(params: {
  plan: 'Max' | 'Ultra';
  durationDays: number;
  count: number;
  note: string;
  redeemDeadline: string | null;
  createdBy: string;
}): Promise<UpgradeCodeRecord[]> {
  const created: UpgradeCodeRecord[] = [];
  const deadlineDate = params.redeemDeadline ? new Date(params.redeemDeadline) : null;

  if (!isLocalFallbackActive()) {
    try {
      const db = getAdminFirestore();
      const batch = db.batch();
      const usedSet = new Set<string>();

      while (created.length < params.count) {
        const candidate = generateCryptoCode();
        if (usedSet.has(candidate)) continue;
        const existingSnap = await db.collection('codes').doc(candidate).get();
        if (existingSnap.exists) continue;
        usedSet.add(candidate);

        const nowIso = new Date().toISOString();
        const rec: UpgradeCodeRecord = {
          code: candidate,
          plan: params.plan,
          durationDays: params.durationDays,
          status: 'available',
          note: params.note,
          redeemDeadline: deadlineDate ? deadlineDate.toISOString() : null,
          createdBy: params.createdBy,
          createdAt: nowIso,
          usedByUid: null,
          usedByEmail: null,
          usedAt: null,
        };
        batch.set(db.collection('codes').doc(candidate), {
          ...rec,
          redeemDeadline: deadlineDate ? Timestamp.fromDate(deadlineDate) : null,
          createdAt: FieldValue.serverTimestamp(),
        });
        created.push(rec);
      }

      await batch.commit();
      return created;
    } catch (err) {
      if (!isFirestorePermissionOrCredError(err)) throw err;
      markFallback(err);
    }
  }

  return withMutex(async () => {
    const store = readLocalStore();
    while (created.length < params.count) {
      const candidate = generateCryptoCode();
      if (store.codes[candidate]) continue;
      const rec: UpgradeCodeRecord = {
        code: candidate,
        plan: params.plan,
        durationDays: params.durationDays,
        status: 'available',
        note: params.note,
        redeemDeadline: deadlineDate ? deadlineDate.toISOString() : null,
        createdBy: params.createdBy,
        createdAt: new Date().toISOString(),
        usedByUid: null,
        usedByEmail: null,
        usedAt: null,
      };
      store.codes[candidate] = rec;
      created.push(rec);
    }
    writeLocalStore(store);
    return created;
  });
}

export async function adminListCodes(filters: {
  plan?: string;
  status?: string;
  q?: string;
}): Promise<UpgradeCodeRecord[]> {
  let rows: UpgradeCodeRecord[] = [];

  if (!isLocalFallbackActive()) {
    try {
      const db = getAdminFirestore();
      const snap = await db.collection('codes').get();
      rows = snap.docs
        .map((doc) => {
          const d = doc.data();
          return {
            code: String(d.code ?? doc.id),
            plan: (d.plan === 'Ultra' ? 'Ultra' : 'Max') as 'Max' | 'Ultra',
            durationDays: Number(d.durationDays ?? 30),
            status: (d.status === 'used' || d.status === 'revoked' ? d.status : 'available') as CodeStatus,
            note: typeof d.note === 'string' ? d.note : '',
            redeemDeadline: toIsoOrNull(d.redeemDeadline),
            createdBy: typeof d.createdBy === 'string' ? d.createdBy : '',
            createdAt: toIsoOrNull(d.createdAt) ?? toIsoOrNull(d.usedAt) ?? new Date(0).toISOString(),
            usedByUid: typeof d.usedByUid === 'string' ? d.usedByUid : null,
            usedByEmail: typeof d.usedByEmail === 'string' ? d.usedByEmail : null,
            usedAt: toIsoOrNull(d.usedAt),
          };
        })
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } catch (err) {
      if (!isFirestorePermissionOrCredError(err)) throw err;
      markFallback(err);
    }
  }

  if (isLocalFallbackActive()) {
    const store = readLocalStore();
    rows = Object.values(store.codes).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  return rows.filter((r) => {
    if (filters.plan && filters.plan !== 'all' && r.plan !== filters.plan) return false;
    if (filters.status && filters.status !== 'all' && r.status !== filters.status) return false;
    if (filters.q) {
      const q = filters.q.trim().toLowerCase();
      const match =
        r.code.toLowerCase().includes(q) ||
        r.note.toLowerCase().includes(q) ||
        (r.usedByEmail ?? '').toLowerCase().includes(q);
      if (!match) return false;
    }
    return true;
  });
}

export async function adminUpdateCodeStatus(
  code: string,
  status: 'available' | 'revoked'
): Promise<UpgradeCodeRecord | null> {
  const normalized = code.trim().toUpperCase();

  if (!isLocalFallbackActive()) {
    try {
      const db = getAdminFirestore();
      const ref = db.collection('codes').doc(normalized);
      const snap = await ref.get();
      if (!snap.exists) return null;

      const patch: Record<string, unknown> = { status };
      if (status === 'available') {
        patch.usedByUid = null;
        patch.usedByEmail = null;
        patch.usedAt = null;
      }
      await ref.update(patch);
      const updated = (await ref.get()).data() ?? {};
      return {
        code: normalized,
        plan: updated.plan === 'Ultra' ? 'Ultra' : 'Max',
        durationDays: Number(updated.durationDays ?? 30),
        status,
        note: typeof updated.note === 'string' ? updated.note : '',
        redeemDeadline: toIsoOrNull(updated.redeemDeadline),
        createdBy: typeof updated.createdBy === 'string' ? updated.createdBy : '',
        createdAt: toIsoOrNull(updated.createdAt) ?? new Date().toISOString(),
        usedByUid: typeof updated.usedByUid === 'string' ? updated.usedByUid : null,
        usedByEmail: typeof updated.usedByEmail === 'string' ? updated.usedByEmail : null,
        usedAt: toIsoOrNull(updated.usedAt),
      };
    } catch (err) {
      if (!isFirestorePermissionOrCredError(err)) throw err;
      markFallback(err);
    }
  }

  return withMutex(async () => {
    const store = readLocalStore();
    const rec = store.codes[normalized];
    if (!rec) return null;
    rec.status = status;
    if (status === 'available') {
      rec.usedByUid = null;
      rec.usedByEmail = null;
      rec.usedAt = null;
    }
    store.codes[normalized] = rec;
    writeLocalStore(store);
    return rec;
  });
}

export async function adminSearchUsersByEmail(emailQuery: string): Promise<ServerUserRecord[]> {
  const q = emailQuery.trim().toLowerCase();
  const planWeight: Record<PlanType, number> = { Ultra: 3, Max: 2, Basic: 1 };

  const normalizeAndSort = (list: ServerUserRecord[]): ServerUserRecord[] =>
    list
      .filter((u) => {
        if (!q) return true;
        return (
          u.email.toLowerCase().includes(q) ||
          u.nickname.toLowerCase().includes(q) ||
          (u.fullName ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const diff = planWeight[b.plan] - planWeight[a.plan];
        if (diff !== 0) return diff;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });

  if (!isLocalFallbackActive()) {
    try {
      const db = getAdminFirestore();
      const snap = await db.collection('users').limit(1000).get();
      const all = snap.docs.map((doc) => {
        const d = doc.data();
        return normalizeUserRecordFields(d, String(d.uid ?? doc.id), typeof d.email === 'string' ? d.email : '');
      });
      return normalizeAndSort(all);
    } catch (err) {
      if (!isFirestorePermissionOrCredError(err)) throw err;
      markFallback(err);
    }
  }

  const store = readLocalStore();
  return normalizeAndSort(
    Object.values(store.users).map((u) =>
      normalizeUserRecordFields(u as unknown as Record<string, unknown>, u.uid, u.email)
    )
  );
}

export async function adminLookupUserByExactEmail(email: string): Promise<ServerUserRecord | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;
  const all = await adminSearchUsersByEmail(normalized);
  return all.find((u) => u.email.trim().toLowerCase() === normalized) ?? null;
}

export async function adminExtendUserPlan(
  uid: string,
  addDays: number,
  targetPlan?: 'Max' | 'Ultra'
): Promise<ServerUserRecord | null> {
  const now = Date.now();

  if (!isLocalFallbackActive()) {
    try {
      const db = getAdminFirestore();
      const ref = db.collection('users').doc(uid);
      const snap = await ref.get();
      if (!snap.exists) return null;
      const d = snap.data() ?? {};
      const currentPlan: PlanType =
        d.plan === 'Max' || d.plan === 'Ultra' ? d.plan : 'Basic';
      const nextPlan: PlanType =
        targetPlan ?? (currentPlan === 'Basic' ? 'Max' : currentPlan);
      const currentExpIso = toIsoOrNull(d.planExpiresAt);
      const baseMs =
        currentExpIso && new Date(currentExpIso).getTime() > now
          ? new Date(currentExpIso).getTime()
          : now;
      const nextExp = new Date(baseMs + addDays * 24 * 60 * 60 * 1000);

      await ref.update({
        plan: nextPlan,
        planExpiresAt: Timestamp.fromDate(nextExp),
        planCancelledPendingExpiry: false,
        planCancelledAt: null,
        updatedAt: FieldValue.serverTimestamp(),
      });

      const updated = (await ref.get()).data() ?? {};
      return normalizeUserRecordFields(updated, uid, String(updated.email ?? ''));
    } catch (err) {
      if (!isFirestorePermissionOrCredError(err)) throw err;
      markFallback(err);
    }
  }

  return withMutex(async () => {
    const store = readLocalStore();
    const u = store.users[uid];
    if (!u) return null;
    const nextPlan: PlanType = targetPlan ?? (u.plan === 'Basic' ? 'Max' : u.plan);
    const baseMs =
      u.planExpiresAt && new Date(u.planExpiresAt).getTime() > now
        ? new Date(u.planExpiresAt).getTime()
        : now;
    const nextExp = new Date(baseMs + addDays * 24 * 60 * 60 * 1000).toISOString();
    u.plan = nextPlan;
    u.planExpiresAt = nextExp;
    u.planCancelledPendingExpiry = false;
    u.planCancelledAt = null;
    u.updatedAt = new Date().toISOString();
    store.users[uid] = u;
    writeLocalStore(store);
    return u;
  });
}

export async function adminCancelUserPlan(uid: string): Promise<ServerUserRecord | null> {
  if (!isLocalFallbackActive()) {
    try {
      const db = getAdminFirestore();
      const ref = db.collection('users').doc(uid);
      const snap = await ref.get();
      if (!snap.exists) return null;
      await ref.update({
        plan: 'Basic',
        planExpiresAt: null,
        planCancelledPendingExpiry: false,
        planCancelledAt: null,
        updatedAt: FieldValue.serverTimestamp(),
      });
      const updated = (await ref.get()).data() ?? {};
      return normalizeUserRecordFields(updated, uid, String(updated.email ?? ''));
    } catch (err) {
      if (!isFirestorePermissionOrCredError(err)) throw err;
      markFallback(err);
    }
  }

  return withMutex(async () => {
    const store = readLocalStore();
    const u = store.users[uid];
    if (!u) return null;
    u.plan = 'Basic';
    u.planExpiresAt = null;
    u.planCancelledPendingExpiry = false;
    u.planCancelledAt = null;
    u.updatedAt = new Date().toISOString();
    store.users[uid] = u;
    writeLocalStore(store);
    return u;
  });
}

// === Account Deletion Requests (requires Admin ACC) ===
export async function getUserDeletionRequest(uid: string): Promise<DeletionRequestRecord | null> {
  if (!isLocalFallbackActive()) {
    try {
      const db = getAdminFirestore();
      const snap = await db.collection('deletionRequests').doc(uid).get();
      if (!snap.exists) return null;
      const d = snap.data() ?? {};
      return {
        uid,
        email: typeof d.email === 'string' ? d.email : '',
        nickname: typeof d.nickname === 'string' ? d.nickname : '',
        status: (d.status === 'approved' || d.status === 'rejected'
          ? d.status
          : 'pending') as DeletionRequestStatus,
        requestedAt: toIsoOrNull(d.requestedAt) ?? new Date().toISOString(),
        reviewedAt: toIsoOrNull(d.reviewedAt),
        reviewedBy: typeof d.reviewedBy === 'string' ? d.reviewedBy : null,
      };
    } catch (err) {
      if (!isFirestorePermissionOrCredError(err)) throw err;
      markFallback(err);
    }
  }

  return withMutex(async () => {
    const store = readLocalStore();
    return store.deletionRequests[uid] ?? null;
  });
}

export async function submitAccountDeletionRequest(
  uid: string,
  email: string,
  nickname: string
): Promise<DeletionRequestRecord> {
  const existing = await getUserDeletionRequest(uid);
  if (existing && (existing.status === 'pending' || existing.status === 'approved')) {
    return existing;
  }

  const nowIso = new Date().toISOString();
  const record: DeletionRequestRecord = {
    uid,
    email,
    nickname,
    status: 'pending',
    requestedAt: nowIso,
    reviewedAt: null,
    reviewedBy: null,
  };

  if (!isLocalFallbackActive()) {
    try {
      const db = getAdminFirestore();
      await db.collection('deletionRequests').doc(uid).set({
        uid,
        email,
        nickname,
        status: 'pending',
        requestedAt: FieldValue.serverTimestamp(),
        reviewedAt: null,
        reviewedBy: null,
      });
      return record;
    } catch (err) {
      if (!isFirestorePermissionOrCredError(err)) throw err;
      markFallback(err);
    }
  }

  return withMutex(async () => {
    const store = readLocalStore();
    store.deletionRequests[uid] = record;
    writeLocalStore(store);
    return record;
  });
}

export async function cancelAccountDeletionRequest(uid: string): Promise<void> {
  if (!isLocalFallbackActive()) {
    try {
      const db = getAdminFirestore();
      await db.collection('deletionRequests').doc(uid).delete();
      return;
    } catch (err) {
      if (!isFirestorePermissionOrCredError(err)) throw err;
      markFallback(err);
    }
  }

  await withMutex(async () => {
    const store = readLocalStore();
    delete store.deletionRequests[uid];
    writeLocalStore(store);
  });
}

export async function adminListDeletionRequests(): Promise<DeletionRequestRecord[]> {
  let rows: DeletionRequestRecord[] = [];

  if (!isLocalFallbackActive()) {
    try {
      const db = getAdminFirestore();
      const snap = await db.collection('deletionRequests').limit(200).get();
      rows = snap.docs.map((doc) => {
        const d = doc.data();
        return {
          uid: String(d.uid ?? doc.id),
          email: typeof d.email === 'string' ? d.email : '',
          nickname: typeof d.nickname === 'string' ? d.nickname : '',
          status: (d.status === 'approved' || d.status === 'rejected'
            ? d.status
            : 'pending') as DeletionRequestStatus,
          requestedAt: toIsoOrNull(d.requestedAt) ?? new Date().toISOString(),
          reviewedAt: toIsoOrNull(d.reviewedAt),
          reviewedBy: typeof d.reviewedBy === 'string' ? d.reviewedBy : null,
        };
      });
    } catch (err) {
      if (!isFirestorePermissionOrCredError(err)) throw err;
      markFallback(err);
    }
  }

  if (isLocalFallbackActive()) {
    const store = readLocalStore();
    rows = Object.values(store.deletionRequests);
  }

  const orderWeight: Record<DeletionRequestStatus, number> = {
    pending: 0,
    approved: 1,
    rejected: 2,
  };
  return rows.sort((a, b) => {
    const diff = orderWeight[a.status] - orderWeight[b.status];
    if (diff !== 0) return diff;
    return new Date(b.requestedAt).getTime() - new Date(a.requestedAt).getTime();
  });
}

export async function adminReviewDeletionRequest(
  uid: string,
  decision: 'approved' | 'rejected',
  adminEmail: string
): Promise<DeletionRequestRecord | null> {
  if (!isLocalFallbackActive()) {
    try {
      const db = getAdminFirestore();
      const ref = db.collection('deletionRequests').doc(uid);
      const snap = await ref.get();
      if (!snap.exists) return null;
      const d = snap.data() ?? {};
      await ref.update({
        status: decision,
        reviewedAt: FieldValue.serverTimestamp(),
        reviewedBy: adminEmail,
      });
      return {
        uid,
        email: typeof d.email === 'string' ? d.email : '',
        nickname: typeof d.nickname === 'string' ? d.nickname : '',
        status: decision,
        requestedAt: toIsoOrNull(d.requestedAt) ?? new Date().toISOString(),
        reviewedAt: new Date().toISOString(),
        reviewedBy: adminEmail,
      };
    } catch (err) {
      if (!isFirestorePermissionOrCredError(err)) throw err;
      markFallback(err);
    }
  }

  return withMutex(async () => {
    const store = readLocalStore();
    const rec = store.deletionRequests[uid];
    if (!rec) return null;
    rec.status = decision;
    rec.reviewedAt = new Date().toISOString();
    rec.reviewedBy = adminEmail;
    store.deletionRequests[uid] = rec;
    writeLocalStore(store);
    return rec;
  });
}

export async function executeApprovedAccountDeletion(
  uid: string
): Promise<{ ok: boolean; error?: string }> {
  const req = await getUserDeletionRequest(uid);
  if (!req || req.status !== 'approved') {
    return {
      ok: false,
      error: 'Penghapusan akun belum mendapatkan persetujuan (ACC) dari admin.',
    };
  }

  if (!isLocalFallbackActive()) {
    try {
      const db = getAdminFirestore();
      await db.collection('deletionRequests').doc(uid).delete();
      await db.collection('users').doc(uid).delete().catch(() => undefined);
      return { ok: true };
    } catch (err) {
      if (!isFirestorePermissionOrCredError(err)) throw err;
      markFallback(err);
    }
  }

  await withMutex(async () => {
    const store = readLocalStore();
    delete store.users[uid];
    delete store.deletionRequests[uid];
    for (const key of Object.keys(store.usage)) {
      if (key.startsWith(`${uid}_`)) {
        delete store.usage[key];
      }
    }
    delete store.redeemAttempts[uid];
    writeLocalStore(store);
  });

  return { ok: true };
}
