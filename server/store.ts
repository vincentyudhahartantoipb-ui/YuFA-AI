import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { SERVER_CONFIG, type AiLevelId, type PlanType } from './config.ts';
import { getAdminFirestore } from './firebaseAdmin.ts';

export interface ServerUserRecord {
  uid: string;
  email: string;
  nickname: string;
  birthDate: string;
  gender: string;
  personality: string;
  plan: PlanType;
  planExpiresAt: string | null; // ISO string or null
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

function readLocalStore(): LocalStoreSchema {
  try {
    if (!fs.existsSync(LOCAL_STORE_PATH)) {
      return { users: {}, usage: {}, codes: {}, redeemAttempts: {}, deletionRequests: {} };
    }
    const raw = fs.readFileSync(LOCAL_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LocalStoreSchema>;
    return {
      users: parsed.users ?? {},
      usage: parsed.usage ?? {},
      codes: parsed.codes ?? {},
      redeemAttempts: parsed.redeemAttempts ?? {},
      deletionRequests: parsed.deletionRequests ?? {},
    };
  } catch {
    return { users: {}, usage: {}, codes: {}, redeemAttempts: {}, deletionRequests: {} };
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
  // Asia/Jakarta is UTC+07:00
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
        return {
          uid,
          email,
          nickname: '',
          birthDate: '',
          gender: '',
          personality: '',
          plan: 'Basic',
          planExpiresAt: null,
          updatedAt: new Date().toISOString(),
        };
      }
      const d = snap.data() ?? {};
      let plan: PlanType = d.plan === 'Max' || d.plan === 'Ultra' ? d.plan : 'Basic';
      let planExpiresAt = toIsoOrNull(d.planExpiresAt);

      if (plan !== 'Basic' && planExpiresAt) {
        const expMs = new Date(planExpiresAt).getTime();
        if (Number.isFinite(expMs) && expMs <= now) {
          plan = 'Basic';
          planExpiresAt = null;
          await userRef.update({
            plan: 'Basic',
            planExpiresAt: null,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
      }

      if (email && !d.email) {
        await userRef.update({ email }).catch(() => undefined);
      }

      return {
        uid,
        email: typeof d.email === 'string' && d.email ? d.email : email,
        nickname: typeof d.nickname === 'string' ? d.nickname : '',
        birthDate: typeof d.birthDate === 'string' ? d.birthDate : '',
        gender: typeof d.gender === 'string' ? d.gender : '',
        personality: typeof d.personality === 'string' ? d.personality : '',
        plan,
        planExpiresAt,
        updatedAt: toIsoOrNull(d.updatedAt) ?? new Date().toISOString(),
      };
    } catch (err) {
      if (!isFirestorePermissionOrCredError(err)) throw err;
      markFallback(err);
    }
  }

  return withMutex(async () => {
    const store = readLocalStore();
    const existing = store.users[uid];
    if (!existing) {
      const created: ServerUserRecord = {
        uid,
        email,
        nickname: '',
        birthDate: '',
        gender: '',
        personality: '',
        plan: 'Basic',
        planExpiresAt: null,
        updatedAt: new Date().toISOString(),
      };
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
        existing.updatedAt = new Date().toISOString();
        changed = true;
      }
    }
    if (changed) {
      store.users[uid] = existing;
      writeLocalStore(store);
    }
    return existing;
  });
}

export async function syncUserProfileMetadata(
  uid: string,
  email: string,
  profile: { nickname: string; birthDate: string; gender: string; personality: string }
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
        if (profile.nickname && !existingData.nickname) patch.nickname = profile.nickname;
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
          nickname: profile.nickname,
          birthDate: profile.birthDate,
          gender: profile.gender,
          personality: profile.personality,
          plan: 'Basic',
          planExpiresAt: null,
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
    const existing = store.users[uid] ?? {
      uid,
      email,
      nickname: '',
      birthDate: '',
      gender: '',
      personality: '',
      plan: 'Basic' as PlanType,
      planExpiresAt: null,
      updatedAt: new Date().toISOString(),
    };
    store.users[uid] = {
      ...existing,
      email: email || existing.email,
      nickname: profile.nickname,
      birthDate: profile.birthDate,
      gender: profile.gender,
      personality: profile.personality,
      updatedAt: new Date().toISOString(),
    };
    writeLocalStore(store);
  });
}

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

export async function cancelOwnPlan(uid: string): Promise<void> {
  if (!isLocalFallbackActive()) {
    try {
      const db = getAdminFirestore();
      await db.collection('users').doc(uid).set(
        {
          plan: 'Basic',
          planExpiresAt: null,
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
    if (store.users[uid]) {
      store.users[uid].plan = 'Basic';
      store.users[uid].planExpiresAt = null;
      store.users[uid].updatedAt = new Date().toISOString();
      writeLocalStore(store);
    }
  });
}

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

    const u = store.users[uid] ?? {
      uid,
      email,
      nickname: '',
      birthDate: '',
      gender: '',
      personality: '',
      plan: 'Basic',
      planExpiresAt: null,
      updatedAt: new Date().toISOString(),
    };
    u.plan = codeRec.plan;
    u.planExpiresAt = expiresAt;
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
  const now = Date.now();
  const planWeight: Record<PlanType, number> = { Ultra: 3, Max: 2, Basic: 1 };

  const normalizeAndSort = (list: ServerUserRecord[]): ServerUserRecord[] =>
    list
      .map((u) => {
        if (u.plan !== 'Basic' && u.planExpiresAt) {
          const expMs = new Date(u.planExpiresAt).getTime();
          if (Number.isFinite(expMs) && expMs <= now) {
            return { ...u, plan: 'Basic' as PlanType, planExpiresAt: null };
          }
        }
        return u;
      })
      .filter((u) => {
        if (!q) return true;
        return u.email.toLowerCase().includes(q) || u.nickname.toLowerCase().includes(q);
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
        return {
          uid: String(d.uid ?? doc.id),
          email: typeof d.email === 'string' ? d.email : '',
          nickname: typeof d.nickname === 'string' ? d.nickname : '',
          birthDate: typeof d.birthDate === 'string' ? d.birthDate : '',
          gender: typeof d.gender === 'string' ? d.gender : '',
          personality: typeof d.personality === 'string' ? d.personality : '',
          plan: (d.plan === 'Max' || d.plan === 'Ultra' ? d.plan : 'Basic') as PlanType,
          planExpiresAt: toIsoOrNull(d.planExpiresAt),
          updatedAt: toIsoOrNull(d.updatedAt) ?? new Date(0).toISOString(),
        };
      });
      return normalizeAndSort(all);
    } catch (err) {
      if (!isFirestorePermissionOrCredError(err)) throw err;
      markFallback(err);
    }
  }

  const store = readLocalStore();
  return normalizeAndSort(Object.values(store.users));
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
        updatedAt: FieldValue.serverTimestamp(),
      });

      return {
        uid,
        email: typeof d.email === 'string' ? d.email : '',
        nickname: typeof d.nickname === 'string' ? d.nickname : '',
        birthDate: typeof d.birthDate === 'string' ? d.birthDate : '',
        gender: typeof d.gender === 'string' ? d.gender : '',
        personality: typeof d.personality === 'string' ? d.personality : '',
        plan: nextPlan,
        planExpiresAt: nextExp.toISOString(),
        updatedAt: new Date().toISOString(),
      };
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
      const d = snap.data() ?? {};
      await ref.update({
        plan: 'Basic',
        planExpiresAt: null,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return {
        uid,
        email: typeof d.email === 'string' ? d.email : '',
        nickname: typeof d.nickname === 'string' ? d.nickname : '',
        birthDate: typeof d.birthDate === 'string' ? d.birthDate : '',
        gender: typeof d.gender === 'string' ? d.gender : '',
        personality: typeof d.personality === 'string' ? d.personality : '',
        plan: 'Basic',
        planExpiresAt: null,
        updatedAt: new Date().toISOString(),
      };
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

