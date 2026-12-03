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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
    >
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 8 }}
        transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
        style={{ willChange: 'transform, opacity' }}
        className="yufa-liquid-glass w-full max-w-xl max-h-[85vh] flex flex-col rounded-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200/70 dark:border-slate-800/70">
          <h2
            id="legal-modal-title"
            className="text-base font-semibold text-slate-900 dark:text-slate-100"
          >
            {isPrivacy ? 'Kebijakan Privasi YuFA AI' : 'Syarat & Kebijakan Layanan YuFA AI'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="yufa-press min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {isPrivacy ? (
            <>
              <p>
                YuFA AI berkomitmen menjaga kerahasiaan data pengguna, tidak menyalahgunakan
                informasi akun terdaftar, serta melindungi percakapan yang bersifat pribadi maupun
                sensitif.
              </p>
              <div className="space-y-1.5">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                  1. Perlindungan Data Terdaftar & Privasi Chat
                </h3>
                <p>
                  Informasi profil seperti alamat email, nama panggilan, nama lengkap (opsional),
                  tanggal lahir, foto profil, dan preferensi interaksi dikelola secara aman semata
                  untuk pengoperasian layanan YuFA AI dan tidak diperjualbelikan atau disalahgunakan.
                  Fitur Kunci Chat 6 karakter tersedia untuk membatasi akses percakapan oleh pihak
                  lain.
                </p>
              </div>
              <div className="space-y-1.5">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                  2. Pelatihan Model AI & Pesan Sementara
                </h3>
                <p>
                  Percakapan reguler yang tidak ditandai sebagai privasi atau Pesan Sementara dapat
                  digunakan untuk peningkatan mutu dan pelatihan model AI YuFA. Percakapan dalam mode
                  Pesan Sementara tidak disimpan ke riwayat server, tidak dimasukkan ke memori
                  refleksi, dan dikecualikan dari pelatihan model.
                </p>
              </div>
              <div className="space-y-1.5">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                  3. Pengaturan Memori & Topik Sensitif
                </h3>
                <p>
                  Melalui Pengaturan Kecerdasan, Anda memiliki kendali penuh untuk mengaktifkan atau
                  mematikan pembuatan memori otomatis maupun penyimpanan memori bertopik sensitif
                  (seperti kondisi kesehatan atau keyakinan/agama), serta dapat menghapusnya kapan
                  saja.
                </p>
              </div>
            </>
          ) : (
            <>
              <p>
                Dengan mendaftar dan menggunakan YuFA AI, Anda menyetujui ketentuan layanan yang
                berlaku demi menjaga keamanan serta kenyamanan seluruh pengguna.
              </p>
              <div className="space-y-1.5">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                  1. Kebijakan Pelanggaran & Pembatasan Akun Otomatis
                </h3>
                <p>
                  Pengguna dilarang menyampaikan kata-kata kasar yang melecehkan, ancaman kekerasan,
                  atau penyalahgunaan sistem. Sistem moderasi YuFA memberikan hingga 10 kali
                  peringatan sebelum membatasi akun (banned) secara otomatis dalam jangka waktu
                  tertentu. Admin berhak meninjau maupun mencabut pembatasan tersebut melalui Panel
                  Admin.
                </p>
              </div>
              <div className="space-y-1.5">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                  2. Batasan Usia di Bawah 18 Tahun
                </h3>
                <p>
                  Pengguna yang mendaftarkan tanggal lahir di bawah usia 18 tahun akan mendapatkan
                  pembatasan dan penyesuaian keamanan konten secara otomatis guna memastikan interaksi
                  tetap aman dan sesuai usia.
                </p>
              </div>
              <div className="space-y-1.5">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                  3. Langganan Paket, Pembatalan, dan Ketepatan Informasi
                </h3>
                <p>
                  Jika paket berbayar (Max atau Ultra) dibatalkan oleh pengguna, sisa masa berlaku
                  tetap berjalan penuh hingga tanggal berakhir yang tercatat. YuFA berupaya menyajikan
                  informasi yang tepat, namun verifikasi mandiri tetap disarankan untuk keputusan
                  medis, hukum, atau keuangan.
                </p>
              </div>
            </>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200/70 dark:border-slate-800/70 flex justify-end">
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
