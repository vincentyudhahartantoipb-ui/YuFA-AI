import { auth } from './firebase';
import type {
  AdminCodeRecord,
  AdminUserSummary,
  AiLevelId,
  AiMode,
  AppLanguage,
  DeletionRequestRecord,
  ServerAccountStatus,
  SourceLink,
  UsageCounts,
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
    throw new Error(typeof parsed.error === 'string' ? parsed.error : fallbackError);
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
  birthDate: string;
  gender: string;
  personality: string;
}): Promise<void> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/profile/sync', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  await parseJsonSafe(res, 'Gagal menyinkronkan profil.');
}

export interface StreamChatHandlers {
  onDelta: (chunk: string) => void;
  onDone: (payload: { sources: SourceLink[]; usageToday?: UsageCounts }) => Promise<void> | void;
  onError: (message: string) => void;
}

export async function streamChatCompletion(
  payload: {
    messages: Array<{ role: 'user' | 'assistant'; content: string }>;
    mode: AiMode;
    level: AiLevelId;
    language?: AppLanguage;
    profileHint?: { nickname: string; birthDate: string; personality: string };
  },
  handlers: StreamChatHandlers,
  signal?: AbortSignal
): Promise<void> {
  if (signal?.aborted) return;

  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;

  try {
    const headers = await getAuthHeaders();
    if (signal?.aborted) return;

    const res = await fetch('/api/chat', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal,
    });

    if (signal?.aborted) return;

    if (!res.ok) {
      try {
        await parseJsonSafe(res, 'Gagal memproses pesan.');
      } catch (err) {
        handlers.onError(err instanceof Error ? err.message : 'Gagal memproses pesan.');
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
        .split('\n')
        .find((l) => l.startsWith('data: '));
      if (!dataLine) return 'continue';
      const jsonStr = dataLine.slice(6);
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

      const lines = buffer.split('\n\n');
      buffer = done ? '' : (lines.pop() ?? '');

      for (const block of lines) {
        if (!block.trim()) continue;
        const status = await handleSseBlock(block);
        if (status === 'done' || status === 'error') {
          return;
        }
      }

      if (done) break;
    }

    if (!receivedDone && !signal?.aborted) {
      await handlers.onDone({ sources: [] });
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

export async function cancelOwnPlanApi(): Promise<void> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/plan/cancel', {
    method: 'POST',
    headers,
  });
  await parseJsonSafe(res, 'Gagal membatalkan paket.');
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
