import {
  collection,
  doc,
  getDocs,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { db } from './firebase';
import { logAuditEvent } from './audit';
import { clampString, VALIDATION_LIMITS } from './validation';
import type { PaymentMethod, PaymentStatus, TransactionType } from '../types';

export const ATTACHED_CSV_URL =
  '/assets/aistudio/Buku_Kas_Remako_Daboribo_2026_1798647130883_595fa709.csv';

export const CSV_DUE_ID = 'due_iuran_bulanan_2026';
export const CSV_MONTHLY_AMOUNT = 10000;
export const CSV_YEAR = 2026;

export interface ParsedCsvRow {
  id: string;
  date: string;
  type: TransactionType;
  categoryKey: string;
  keterangan: string;
  sourceOrRecipient: string;
  paymentMethod: PaymentMethod;
  amount: number;
  status: string;
}

export interface CsvImportSummary {
  totalRows: number;
  incomeRows: number;
  expenseRows: number;
  totalIncome: number;
  totalExpense: number;
  uniqueMembers: number;
  allocatedPayments: number;
  memberNames: string[];
}

export interface CsvImportResult extends CsvImportSummary {
  createdCategories: number;
  createdDues: number;
  createdMembers: number;
  createdTransactions: number;
  createdPayments: number;
  skippedExisting: number;
}

const VALID_METHODS: PaymentMethod[] = ['Tunai', 'Transfer Bank', 'QRIS', 'E-Wallet', 'Lainnya'];

function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      fields.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

function normalizeMethod(raw: string): PaymentMethod {
  const found = VALID_METHODS.find((m) => m.toLowerCase() === raw.trim().toLowerCase());
  return found || 'Lainnya';
}

function sanitizeId(raw: string, maxLen = 40): string {
  return raw
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, maxLen);
}

function slugifyName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
}

export function parseBukuKasCsv(csvText: string): ParsedCsvRow[] {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) return [];

  const rows: ParsedCsvRow[] = [];

  // Skip header row
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    if (cols.length < 8) continue;

    const [id, date, tipe, kategori, keterangan, sumber, metode, nominalRaw, status] = cols;
    const statusLower = (status || 'aktif').toLowerCase();
    if (statusLower === 'batal' || statusLower === 'dibatalkan' || statusLower === 'nonaktif') {
      continue;
    }

    const amount = Math.round(Number(String(nominalRaw).replace(/[^\d.-]/g, '')));
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(amount) || amount <= 0) {
      continue;
    }

    const type: TransactionType =
      tipe.trim().toUpperCase() === 'PENGELUARAN' ? 'expense' : 'income';

    rows.push({
      id: id || `row_${i}`,
      date,
      type,
      categoryKey: (kategori || 'lainnya').trim().toLowerCase(),
      keterangan: keterangan || 'Transaksi',
      sourceOrRecipient: sumber || '',
      paymentMethod: normalizeMethod(metode || 'Tunai'),
      amount,
      status: status || 'aktif',
    });
  }

  return rows;
}

function extractMemberName(row: ParsedCsvRow): string {
  const fromSource = row.sourceOrRecipient.trim();
  if (fromSource) return fromSource;
  const parts = row.keterangan.split(' - ');
  if (parts.length > 1) return parts[parts.length - 1].trim();
  return '';
}

interface MemberDraft {
  id: string;
  slug: string;
  memberCode: string;
  fullName: string;
  joinDate: string;
  iuranRows: ParsedCsvRow[];
}

interface PaymentDraft {
  id: string;
  dueId: string;
  memberId: string;
  payerName: string;
  period: string;
  amountDue: number;
  amountPaid: number;
  status: PaymentStatus;
  paymentDate: string;
  paymentMethod: PaymentMethod;
  transactionId: string;
  notes: string;
}

function buildImportPlan(rows: ParsedCsvRow[]) {
  const memberMap = new Map<string, MemberDraft>();

  rows.forEach((row) => {
    if (row.type === 'income' && row.categoryKey === 'iuran') {
      const name = extractMemberName(row);
      if (!name) return;
      const slug = slugifyName(name);
      if (!slug) return;
      const existing = memberMap.get(slug);
      if (existing) {
        existing.iuranRows.push(row);
        if (row.date < existing.joinDate) existing.joinDate = row.date;
      } else {
        memberMap.set(slug, {
          id: `mem_${slug}`,
          slug,
          memberCode: '',
          fullName: clampString(name, VALIDATION_LIMITS.nameMax),
          joinDate: row.date,
          iuranRows: [row],
        });
      }
    }
  });

  const members = Array.from(memberMap.values()).sort((a, b) =>
    a.fullName.localeCompare(b.fullName, 'id')
  );
  members.forEach((m, idx) => {
    m.memberCode = `AGT-${String(idx + 1).padStart(3, '0')}`;
  });

  // Allocate each member's iuran payments sequentially across 2026-01..2026-12 at Rp10.000/month
  const payments: PaymentDraft[] = [];

  members.forEach((member) => {
    const chronoRows = [...member.iuranRows].sort((a, b) => a.date.localeCompare(b.date));
    const slots: Array<{
      month: number;
      paid: number;
      lastDate: string;
      method: PaymentMethod;
      txDocId: string;
    }> = [];

    let monthIdx = 0; // 0 = Jan, 11 = Dec
    chronoRows.forEach((tx) => {
      let remaining = tx.amount;
      const txDocId = `csv_${sanitizeId(tx.id, 36)}`;

      while (remaining > 0) {
        if (monthIdx > 11) {
          // Surplus beyond 12 months folds into December so zero rupiah is lost
          const decSlot = slots[11];
          if (decSlot) {
            decSlot.paid += remaining;
            decSlot.lastDate = tx.date;
          }
          remaining = 0;
          break;
        }

        if (!slots[monthIdx]) {
          slots[monthIdx] = {
            month: monthIdx,
            paid: 0,
            lastDate: tx.date,
            method: tx.paymentMethod,
            txDocId,
          };
        }

        const slot = slots[monthIdx];
        const needed = Math.max(0, CSV_MONTHLY_AMOUNT - slot.paid);
        const take = Math.min(remaining, needed);
        slot.paid += take;
        slot.lastDate = tx.date;
        slot.method = tx.paymentMethod;
        slot.txDocId = txDocId;
        remaining -= take;

        if (slot.paid >= CSV_MONTHLY_AMOUNT) {
          monthIdx += 1;
        }
      }
    });

    slots.forEach((slot) => {
      if (!slot || slot.paid <= 0) return;
      const mm = String(slot.month + 1).padStart(2, '0');
      const status: PaymentStatus =
        slot.paid >= CSV_MONTHLY_AMOUNT ? 'Lunas' : 'Sebagian';

      payments.push({
        id: `pay_${member.slug}_${CSV_YEAR}_${mm}`,
        dueId: CSV_DUE_ID,
        memberId: member.id,
        payerName: member.fullName,
        period: `${CSV_YEAR}-${mm}`,
        amountDue: CSV_MONTHLY_AMOUNT,
        amountPaid: slot.paid,
        status,
        paymentDate: slot.lastDate,
        paymentMethod: slot.method,
        transactionId: slot.txDocId,
        notes: 'Diimpor dari Buku Kas Remako Daboribo 2026',
      });
    });
  });

  const incomeRows = rows.filter((r) => r.type === 'income');
  const expenseRows = rows.filter((r) => r.type === 'expense');

  const summary: CsvImportSummary = {
    totalRows: rows.length,
    incomeRows: incomeRows.length,
    expenseRows: expenseRows.length,
    totalIncome: incomeRows.reduce((s, r) => s + r.amount, 0),
    totalExpense: expenseRows.reduce((s, r) => s + r.amount, 0),
    uniqueMembers: members.length,
    allocatedPayments: payments.length,
    memberNames: members.map((m) => m.fullName),
  };

  return { members, payments, rows, summary };
}

export function previewBukuKasCsv(csvText: string): CsvImportSummary {
  const rows = parseBukuKasCsv(csvText);
  return buildImportPlan(rows).summary;
}

export async function fetchAttachedCsvText(): Promise<string> {
  const res = await fetch(ATTACHED_CSV_URL, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error('File CSV Buku Kas 2026 tidak dapat ditemukan.');
  }
  return await res.text();
}

function resolveCategoryId(row: ParsedCsvRow): string {
  if (row.type === 'income') {
    if (row.categoryKey === 'iuran') return 'cat_iuran_anggota';
    if (row.categoryKey === 'sumbangan' || row.categoryKey === 'donasi') return 'cat_sumbangan';
    return 'cat_pendapatan_lain';
  }
  if (row.categoryKey === 'sosial') return 'cat_bantuan_sosial';
  if (row.categoryKey === 'operasional') return 'cat_operasional';
  if (row.categoryKey === 'konsumsi') return 'cat_konsumsi';
  if (row.categoryKey === 'kegiatan') return 'cat_kegiatan';
  return 'cat_pengeluaran_lain';
}

export async function importBukuKasCsvToFirestore(params: {
  csvText: string;
  adminEmail: string;
  adminName: string;
}): Promise<CsvImportResult> {
  const email = params.adminEmail.toLowerCase();
  const parsedRows = parseBukuKasCsv(params.csvText);
  if (parsedRows.length === 0) {
    throw new Error('Tidak ada baris data valid di dalam file CSV.');
  }

  const { members, payments, rows, summary } = buildImportPlan(parsedRows);

  // Read existing document IDs so the import is strictly idempotent (never overwrites existing docs)
  const [catSnap, dueSnap, memSnap, txSnap, paySnap] = await Promise.all([
    getDocs(collection(db, 'categories')),
    getDocs(collection(db, 'dues')),
    getDocs(collection(db, 'members')),
    getDocs(collection(db, 'transactions')),
    getDocs(collection(db, 'payments')),
  ]);

  const existingCatIds = new Set(catSnap.docs.map((d) => d.id));
  const existingDueIds = new Set(dueSnap.docs.map((d) => d.id));
  const existingMemIds = new Set(memSnap.docs.map((d) => d.id));
  const existingTxIds = new Set(txSnap.docs.map((d) => d.id));
  const existingPayIds = new Set(paySnap.docs.map((d) => d.id));

  let createdCategories = 0;
  let createdDues = 0;
  let createdMembers = 0;
  let createdTransactions = 0;
  let createdPayments = 0;
  let skippedExisting = 0;

  // Step 1: Commit required categories & due FIRST so Firestore `exists()` rules pass for transactions & payments
  const prereqBatch = writeBatch(db);
  const requiredCategories = [
    {
      id: 'cat_iuran_anggota',
      name: 'Iuran Anggota',
      type: 'income' as const,
      description: 'Pembayaran iuran rutin atau insidental dari anggota.',
      isSystem: true,
    },
    {
      id: 'cat_pendapatan_lain',
      name: 'Pendapatan Lainnya',
      type: 'income' as const,
      description: 'Sumber pemasukan lain di luar kategori utama.',
      isSystem: false,
    },
    {
      id: 'cat_bantuan_sosial',
      name: 'Bantuan Sosial',
      type: 'expense' as const,
      description: 'Bantuan sosial dan donasi musibah anggota/keluarga besar.',
      isSystem: false,
    },
    {
      id: 'cat_pengeluaran_lain',
      name: 'Pengeluaran Lainnya',
      type: 'expense' as const,
      description: 'Pengeluaran lain di luar kategori utama.',
      isSystem: false,
    },
  ];

  requiredCategories.forEach((cat) => {
    if (!existingCatIds.has(cat.id)) {
      prereqBatch.set(doc(db, 'categories', cat.id), {
        name: cat.name,
        type: cat.type,
        description: cat.description,
        active: true,
        isSystem: cat.isSystem,
        createdBy: email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      createdCategories += 1;
    }
  });

  if (!existingDueIds.has(CSV_DUE_ID)) {
    prereqBatch.set(doc(db, 'dues', CSV_DUE_ID), {
      name: 'Iuran Bulanan 2026',
      amount: CSV_MONTHLY_AMOUNT,
      period: String(CSV_YEAR),
      frequency: 'Bulanan',
      description: 'Iuran rutin bulanan anggota Remako Daboribo tahun 2026 (Rp10.000/bulan).',
      active: true,
      targetCount: members.length,
      createdBy: email,
      updatedBy: email,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    createdDues += 1;
  }

  if (createdCategories > 0 || createdDues > 0) {
    await prereqBatch.commit();
  }

  // Step 2: Queue all missing members, transactions, and payments in chunked batches (<= 150 ops each)
  type BatchOp = (batch: ReturnType<typeof writeBatch>) => void;
  const ops: BatchOp[] = [];

  members.forEach((m) => {
    if (existingMemIds.has(m.id)) {
      skippedExisting += 1;
      return;
    }
    ops.push((batch) => {
      batch.set(doc(db, 'members', m.id), {
        memberCode: m.memberCode,
        fullName: m.fullName,
        whatsapp: '',
        address: '',
        joinDate: m.joinDate,
        status: 'Aktif',
        notes: 'Diimpor dari Buku Kas Remako Daboribo 2026',
        createdBy: email,
        updatedBy: email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    createdMembers += 1;
  });

  const memberBySlug = new Map(members.map((m) => [m.slug, m]));

  rows.forEach((row) => {
    const txDocId = `csv_${sanitizeId(row.id, 36)}`;
    if (existingTxIds.has(txDocId)) {
      skippedExisting += 1;
      return;
    }

    const txRefCode = sanitizeId(row.id, 36);
    const categoryId = resolveCategoryId(row);
    const memberSlug =
      row.type === 'income' && row.categoryKey === 'iuran'
        ? slugifyName(extractMemberName(row))
        : '';
    const linkedMember = memberSlug ? memberBySlug.get(memberSlug) : undefined;

    const descriptionText = row.sourceOrRecipient
      ? `${row.type === 'income' ? 'Sumber' : 'Penerima'}: ${row.sourceOrRecipient}`
      : '';

    ops.push((batch) => {
      const payload: Record<string, unknown> = {
        transactionId: txRefCode.length >= 2 ? txRefCode : `CSV-${Date.now()}`,
        date: row.date,
        type: row.type,
        categoryId,
        title: clampString(row.keterangan, VALIDATION_LIMITS.titleMax),
        description: clampString(descriptionText, VALIDATION_LIMITS.descriptionMax),
        amount: row.amount,
        paymentMethod: row.paymentMethod,
        createdBy: email,
        createdByName: clampString(params.adminName, VALIDATION_LIMITS.nameMax),
        updatedBy: email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (linkedMember) {
        payload.memberId = linkedMember.id;
        payload.dueId = CSV_DUE_ID;
      }
      batch.set(doc(db, 'transactions', txDocId), payload);
    });
    createdTransactions += 1;
  });

  payments.forEach((pay) => {
    if (existingPayIds.has(pay.id)) {
      skippedExisting += 1;
      return;
    }
    ops.push((batch) => {
      batch.set(doc(db, 'payments', pay.id), {
        dueId: pay.dueId,
        memberId: pay.memberId,
        payerName: pay.payerName,
        period: pay.period,
        amountDue: pay.amountDue,
        amountPaid: pay.amountPaid,
        status: pay.status,
        paymentDate: pay.paymentDate,
        paymentMethod: pay.paymentMethod,
        transactionId: pay.transactionId,
        notes: pay.notes,
        createdBy: email,
        updatedBy: email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    createdPayments += 1;
  });

  const CHUNK_SIZE = 150;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    ops.slice(i, i + CHUNK_SIZE).forEach((fn) => fn(batch));
    await batch.commit();
  }

  await logAuditEvent({
    action: 'CREATE_TRANSACTION',
    entityType: 'import',
    entityId: 'buku_kas_2026_csv',
    summary: `Impor CSV Buku Kas 2026: ${createdMembers} anggota, ${createdTransactions} transaksi, ${createdPayments} alokasi iuran.`,
    adminName: params.adminName,
  });

  return {
    ...summary,
    createdCategories,
    createdDues,
    createdMembers,
    createdTransactions,
    createdPayments,
    skippedExisting,
  };
}
