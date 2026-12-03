import {
  Ban,
  Check,
  Copy,
  Download,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Tag,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  adminBanUserApi,
  adminCancelUserPlanApi,
  adminDeleteVoucherApi,
  adminExtendUserPlanApi,
  adminFetchBillingConfigApi,
  adminGenerateCodesApi,
  adminListCodesApi,
  adminListDeletionRequestsApi,
  adminLookupUserByEmailApi,
  adminReviewDeletionRequestApi,
  adminSavePricingApi,
  adminSearchUsersApi,
  adminUnbanUserApi,
  adminUpdateCodeStatusApi,
  adminUpsertVoucherApi,
} from '../lib/api';
import {
  ADMIN_CODE_DURATION_PRESETS,
  formatIdrCurrency,
  formatJakartaDateTime,
  formatRemainingPlanDuration,
} from '../lib/constants';
import type {
  AdminCodeRecord,
  AdminUserSummary,
  DeletionRequestRecord,
  PlanPricingConfig,
  VoucherCodeRecord,
} from '../types';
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
  const [tab, setTab] = useState<'codes' | 'pricing' | 'users' | 'deletions'>('codes');

  // === Tab 1: Generate Code ===
  const [genPlan, setGenPlan] = useState<'Max' | 'Ultra'>('Max');
  const [genDays, setGenDays] = useState(30);
  const [genCount, setGenCount] = useState(5);
  const [genNote, setGenNote] = useState('');
  const [genDeadline, setGenDeadline] = useState('');
  const [generating, setGenerating] = useState(false);
  const [freshCodes, setFreshCodes] = useState<AdminCodeRecord[]>([]);
  const [copiedBatch, setCopiedBatch] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);

  const [codes, setCodes] = useState<AdminCodeRecord[]>([]);
  const [filterPlan, setFilterPlan] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterQuery, setFilterQuery] = useState('');
  const [loadingCodes, setLoadingCodes] = useState(false);

  // === Tab 2: Pricing & Vouchers ===
  const [pricingConfig, setPricingConfig] = useState<PlanPricingConfig | null>(null);
  const [vouchers, setVouchers] = useState<VoucherCodeRecord[]>([]);
  const [loadingBilling, setLoadingBilling] = useState(false);
  const [savingPricing, setSavingPricing] = useState(false);
  const [billingFeedback, setBillingFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [newVoucherCode, setNewVoucherCode] = useState('');
  const [newVoucherDiscount, setNewVoucherDiscount] = useState(15);
  const [newVoucherPlan, setNewVoucherPlan] = useState<'all' | 'Max' | 'Ultra'>('all');
  const [newVoucherNote, setNewVoucherNote] = useState('');

  // === Tab 3: Users, Exact Email Lookup & Bans ===
  const [exactEmailInput, setExactEmailInput] = useState('');
  const [verifiedUser, setVerifiedUser] = useState<AdminUserSummary | null>(null);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [emailQuery, setEmailQuery] = useState('');
  const [filterUserPlan, setFilterUserPlan] = useState<'all' | 'Basic' | 'Max' | 'Ultra'>('all');
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [searchingUsers, setSearchingUsers] = useState(false);
  const [extendingUid, setExtendingUid] = useState<string | null>(null);
  const [userError, setUserError] = useState<string | null>(null);
  const [userSuccess, setUserSuccess] = useState<string | null>(null);
  const [extendDaysMap, setExtendDaysMap] = useState<Record<string, number>>({});
  const [extendPlanMap, setExtendPlanMap] = useState<Record<string, 'Max' | 'Ultra'>>({});
  const [banDaysMap, setBanDaysMap] = useState<Record<string, number>>({});
  const [banReasonMap, setBanReasonMap] = useState<Record<string, string>>({});

  // === Tab 4: Deletions ===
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

  const loadBilling = useCallback(async () => {
    setLoadingBilling(true);
    setBillingFeedback(null);
    try {
      const data = await adminFetchBillingConfigApi();
      setPricingConfig(data.pricing);
      setVouchers(data.vouchers);
    } catch (err) {
      setBillingFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Gagal memuat konfigurasi harga & voucher.',
      });
    } finally {
      setLoadingBilling(false);
    }
  }, []);

  const loadUsers = useCallback(
    async (queryText = emailQuery) => {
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
    },
    [emailQuery]
  );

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
    } else if (tab === 'pricing') {
      void loadBilling();
    } else if (tab === 'users') {
      void loadUsers(emailQuery);
    } else if (tab === 'deletions') {
      void loadDeletionRequests();
    }
  }, [tab, loadCodes, loadBilling, loadUsers, loadDeletionRequests, emailQuery]);

  useEffect(() => {
    void loadDeletionRequests();
  }, [loadDeletionRequests]);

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

  const handleSavePricing = async (e: FormEvent) => {
    e.preventDefault();
    if (!pricingConfig) return;
    setSavingPricing(true);
    setBillingFeedback(null);
    try {
      const saved = await adminSavePricingApi(pricingConfig);
      setPricingConfig(saved);
      setBillingFeedback({
        ok: true,
        text: 'Konfigurasi harga & tampilan paket berhasil diperbarui.',
      });
    } catch (err) {
      setBillingFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Gagal menyimpan harga.',
      });
    } finally {
      setSavingPricing(false);
    }
  };

  const handleCreateVoucher = async (e: FormEvent) => {
    e.preventDefault();
    setBillingFeedback(null);
    try {
      await adminUpsertVoucherApi({
        code: newVoucherCode.trim().toUpperCase(),
        discountPercent: Number(newVoucherDiscount),
        applicablePlan: newVoucherPlan,
        active: true,
        note: newVoucherNote.trim(),
      });
      setNewVoucherCode('');
      setNewVoucherNote('');
      await loadBilling();
      setBillingFeedback({ ok: true, text: 'Kode voucher berhasil disimpan.' });
    } catch (err) {
      setBillingFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Gagal menyimpan voucher.',
      });
    }
  };

  const handleLookupExactEmail = async (e: FormEvent) => {
    e.preventDefault();
    setUserError(null);
    setUserSuccess(null);
    setVerifiedUser(null);
    if (!exactEmailInput.trim()) return;
    setLookupBusy(true);
    try {
      const found = await adminLookupUserByEmailApi(exactEmailInput.trim());
      setVerifiedUser(found);
      setUserSuccess(`Email terverifikasi terdaftar: ${found.email} (${found.nickname || 'Tanpa panggilan'}).`);
    } catch (err) {
      setUserError(
        err instanceof Error ? err.message : 'Email tidak ditemukan atau belum terdaftar.'
      );
    } finally {
      setLookupBusy(false);
    }
  };

  const handleSearchUsers = async (e: FormEvent) => {
    e.preventDefault();
    setUserSuccess(null);
    await loadUsers(emailQuery);
  };

  const syncUpdatedUserRow = (updated: AdminUserSummary) => {
    setUsers((prev) => prev.map((row) => (row.uid === updated.uid ? updated : row)));
    if (verifiedUser?.uid === updated.uid) {
      setVerifiedUser(updated);
    }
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
      syncUpdatedUserRow(updated);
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
      syncUpdatedUserRow(updated);
      setUserSuccess(`Paket ${updated.email || updated.nickname} dikembalikan ke Basic.`);
      await onRefreshServerStatus();
    } catch (err) {
      setUserError(err instanceof Error ? err.message : 'Gagal membatalkan paket.');
    } finally {
      setExtendingUid(null);
    }
  };

  const handleBanUser = async (u: AdminUserSummary) => {
    if (u.isAdmin) return;
    setUserError(null);
    setUserSuccess(null);
    const days = banDaysMap[u.uid] ?? 7;
    const reason = (banReasonMap[u.uid] ?? '').trim() || 'Pembatasan oleh admin';
    setExtendingUid(u.uid);
    try {
      const updated = await adminBanUserApi(u.uid, days, reason);
      syncUpdatedUserRow(updated);
      setUserSuccess(`Akun ${updated.email || updated.nickname} dibanned selama ${days} hari.`);
    } catch (err) {
      setUserError(err instanceof Error ? err.message : 'Gagal mem-banned pengguna.');
    } finally {
      setExtendingUid(null);
    }
  };

  const handleUnbanUser = async (u: AdminUserSummary) => {
    setUserError(null);
    setUserSuccess(null);
    setExtendingUid(u.uid);
    try {
      const updated = await adminUnbanUserApi(u.uid);
      syncUpdatedUserRow(updated);
      setUserSuccess(`Status banned & peringatan untuk ${updated.email || updated.nickname} telah dicabut.`);
    } catch (err) {
      setUserError(err instanceof Error ? err.message : 'Gagal mencabut banned.');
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

  const renderUserCard = (u: AdminUserSummary, badge?: string) => {
    const remainingText = formatRemainingPlanDuration(u.plan, u.planExpiresAt);
    const selectedTargetPlan =
      extendPlanMap[u.uid] ?? (u.plan === 'Basic' ? 'Max' : (u.plan as 'Max' | 'Ultra'));
    const busy = extendingUid === u.uid;
    const targetIsAdmin = Boolean(u.isAdmin);
    const isBanned =
      !targetIsAdmin && Boolean(u.bannedUntil && new Date(u.bannedUntil).getTime() > Date.now());
    const warnings = targetIsAdmin ? 0 : (u.warningCount ?? 0);

    return (
      <div
        key={`${badge || 'list'}-${u.uid}`}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col gap-3 bg-white dark:bg-slate-950/40"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {u.email || '(Tanpa email)'}
              </span>
              {targetIsAdmin && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-blue-100 dark:bg-blue-950/70 text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                  Admin · Bebas Banned
                </span>
              )}
              {badge && (
                <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  · {badge}
                </span>
              )}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {u.nickname ? `${u.nickname} · ` : ''}
              Paket:{' '}
              <span className="font-semibold text-blue-600 dark:text-blue-400">{u.plan}</span>
              {u.planCancelledPendingExpiry ? ' (Batal perpanjang · aktif hingga akhir)' : ''}
              {!targetIsAdmin && warnings > 0 ? ` · Peringatan: ${warnings}/10` : ''}
            </div>
            {isBanned && (
              <div className="text-xs text-red-600 dark:text-red-400 font-medium">
                Dibanned hingga {formatJakartaDateTime(u.bannedUntil ?? null)}
                {u.banReason ? ` · ${u.banReason}` : ''}
              </div>
            )}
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

        {/* Plan Extend / Cancel Controls */}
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
              Hapus Plan
            </button>
          )}
        </div>

        {/* Ban / Unban Controls (Non-Admin Only) */}
        {!targetIsAdmin && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
            <input
              type="number"
              min={1}
              max={3650}
              disabled={busy}
              value={banDaysMap[u.uid] ?? 7}
              onChange={(e) =>
                setBanDaysMap((prev) => ({ ...prev, [u.uid]: Number(e.target.value) }))
              }
              aria-label="Durasi banned dalam hari"
              className="w-20 min-h-[36px] px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-mono tabular-nums"
            />
            <input
              type="text"
              maxLength={160}
              disabled={busy}
              value={banReasonMap[u.uid] ?? ''}
              onChange={(e) =>
                setBanReasonMap((prev) => ({ ...prev, [u.uid]: e.target.value }))
              }
              placeholder="Alasan banned (hari)..."
              className="flex-1 min-w-[160px] min-h-[36px] px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleBanUser(u)}
              className="yufa-press min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
            >
              <Ban className="w-3.5 h-3.5" />
              <span>Banned Akun</span>
            </button>

            {(isBanned || warnings > 0) && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleUnbanUser(u)}
                className="yufa-press min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Batalkan Banned / Reset</span>
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  const pendingDeletionsCount = deletionRequests.filter((r) => r.status === 'pending').length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-2.5 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-title"
    >
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 8 }}
        transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
        style={{ willChange: 'transform, opacity' }}
        className="yufa-liquid-glass w-full max-w-4xl max-h-[92dvh] flex flex-col rounded-2xl overflow-hidden"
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
        <div className="flex items-center gap-1.5 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 overflow-x-auto">
          <button
            type="button"
            onClick={() => setTab('codes')}
            className={`yufa-press px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'codes'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            Kode Upgrade
          </button>
          <button
            type="button"
            onClick={() => setTab('pricing')}
            className={`yufa-press px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'pricing'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            Harga & Voucher
          </button>
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`yufa-press px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer ${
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
            className={`yufa-press px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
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

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-6">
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

          {/* TAB 1: CODES */}
          {tab === 'codes' && (
            <>
              <form
                onSubmit={handleGenerate}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 sm:p-5 space-y-4"
              >
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Buat Kode Upgrade 8 Digit
                </h3>

                {/* Quick duration presets: 1, 3, 30, 3 Bulan (+ custom days input below) */}
                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Pilih Durasi Cepat
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {ADMIN_CODE_DURATION_PRESETS.map((preset) => (
                      <button
                        key={preset.days}
                        type="button"
                        onClick={() => setGenDays(preset.days)}
                        className={`yufa-tap px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                          genDays === preset.days
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-blue-400'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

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
                    className="min-h-[40px] px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs sm:text-sm"
                  >
                    <option value="all">Semua Plan</option>
                    <option value="Max">Max</option>
                    <option value="Ultra">Ultra</option>
                  </select>
                  <select
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value)}
                    className="min-h-[40px] px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs sm:text-sm"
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
                    className="yufa-press min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer disabled:opacity-60"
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
                      {codes.map((c) => (
                        <tr key={c.code} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="px-3.5 py-2.5 font-mono font-semibold text-slate-900 dark:text-slate-100">
                            <div>{c.code}</div>
                            {c.note && (
                              <div className="font-sans font-normal text-xs text-slate-500">
                                {c.note}
                              </div>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 tabular-nums">
                            {c.plan} · {c.durationDays} hari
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
                            {c.usedByEmail || '-'}
                          </td>
                          <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                            {c.status !== 'revoked' ? (
                              <button
                                type="button"
                                onClick={() => void handleToggleCodeStatus(c.code, 'revoked')}
                                className="px-2.5 py-1 rounded-lg border border-red-200 dark:border-red-900/60 text-xs font-medium text-red-600 dark:text-red-400 cursor-pointer"
                              >
                                Batalkan
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void handleToggleCodeStatus(c.code, 'available')}
                                className="px-2.5 py-1 rounded-lg border border-blue-200 dark:border-blue-900/60 text-xs font-medium text-blue-600 dark:text-blue-400 cursor-pointer"
                              >
                                Aktifkan
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* TAB 2: PRICING & VOUCHERS */}
          {tab === 'pricing' && (
            <div className="space-y-6">
              {billingFeedback && (
                <div
                  className={`rounded-xl px-4 py-2.5 text-xs border ${
                    billingFeedback.ok
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/60'
                      : 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-900/60'
                  }`}
                >
                  {billingFeedback.text}
                </div>
              )}

              {loadingBilling && !pricingConfig ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  Memuat konfigurasi harga & voucher...
                </div>
              ) : pricingConfig ? (
                <form
                  onSubmit={handleSavePricing}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 sm:p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Pengaturan Harga & Diskon Plan di Pop-up Pembelian
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Mengatur harga tampil, diskon langsung, dan visibilitas paket Max/Ultra.
                      </p>
                    </div>

                    <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pricingConfig.comingSoon}
                        onChange={(e) =>
                          setPricingConfig({ ...pricingConfig, comingSoon: e.target.checked })
                        }
                        className="h-4 w-4 rounded border-slate-300 text-blue-600"
                      />
                      <span>Status Tombol Beli: Coming Soon</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {(['Max', 'Ultra'] as const).map((planKey) => {
                      const entry = pricingConfig.plans[planKey];
                      const netPrice = Math.round(
                        entry.basePriceIdr * (1 - (entry.discountPercent || 0) / 100)
                      );
                      return (
                        <div
                          key={planKey}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 space-y-3"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                              Paket {planKey}
                            </span>
                            <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                              <input
                                type="checkbox"
                                checked={entry.visible}
                                onChange={(e) =>
                                  setPricingConfig({
                                    ...pricingConfig,
                                    plans: {
                                      ...pricingConfig.plans,
                                      [planKey]: { ...entry, visible: e.target.checked },
                                    },
                                  })
                                }
                              />
                              <span>Tampilkan ke User</span>
                            </label>
                          </div>

                          <div className="grid grid-cols-2 gap-2.5">
                            <div className="space-y-1">
                              <label className="text-[11px] text-slate-500">Harga Dasar (IDR)</label>
                              <input
                                type="number"
                                min={0}
                                value={entry.basePriceIdr}
                                onChange={(e) =>
                                  setPricingConfig({
                                    ...pricingConfig,
                                    plans: {
                                      ...pricingConfig.plans,
                                      [planKey]: {
                                        ...entry,
                                        basePriceIdr: Number(e.target.value),
                                      },
                                    },
                                  })
                                }
                                className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 font-mono text-xs"
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="text-[11px] text-slate-500">Diskon (%)</label>
                              <input
                                type="number"
                                min={0}
                                max={99}
                                value={entry.discountPercent}
                                onChange={(e) =>
                                  setPricingConfig({
                                    ...pricingConfig,
                                    plans: {
                                      ...pricingConfig.plans,
                                      [planKey]: {
                                        ...entry,
                                        discountPercent: Number(e.target.value),
                                      },
                                    },
                                  })
                                }
                                className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 font-mono text-xs"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2.5">
                            <div className="space-y-1">
                              <label className="text-[11px] text-slate-500">Label Durasi</label>
                              <input
                                type="text"
                                value={entry.label}
                                onChange={(e) =>
                                  setPricingConfig({
                                    ...pricingConfig,
                                    plans: {
                                      ...pricingConfig.plans,
                                      [planKey]: { ...entry, label: e.target.value },
                                    },
                                  })
                                }
                                className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs"
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="text-[11px] text-slate-500">Durasi (Hari)</label>
                              <input
                                type="number"
                                min={1}
                                max={3650}
                                value={entry.durationDays}
                                onChange={(e) =>
                                  setPricingConfig({
                                    ...pricingConfig,
                                    plans: {
                                      ...pricingConfig.plans,
                                      [planKey]: {
                                        ...entry,
                                        durationDays: Number(e.target.value),
                                      },
                                    },
                                  })
                                }
                                className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 font-mono text-xs"
                              />
                            </div>
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] text-slate-500">Catatan Promo (Opsional)</label>
                            <input
                              type="text"
                              value={entry.note}
                              onChange={(e) =>
                                setPricingConfig({
                                  ...pricingConfig,
                                  plans: {
                                    ...pricingConfig.plans,
                                    [planKey]: { ...entry, note: e.target.value },
                                  },
                                })
                              }
                              className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs"
                            />
                          </div>

                          <div className="text-xs font-medium text-blue-600 dark:text-blue-400">
                            Harga Tampil: {formatIdrCurrency(netPrice)}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <button
                    type="submit"
                    disabled={savingPricing}
                    className="yufa-press min-h-[42px] px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold cursor-pointer"
                  >
                    {savingPricing ? 'Menyimpan...' : 'Simpan Harga Paket'}
                  </button>
                </form>
              ) : null}

              {/* Vouchers */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 sm:p-5 space-y-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Tag className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>Kelola Kode Voucher Diskon</span>
                </div>

                <form onSubmit={handleCreateVoucher} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <input
                    type="text"
                    required
                    maxLength={24}
                    value={newVoucherCode}
                    onChange={(e) => setNewVoucherCode(e.target.value.toUpperCase())}
                    placeholder="KODE (mis. YUFA20)"
                    className="min-h-[40px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono text-xs uppercase"
                  />
                  <input
                    type="number"
                    min={1}
                    max={99}
                    required
                    value={newVoucherDiscount}
                    onChange={(e) => setNewVoucherDiscount(Number(e.target.value))}
                    placeholder="Diskon %"
                    className="min-h-[40px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono text-xs"
                  />
                  <select
                    value={newVoucherPlan}
                    onChange={(e) =>
                      setNewVoucherPlan(e.target.value as 'all' | 'Max' | 'Ultra')
                    }
                    className="min-h-[40px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs"
                  >
                    <option value="all">Semua Paket</option>
                    <option value="Max">Khusus Max</option>
                    <option value="Ultra">Khusus Ultra</option>
                  </select>
                  <button
                    type="submit"
                    className="yufa-press min-h-[40px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    Tambah Voucher
                  </button>
                </form>

                <div className="space-y-2">
                  {vouchers.length === 0 ? (
                    <p className="text-xs text-slate-500">Belum ada voucher terdaftar.</p>
                  ) : (
                    vouchers.map((v) => (
                      <div
                        key={v.code}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                            {v.code}
                          </span>{' '}
                          · Diskon {v.discountPercent}% · Paket{' '}
                          {v.applicablePlan === 'all' ? 'Max & Ultra' : v.applicablePlan}
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await adminDeleteVoucherApi(v.code);
                            await loadBilling();
                          }}
                          aria-label="Hapus voucher"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: USERS + EXACT EMAIL LOOKUP + BAN/UNBAN */}
          {tab === 'users' && (
            <div className="space-y-4">
              {/* Exact Registered Email Check */}
              <form
                onSubmit={handleLookupExactEmail}
                className="rounded-2xl border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/25 p-4 space-y-2.5"
              >
                <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <UserCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>Cek Email Terdaftar untuk Atur Plan / Hari / Banned (Non-Admin)</span>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="email"
                    required
                    value={exactEmailInput}
                    onChange={(e) => setExactEmailInput(e.target.value)}
                    placeholder="Masukkan alamat email lengkap pengguna terdaftar..."
                    className="flex-1 min-h-[42px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs sm:text-sm"
                  />
                  <button
                    type="submit"
                    disabled={lookupBusy}
                    className="yufa-press min-h-[42px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold cursor-pointer whitespace-nowrap"
                  >
                    {lookupBusy ? 'Memeriksa...' : 'Verifikasi Email'}
                  </button>
                </div>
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

              {verifiedUser && renderUserCard(verifiedUser, 'Terverifikasi')}

              <form onSubmit={handleSearchUsers} className="flex flex-wrap items-center gap-2.5 pt-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={emailQuery}
                    onChange={(e) => setEmailQuery(e.target.value)}
                    placeholder="Filter daftar berdasarkan email atau nama..."
                    className="w-full min-h-[42px] pl-10 pr-4 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <select
                  value={filterUserPlan}
                  onChange={(e) =>
                    setFilterUserPlan(e.target.value as 'all' | 'Basic' | 'Max' | 'Ultra')
                  }
                  className="min-h-[42px] px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs sm:text-sm"
                >
                  <option value="all">Semua Plan</option>
                  <option value="Ultra">Ultra</option>
                  <option value="Max">Max</option>
                  <option value="Basic">Basic</option>
                </select>
                <button
                  type="submit"
                  disabled={searchingUsers}
                  className="yufa-press min-h-[42px] px-4 py-2 rounded-xl bg-slate-800 dark:bg-slate-700 text-white text-xs sm:text-sm font-semibold cursor-pointer"
                >
                  Cari
                </button>
              </form>

              <div className="space-y-3">
                {users
                  .filter((u) => (filterUserPlan === 'all' ? true : u.plan === filterUserPlan))
                  .map((u) => renderUserCard(u))}
              </div>
            </div>
          )}

          {/* TAB 4: DELETION REQUESTS */}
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
                  className="yufa-press min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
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
                    {deletionRequests.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                          Belum ada pengajuan penghapusan akun dari pengguna.
                        </td>
                      </tr>
                    ) : (
                      deletionRequests.map((reqItem) => {
                        const busy = reviewingUid === reqItem.uid;
                        return (
                          <tr key={reqItem.uid}>
                            <td className="px-3.5 py-3">
                              <div className="font-semibold text-slate-900 dark:text-slate-100">
                                {reqItem.email}
                              </div>
                              <div className="text-xs text-slate-500">
                                {reqItem.nickname || 'Pengguna YuFA'}
                              </div>
                            </td>
                            <td className="px-3.5 py-3 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
                              {formatJakartaDateTime(reqItem.requestedAt)}
                            </td>
                            <td className="px-3.5 py-3 text-xs font-semibold">
                              {reqItem.status === 'approved' ? (
                                <span className="text-emerald-600 dark:text-emerald-400">Di-ACC</span>
                              ) : reqItem.status === 'rejected' ? (
                                <span className="text-red-600 dark:text-red-400">Ditolak</span>
                              ) : (
                                <span className="text-amber-600 dark:text-amber-400">
                                  Menunggu ACC
                                </span>
                              )}
                            </td>
                            <td className="px-3.5 py-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {reqItem.status !== 'approved' && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleReviewDeletion(reqItem.uid, 'approved')}
                                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                                  >
                                    ACC Hapus
                                  </button>
                                )}
                                {reqItem.status !== 'rejected' && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleReviewDeletion(reqItem.uid, 'rejected')}
                                    className="px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 text-xs font-semibold cursor-pointer"
                                  >
                                    Tolak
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
