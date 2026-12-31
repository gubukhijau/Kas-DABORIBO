import {
  addDoc,
  collection,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db } from './firebase';
import { logAuditEvent } from './audit';
import { generateCode } from './format';
import { clampString, VALIDATION_LIMITS } from './validation';
import type {
  Category,
  DueRecord,
  MemberRecord,
  PaymentRecord,
  PaymentStatus,
  TransactionRecord,
} from '../types';

const DEFAULT_MONTHLY_AMOUNT = 10000;

export function isIuranTransaction(tx: TransactionRecord, categories: Category[]): boolean {
  if (tx.type !== 'income') return false;
  if (tx.categoryId === 'cat_iuran_anggota') return true;
  const catName = categories.find((c) => c.id === tx.categoryId)?.name || '';
  return catName.toLowerCase().includes('iuran');
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Resolves the member name linked to an income iuran transaction.
 * Order:
 * 1. Explicit tx.memberId matching an existing member
 * 2. Longest existing member fullName found inside tx.title or tx.description
 * 3. Labeled pattern in tx.description (Sumber/Dari/Anggota: Name)
 * 4. Trailing segment after " - " in tx.title (e.g. "Iuran Desember 2026 - Sadel")
 */
export function resolveMemberFromTransaction(
  tx: TransactionRecord,
  members: MemberRecord[]
): { existing?: MemberRecord; inferredName: string } {
  if (tx.memberId) {
    const byId = members.find((m) => m.id === tx.memberId);
    if (byId) return { existing: byId, inferredName: byId.fullName };
  }

  const haystack = `${tx.title || ''} ${tx.description || ''}`;
  const sortedByLength = [...members].sort((a, b) => b.fullName.length - a.fullName.length);

  for (const m of sortedByLength) {
    const clean = m.fullName.trim();
    if (clean.length < 2) continue;
    const regex = new RegExp(`(^|[^a-zA-Z0-9])${escapeRegExp(clean)}($|[^a-zA-Z0-9])`, 'i');
    if (regex.test(haystack)) {
      return { existing: m, inferredName: m.fullName };
    }
  }

  const descMatch = (tx.description || '').match(/(?:sumber|dari|anggota|pembayar)\s*:\s*([^\n,;]+)/i);
  if (descMatch && descMatch[1]?.trim()) {
    const candidate = descMatch[1].trim();
    const byName = members.find(
      (m) => m.fullName.trim().toLowerCase() === candidate.toLowerCase()
    );
    return { existing: byName, inferredName: byName?.fullName || candidate };
  }

  const dashParts = (tx.title || '').split(/\s+-\s+/);
  if (dashParts.length > 1) {
    const candidate = dashParts[dashParts.length - 1].trim();
    if (candidate.length >= 2) {
      const byName = members.find(
        (m) => m.fullName.trim().toLowerCase() === candidate.toLowerCase()
      );
      return { existing: byName, inferredName: byName?.fullName || candidate };
    }
  }

  return { inferredName: '' };
}

/**
 * Returns income iuran transactions that have no corresponding payment record yet.
 * Skips CSV-imported rows when CSV payments are already present to prevent double-counting.
 */
export function findUnlinkedIuranTransactions(
  transactions: TransactionRecord[],
  categories: Category[],
  payments: PaymentRecord[],
  members: MemberRecord[]
): TransactionRecord[] {
  const paymentIds = new Set(payments.map((p) => p.id));
  const linkedTxIds = new Set(
    payments.map((p) => p.transactionId).filter((id): id is string => Boolean(id))
  );
  const hasCsvPayments = payments.some((p) =>
    (p.notes || '').includes('Buku Kas Remako Daboribo 2026')
  );

  return transactions.filter((tx) => {
    if (!isIuranTransaction(tx, categories)) return false;
    if (tx.paymentId && paymentIds.has(tx.paymentId)) return false;
    if (linkedTxIds.has(tx.id)) return false;
    if (tx.id.startsWith('csv_') && hasCsvPayments) return false;
    // Only consider transactions where we can identify a member
    const resolved = resolveMemberFromTransaction(tx, members);
    return Boolean(resolved.existing || resolved.inferredName);
  });
}

export interface SyncIuranResult {
  syncedTransactions: number;
  createdMembers: number;
  createdPayments: number;
}

/**
 * Retroactively links any unlinked Iuran income transactions into `members`, `dues`, and `payments`
 * so they appear immediately in Data Iuran and the 12-month Klasemen Anggota.
 */
export async function syncUnlinkedIuranTransactions(params: {
  transactions: TransactionRecord[];
  categories: Category[];
  members: MemberRecord[];
  dues: DueRecord[];
  payments: PaymentRecord[];
  adminEmail: string;
  adminName: string;
}): Promise<SyncIuranResult> {
  const email = params.adminEmail.toLowerCase();
  const unlinked = findUnlinkedIuranTransactions(
    params.transactions,
    params.categories,
    params.payments,
    params.members
  );

  if (unlinked.length === 0) {
    return { syncedTransactions: 0, createdMembers: 0, createdPayments: 0 };
  }

  // Mutable local mirrors so sequential transactions in the same batch see previous allocations
  const localMembers = [...params.members];
  const localPayments = params.payments.map((p) => ({ ...p }));
  const localDues = [...params.dues];

  let createdMembers = 0;
  let createdPayments = 0;
  let syncedTransactions = 0;

  // Sort chronologically so sequential month allocation stays accurate
  const sortedUnlinked = [...unlinked].sort((a, b) => a.date.localeCompare(b.date));

  for (const tx of sortedUnlinked) {
    const resolved = resolveMemberFromTransaction(tx, localMembers);
    let targetMember = resolved.existing;

    if (!targetMember && resolved.inferredName) {
      const cleanName = clampString(resolved.inferredName, VALIDATION_LIMITS.nameMax);
      targetMember = localMembers.find(
        (m) => m.fullName.trim().toLowerCase() === cleanName.toLowerCase()
      );
      if (!targetMember) {
        const memberCode = generateCode('AGT');
        const memRef = await addDoc(collection(db, 'members'), {
          memberCode,
          fullName: cleanName,
          whatsapp: '',
          address: '',
          joinDate: tx.date,
          status: 'Aktif',
          notes: 'Ditambahkan otomatis dari transaksi iuran.',
          createdBy: email,
          updatedBy: email,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        targetMember = {
          id: memRef.id,
          memberCode,
          fullName: cleanName,
          whatsapp: '',
          address: '',
          joinDate: tx.date,
          status: 'Aktif',
          createdBy: email,
          updatedBy: email,
        };
        localMembers.push(targetMember);
        createdMembers += 1;
      }
    }

    if (!targetMember) continue;

    // Resolve monthly due for transaction's year
    const year = /^\d{4}/.test(tx.date) ? Number(tx.date.slice(0, 4)) : new Date().getFullYear();
    let activeDue =
      localDues.find((d) => d.active && d.frequency === 'Bulanan') ||
      localDues.find((d) => d.active);

    if (!activeDue) {
      const dueId = `due_iuran_bulanan_${year}`;
      const dueRef = doc(db, 'dues', dueId);
      const snap = await getDoc(dueRef);
      if (!snap.exists()) {
        await setDoc(dueRef, {
          name: `Iuran Bulanan ${year}`,
          amount: DEFAULT_MONTHLY_AMOUNT,
          period: String(year),
          frequency: 'Bulanan',
          description: `Iuran rutin bulanan anggota tahun ${year}.`,
          active: true,
          targetCount: localMembers.length,
          createdBy: email,
          updatedBy: email,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      activeDue = {
        id: dueId,
        name: `Iuran Bulanan ${year}`,
        amount: snap.exists() ? Number(snap.data().amount) || DEFAULT_MONTHLY_AMOUNT : DEFAULT_MONTHLY_AMOUNT,
        period: String(year),
        frequency: 'Bulanan',
        active: true,
        createdBy: email,
        updatedBy: email,
      };
      localDues.push(activeDue);
    }

    const unitDue = Number(activeDue.amount) || DEFAULT_MONTHLY_AMOUNT;
    const normalizedName = targetMember.fullName.trim().toLowerCase();

    // Find member's existing payments for this due & year
    const existingMemberYear = localPayments.filter(
      (p) =>
        p.dueId === activeDue!.id &&
        p.period.startsWith(`${year}-`) &&
        (p.memberId === targetMember!.id ||
          (!p.memberId && p.payerName.trim().toLowerCase() === normalizedName))
    );
    const byPeriod = new Map(existingMemberYear.map((p) => [p.period, p]));

    let remaining = Math.round(Number(tx.amount) || 0);
    let lastPayId = '';
    let slotsTouched = 0;

    for (let m = 1; m <= 12 && remaining > 0; m++) {
      const periodKey = `${year}-${String(m).padStart(2, '0')}`;
      const existingPay = byPeriod.get(periodKey);
      const alreadyPaid = existingPay ? Number(existingPay.amountPaid) || 0 : 0;
      const slotDue = existingPay ? Number(existingPay.amountDue) || unitDue : unitDue;
      const needed = m === 12 ? remaining : Math.max(0, slotDue - alreadyPaid);

      if (needed <= 0) continue;
      const addAmt = Math.min(remaining, needed);
      const newTotal = alreadyPaid + addAmt;
      const newStatus: PaymentStatus = newTotal >= slotDue ? 'Lunas' : 'Sebagian';

      if (existingPay) {
        await updateDoc(doc(db, 'payments', existingPay.id), {
          memberId: targetMember.id,
          payerName: targetMember.fullName,
          amountPaid: newTotal,
          status: newStatus,
          paymentDate: tx.date,
          paymentMethod: tx.paymentMethod,
          transactionId: tx.id,
          updatedBy: email,
          updatedAt: serverTimestamp(),
        });
        existingPay.amountPaid = newTotal;
        existingPay.status = newStatus;
        existingPay.paymentDate = tx.date;
        existingPay.transactionId = tx.id;
        lastPayId = existingPay.id;
      } else {
        const payRef = await addDoc(collection(db, 'payments'), {
          dueId: activeDue.id,
          memberId: targetMember.id,
          payerName: targetMember.fullName,
          period: periodKey,
          amountDue: slotDue,
          amountPaid: newTotal,
          status: newStatus,
          paymentDate: tx.date,
          paymentMethod: tx.paymentMethod,
          transactionId: tx.id,
          notes: clampString(
            tx.description || `Disinkronkan otomatis dari transaksi ${tx.transactionId}`,
            VALIDATION_LIMITS.notesMax
          ),
          createdBy: email,
          updatedBy: email,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        const newLocal: PaymentRecord = {
          id: payRef.id,
          dueId: activeDue.id,
          memberId: targetMember.id,
          payerName: targetMember.fullName,
          period: periodKey,
          amountDue: slotDue,
          amountPaid: newTotal,
          status: newStatus,
          paymentDate: tx.date,
          paymentMethod: tx.paymentMethod,
          transactionId: tx.id,
          createdBy: email,
          updatedBy: email,
        };
        localPayments.push(newLocal);
        byPeriod.set(periodKey, newLocal);
        lastPayId = payRef.id;
      }

      remaining -= addAmt;
      slotsTouched += 1;
      createdPayments += 1;
    }

    // Link transaction back to member, due, and payment (if single slot)
    const txUpdate: Record<string, unknown> = {
      memberId: targetMember.id,
      dueId: activeDue.id,
      updatedBy: email,
      updatedAt: serverTimestamp(),
    };
    if (slotsTouched === 1 && lastPayId) {
      txUpdate.paymentId = lastPayId;
    }
    await updateDoc(doc(db, 'transactions', tx.id), txUpdate);
    syncedTransactions += 1;
  }

  if (syncedTransactions > 0) {
    await logAuditEvent({
      action: 'CREATE_PAYMENT',
      entityType: 'payments',
      entityId: 'auto_sync_iuran',
      summary: `Sinkron otomatis ${syncedTransactions} transaksi iuran ke Data Iuran (${createdPayments} bulan) & Anggota (${createdMembers} baru).`,
      adminName: params.adminName,
    });
  }

  return { syncedTransactions, createdMembers, createdPayments };
}
