import { Check, KeyRound, Tag, X } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useState, type FormEvent } from 'react';
import { fetchBillingCatalogApi, previewVoucherApi } from '../lib/api';
import { FORMAL_PLAN_DETAILS, formatIdrCurrency } from '../lib/constants';
import type { PlanPricingConfig, PlanType, VoucherCodeRecord } from '../types';
import { PlanEmblem } from './PlanEmblem';

interface PlanUpgradeModalProps {
  currentPlan: PlanType;
  onClose: () => void;
  onSwitchToRedeemCode: () => void;
}

export function PlanUpgradeModal({
  currentPlan,
  onClose,
  onSwitchToRedeemCode,
}: PlanUpgradeModalProps) {
  const [pricing, setPricing] = useState<PlanPricingConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedPlan, setSelectedPlan] = useState<'Max' | 'Ultra'>(
    currentPlan === 'Max' ? 'Ultra' : 'Max'
  );
  const [voucherInput, setVoucherInput] = useState('');
  const [checkingVoucher, setCheckingVoucher] = useState(false);
  const [appliedVoucher, setAppliedVoucher] = useState<{
    voucher: VoucherCodeRecord;
    finalPriceIdr: number;
  } | null>(null);
  const [voucherError, setVoucherError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchBillingCatalogApi()
      .then((cfg) => {
        if (active) setPricing(cfg);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleApplyVoucher = async (e: FormEvent) => {
    e.preventDefault();
    setVoucherError(null);
    setAppliedVoucher(null);
    const code = voucherInput.trim().toUpperCase();
    if (!code) return;
    setCheckingVoucher(true);
    try {
      const res = await previewVoucherApi(code, selectedPlan);
      setAppliedVoucher({
        voucher: res.voucher,
        finalPriceIdr: res.finalPriceIdr,
      });
    } catch (err) {
      setVoucherError(err instanceof Error ? err.message : 'Kode voucher tidak berlaku.');
    } finally {
      setCheckingVoucher(false);
    }
  };

  const visiblePlans = (['Max', 'Ultra'] as const).filter(
    (p) => !pricing || pricing.plans[p]?.visible !== false
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upgrade-popup-title"
    >
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 8 }}
        transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
        style={{ willChange: 'transform, opacity' }}
        className="yufa-liquid-glass w-full max-w-2xl max-h-[90dvh] flex flex-col rounded-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200/70 dark:border-slate-800/70">
          <div>
            <h2
              id="upgrade-popup-title"
              className="text-base font-bold text-slate-900 dark:text-slate-100"
            >
              Pilihan Paket & Upgrade Layanan YuFA
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Paket saat ini: {currentPlan}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="yufa-tap min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-5">
          {/* Formal Basic summary */}
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-slate-50/75 dark:bg-slate-950/40 p-3.5 space-y-1.5">
            <div className="flex items-center gap-2">
              <PlanEmblem plan="Basic" size="sm" interactive={false} />
              <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                {FORMAL_PLAN_DETAILS.Basic.headline}
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {FORMAL_PLAN_DETAILS.Basic.description}
            </p>
          </div>

          {loading ? (
            <div className="py-8 text-center text-xs text-slate-500">
              Memuat informasi harga paket terbaru...
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {visiblePlans.map((planName) => {
                const entry = pricing?.plans[planName];
                const detail = FORMAL_PLAN_DETAILS[planName];
                const isSelected = selectedPlan === planName;
                const basePrice = entry?.basePriceIdr ?? (planName === 'Ultra' ? 129000 : 49000);
                const planDiscount = entry?.discountPercent ?? 0;
                const afterPlanDiscount = Math.round(basePrice * (1 - planDiscount / 100));
                const effectivePrice =
                  isSelected && appliedVoucher ? appliedVoucher.finalPriceIdr : afterPlanDiscount;

                return (
                  <button
                    key={planName}
                    type="button"
                    onClick={() => {
                      setSelectedPlan(planName);
                      setAppliedVoucher(null);
                      setVoucherError(null);
                    }}
                    className={`yufa-tap yufa-liquid-card text-left rounded-2xl p-4 border space-y-3 cursor-pointer flex flex-col justify-between ${
                      isSelected
                        ? 'border-blue-600 ring-1 ring-blue-500/20'
                        : 'border-slate-200/80 dark:border-slate-800/80 hover:border-blue-400/60'
                    }`}
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <PlanEmblem plan={planName} size="md" interactive={false} />
                          <div>
                            <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                              {planName}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {entry?.label || `${entry?.durationDays ?? 30} Hari`}
                            </div>
                          </div>
                        </div>
                        {isSelected && (
                          <Check className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                        )}
                      </div>

                      <div className="space-y-0.5">
                        <div className="flex items-baseline gap-2">
                          <span className="text-lg font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
                            {formatIdrCurrency(effectivePrice)}
                          </span>
                          {(planDiscount > 0 || (isSelected && appliedVoucher)) && (
                            <span className="text-xs font-mono tabular-nums text-slate-400 line-through">
                              {formatIdrCurrency(basePrice)}
                            </span>
                          )}
                        </div>
                        {(planDiscount > 0 || entry?.note) && (
                          <p className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">
                            {planDiscount > 0 ? `Potongan paket ${planDiscount}%` : ''}
                            {planDiscount > 0 && entry?.note ? ' · ' : ''}
                            {entry?.note || ''}
                          </p>
                        )}
                      </div>

                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {detail.description}
                      </p>

                      <ul className="space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                        {detail.highlights.map((item) => (
                          <li key={item} className="flex items-start gap-1.5">
                            <span className="text-blue-600 dark:text-blue-400">•</span>
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Voucher Discount Preview */}
          <form
            onSubmit={handleApplyVoucher}
            className="rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-white/60 dark:bg-slate-950/40 p-3.5 space-y-2.5"
          >
            <label
              htmlFor="voucher-code-input"
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200"
            >
              <Tag className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Kode Kupon / Voucher Diskon</span>
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="voucher-code-input"
                type="text"
                maxLength={24}
                value={voucherInput}
                onChange={(e) => setVoucherInput(e.target.value.toUpperCase())}
                placeholder="Masukkan kode voucher..."
                className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono text-xs sm:text-sm uppercase text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="submit"
                disabled={checkingVoucher || !voucherInput.trim()}
                className="yufa-press min-h-[40px] px-4 py-2 rounded-xl bg-slate-800 dark:bg-slate-700 hover:bg-slate-900 dark:hover:bg-slate-600 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                {checkingVoucher ? 'Memeriksa...' : 'Terapkan Voucher'}
              </button>
            </div>
            {appliedVoucher && (
              <p className="text-xs text-emerald-700 dark:text-emerald-300 font-medium">
                Voucher {appliedVoucher.voucher.code} aktif ({appliedVoucher.voucher.discountPercent}%
                ekstra diskon) · Estimasi total:{' '}
                <span className="font-mono tabular-nums font-bold">
                  {formatIdrCurrency(appliedVoucher.finalPriceIdr)}
                </span>
              </p>
            )}
            {voucherError && (
              <p className="text-xs text-red-600 dark:text-red-400">{voucherError}</p>
            )}
          </form>

          {/* Actions */}
          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              disabled
              className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-xs sm:text-sm font-semibold cursor-not-allowed"
            >
              {pricing?.comingSoon !== false
                ? 'Upgrade Plan (Coming Soon)'
                : 'Upgrade Plan'}
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onSwitchToRedeemCode();
              }}
              className="yufa-press flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold cursor-pointer"
            >
              <KeyRound className="w-4 h-4" />
              <span>Gunakan Kode Upgrade 8 Digit</span>
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
