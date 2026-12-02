import { X } from 'lucide-react';
import { motion } from 'motion/react';

export type LegalDocType = 'privacy' | 'terms';

interface LegalModalProps {
  docType: LegalDocType;
  onClose: () => void;
}

export function LegalModal({ docType, onClose }: LegalModalProps) {
  const isPrivacy = docType === 'privacy';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
    >
      <motion.div
        initial={{ opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 8, scale: 0.98 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-xl max-h-[85vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 id="legal-modal-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {isPrivacy ? 'Kebijakan Privasi YuFA' : 'Syarat Layanan YuFA'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="yufa-press min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {isPrivacy ? (
            <>
              <p>
                YuFA menghargai privasi Anda. Dokumen ini menjelaskan bagaimana informasi akun dan
                percakapan Anda dikelola saat menggunakan layanan YuFA.
              </p>
              <div className="space-y-1.5">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                  1. Data yang Dikumpulkan
                </h3>
                <p>
                  Kami menyimpan informasi profil yang Anda berikan saat pendaftaran (nama panggilan,
                  tanggal lahir, gender, preferensi gaya interaksi, alamat email Google, dan foto
                  profil) serta riwayat percakapan reguler agar Anda dapat mengaksesnya kembali.
                </p>
              </div>
              <div className="space-y-1.5">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                  2. Chat Sementara
                </h3>
                <p>
                  Saat fitur Chat Sementara diaktifkan, isi percakapan hanya berada di memori sesi
                  aktif dan tidak disimpan ke riwayat basis data. Kuota harian tetap dihitung sesuai
                  paket aktif Anda.
                </p>
              </div>
              <div className="space-y-1.5">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                  3. Keamanan & Perlindungan Usia
                </h3>
                <p>
                  Tanggal lahir digunakan untuk menyesuaikan gaya bahasa serta menjaga keamanan
                  konten bagi pengguna di bawah 18 tahun. Data Anda tidak diperjualbelikan kepada
                  pihak mana pun.
                </p>
              </div>
            </>
          ) : (
            <>
              <p>
                Dengan mengakses atau menggunakan YuFA, Anda menyetujui ketentuan penggunaan layanan
                berikut ini.
              </p>
              <div className="space-y-1.5">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                  1. Penggunaan yang Bertanggung Jawab
                </h3>
                <p>
                  YuFA tidak boleh digunakan untuk aktivitas ilegal, penyebaran konten berbahaya,
                  pelecehan, maupun upaya menyalahgunakan batas laju dan kuota sistem.
                </p>
              </div>
              <div className="space-y-1.5">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                  2. Paket, Kuota, dan Kode Upgrade
                </h3>
                <p>
                  Kuota harian dihitung per pengguna sesuai paket aktif (Basic, Max, atau Ultra) dan
                  direset setiap pukul 00:00 WIB. Kode upgrade bersifat unik untuk satu kali penukaran
                  dan memiliki masa berlaku tertentu.
                </p>
              </div>
              <div className="space-y-1.5">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                  3. Ketepatan Informasi
                </h3>
                <p>
                  YuFA berusaha memberikan jawaban yang akurat, namun pengguna tetap disarankan
                  melakukan verifikasi mandiri untuk keputusan kritis di bidang medis, hukum, atau
                  keuangan.
                </p>
              </div>
            </>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="yufa-press px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium cursor-pointer"
          >
            Mengerti
          </button>
        </div>
      </motion.div>
    </div>
  );
}
