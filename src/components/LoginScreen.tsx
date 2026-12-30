import React, { useState } from 'react';
import { ShieldAlert, LogOut, Loader2, Lock, ArrowLeft } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { APP_LOGO_URL, LOGIN_PANEL_URL } from '../lib/format';

export function LoginScreen({ onBackToPublic }: { onBackToPublic?: () => void }) {
  const { authStatus, authError, user, signInWithGoogle, logout } = useApp();
  const [signingIn, setSigningIn] = useState(false);

  const handleLogin = async () => {
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAF7] flex items-stretch">
      {/* Left Brand & Auth Column */}
      <div className="flex-1 flex flex-col justify-between p-6 sm:p-10 lg:p-14 max-w-2xl mx-auto w-full">
        {/* Top Wordmark */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white border border-[#E5E7EB] flex items-center justify-center overflow-hidden shrink-0">
              <img
                src={APP_LOGO_URL}
                alt="Logo REMAKO DABORIBO"
                referrerPolicy="no-referrer"
                className="w-8 h-8 object-contain"
              />
            </div>
            <span className="text-base font-bold tracking-tight text-[#365314] font-display whitespace-nowrap">
              REMAKO DABORIBO
            </span>
          </div>
          {onBackToPublic && (
            <button
              type="button"
              onClick={onBackToPublic}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B7280] hover:text-[#365314] transition-colors cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Laporan Publik
            </button>
          )}
        </div>

        {/* Main Card */}
        <div className="my-10 w-full max-w-md mx-auto">
          <p className="text-xs font-medium text-[#65A30D] mb-2">
            Sistem Informasi Keuangan Online
          </p>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#1F2937] leading-tight text-balance mb-3">
            Kelola kas dan iuran secara transparan.
          </h1>
          <p className="text-sm text-[#6B7280] leading-relaxed mb-8">
            Panel administrasi terpusat untuk pencatatan pemasukan, pengeluaran, iuran anggota, dan pelaporan keuangan real-time.
          </p>

          {authStatus === 'unauthorized' ? (
            <div className="bg-white border border-red-200 rounded-2xl p-6 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-[#1F2937]">Akses Ditolak</h2>
                  <p className="text-xs text-[#6B7280] mt-1 leading-relaxed">
                    {authError ||
                      'Akun Google ini tidak memiliki izin sebagai administrator REMAKO DABORIBO.'}
                  </p>
                </div>
              </div>
              {user && (
                <div className="flex items-center gap-3 p-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB]">
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || 'Akun Google'}
                      referrerPolicy="no-referrer"
                      className="w-9 h-9 rounded-full object-cover shrink-0"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-full bg-[#E5E7EB] flex items-center justify-center text-xs font-semibold text-[#374151] shrink-0">
                      {(user.email || 'U')[0].toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-[#1F2937] truncate">
                      {user.displayName || 'Pengguna Google'}
                    </p>
                    <p className="text-xs text-[#6B7280] truncate">{user.email}</p>
                  </div>
                </div>
              )}
              <button
                type="button"
                onClick={logout}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#1F2937] hover:bg-[#111827] text-white text-sm font-medium rounded-xl transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Keluar &amp; Gunakan Akun Lain
              </button>
            </div>
          ) : (
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6 space-y-5">
              <div>
                <h2 className="text-base font-semibold text-[#1F2937]">Masuk Administrator</h2>
                <p className="text-xs text-[#6B7280] mt-1">
                  Hanya akun Google administrator terdaftar yang dapat mengakses sistem.
                </p>
              </div>

              {authError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 leading-relaxed">
                  {authError}
                </div>
              )}

              <button
                type="button"
                onClick={handleLogin}
                disabled={signingIn}
                className="w-full flex items-center justify-center gap-3 px-4 py-3 bg-[#65A30D] hover:bg-[#365314] text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer disabled:opacity-70"
              >
                {signingIn ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#FFFFFF"
                      d="M21.35 11.1H12v2.9h5.35c-.23 1.5-1.72 4.4-5.35 4.4-3.22 0-5.85-2.66-5.85-5.95S8.78 6.5 12 6.5c1.83 0 3.06.78 3.76 1.45l2.56-2.47C16.68 3.96 14.55 3 12 3 7.03 3 3 7.03 3 12s4.03 9 9 9c5.19 0 8.63-3.65 8.63-8.79 0-.59-.06-1.04-.14-1.11z"
                    />
                  </svg>
                )}
                {signingIn ? 'Menghubungkan ke Google...' : 'Masuk dengan Google'}
              </button>

              <div className="flex items-start gap-2.5 pt-2 border-t border-[#F3F4F6] text-xs text-[#6B7280]">
                <Lock className="w-3.5 h-3.5 text-[#65A30D] shrink-0 mt-0.5" />
                <span>
                  Registrasi publik dan login kata sandi dinonaktifkan demi keamanan data keuangan.
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="text-xs text-[#6B7280] flex flex-wrap items-center justify-between gap-2">
          <span>REMAKO DABORIBO</span>
          <span>Hak akses dilindungi Firebase Security Rules</span>
        </div>
      </div>

      {/* Right Visual Column (Desktop) */}
      <div className="hidden lg:block lg:w-[46%] xl:w-[50%] relative overflow-hidden bg-[#365314]">
        <img
          src={LOGIN_PANEL_URL}
          alt="Atrium arsitektur modern REMAKO DABORIBO"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#1a2e05]/85 via-[#365314]/35 to-transparent" />
        <div className="absolute bottom-10 left-10 right-10 text-white">
          <div className="w-10 h-1 bg-[#A3E635] rounded-full mb-5" />
          <p className="text-2xl font-semibold font-display leading-snug max-w-md text-balance">
            Pembukuan akurat, audit transparan, dan laporan siap cetak dalam satu sistem.
          </p>
          <p className="text-sm text-white/80 mt-3 max-w-md">
            Seluruh transaksi tersinkronisasi aman ke Cloud Firestore dengan pencatatan riwayat aktivitas administrator.
          </p>
        </div>
      </div>
    </div>
  );
}
