import { APP_LOGO_URL, todayISO } from './format';
import type { AppSettings, Category } from '../types';

export function buildDefaultSettings(updatedBy: string): Omit<AppSettings, 'updatedAt'> {
  return {
    organizationName: 'REMAKO DABORIBO',
    appName: 'REMAKO DABORIBO',
    appSubtitle: 'Sistem Informasi Keuangan Online',
    logoUrl: APP_LOGO_URL,
    address: '',
    contactPhone: '',
    contactEmail: updatedBy.toLowerCase(),
    description: 'Sistem manajemen kas, iuran, pemasukan, pengeluaran, dan laporan keuangan terpadu.',
    footerText: 'REMAKO DABORIBO · Sistem Informasi Keuangan Online',
    primaryColor: '#65A30D',
    currency: 'IDR',
    enableMembers: true,
    initialBalance: 0,
    bookkeepingStartDate: todayISO(),
    fiscalPeriod: 'tahunan',
    fiscalYear: new Date().getFullYear(),
    updatedBy: updatedBy.toLowerCase(),
  };
}

export interface DefaultCategorySeed {
  id: string;
  name: string;
  type: 'income' | 'expense';
  description: string;
  isSystem: boolean;
}

export const DEFAULT_CATEGORIES: DefaultCategorySeed[] = [
  {
    id: 'cat_iuran_anggota',
    name: 'Iuran Anggota',
    type: 'income',
    description: 'Pembayaran iuran rutin atau insidental dari anggota.',
    isSystem: true,
  },
  {
    id: 'cat_sumbangan',
    name: 'Sumbangan',
    type: 'income',
    description: 'Donasi atau sumbangan sukarela.',
    isSystem: false,
  },
  {
    id: 'cat_dana_tambahan',
    name: 'Dana Tambahan',
    type: 'income',
    description: 'Dana bantuan, hibah, atau tambahan modal kas.',
    isSystem: false,
  },
  {
    id: 'cat_pendapatan_lain',
    name: 'Pendapatan Lainnya',
    type: 'income',
    description: 'Sumber pemasukan lain di luar kategori utama.',
    isSystem: false,
  },
  {
    id: 'cat_operasional',
    name: 'Operasional',
    type: 'expense',
    description: 'Biaya operasional rutin organisasi.',
    isSystem: false,
  },
  {
    id: 'cat_perlengkapan',
    name: 'Pembelian Perlengkapan',
    type: 'expense',
    description: 'Pengadaan alat, inventaris, dan perlengkapan.',
    isSystem: false,
  },
  {
    id: 'cat_konsumsi',
    name: 'Konsumsi',
    type: 'expense',
    description: 'Biaya makan, minum, dan konsumsi rapat/kegiatan.',
    isSystem: false,
  },
  {
    id: 'cat_kegiatan',
    name: 'Kegiatan',
    type: 'expense',
    description: 'Anggaran pelaksanaan program dan acara.',
    isSystem: false,
  },
  {
    id: 'cat_pengeluaran_lain',
    name: 'Pengeluaran Lainnya',
    type: 'expense',
    description: 'Pengeluaran lain di luar kategori utama.',
    isSystem: false,
  },
];

export const PAYMENT_METHODS = ['Tunai', 'Transfer Bank', 'QRIS', 'E-Wallet', 'Lainnya'] as const;

export function getCategoryName(categories: Category[], categoryId: string): string {
  return categories.find((c) => c.id === categoryId)?.name || 'Lainnya';
}
