import { auth } from './firebase';
import type {
  AdminCodeRecord,
  AdminUserSummary,
  AiLevelId,
  AiMode,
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

export async function fetchServerAccount(): Promise<ServerAccountStatus> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/me', { headers });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Gagal memuat status akun.');
  return data as ServerAccountStatus;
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
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Gagal menyinkronkan profil.');
  }
}

export interface StreamChatHandlers {
  onDelta: (chunk: string) => void;
  onDone: (payload: { sources: SourceLink[]; usageToday?: UsageCounts }) => void;
  onError: (message: string) => void;
}

export async function streamChatCompletion(
  payload: {
    messages: Array<{ role: 'user' | 'assistant'; content: string }>;
    mode: AiMode;
    level: AiLevelId;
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
      const errBody = await res.json().catch(() => ({}));
      handlers.onError(errBody.error || 'Gagal memproses pesan.');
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

    while (true) {
      if (signal?.aborted) {
        await reader.cancel().catch(() => undefined);
        return;
      }

      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n\n');
      buffer = lines.pop() ?? '';

      for (const block of lines) {
        const dataLine = block
          .split('\n')
          .find((l) => l.startsWith('data: '));
        if (!dataLine) continue;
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
            handlers.onDone({
              sources: parsed.sources ?? [],
              usageToday: parsed.usageToday,
            });
          } else if (parsed.type === 'error') {
            receivedDone = true;
            handlers.onError(parsed.message || 'Terjadi gangguan pada layanan.');
          }
        } catch {
          // Ignore malformed partial frame
        }
      }
    }

    if (!receivedDone && !signal?.aborted) {
      handlers.onDone({ sources: [] });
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
  const data = await res.json();
  if (!res.ok) {
    return {
      ok: false,
      message: data.error || 'Kode gagal ditukarkan.',
      errorType: data.errorType,
    };
  }
  return {
    ok: true,
    message: data.message,
    plan: data.plan,
    planExpiresAt: data.planExpiresAt,
  };
}

export async function cancelOwnPlanApi(): Promise<void> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/plan/cancel', {
    method: 'POST',
    headers,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Gagal membatalkan paket.');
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
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Gagal mengajukan penghapusan akun.');
  return data.deletionRequest as DeletionRequestRecord;
}

export async function cancelDeletionRequestApi(): Promise<void> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/account/delete-request', {
    method: 'DELETE',
    headers,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Gagal membatalkan pengajuan hapus akun.');
}

export async function confirmApprovedAccountDeletionApi(): Promise<void> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/account/confirm-delete', {
    method: 'POST',
    headers,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Gagal menghapus akun.');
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
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Gagal membuat kode.');
  return data.codes as AdminCodeRecord[];
}

export async function adminListCodesApi(filters: {
  plan: string;
  status: string;
  q: string;
}): Promise<AdminCodeRecord[]> {
  const headers = await getAuthHeaders();
  const qs = new URLSearchParams(filters).toString();
  const res = await fetch(`/api/admin/codes?${qs}`, { headers });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Gagal memuat kode.');
  return data.codes as AdminCodeRecord[];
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
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Gagal mengubah status kode.');
  return data.code as AdminCodeRecord;
}

export async function adminSearchUsersApi(email: string): Promise<AdminUserSummary[]> {
  const headers = await getAuthHeaders();
  const qs = new URLSearchParams({ email }).toString();
  const res = await fetch(`/api/admin/users/search?${qs}`, { headers });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Gagal mencari pengguna.');
  return data.users as AdminUserSummary[];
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
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Gagal memperpanjang masa berlaku.');
  return data.user as AdminUserSummary;
}

export async function adminCancelUserPlanApi(uid: string): Promise<AdminUserSummary> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/admin/users/${encodeURIComponent(uid)}/cancel`, {
    method: 'POST',
    headers,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Gagal membatalkan paket pengguna.');
  return data.user as AdminUserSummary;
}

export async function adminListDeletionRequestsApi(): Promise<DeletionRequestRecord[]> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/admin/deletion-requests', { headers });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Gagal memuat permintaan hapus akun.');
  return data.requests as DeletionRequestRecord[];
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
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Gagal memproses keputusan admin.');
  return data.request as DeletionRequestRecord;
}
