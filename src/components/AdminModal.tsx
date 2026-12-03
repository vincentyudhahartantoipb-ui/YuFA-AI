import { Check, Copy, Download, RefreshCw, Search, Shield, X } from 'lucide-react';
import { motion } from 'motion/react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  adminCancelUserPlanApi,
  adminExtendUserPlanApi,
  adminGenerateCodesApi,
  adminListCodesApi,
  adminListDeletionRequestsApi,
  adminReviewDeletionRequestApi,
  adminSearchUsersApi,
  adminUpdateCodeStatusApi,
} from '../lib/api';
import { formatJakartaDateTime, formatRemainingPlanDuration } from '../lib/constants';
import type { AdminCodeRecord, AdminUserSummary, DeletionRequestRecord } from '../types';
import { YuFAWordmark } from './YuFAWordmark';

interface AdminModalProps {
  storageMode?: 'firestore' | 'local-fallback';
  adminEmail?: string;
  firestoreProjectId?: string;
  firestoreDatabaseId?: string;
  onClose: () => void;
  onRefreshServerStatus: () => Promise<void>;
}

export function AdminModal({
  storageMode,
  adminEmail,
  firestoreProjectId,
  firestoreDatabaseId,
  onClose,
  onRefreshServerStatus,
}: AdminModalProps) {
  const [tab, setTab] = useState<'codes' | 'users' | 'deletions'>('codes');

  // Generate code form
  const [genPlan, setGenPlan] = useState<'Max' | 'Ultra'>('Max');
  const [genDays, setGenDays] = useState(30);
  const [genCount, setGenCount] = useState(5);
  const [genNote, setGenNote] = useState('');
  const [genDeadline, setGenDeadline] = useState('');
  const [generating, setGenerating] = useState(false);
  const [freshCodes, setFreshCodes] = useState<AdminCodeRecord[]>([]);
  const [copiedBatch, setCopiedBatch] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);

  // Code list & filters
  const [codes, setCodes] = useState<AdminCodeRecord[]>([]);
  const [filterPlan, setFilterPlan] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterQuery, setFilterQuery] = useState('');
  const [loadingCodes, setLoadingCodes] = useState(false);

  // User search & management
  const [emailQuery, setEmailQuery] = useState('');
  const [filterUserPlan, setFilterUserPlan] = useState<'all' | 'Basic' | 'Max' | 'Ultra'>('all');
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [searchingUsers, setSearchingUsers] = useState(false);
  const [extendingUid, setExtendingUid] = useState<string | null>(null);
  const [userError, setUserError] = useState<string | null>(null);
  const [userSuccess, setUserSuccess] = useState<string | null>(null);
  const [extendDaysMap, setExtendDaysMap] = useState<Record<string, number>>({});
  const [extendPlanMap, setExtendPlanMap] = useState<Record<string, 'Max' | 'Ultra'>>({});

  // Deletion requests queue
  const [deletionRequests, setDeletionRequests] = useState<DeletionRequestRecord[]>([]);
  const [loadingDeletions, setLoadingDeletions] = useState(false);
  const [deletionError, setDeletionError] = useState<string | null>(null);
  const [reviewingUid, setReviewingUid] = useState<string | null>(null);

  const loadCodes = useCallback(async () => {
    setLoadingCodes(true);
    setCodeError(null);
    try {
      const list = await adminListCodesApi({
        plan: filterPlan,
        status: filterStatus,
        q: filterQuery,
      });
      setCodes(list);
    } catch (err) {
      setCodeError(err instanceof Error ? err.message : 'Gagal memuat daftar kode.');
    } finally {
      setLoadingCodes(false);
    }
  }, [filterPlan, filterStatus, filterQuery]);

  const loadUsers = useCallback(async (queryText = emailQuery) => {
    setSearchingUsers(true);
    setUserError(null);
    try {
      const list = await adminSearchUsersApi(queryText);
      setUsers(list);
    } catch (err) {
      setUserError(err instanceof Error ? err.message : 'Gagal memuat daftar pengguna.');
    } finally {
      setSearchingUsers(false);
    }
  }, [emailQuery]);

  const loadDeletionRequests = useCallback(async () => {
    setLoadingDeletions(true);
    setDeletionError(null);
    try {
      const list = await adminListDeletionRequestsApi();
      setDeletionRequests(list);
    } catch (err) {
      setDeletionError(
        err instanceof Error ? err.message : 'Gagal memuat permintaan hapus akun.'
      );
    } finally {
      setLoadingDeletions(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'codes') {
      void loadCodes();
    } else if (tab === 'users') {
      void loadUsers(emailQuery);
    } else if (tab === 'deletions') {
      void loadDeletionRequests();
    }
  }, [tab, loadCodes, loadUsers, loadDeletionRequests, emailQuery]);

  useEffect(() => {
    void loadDeletionRequests();
  }, [loadDeletionRequests]);

  // Keep admin view synchronized across sessions/deployments every 15s
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (tab === 'codes') {
        void loadCodes();
      } else if (tab === 'users') {
        void loadUsers(emailQuery);
      } else if (tab === 'deletions') {
        void loadDeletionRequests();
      }
      void onRefreshServerStatus();
    }, 15000);
    return () => window.clearInterval(timer);
  }, [tab, loadCodes, loadUsers, loadDeletionRequests, emailQuery, onRefreshServerStatus]);

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    setCodeError(null);
    setGenerating(true);
    try {
      const created = await adminGenerateCodesApi({
        plan: genPlan,
        durationDays: Number(genDays),
        count: Number(genCount),
        note: genNote,
        redeemDeadline: genDeadline ? new Date(genDeadline).toISOString() : null,
      });
      setFreshCodes(created);
      setGenNote('');
      await loadCodes();
    } catch (err) {
      setCodeError(err instanceof Error ? err.message : 'Gagal membuat kode.');
    } finally {
      setGenerating(false);
    }
  };

  const handleCopyBatch = async () => {
    if (freshCodes.length === 0) return;
    const text = freshCodes
      .map((c) => `${c.code} | ${c.plan} | ${c.durationDays} hari${c.note ? ` | ${c.note}` : ''}`)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedBatch(true);
      setTimeout(() => setCopiedBatch(false), 1800);
    } catch {
      // Ignore
    }
  };

  const handleExportCsv = () => {
    if (freshCodes.length === 0) return;
    const header = 'Kode,Plan,DurasiHari,Catatan,BatasTukar\n';
    const rows = freshCodes
      .map(
        (c) =>
          `"${c.code}","${c.plan}",${c.durationDays},"${c.note.replace(/"/g, '""')}","${
            c.redeemDeadline ?? ''
          }"`
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `yufa-codes-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleToggleCodeStatus = async (code: string, nextStatus: 'available' | 'revoked') => {
    setCodeError(null);
    try {
      await adminUpdateCodeStatusApi(code, nextStatus);
      await loadCodes();
    } catch (err) {
      setCodeError(err instanceof Error ? err.message : 'Gagal memperbarui status kode.');
    }
  };

  const handleSearchUsers = async (e: FormEvent) => {
    e.preventDefault();
    setUserSuccess(null);
    await loadUsers(emailQuery);
  };

  const handleExtendUser = async (u: AdminUserSummary, overrideDays?: number) => {
    setUserError(null);
    setUserSuccess(null);
    const addDays = overrideDays ?? (extendDaysMap[u.uid] ?? 30);
    if (!Number.isInteger(addDays) || addDays < 1 || addDays > 3650) {
      setUserError('Jumlah hari perpanjangan harus antara 1 sampai 3650.');
      return;
    }
    const targetPlan =
      extendPlanMap[u.uid] ?? (u.plan === 'Basic' ? 'Max' : (u.plan as 'Max' | 'Ultra'));
    setExtendingUid(u.uid);
    try {
      const updated = await adminExtendUserPlanApi(u.uid, addDays, targetPlan);
      setUsers((prev) => prev.map((row) => (row.uid === u.uid ? updated : row)));
      setUserSuccess(
        `Paket ${updated.email || updated.nickname} diperbarui ke ${updated.plan} (+${addDays} hari).`
      );
      await onRefreshServerStatus();
    } catch (err) {
      setUserError(err instanceof Error ? err.message : 'Gagal memperpanjang paket.');
    } finally {
      setExtendingUid(null);
    }
  };

  const handleCancelUser = async (uid: string) => {
    setUserError(null);
    setUserSuccess(null);
    setExtendingUid(uid);
    try {
      const updated = await adminCancelUserPlanApi(uid);
      setUsers((prev) => prev.map((row) => (row.uid === uid ? updated : row)));
      setUserSuccess(`Paket ${updated.email || updated.nickname} dikembalikan ke Basic.`);
      await onRefreshServerStatus();
    } catch (err) {
      setUserError(err instanceof Error ? err.message : 'Gagal membatalkan paket.');
    } finally {
      setExtendingUid(null);
    }
  };

  const handleReviewDeletion = async (uid: string, decision: 'approved' | 'rejected') => {
    setDeletionError(null);
    setReviewingUid(uid);
    try {
      const updated = await adminReviewDeletionRequestApi(uid, decision);
      setDeletionRequests((prev) => prev.map((r) => (r.uid === uid ? updated : r)));
    } catch (err) {
      setDeletionError(
        err instanceof Error ? err.message : 'Gagal memproses keputusan permintaan.'
      );
    } finally {
      setReviewingUid(null);
    }
  };

  const pendingDeletionsCount = deletionRequests.filter((r) => r.status === 'pending').length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-sm p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-title"
    >
      <motion.div
        initial={{ opacity: 0, y: 8, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 6, scale: 0.985 }}
        transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
        className="yufa-liquid-glass w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h2
              id="admin-title"
              className="text-base font-bold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5"
            >
              <span>Panel Admin</span>
              <YuFAWordmark size="sm" />
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Panel Admin"
            className="yufa-press min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-nav */}
        <div className="flex items-center gap-2 px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 overflow-x-auto">
          <button
            type="button"
            onClick={() => setTab('codes')}
            className={`yufa-press px-4 py-2 rounded-xl text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'codes'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            Kelola Kode Upgrade
          </button>
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`yufa-press px-4 py-2 rounded-xl text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'users'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            Kelola Pengguna
          </button>
          <button
            type="button"
            onClick={() => setTab('deletions')}
            className={`yufa-press px-4 py-2 rounded-xl text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
              tab === 'deletions'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            {pendingDeletionsCount > 0
              ? `Permintaan Hapus (${pendingDeletionsCount})`
              : 'Permintaan Hapus'}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {storageMode === 'firestore' && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-semibold">Sinkronisasi Cloud Firestore Aktif</span>
                {adminEmail ? ` · Admin: ${adminEmail}` : ''}
              </div>
              {firestoreProjectId && (
                <div className="font-mono text-[11px] opacity-85">
                  {firestoreProjectId}
                  {firestoreDatabaseId ? ` / ${firestoreDatabaseId}` : ''}
                </div>
              )}
            </div>
          )}

          {storageMode === 'local-fallback' && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-800 dark:text-amber-200 space-y-1">
              <div>
                Catatan Admin: Akses server-side ke Cloud Firestore belum memiliki peran IAM{' '}
                <code className="font-mono">roles/datastore.user</code>, sehingga penyimpanan kode
                dan kuota server saat ini berjalan pada penyimpanan server lokal sementara dan tidak
                tersinkronisasi antar salinan aplikasi.
              </div>
              <div>
                Untuk menyambungkan ke Cloud Firestore permanen, buat Service Account key dengan peran{' '}
                <code className="font-mono">Cloud Datastore User</code> di project{' '}
                <code className="font-mono">gen-lang-client-0540277128</code> lalu masukkan JSON-nya
                ke secret <code className="font-mono">FIREBASE_SERVICE_ACCOUNT_JSON</code> di{' '}
                <strong>Settings &gt; Secrets</strong> pada semua salinan/proyek yang terhubung.
              </div>
            </div>
          )}

          {tab === 'codes' && (
            <>
              {/* Generator Form */}
              <form
                onSubmit={handleGenerate}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 sm:p-5 space-y-4"
              >
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Buat Kode Upgrade Baru
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                      Plan
                    </label>
                    <select
                      value={genPlan}
                      onChange={(e) => setGenPlan(e.target.value as 'Max' | 'Ultra')}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                    >
                      <option value="Max">Max</option>
                      <option value="Ultra">Ultra</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                      Durasi (Hari)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={3650}
                      required
                      value={genDays}
                      onChange={(e) => setGenDays(Number(e.target.value))}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                      Jumlah (1–100)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      required
                      value={genCount}
                      onChange={(e) => setGenCount(Number(e.target.value))}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                      Batas Penukaran (Opsional)
                    </label>
                    <input
                      type="date"
                      value={genDeadline}
                      onChange={(e) => setGenDeadline(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    maxLength={200}
                    value={genNote}
                    onChange={(e) => setGenNote(e.target.value)}
                    placeholder="Catatan opsional (mis. Batch Event Kampus)"
                    className="flex-1 min-h-[42px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={generating}
                    className="yufa-press min-h-[42px] px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
                  >
                    {generating ? 'Membuat...' : 'Generate Kode'}
                  </button>
                </div>
              </form>

              {/* Newly Generated Codes */}
              {freshCodes.length > 0 && (
                <div className="rounded-2xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs sm:text-sm font-semibold text-blue-900 dark:text-blue-200">
                      {freshCodes.length} Kode Baru Berhasil Dibuat
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleCopyBatch}
                        className="yufa-press flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 text-xs font-medium text-blue-700 dark:text-blue-300 cursor-pointer"
                      >
                        {copiedBatch ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedBatch ? 'Disalin' : 'Salin Semua'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleExportCsv}
                        className="yufa-press flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-medium cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Ekspor CSV</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {freshCodes.map((c) => (
                      <div
                        key={c.code}
                        className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-blue-200/80 dark:border-blue-900 font-mono text-xs font-semibold text-center text-slate-900 dark:text-slate-100 tabular-nums"
                      >
                        {c.code}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {codeError && (
                <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
                  {codeError}
                </div>
              )}

              {/* Filters & List */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={filterQuery}
                      onChange={(e) => setFilterQuery(e.target.value)}
                      placeholder="Cari kode, catatan, atau email pemakai..."
                      className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <select
                    value={filterPlan}
                    onChange={(e) => setFilterPlan(e.target.value)}
                    aria-label="Filter plan"
                    className="min-h-[40px] px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="all">Semua Plan</option>
                    <option value="Max">Max</option>
                    <option value="Ultra">Ultra</option>
                  </select>
                  <select
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value)}
                    aria-label="Filter status"
                    className="min-h-[40px] px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="all">Semua Status</option>
                    <option value="available">Tersedia</option>
                    <option value="used">Terpakai</option>
                    <option value="revoked">Dibatalkan</option>
                  </select>
                  <button
                    type="button"
                    disabled={loadingCodes}
                    onClick={() => void loadCodes()}
                    className="yufa-press min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingCodes ? 'animate-spin' : ''}`} />
                    <span>Muat Ulang</span>
                  </button>
                </div>

                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                      <tr>
                        <th className="px-3.5 py-2.5 font-semibold">Kode</th>
                        <th className="px-3.5 py-2.5 font-semibold">Plan / Durasi</th>
                        <th className="px-3.5 py-2.5 font-semibold">Status</th>
                        <th className="px-3.5 py-2.5 font-semibold">Pemakai</th>
                        <th className="px-3.5 py-2.5 font-semibold text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {loadingCodes ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                            Memuat daftar kode...
                          </td>
                        </tr>
                      ) : codes.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                            Belum ada kode yang sesuai filter.
                          </td>
                        </tr>
                      ) : (
                        codes.map((c) => (
                          <tr key={c.code} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                            <td className="px-3.5 py-2.5 font-mono font-semibold text-slate-900 dark:text-slate-100">
                              <div>{c.code}</div>
                              {c.note && (
                                <div className="font-sans font-normal text-xs text-slate-500 dark:text-slate-400">
                                  {c.note}
                                </div>
                              )}
                            </td>
                            <td className="px-3.5 py-2.5 text-slate-700 dark:text-slate-300 tabular-nums">
                              <div>
                                {c.plan} · {c.durationDays} hari
                              </div>
                              {c.createdBy && (
                                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                  Oleh: {c.createdBy}
                                </div>
                              )}
                            </td>
                            <td className="px-3.5 py-2.5">
                              <span
                                className={`font-medium ${
                                  c.status === 'available'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : c.status === 'used'
                                    ? 'text-blue-600 dark:text-blue-400'
                                    : 'text-red-600 dark:text-red-400'
                                }`}
                              >
                                {c.status === 'available'
                                  ? 'Tersedia'
                                  : c.status === 'used'
                                  ? 'Terpakai'
                                  : 'Dibatalkan'}
                              </span>
                            </td>
                            <td className="px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-400">
                              {c.usedByEmail ? (
                                <div>
                                  <div className="text-slate-800 dark:text-slate-200">{c.usedByEmail}</div>
                                  <div className="font-mono tabular-nums">
                                    {formatJakartaDateTime(c.usedAt)}
                                  </div>
                                </div>
                              ) : (
                                '-'
                              )}
                            </td>
                            <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                              {c.status !== 'revoked' ? (
                                <button
                                  type="button"
                                  onClick={() => void handleToggleCodeStatus(c.code, 'revoked')}
                                  className="px-2.5 py-1 rounded-lg border border-red-200 dark:border-red-900/60 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                                >
                                  Batalkan
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => void handleToggleCodeStatus(c.code, 'available')}
                                  className="px-2.5 py-1 rounded-lg border border-blue-200 dark:border-blue-900/60 text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer"
                                >
                                  Aktifkan Kembali
                                </button>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {tab === 'users' && (
            <div className="space-y-4">
              <form onSubmit={handleSearchUsers} className="flex flex-wrap items-center gap-2.5">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={emailQuery}
                    onChange={(e) => setEmailQuery(e.target.value)}
                    placeholder="Cari berdasarkan email atau nama pengguna..."
                    className="w-full min-h-[42px] pl-10 pr-4 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <select
                  value={filterUserPlan}
                  onChange={(e) =>
                    setFilterUserPlan(e.target.value as 'all' | 'Basic' | 'Max' | 'Ultra')
                  }
                  aria-label="Filter plan pengguna"
                  className="min-h-[42px] px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="all">Semua Plan</option>
                  <option value="Ultra">Ultra</option>
                  <option value="Max">Max</option>
                  <option value="Basic">Basic</option>
                </select>
                <button
                  type="submit"
                  disabled={searchingUsers}
                  className="yufa-press min-h-[42px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold cursor-pointer whitespace-nowrap"
                >
                  {searchingUsers ? 'Memuat...' : 'Cari'}
                </button>
                <button
                  type="button"
                  disabled={searchingUsers}
                  onClick={() => void loadUsers(emailQuery)}
                  className="yufa-press min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${searchingUsers ? 'animate-spin' : ''}`} />
                  <span>Muat Ulang</span>
                </button>
              </form>

              {userError && (
                <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
                  {userError}
                </div>
              )}

              {userSuccess && (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
                  {userSuccess}
                </div>
              )}

              <div className="space-y-3">
                {(() => {
                  const filteredUsers = users.filter((u) =>
                    filterUserPlan === 'all' ? true : u.plan === filterUserPlan
                  );
                  if (searchingUsers && users.length === 0) {
                    return (
                      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-6 text-center text-xs sm:text-sm text-slate-500">
                        Memuat daftar pengguna dan masa berlaku paket...
                      </div>
                    );
                  }
                  if (filteredUsers.length === 0) {
                    return (
                      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-6 text-center text-xs sm:text-sm text-slate-500">
                        Tidak ada pengguna yang sesuai pencarian atau filter.
                      </div>
                    );
                  }
                  return filteredUsers.map((u) => {
                    const remainingText = formatRemainingPlanDuration(u.plan, u.planExpiresAt);
                    const selectedTargetPlan =
                      extendPlanMap[u.uid] ??
                      (u.plan === 'Basic' ? 'Max' : (u.plan as 'Max' | 'Ultra'));
                    const busy = extendingUid === u.uid;

                    return (
                      <div
                        key={u.uid}
                        className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col gap-3 bg-white dark:bg-slate-950/40"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                          <div className="space-y-1">
                            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {u.email || '(Tanpa email)'}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {u.nickname ? `${u.nickname} · ` : ''}Paket:{' '}
                              <span className="font-semibold text-blue-600 dark:text-blue-400">
                                {u.plan}
                              </span>
                            </div>
                          </div>

                          <div className="text-left sm:text-right space-y-0.5 text-xs">
                            <div
                              className={`font-semibold tabular-nums ${
                                u.plan !== 'Basic'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              Sisa masa berlaku: {remainingText}
                            </div>
                            {u.plan !== 'Basic' && (
                              <div className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                                Berakhir: {formatJakartaDateTime(u.planExpiresAt)}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                          <select
                            value={selectedTargetPlan}
                            disabled={busy}
                            onChange={(e) =>
                              setExtendPlanMap((prev) => ({
                                ...prev,
                                [u.uid]: e.target.value as 'Max' | 'Ultra',
                              }))
                            }
                            aria-label="Pilih plan target"
                            className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-medium"
                          >
                            <option value="Max">Plan Max</option>
                            <option value="Ultra">Plan Ultra</option>
                          </select>

                          <div className="flex items-center gap-1">
                            {[7, 30, 90].map((presetDays) => (
                              <button
                                key={presetDays}
                                type="button"
                                disabled={busy}
                                onClick={() => void handleExtendUser(u, presetDays)}
                                className="yufa-press min-h-[36px] px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 border border-slate-200 dark:border-slate-700 text-xs font-mono font-semibold text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-50"
                              >
                                +{presetDays}h
                              </button>
                            ))}
                          </div>

                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={1}
                              max={3650}
                              disabled={busy}
                              value={extendDaysMap[u.uid] ?? 30}
                              onChange={(e) =>
                                setExtendDaysMap((prev) => ({
                                  ...prev,
                                  [u.uid]: Number(e.target.value),
                                }))
                              }
                              aria-label="Jumlah hari perpanjangan"
                              className="w-20 min-h-[36px] px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-mono tabular-nums"
                            />
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleExtendUser(u)}
                              className="yufa-press min-h-[36px] px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                            >
                              {busy ? 'Menyimpan...' : 'Tambah Hari'}
                            </button>
                          </div>

                          {u.plan !== 'Basic' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleCancelUser(u.uid)}
                              className="yufa-press min-h-[36px] px-3 py-1.5 rounded-xl border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-60 cursor-pointer sm:ml-auto"
                            >
                              Batalkan Plan
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>
          )}

          {tab === 'deletions' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Permintaan Hapus Akun Pengguna
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Pengguna baru bisa menghapus akun mereka setelah mendapatkan ACC di panel ini.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={loadingDeletions}
                  onClick={() => void loadDeletionRequests()}
                  className="yufa-press min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingDeletions ? 'animate-spin' : ''}`} />
                  <span>Muat Ulang</span>
                </button>
              </div>

              {deletionError && (
                <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
                  {deletionError}
                </div>
              )}

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                    <tr>
                      <th className="px-3.5 py-2.5 font-semibold">Pengguna</th>
                      <th className="px-3.5 py-2.5 font-semibold">Waktu Pengajuan</th>
                      <th className="px-3.5 py-2.5 font-semibold">Status</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right">Keputusan Admin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {loadingDeletions && deletionRequests.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                          Memuat daftar permintaan hapus akun...
                        </td>
                      </tr>
                    ) : deletionRequests.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                          Belum ada pengajuan penghapusan akun dari pengguna.
                        </td>
                      </tr>
                    ) : (
                      deletionRequests.map((reqItem) => {
                        const busy = reviewingUid === reqItem.uid;
                        return (
                          <tr
                            key={reqItem.uid}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                          >
                            <td className="px-3.5 py-3">
                              <div className="font-semibold text-slate-900 dark:text-slate-100">
                                {reqItem.email}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400">
                                {reqItem.nickname || 'Pengguna YuFA'}
                              </div>
                            </td>
                            <td className="px-3.5 py-3 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                              {formatJakartaDateTime(reqItem.requestedAt)}
                            </td>
                            <td className="px-3.5 py-3 text-xs">
                              <span
                                className={`font-semibold ${
                                  reqItem.status === 'approved'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : reqItem.status === 'rejected'
                                    ? 'text-red-600 dark:text-red-400'
                                    : 'text-amber-600 dark:text-amber-400'
                                }`}
                              >
                                {reqItem.status === 'approved'
                                  ? 'Di-ACC'
                                  : reqItem.status === 'rejected'
                                  ? 'Ditolak'
                                  : 'Menunggu ACC'}
                              </span>
                              {reqItem.reviewedAt && (
                                <div className="text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                                  {formatJakartaDateTime(reqItem.reviewedAt)}
                                </div>
                              )}
                            </td>
                            <td className="px-3.5 py-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center justify-end gap-2">
                                {reqItem.status !== 'approved' && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      void handleReviewDeletion(reqItem.uid, 'approved')
                                    }
                                    className="yufa-press min-h-[34px] px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                                  >
                                    ACC
                                  </button>
                                )}
                                {reqItem.status !== 'rejected' && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      void handleReviewDeletion(reqItem.uid, 'rejected')
                                    }
                                    className="yufa-press min-h-[34px] px-3 py-1 rounded-lg border border-red-200 dark:border-red-900/60 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-60 cursor-pointer"
                                  >
                                    {reqItem.status === 'approved' ? 'Batalkan ACC' : 'Tolak'}
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
}
