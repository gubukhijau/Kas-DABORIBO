import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from './firebase';
import { getCategoryName } from './defaults';
import { clampString } from './validation';
import type {
  AppSettings,
  Category,
  DueRecord,
  MemberRecord,
  PaymentRecord,
  PublicMemberPaymentItem,
  TransactionRecord,
} from '../types';

/**
 * Syncs non-PII financial summary to public_summary/overview so visitors on the
 * public homepage can see real-time balances without accessing protected collections.
 */
export async function syncPublicSummary(
  settings: AppSettings,
  transactions: TransactionRecord[],
  dues: DueRecord[] = []
): Promise<void> {
  let totalIncome = 0;
  let totalExpense = 0;
  for (const tx of transactions) {
    if (tx.type === 'income') totalIncome += Number(tx.amount) || 0;
    else totalExpense += Number(tx.amount) || 0;
  }
  const initialBalance = Number(settings.initialBalance) || 0;
  const currentBalance = initialBalance + totalIncome - totalExpense;

  // Determine standard monthly dues nominal from active Bulanan due (fallback to first active due)
  const monthlyDue =
    dues.find((d) => d.active && d.frequency === 'Bulanan') ||
    dues.find((d) => d.active) ||
    dues[0];
  const monthlyDueAmount = monthlyDue ? Math.round(Number(monthlyDue.amount) || 0) : 0;

  await setDoc(doc(db, 'public_summary', 'overview'), {
    organizationName: clampString(settings.organizationName || 'REMAKO DABORIBO', 120),
    appName: clampString(settings.appName || 'REMAKO DABORIBO', 80),
    appSubtitle: clampString(settings.appSubtitle || 'Sistem Informasi Keuangan Online', 120),
    logoUrl: clampString(settings.logoUrl || '', 500),
    footerText: clampString(
      settings.footerText || 'REMAKO DABORIBO · Sistem Informasi Keuangan Online',
      200
    ),
    fiscalYear: Math.max(
      2000,
      Math.min(2100, Math.round(Number(settings.fiscalYear) || new Date().getFullYear()))
    ),
    initialBalance,
    totalIncome,
    totalExpense,
    currentBalance,
    transactionCount: transactions.length,
    monthlyDueAmount,
    updatedAt: serverTimestamp(),
  });
}

/**
 * Performs a full reconciliation of public_summary/overview, public_ledger,
 * and public_members (strictly sanitized — NO WhatsApp, address, email, or notes).
 */
export async function reconcilePublicData(
  settings: AppSettings,
  transactions: TransactionRecord[],
  categories: Category[],
  members: MemberRecord[],
  dues: DueRecord[],
  payments: PaymentRecord[]
): Promise<void> {
  await syncPublicSummary(settings, transactions, dues);

  // 1. Reconcile public_ledger
  const txBatch = writeBatch(db);
  const currentTxIds = new Set<string>();
  let txOps = 0;

  for (const tx of transactions.slice(0, 400)) {
    currentTxIds.add(tx.id);
    txBatch.set(doc(db, 'public_ledger', tx.id), {
      transactionId: tx.transactionId,
      date: tx.date,
      type: tx.type,
      categoryName: clampString(getCategoryName(categories, tx.categoryId), 80),
      title: clampString(tx.title, 140),
      description: clampString(tx.description || '', 300),
      amount: Math.round(tx.amount),
      paymentMethod: tx.paymentMethod,
      updatedAt: serverTimestamp(),
    });
    txOps += 1;
  }

  const existingLedgerSnap = await getDocs(query(collection(db, 'public_ledger'), limit(400)));
  existingLedgerSnap.docs.forEach((d) => {
    if (!currentTxIds.has(d.id)) {
      txBatch.delete(d.ref);
      txOps += 1;
    }
  });

  if (txOps > 0) {
    await txBatch.commit();
  }

  // 2. Reconcile public_members (only name, code, status, and dues payment dates)
  const duesMap = new Map<string, string>();
  dues.forEach((d) => duesMap.set(d.id, d.name));

  const memberBatch = writeBatch(db);
  const currentMemberIds = new Set<string>();
  let memberOps = 0;

  for (const m of members.slice(0, 400)) {
    currentMemberIds.add(m.id);
    const normalizedName = m.fullName.trim().toLowerCase();
    const relatedPayments = payments
      .filter(
        (p) =>
          p.memberId === m.id ||
          (!p.memberId && p.payerName.trim().toLowerCase() === normalizedName)
      )
      .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));

    const totalPaid = relatedPayments.reduce((s, p) => s + (Number(p.amountPaid) || 0), 0);
    const paidEntries = relatedPayments.filter((p) => (Number(p.amountPaid) || 0) > 0);
    const lastPaymentDate = paidEntries[0]?.paymentDate || '';

    const sanitizedPayments: PublicMemberPaymentItem[] = relatedPayments.slice(0, 24).map((p) => ({
      dueName: clampString(duesMap.get(p.dueId) || 'Iuran', 80),
      period: clampString(p.period || '', 40),
      amountDue: Math.round(Number(p.amountDue) || 0),
      amountPaid: Math.round(Number(p.amountPaid) || 0),
      status: p.status,
      paymentDate: p.paymentDate,
    }));

    memberBatch.set(doc(db, 'public_members', m.id), {
      memberCode: m.memberCode,
      fullName: clampString(m.fullName, 120),
      status: m.status,
      totalPaid: Math.round(totalPaid),
      paymentsCount: relatedPayments.length,
      lastPaymentDate,
      payments: sanitizedPayments,
      updatedAt: serverTimestamp(),
    });
    memberOps += 1;
  }

  const existingMembersSnap = await getDocs(query(collection(db, 'public_members'), limit(400)));
  existingMembersSnap.docs.forEach((d) => {
    if (!currentMemberIds.has(d.id)) {
      memberBatch.delete(d.ref);
      memberOps += 1;
    }
  });

  if (memberOps > 0) {
    await memberBatch.commit();
  }
}
