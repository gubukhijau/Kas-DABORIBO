import type { Timestamp } from 'firebase/firestore';

export type AdminRole = 'super_admin' | 'admin' | 'bendahara' | 'viewer';
export type TransactionType = 'income' | 'expense';
export type PaymentMethod = 'Tunai' | 'Transfer Bank' | 'QRIS' | 'E-Wallet' | 'Lainnya';
export type MemberStatus = 'Aktif' | 'Nonaktif';
export type DueFrequency = 'Bulanan' | 'Tahunan' | 'Insidental';
export type PaymentStatus = 'Lunas' | 'Sebagian' | 'Belum Lunas';
export type FiscalPeriod = 'bulanan' | 'triwulan' | 'tahunan';

export type AuditAction =
  | 'LOGIN'
  | 'LOGOUT'
  | 'CREATE_TRANSACTION'
  | 'UPDATE_TRANSACTION'
  | 'DELETE_TRANSACTION'
  | 'CREATE_CATEGORY'
  | 'UPDATE_CATEGORY'
  | 'DELETE_CATEGORY'
  | 'CREATE_MEMBER'
  | 'UPDATE_MEMBER'
  | 'DELETE_MEMBER'
  | 'CREATE_DUE'
  | 'UPDATE_DUE'
  | 'DELETE_DUE'
  | 'CREATE_PAYMENT'
  | 'UPDATE_PAYMENT'
  | 'DELETE_PAYMENT'
  | 'UPDATE_SETTINGS'
  | 'ADJUST_BALANCE'
  | 'CREATE_ADMIN'
  | 'UPDATE_ADMIN'
  | 'DELETE_ADMIN'
  | 'EXPORT_REPORT'
  | 'CREATE_BACKUP';

export interface Administrator {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  active: boolean;
  photoURL?: string;
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface AppSettings {
  organizationName: string;
  appName: string;
  appSubtitle: string;
  logoUrl: string;
  address: string;
  contactPhone: string;
  contactEmail: string;
  description: string;
  footerText: string;
  primaryColor: string;
  currency: 'IDR';
  enableMembers: boolean;
  initialBalance: number;
  bookkeepingStartDate: string;
  fiscalPeriod: FiscalPeriod;
  fiscalYear: number;
  updatedBy: string;
  updatedAt?: Timestamp | null;
}

export interface Category {
  id: string;
  name: string;
  type: TransactionType;
  description?: string;
  active: boolean;
  isSystem?: boolean;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface TransactionRecord {
  id: string;
  transactionId: string;
  date: string; // YYYY-MM-DD
  type: TransactionType;
  categoryId: string;
  title: string;
  description: string;
  amount: number;
  paymentMethod: PaymentMethod;
  proofUrl?: string;
  memberId?: string;
  dueId?: string;
  paymentId?: string;
  createdBy: string;
  createdByName?: string;
  updatedBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface MemberRecord {
  id: string;
  memberCode: string;
  fullName: string;
  whatsapp: string;
  address: string;
  joinDate: string; // YYYY-MM-DD
  status: MemberStatus;
  notes?: string;
  createdBy: string;
  updatedBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface DueRecord {
  id: string;
  name: string;
  amount: number;
  period: string;
  frequency: DueFrequency;
  dueDate?: string;
  description?: string;
  active: boolean;
  targetCount?: number;
  createdBy: string;
  updatedBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface PaymentRecord {
  id: string;
  dueId: string;
  memberId?: string;
  payerName: string;
  period: string;
  amountDue: number;
  amountPaid: number;
  status: PaymentStatus;
  paymentDate: string; // YYYY-MM-DD
  paymentMethod: PaymentMethod;
  transactionId?: string;
  notes?: string;
  createdBy: string;
  updatedBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface BalanceAdjustment {
  id: string;
  previousBalance: number;
  newBalance: number;
  delta: number;
  reason: string;
  createdBy: string;
  createdByName?: string;
  createdAt?: Timestamp | null;
}

export interface AuditLogRecord {
  id: string;
  adminEmail: string;
  adminName: string;
  action: AuditAction;
  entityType: string;
  entityId?: string;
  summary: string;
  createdAt?: Timestamp | null;
}

export interface BackupRecord {
  id: string;
  format: 'JSON' | 'XLSX' | 'PDF';
  label: string;
  recordCounts?: Record<string, number>;
  createdBy: string;
  createdByName?: string;
  createdAt?: Timestamp | null;
}

export interface PublicSummary {
  organizationName?: string;
  appName: string;
  appSubtitle?: string;
  logoUrl?: string;
  footerText?: string;
  fiscalYear: number;
  initialBalance: number;
  totalIncome: number;
  totalExpense: number;
  currentBalance: number;
  transactionCount: number;
  monthlyDueAmount?: number;
  updatedAt?: Timestamp | null;
}

export interface PublicLedgerEntry {
  id: string;
  transactionId: string;
  date: string;
  type: TransactionType;
  categoryName: string;
  title: string;
  description?: string;
  amount: number;
  paymentMethod: PaymentMethod;
  updatedAt?: Timestamp | null;
}

export interface PublicMemberPaymentItem {
  dueName: string;
  period: string;
  amountDue: number;
  amountPaid: number;
  status: PaymentStatus;
  paymentDate: string;
}

export interface PublicMemberEntry {
  id: string;
  memberCode: string;
  fullName: string;
  status: MemberStatus;
  totalPaid: number;
  paymentsCount: number;
  lastPaymentDate: string;
  payments: PublicMemberPaymentItem[];
  updatedAt?: Timestamp | null;
}

export type NavRoute =
  | 'dashboard'
  | 'transactions-all'
  | 'transactions-income'
  | 'transactions-expense'
  | 'dues-list'
  | 'dues-payments'
  | 'dues-recap'
  | 'members'
  | 'reports'
  | 'audit-logs'
  | 'settings';
