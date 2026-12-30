import type { Timestamp } from 'firebase/firestore';

export const APP_LOGO_URL = '/src/assets/images/remako_daboribo_logo_1798651902141.jpg';
export const LOGIN_PANEL_URL = '/src/assets/images/finance_login_panel_1798651903054.jpg';

const INDONESIAN_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

/**
 * Format angka menjadi Rupiah sesuai standar: Rp1.000.000
 */
export function formatRupiah(value: number | null | undefined): string {
  const num = Number.isFinite(Number(value)) ? Math.round(Number(value)) : 0;
  const abs = Math.abs(num);
  const formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return num < 0 ? `-Rp${formatted}` : `Rp${formatted}`;
}

/**
 * Format angka ringkas untuk sumbu grafik
 */
export function formatRupiahCompact(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    return `${sign}Rp${(abs / 1_000_000_000).toFixed(1).replace('.', ',')}M`;
  }
  if (abs >= 1_000_000) {
    return `${sign}Rp${(abs / 1_000_000).toFixed(1).replace('.', ',')}jt`;
  }
  if (abs >= 1_000) {
    return `${sign}Rp${Math.round(abs / 1_000)}rb`;
  }
  return `${sign}Rp${abs}`;
}

/**
 * Format input string angka ke tampilan ribuan Indonesia (1.000.000)
 */
export function formatThousandsInput(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  return digits.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function parseThousandsInput(formatted: string): number {
  const digits = formatted.replace(/\D/g, '');
  if (!digits) return 0;
  const parsed = Number(digits);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Format tanggal YYYY-MM-DD ke format Indonesia: 31 Desember 2026
 */
export function formatDateID(dateStr: string | undefined | null): string {
  if (!dateStr) return '-';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const year = Number(parts[0]);
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  if (!year || monthIdx < 0 || monthIdx > 11 || !day) return dateStr;
  return `${day} ${INDONESIAN_MONTHS[monthIdx]} ${year}`;
}

export function formatMonthYearID(yearMonth: string): string {
  const parts = yearMonth.split('-');
  if (parts.length < 2) return yearMonth;
  const year = Number(parts[0]);
  const monthIdx = Number(parts[1]) - 1;
  if (!year || monthIdx < 0 || monthIdx > 11) return yearMonth;
  return `${INDONESIAN_MONTHS[monthIdx]} ${year}`;
}

export function getShortMonthLabel(yearMonth: string): string {
  const parts = yearMonth.split('-');
  if (parts.length < 2) return yearMonth;
  const monthIdx = Number(parts[1]) - 1;
  if (monthIdx < 0 || monthIdx > 11) return yearMonth;
  return `${SHORT_MONTHS[monthIdx]} ${parts[0].slice(2)}`;
}

export function formatTimestampID(ts: Timestamp | null | undefined): string {
  if (!ts) return '-';
  const date = typeof ts.toDate === 'function' ? ts.toDate() : new Date();
  const day = date.getDate();
  const month = INDONESIAN_MONTHS[date.getMonth()];
  const year = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${day} ${month} ${year}, ${hh}:${mm}`;
}

export function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function currentYearMonth(): string {
  return todayISO().slice(0, 7);
}

export function generateCode(prefix: string): string {
  const d = new Date();
  const y = String(d.getFullYear()).slice(-2);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `${prefix}-${y}${m}${day}-${rand}`;
}

export function emailToAdminId(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
}

export function getRoleLabel(role: string): string {
  switch (role) {
    case 'super_admin':
      return 'Super Admin';
    case 'admin':
      return 'Administrator';
    case 'bendahara':
      return 'Bendahara';
    case 'viewer':
      return 'Peninjau';
    default:
      return role;
  }
}

export function getAuditActionLabel(action: string): string {
  const map: Record<string, string> = {
    LOGIN: 'Login Admin',
    LOGOUT: 'Logout Admin',
    CREATE_TRANSACTION: 'Tambah Transaksi',
    UPDATE_TRANSACTION: 'Ubah Transaksi',
    DELETE_TRANSACTION: 'Hapus Transaksi',
    CREATE_CATEGORY: 'Tambah Kategori',
    UPDATE_CATEGORY: 'Ubah Kategori',
    DELETE_CATEGORY: 'Hapus Kategori',
    CREATE_MEMBER: 'Tambah Anggota',
    UPDATE_MEMBER: 'Ubah Anggota',
    DELETE_MEMBER: 'Hapus Anggota',
    CREATE_DUE: 'Tambah Jenis Iuran',
    UPDATE_DUE: 'Ubah Jenis Iuran',
    DELETE_DUE: 'Hapus Jenis Iuran',
    CREATE_PAYMENT: 'Catat Pembayaran Iuran',
    UPDATE_PAYMENT: 'Ubah Pembayaran Iuran',
    DELETE_PAYMENT: 'Hapus Pembayaran Iuran',
    UPDATE_SETTINGS: 'Perbarui Pengaturan',
    ADJUST_BALANCE: 'Koreksi Saldo Awal',
    CREATE_ADMIN: 'Tambah Administrator',
    UPDATE_ADMIN: 'Ubah Administrator',
    DELETE_ADMIN: 'Hapus Administrator',
    EXPORT_REPORT: 'Ekspor Laporan',
    CREATE_BACKUP: 'Buat Backup Data',
  };
  return map[action] || action;
}
