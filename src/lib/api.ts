import { auth } from './firebase';
import type {
  AdaptationLevel,
  AdaptationStyle,
  AdminCodeRecord,
  AdminUserSummary,
  AiLevelId,
  AiMode,
  AppLanguage,
  BanInfo,
  ChatProject,
  DeletionRequestRecord,
  MemoryItem,
  PlanPricingConfig,
  ReflectionSummary,
  RestReminderSettings,
  ServerAccountStatus,
  SourceLink,
  ThemePreference,
  UsageCounts,
  VoucherCodeRecord,
} from '../types';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) throw new Error('Pengguna belum masuk.');
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

export class TransientServerError extends Error {
  constructor(message = 'Server sedang memuat atau memulai ulang. Silakan coba lagi sebentar.') {
    super(message);
    this.name = 'TransientServerError';
  }
}

export class AccountBannedError extends Error {
  banInfo: BanInfo;
  constructor(message: string, banInfo: BanInfo) {
    super(message);
    this.name = 'AccountBannedError';
    this.banInfo = banInfo;
  }
}

export function isTransientServerError(err: unknown): boolean {
  if (err instanceof TransientServerError) return true;
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('memulai ulang') ||
    msg.includes('Failed to fetch') ||
    msg.includes('NetworkError') ||
    msg.includes('Load failed') ||
    msg.includes('ECONNREFUSED')
  );
}

async function parseJsonSafe<T>(res: Response, fallbackError: string): Promise<T> {
  const raw = await res.text();
  const trimmed = raw.trim();
  const contentType = res.headers.get('content-type') ?? '';
  const isTransientStatus = res.status === 502 || res.status === 503 || res.status === 504;

  if (isTransientStatus || trimmed.startsWith('<')) {
    throw new TransientServerError();
  }
  if (!trimmed) {
    if (!res.ok) {
      if (res.status >= 500) throw new TransientServerError();
      throw new Error(fallbackError);
    }
    return {} as T;
  }
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    if (res.status >= 500 && !contentType.includes('application/json')) {
      throw new TransientServerError();
    }
    throw new Error(fallbackError);
  }
  if (!res.ok) {
    const errMsg = typeof parsed.error === 'string' ? parsed.error : fallbackError;
    if (
      parsed.banInfo &&
      typeof parsed.banInfo === 'object' &&
      typeof (parsed.banInfo as { bannedUntil?: unknown }).bannedUntil === 'string'
    ) {
      throw new AccountBannedError(errMsg, parsed.banInfo as BanInfo);
    }
    throw new Error(errMsg);
  }
  return parsed as T;
}

const SERVER_ACCOUNT_RETRY_DELAYS_MS = [500, 1000, 1500, 2000, 2500, 3000];
let inFlightAccountFetch: Promise<ServerAccountStatus> | null = null;

async function fetchServerAccountWithRetry(): Promise<ServerAccountStatus> {
  let lastErr: unknown;
  const maxAttempts = SERVER_ACCOUNT_RETRY_DELAYS_MS.length + 1;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/me', { headers, cache: 'no-store' });
      return await parseJsonSafe<ServerAccountStatus>(res, 'Gagal memuat status akun.');
    } catch (err) {
      lastErr = err;
      if (attempt < SERVER_ACCOUNT_RETRY_DELAYS_MS.length && isTransientServerError(err)) {
        await new Promise((r) => setTimeout(r, SERVER_ACCOUNT_RETRY_DELAYS_MS[attempt]));
        continue;
      }
      throw err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Gagal memuat status akun.');
}

export async function fetchServerAccount(): Promise<ServerAccountStatus> {
  if (inFlightAccountFetch) {
    return inFlightAccountFetch;
  }
  inFlightAccountFetch = fetchServerAccountWithRetry().finally(() => {
    inFlightAccountFetch = null;
  });
  return inFlightAccountFetch;
}

export async function syncProfileToServer(payload: {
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
}): Promise<void> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/profile/sync', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  await parseJsonSafe(res, 'Gagal menyinkronkan profil.');
}

export async function updateChatLockApi(payload: {
  enabled: boolean;
  newCode?: string;
  currentCode?: string;
}): Promise<{ ok: boolean; chatLockEnabled: boolean }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/security/chat-lock', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return parseJsonSafe<{ ok: boolean; chatLockEnabled: boolean }>(
    res,
    'Gagal memperbarui pengaturan Kunci Chat.'
  );
}

export async function verifyChatLockApi(code: string): Promise<{ ok: boolean }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/security/chat-lock/verify', {
    method: 'POST',
    headers,
    body: JSON.stringify({ code }),
  });
  return parseJsonSafe<{ ok: boolean }>(res, 'Kode kunci chat salah.');
}

export async function deleteMemoryItemApi(id?: string): Promise<MemoryItem[]> {
  const headers = await getAuthHeaders();
  const url = id ? `/api/memory/${encodeURIComponent(id)}` : '/api/memory';
  const res = await fetch(url, { method: 'DELETE', headers });
  const data = await parseJsonSafe<{ memories: MemoryItem[] }>(res, 'Gagal menghapus memori.');
  return data.memories ?? [];
}

export async function clearReflectionApi(): Promise<ReflectionSummary> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/reflection/clear', { method: 'POST', headers });
  const data = await parseJsonSafe<{ reflection30d: ReflectionSummary }>(
    res,
    'Gagal membersihkan ringkasan refleksi.'
  );
  return data.reflection30d;
}

export async function createProjectApi(name: string): Promise<{
  project: ChatProject;
  projects: ChatProject[];
  chatProjectMap: Record<string, string>;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/projects', {
    method: 'POST',
    headers,
    body: JSON.stringify({ name }),
  });
  return parseJsonSafe(res, 'Gagal membuat folder proyek.');
}

export async function renameProjectApi(
  id: string,
  name: string
): Promise<{ projects: ChatProject[]; chatProjectMap: Record<string, string> }> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/projects/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ name }),
  });
  return parseJsonSafe(res, 'Gagal mengganti nama proyek.');
}

export async function deleteProjectApi(
  id: string
): Promise<{ projects: ChatProject[]; chatProjectMap: Record<string, string> }> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/projects/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers,
  });
  return parseJsonSafe(res, 'Gagal menghapus folder proyek.');
}

export async function assignChatProjectApi(
  chatId: string,
  projectId: string | null
): Promise<{ projects: ChatProject[]; chatProjectMap: Record<string, string> }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/projects/assign', {
    method: 'PUT',
    headers,
    body: JSON.stringify({ chatId, projectId }),
  });
  return parseJsonSafe(res, 'Gagal memindahkan chat ke proyek.');
}

export async function fetchBillingCatalogApi(): Promise<PlanPricingConfig> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/billing/catalog', { headers, cache: 'no-store' });
  const data = await parseJsonSafe<{ pricing: PlanPricingConfig }>(
    res,
    'Gagal memuat informasi harga paket.'
  );
  return data.pricing;
}

export async function previewVoucherApi(
  code: string,
  plan: 'Max' | 'Ultra'
): Promise<{
  voucher: VoucherCodeRecord;
  basePriceIdr: number;
  afterPlanDiscount: number;
  finalPriceIdr: number;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/billing/voucher/preview', {
    method: 'POST',
    headers,
    body: JSON.stringify({ code, plan }),
  });
  return parseJsonSafe(res, 'Gagal memverifikasi kode voucher.');
}

export interface StreamChatHandlers {
  onDelta: (chunk: string) => void;
  onDone: (payload: { sources: SourceLink[]; usageToday?: UsageCounts }) => Promise<void> | void;
  onError: (message: string) => void;
  onBanned?: (banInfo: BanInfo, message: string) => void;
}

export async function streamChatCompletion(
  payload: {
    messages: Array<{ role: 'user' | 'assistant'; content: string }>;
    mode: AiMode;
    level: AiLevelId;
    language?: AppLanguage;
    isTemporary?: boolean;
    profileHint?: {
      nickname: string;
      fullName?: string;
      birthDate: string;
      personality: string;
      adaptationEnabled?: boolean;
      adaptationLevel?: AdaptationLevel;
      adaptationStyle?: AdaptationStyle;
      adaptationFocus?: string;
      learnFromChat?: boolean;
    };
  },
  handlers: StreamChatHandlers,
  signal?: AbortSignal
): Promise<void> {
  if (signal?.aborted) return;

  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;

  try {
    const headers = await getAuthHeaders();
    if (signal?.aborted) return;

    const fetchChatResponse = async () =>
      fetch('/api/chat', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal,
      });

    let res = await fetchChatResponse();

    if (signal?.aborted) return;

    if (
      res.status === 502 ||
      res.status === 503 ||
      res.status === 504 ||
      res.status === 404
    ) {
      await new Promise((r) => setTimeout(r, 750));
      if (signal?.aborted) return;
      res = await fetchChatResponse();
      if (signal?.aborted) return;
    }

    if (!res.ok) {
      try {
        await parseJsonSafe(res, 'Gagal memproses pesan.');
      } catch (err) {
        if (err instanceof AccountBannedError && handlers.onBanned) {
          handlers.onBanned(err.banInfo, err.message);
        } else {
          handlers.onError(err instanceof Error ? err.message : 'Gagal memproses pesan.');
        }
      }
      return;
    }

    reader = res.body?.getReader();
    if (!reader) {
      handlers.onError('Koneksi streaming tidak tersedia.');
      return;
    }

    const decoder = new TextDecoder();
    let buffer = '';
    let receivedDone = false;

    const handleSseBlock = async (block: string): Promise<'done' | 'error' | 'continue'> => {
      const dataLine = block
        .split(/\r?\n/)
        .find((l) => l.trimStart().startsWith('data:'));
      if (!dataLine) return 'continue';
      const colonIdx = dataLine.indexOf(':');
      const jsonStr = dataLine.slice(colonIdx + 1).trim();
      if (!jsonStr) return 'continue';
      try {
        const parsed = JSON.parse(jsonStr) as {
          type: 'delta' | 'done' | 'error';
          text?: string;
          sources?: SourceLink[];
          usageToday?: UsageCounts;
          message?: string;
        };
        if (parsed.type === 'delta' && parsed.text) {
          handlers.onDelta(parsed.text);
        } else if (parsed.type === 'done') {
          receivedDone = true;
          await reader?.cancel().catch(() => undefined);
          await handlers.onDone({
            sources: parsed.sources ?? [],
            usageToday: parsed.usageToday,
          });
          return 'done';
        } else if (parsed.type === 'error') {
          receivedDone = true;
          await reader?.cancel().catch(() => undefined);
          handlers.onError(parsed.message || 'Terjadi gangguan pada layanan.');
          return 'error';
        }
      } catch {
        // Ignore malformed partial frame
      }
      return 'continue';
    };

    while (true) {
      if (signal?.aborted) {
        await reader.cancel().catch(() => undefined);
        return;
      }

      const { value, done } = await reader.read();
      if (value) {
        buffer += decoder.decode(value, { stream: !done });
      } else if (done) {
        buffer += decoder.decode();
      }

      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = done ? '' : (blocks.pop() ?? '');

      for (const block of blocks) {
        if (!block.trim()) continue;
        const status = await handleSseBlock(block);
        if (status === 'done' || status === 'error') {
          return;
        }
      }

      if (done) break;
    }

    if (!receivedDone && !signal?.aborted) {
      handlers.onError('Koneksi terputus sebelum jawaban selesai diterima. Pesan tidak dikirim.');
    }
  } catch (err) {
    if (
      signal?.aborted ||
      err === 'USER_ABORTED' ||
      (err as { name?: string })?.name === 'AbortError'
    ) {
      await reader?.cancel().catch(() => undefined);
      return;
    }
    handlers.onError(
      err instanceof Error && err.message ? err.message : 'Koneksi terputus saat menerima jawaban.'
    );
  }
}

export async function redeemUpgradeCodeApi(code: string): Promise<{
  ok: boolean;
  message: string;
  errorType?: string;
  plan?: 'Max' | 'Ultra';
  planExpiresAt?: string | null;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/codes/redeem', {
    method: 'POST',
    headers,
    body: JSON.stringify({ code }),
  });
  const raw = await res.text();
  if (raw.trim().startsWith('<')) {
    return { ok: false, message: 'Server sedang memuat ulang. Silakan coba sebentar lagi.' };
  }
  let data: Record<string, unknown> = {};
  try {
    data = raw.trim() ? (JSON.parse(raw) as Record<string, unknown>) : {};
  } catch {
    return { ok: false, message: 'Kode gagal ditukarkan.' };
  }
  if (!res.ok) {
    return {
      ok: false,
      message: typeof data.error === 'string' ? data.error : 'Kode gagal ditukarkan.',
      errorType: typeof data.errorType === 'string' ? data.errorType : undefined,
    };
  }
  return {
    ok: true,
    message: typeof data.message === 'string' ? data.message : 'Berhasil.',
    plan: data.plan as 'Max' | 'Ultra' | undefined,
    planExpiresAt: (data.planExpiresAt as string | null | undefined) ?? null,
  };
}

export async function cancelOwnPlanApi(): Promise<{
  plan: string;
  planExpiresAt: string | null;
  planCancelledPendingExpiry?: boolean;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/plan/cancel', {
    method: 'POST',
    headers,
  });
  return parseJsonSafe(res, 'Gagal membatalkan paket.');
}

export async function submitDeletionRequestApi(
  nickname: string
): Promise<DeletionRequestRecord> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/account/delete-request', {
    method: 'POST',
    headers,
    body: JSON.stringify({ nickname }),
  });
  const data = await parseJsonSafe<{ deletionRequest: DeletionRequestRecord }>(
    res,
    'Gagal mengajukan penghapusan akun.'
  );
  return data.deletionRequest;
}

export async function cancelDeletionRequestApi(): Promise<void> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/account/delete-request', {
    method: 'DELETE',
    headers,
  });
  await parseJsonSafe(res, 'Gagal membatalkan pengajuan hapus akun.');
}

export async function confirmApprovedAccountDeletionApi(): Promise<void> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/account/confirm-delete', {
    method: 'POST',
    headers,
  });
  await parseJsonSafe(res, 'Gagal menghapus akun.');
}

// === Admin API ===
export async function adminGenerateCodesApi(payload: {
  plan: 'Max' | 'Ultra';
  durationDays: number;
  count: number;
  note: string;
  redeemDeadline: string | null;
}): Promise<AdminCodeRecord[]> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/admin/codes/generate', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await parseJsonSafe<{ codes: AdminCodeRecord[] }>(res, 'Gagal membuat kode.');
  return data.codes;
}

export async function adminListCodesApi(filters: {
  plan: string;
  status: string;
  q: string;
}): Promise<AdminCodeRecord[]> {
  const headers = await getAuthHeaders();
  const qs = new URLSearchParams(filters).toString();
  const res = await fetch(`/api/admin/codes?${qs}`, { headers, cache: 'no-store' });
  const data = await parseJsonSafe<{ codes: AdminCodeRecord[] }>(res, 'Gagal memuat kode.');
  return data.codes;
}

export async function adminUpdateCodeStatusApi(
  code: string,
  status: 'available' | 'revoked'
): Promise<AdminCodeRecord> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/admin/codes/${encodeURIComponent(code)}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ status }),
  });
  const data = await parseJsonSafe<{ code: AdminCodeRecord }>(
    res,
    'Gagal mengubah status kode.'
  );
  return data.code;
}

export async function adminSearchUsersApi(email: string): Promise<AdminUserSummary[]> {
  const headers = await getAuthHeaders();
  const qs = new URLSearchParams({ email }).toString();
  const res = await fetch(`/api/admin/users/search?${qs}`, { headers, cache: 'no-store' });
  const data = await parseJsonSafe<{ users: AdminUserSummary[] }>(
    res,
    'Gagal mencari pengguna.'
  );
  return data.users;
}

export async function adminLookupUserByEmailApi(email: string): Promise<AdminUserSummary> {
  const headers = await getAuthHeaders();
  const qs = new URLSearchParams({ email }).toString();
  const res = await fetch(`/api/admin/users/lookup?${qs}`, { headers, cache: 'no-store' });
  const data = await parseJsonSafe<{ user: AdminUserSummary }>(
    res,
    'Alamat email tidak ditemukan atau belum terdaftar.'
  );
  return data.user;
}

export async function adminExtendUserPlanApi(
  uid: string,
  addDays: number,
  plan?: 'Max' | 'Ultra'
): Promise<AdminUserSummary> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/admin/users/${encodeURIComponent(uid)}/extend`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ addDays, plan }),
  });
  const data = await parseJsonSafe<{ user: AdminUserSummary }>(
    res,
    'Gagal memperpanjang masa berlaku.'
  );
  return data.user;
}

export async function adminCancelUserPlanApi(uid: string): Promise<AdminUserSummary> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/admin/users/${encodeURIComponent(uid)}/cancel`, {
    method: 'POST',
    headers,
  });
  const data = await parseJsonSafe<{ user: AdminUserSummary }>(
    res,
    'Gagal membatalkan paket pengguna.'
  );
  return data.user;
}

export async function adminBanUserApi(
  uid: string,
  days: number,
  reason: string
): Promise<AdminUserSummary> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/admin/users/${encodeURIComponent(uid)}/ban`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ days, reason }),
  });
  const data = await parseJsonSafe<{ user: AdminUserSummary }>(
    res,
    'Gagal membatasi akun pengguna.'
  );
  return data.user;
}

export async function adminUnbanUserApi(uid: string): Promise<AdminUserSummary> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/admin/users/${encodeURIComponent(uid)}/unban`, {
    method: 'POST',
    headers,
  });
  const data = await parseJsonSafe<{ user: AdminUserSummary }>(
    res,
    'Gagal mencabut pembatasan akun.'
  );
  return data.user;
}

export async function adminFetchBillingConfigApi(): Promise<{
  pricing: PlanPricingConfig;
  vouchers: VoucherCodeRecord[];
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/admin/billing', { headers, cache: 'no-store' });
  return parseJsonSafe(res, 'Gagal memuat pengaturan harga dan voucher.');
}

export async function adminSavePricingApi(
  pricing: PlanPricingConfig
): Promise<PlanPricingConfig> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/admin/billing/pricing', {
    method: 'PUT',
    headers,
    body: JSON.stringify({ pricing }),
  });
  const data = await parseJsonSafe<{ pricing: PlanPricingConfig }>(
    res,
    'Gagal menyimpan konfigurasi harga plan.'
  );
  return data.pricing;
}

export async function adminUpsertVoucherApi(payload: {
  code: string;
  discountPercent: number;
  applicablePlan: 'all' | 'Max' | 'Ultra';
  active: boolean;
  note: string;
}): Promise<VoucherCodeRecord> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/admin/billing/vouchers', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await parseJsonSafe<{ voucher: VoucherCodeRecord }>(
    res,
    'Gagal menyimpan voucher.'
  );
  return data.voucher;
}

export async function adminDeleteVoucherApi(code: string): Promise<void> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/admin/billing/vouchers/${encodeURIComponent(code)}`, {
    method: 'DELETE',
    headers,
  });
  await parseJsonSafe(res, 'Gagal menghapus voucher.');
}

export async function adminListDeletionRequestsApi(): Promise<DeletionRequestRecord[]> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/admin/deletion-requests', { headers, cache: 'no-store' });
  const data = await parseJsonSafe<{ requests: DeletionRequestRecord[] }>(
    res,
    'Gagal memuat permintaan hapus akun.'
  );
  return data.requests;
}

export async function adminReviewDeletionRequestApi(
  uid: string,
  decision: 'approved' | 'rejected'
): Promise<DeletionRequestRecord> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/admin/deletion-requests/${encodeURIComponent(uid)}/review`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ decision }),
  });
  const data = await parseJsonSafe<{ request: DeletionRequestRecord }>(
    res,
    'Gagal memproses keputusan admin.'
  );
  return data.request;
}
