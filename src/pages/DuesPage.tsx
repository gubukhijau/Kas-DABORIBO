import React, { useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  Plus,
  Pencil,
  Trash2,
  WalletCards,
  Search,
  Loader2,
  CheckCircle2,
  Clock,
  AlertCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useToast } from '../components/Toast';
import {
  ConfirmDialog,
  CurrencyInput,
  EmptyState,
  inputClassName,
  labelClassName,
  Modal,
  SectionCard,
} from '../components/UI';
import { db, handleFirestoreError, OperationType, parseFirestoreErrorMessage } from '../lib/firebase';
import { currentYearMonth, formatDateID, formatRupiah, generateCode, todayISO } from '../lib/format';
import { PAYMENT_METHODS } from '../lib/defaults';
import { clampString, isValidPositiveAmount, VALIDATION_LIMITS } from '../lib/validation';
import { logAuditEvent } from '../lib/audit';
import type { DueFrequency, DueRecord, PaymentMethod, PaymentRecord, PaymentStatus } from '../types';

interface DuesPageProps {
  tab: 'list' | 'payments' | 'recap';
  onTabChange: (tab: 'list' | 'payments' | 'recap') => void;
}

export function DuesPage({ tab, onTabChange }: DuesPageProps) {
  const { dues, payments, members, settings, user, adminProfile, canWrite } = useApp();
  const { showToast } = useToast();

  // Due type modal state
  const [dueModalOpen, setDueModalOpen] = useState(false);
  const [editingDue, setEditingDue] = useState<DueRecord | null>(null);
  const [dueName, setDueName] = useState('');
  const [dueAmount, setDueAmount] = useState(0);
  const [duePeriod, setDuePeriod] = useState(currentYearMonth());
  const [dueFrequency, setDueFrequency] = useState<DueFrequency>('Bulanan');
  const [dueDate, setDueDate] = useState(todayISO());
  const [dueDesc, setDueDesc] = useState('');
  const [dueTargetCount, setDueTargetCount] = useState(0);
  const [dueActive, setDueActive] = useState(true);
  const [savingDue, setSavingDue] = useState(false);
  const [dueError, setDueError] = useState<string | null>(null);

  // Payment modal state
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [editingPayment, setEditingPayment] = useState<PaymentRecord | null>(null);
  const [payDueId, setPayDueId] = useState('');
  const [payMemberId, setPayMemberId] = useState('');
  const [payerName, setPayerName] = useState('');
  const [payPeriod, setPayPeriod] = useState(currentYearMonth());
  const [payAmountDue, setPayAmountDue] = useState(0);
  const [payAmountPaid, setPayAmountPaid] = useState(0);
  const [payDate, setPayDate] = useState(todayISO());
  const [payMethod, setPayMethod] = useState<PaymentMethod>('Tunai');
  const [payNotes, setPayNotes] = useState('');
  const [syncToCash, setSyncToCash] = useState(true);
  const [savingPay, setSavingPay] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<PaymentStatus | ''>('');
  const [dueFilter, setDueFilter] = useState('');

  // Delete confirm
  const [deletingDue, setDeletingDue] = useState<DueRecord | null>(null);
  const [deletingPayment, setDeletingPayment] = useState<PaymentRecord | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const openAddDue = () => {
    setEditingDue(null);
    setDueName('');
    setDueAmount(0);
    setDuePeriod(currentYearMonth());
    setDueFrequency('Bulanan');
    setDueDate(todayISO());
    setDueDesc('');
    setDueTargetCount(settings.enableMembers ? members.filter((m) => m.status === 'Aktif').length : 0);
    setDueActive(true);
    setDueError(null);
    setDueModalOpen(true);
  };

  const openEditDue = (due: DueRecord) => {
    setEditingDue(due);
    setDueName(due.name);
    setDueAmount(due.amount);
    setDuePeriod(due.period);
    setDueFrequency(due.frequency);
    setDueDate(due.dueDate || '');
    setDueDesc(due.description || '');
    setDueTargetCount(due.targetCount || 0);
    setDueActive(due.active);
    setDueError(null);
    setDueModalOpen(true);
  };

  const handleSaveDue = async (e: React.FormEvent) => {
    e.preventDefault();
    setDueError(null);
    if (!user?.email) return;
    const cleanName = clampString(dueName, VALIDATION_LIMITS.nameMax);
    if (!cleanName) {
      setDueError('Nama iuran wajib diisi.');
      return;
    }
    if (!isValidPositiveAmount(dueAmount, VALIDATION_LIMITS.maxDueAmount)) {
      setDueError('Nominal iuran harus lebih dari Rp0.');
      return;
    }

    setSavingDue(true);
    const email = user.email.toLowerCase();
    const adminName = adminProfile?.name || user.displayName || email;
    try {
      if (editingDue) {
        await updateDoc(doc(db, 'dues', editingDue.id), {
          name: cleanName,
          amount: Math.round(dueAmount),
          period: clampString(duePeriod, 40) || currentYearMonth(),
          frequency: dueFrequency,
          dueDate: dueDate || '',
          description: clampString(dueDesc, VALIDATION_LIMITS.notesMax),
          targetCount: Math.max(0, Math.round(Number(dueTargetCount) || 0)),
          active: dueActive,
          updatedBy: email,
          updatedAt: serverTimestamp(),
        });
        await logAuditEvent({
          action: 'UPDATE_DUE',
          entityType: 'dues',
          entityId: editingDue.id,
          summary: `Memperbarui jenis iuran "${cleanName}" (${formatRupiah(dueAmount)}).`,
          adminName,
        });
        showToast('Jenis iuran berhasil diperbarui.');
      } else {
        const ref = await addDoc(collection(db, 'dues'), {
          name: cleanName,
          amount: Math.round(dueAmount),
          period: clampString(duePeriod, 40) || currentYearMonth(),
          frequency: dueFrequency,
          dueDate: dueDate || '',
          description: clampString(dueDesc, VALIDATION_LIMITS.notesMax),
          targetCount: Math.max(0, Math.round(Number(dueTargetCount) || 0)),
          active: dueActive,
          createdBy: email,
          updatedBy: email,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await logAuditEvent({
          action: 'CREATE_DUE',
          entityType: 'dues',
          entityId: ref.id,
          summary: `Menambah jenis iuran "${cleanName}" sebesar ${formatRupiah(dueAmount)}.`,
          adminName,
        });
        showToast('Jenis iuran baru berhasil ditambahkan.');
      }
      setDueModalOpen(false);
    } catch (err) {
      setDueError(parseFirestoreErrorMessage(err));
    } finally {
      setSavingDue(false);
    }
  };

  const handleDeleteDue = async () => {
    if (!deletingDue) return;
    setDeleteBusy(true);
    try {
      await deleteDoc(doc(db, 'dues', deletingDue.id));
      await logAuditEvent({
        action: 'DELETE_DUE',
        entityType: 'dues',
        entityId: deletingDue.id,
        summary: `Menghapus jenis iuran "${deletingDue.name}".`,
      });
      showToast('Jenis iuran dihapus.');
      setDeletingDue(null);
    } catch (err) {
      showToast(parseFirestoreErrorMessage(err), 'error');
    } finally {
      setDeleteBusy(false);
    }
  };

  const openAddPayment = (defaultDue?: DueRecord) => {
    const selectedDue = defaultDue || dues.find((d) => d.active) || dues[0];
    setEditingPayment(null);
    setPayDueId(selectedDue?.id || '');
    setPayMemberId('');
    setPayerName('');
    setPayPeriod(selectedDue?.period || currentYearMonth());
    setPayAmountDue(selectedDue?.amount || 0);
    setPayAmountPaid(selectedDue?.amount || 0);
    setPayDate(todayISO());
    setPayMethod('Tunai');
    setPayNotes('');
    setSyncToCash(true);
    setPayError(null);
    setPayModalOpen(true);
  };

  const openEditPayment = (p: PaymentRecord) => {
    setEditingPayment(p);
    setPayDueId(p.dueId);
    setPayMemberId(p.memberId || '');
    setPayerName(p.payerName);
    setPayPeriod(p.period);
    setPayAmountDue(p.amountDue);
    setPayAmountPaid(p.amountPaid);
    setPayDate(p.paymentDate);
    setPayMethod(p.paymentMethod);
    setPayNotes(p.notes || '');
    setSyncToCash(true);
    setPayError(null);
    setPayModalOpen(true);
  };

  const derivePaymentStatus = (dueVal: number, paidVal: number): PaymentStatus => {
    if (paidVal <= 0) return 'Belum Lunas';
    if (paidVal >= dueVal) return 'Lunas';
    return 'Sebagian';
  };

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setPayError(null);
    if (!user?.email) return;

    const selectedDue = dues.find((d) => d.id === payDueId);
    if (!selectedDue) {
      setPayError('Pilih jenis iuran terlebih dahulu.');
      return;
    }
    const cleanPayer = clampString(payerName, VALIDATION_LIMITS.nameMax);
    if (!cleanPayer) {
      setPayError('Nama pembayar wajib diisi.');
      return;
    }
    if (!isValidPositiveAmount(payAmountDue, VALIDATION_LIMITS.maxDueAmount)) {
      setPayError('Nominal tagihan harus lebih dari Rp0.');
      return;
    }
    if (payAmountPaid < 0 || payAmountPaid > VALIDATION_LIMITS.maxDueAmount) {
      setPayError('Nominal dibayar tidak valid.');
      return;
    }

    const roundedDue = Math.round(payAmountDue);
    const roundedPaid = Math.round(payAmountPaid);
    const status = derivePaymentStatus(roundedDue, roundedPaid);
    const email = user.email.toLowerCase();
    const adminName = adminProfile?.name || user.displayName || email;

    setSavingPay(true);
    try {
      const batch = writeBatch(db);
      if (editingPayment) {
        const payRef = doc(db, 'payments', editingPayment.id);
        const deltaPaid = roundedPaid - editingPayment.amountPaid;
        let linkedTxId = editingPayment.transactionId || '';

        // CRITICAL: Never insert unpaid dues into cash income; only log positive cash delta
        if (syncToCash && deltaPaid > 0) {
          const txRef = doc(collection(db, 'transactions'));
          linkedTxId = txRef.id;
          batch.set(txRef, {
            transactionId: generateCode('IUR'),
            date: payDate,
            type: 'income',
            categoryId: 'cat_iuran_anggota',
            title: clampString(`Iuran ${selectedDue.name} - ${cleanPayer}`, VALIDATION_LIMITS.titleMax),
            description: clampString(
              `Pembayaran iuran periode ${payPeriod} (${status}). Tambahan bayar: ${formatRupiah(deltaPaid)}.`,
              VALIDATION_LIMITS.descriptionMax
            ),
            amount: deltaPaid,
            paymentMethod: payMethod,
            ...(payMemberId ? { memberId: payMemberId } : {}),
            dueId: selectedDue.id,
            paymentId: editingPayment.id,
            createdBy: email,
            createdByName: clampString(adminName, VALIDATION_LIMITS.nameMax),
            updatedBy: email,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        const updateData: Record<string, unknown> = {
          payerName: cleanPayer,
          period: clampString(payPeriod, 40) || selectedDue.period,
          amountDue: roundedDue,
          amountPaid: roundedPaid,
          status,
          paymentDate: payDate,
          paymentMethod: payMethod,
          notes: clampString(payNotes, VALIDATION_LIMITS.notesMax),
          updatedBy: email,
          updatedAt: serverTimestamp(),
        };
        if (payMemberId) updateData.memberId = payMemberId;
        if (linkedTxId) updateData.transactionId = linkedTxId;

        batch.update(payRef, updateData);
        await batch.commit();

        await logAuditEvent({
          action: 'UPDATE_PAYMENT',
          entityType: 'payments',
          entityId: editingPayment.id,
          summary: `Memperbarui pembayaran iuran ${cleanPayer} (${status}, dibayar ${formatRupiah(roundedPaid)}).`,
          adminName,
        });
        showToast('Pembayaran iuran berhasil diperbarui.');
      } else {
        const payRef = doc(collection(db, 'payments'));
        let linkedTxId = '';

        // CRITICAL: Only insert into transactions if amountPaid > 0 (status Lunas/Sebagian)
        if (syncToCash && roundedPaid > 0) {
          const txRef = doc(collection(db, 'transactions'));
          linkedTxId = txRef.id;
          batch.set(txRef, {
            transactionId: generateCode('IUR'),
            date: payDate,
            type: 'income',
            categoryId: 'cat_iuran_anggota',
            title: clampString(`Iuran ${selectedDue.name} - ${cleanPayer}`, VALIDATION_LIMITS.titleMax),
            description: clampString(
              `Pembayaran iuran periode ${payPeriod} (${status}). ${payNotes}`.trim(),
              VALIDATION_LIMITS.descriptionMax
            ),
            amount: roundedPaid,
            paymentMethod: payMethod,
            ...(payMemberId ? { memberId: payMemberId } : {}),
            dueId: selectedDue.id,
            paymentId: payRef.id,
            createdBy: email,
            createdByName: clampString(adminName, VALIDATION_LIMITS.nameMax),
            updatedBy: email,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        const createData: Record<string, unknown> = {
          dueId: selectedDue.id,
          payerName: cleanPayer,
          period: clampString(payPeriod, 40) || selectedDue.period,
          amountDue: roundedDue,
          amountPaid: roundedPaid,
          status,
          paymentDate: payDate,
          paymentMethod: payMethod,
          notes: clampString(payNotes, VALIDATION_LIMITS.notesMax),
          createdBy: email,
          updatedBy: email,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (payMemberId) createData.memberId = payMemberId;
        if (linkedTxId) createData.transactionId = linkedTxId;

        batch.set(payRef, createData);
        await batch.commit();

        await logAuditEvent({
          action: 'CREATE_PAYMENT',
          entityType: 'payments',
          entityId: payRef.id,
          summary: `Mencatat pembayaran iuran ${selectedDue.name} oleh ${cleanPayer} (${status}, dibayar ${formatRupiah(roundedPaid)}).`,
          adminName,
        });
        showToast(
          roundedPaid > 0 && syncToCash
            ? 'Pembayaran dicatat & masuk ke kas pemasukan.'
            : 'Tagihan iuran dicatat (belum masuk kas pemasukan).'
        );
      }

      setPayModalOpen(false);
    } catch (err) {
      setPayError(parseFirestoreErrorMessage(err));
      handleFirestoreError(err, OperationType.WRITE, 'payments');
    } finally {
      setSavingPay(false);
    }
  };

  const handleDeletePayment = async () => {
    if (!deletingPayment) return;
    setDeleteBusy(true);
    try {
      await deleteDoc(doc(db, 'payments', deletingPayment.id));
      await logAuditEvent({
        action: 'DELETE_PAYMENT',
        entityType: 'payments',
        entityId: deletingPayment.id,
        summary: `Menghapus catatan pembayaran iuran ${deletingPayment.payerName} (${formatRupiah(deletingPayment.amountPaid)}).`,
      });
      showToast('Catatan pembayaran berhasil dihapus.');
      setDeletingPayment(null);
    } catch (err) {
      showToast(parseFirestoreErrorMessage(err), 'error');
    } finally {
      setDeleteBusy(false);
    }
  };

  const getDueName = (id: string) => dues.find((d) => d.id === id)?.name || 'Iuran';

  const filteredPayments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (statusFilter && p.status !== statusFilter) return false;
      if (dueFilter && p.dueId !== dueFilter) return false;
      if (q) {
        const hit =
          p.payerName.toLowerCase().includes(q) ||
          getDueName(p.dueId).toLowerCase().includes(q) ||
          p.period.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [payments, statusFilter, dueFilter, search, dues]);

  // Recap metrics
  const recap = useMemo(() => {
    const totalDue = payments.reduce((sum, p) => sum + p.amountDue, 0);
    const totalPaid = payments.reduce((sum, p) => sum + p.amountPaid, 0);
    const totalRemaining = Math.max(0, totalDue - totalPaid);
    const pct = totalDue > 0 ? Math.min(100, (totalPaid / totalDue) * 100) : 0;

    // Group by dueId
    const byDue = dues.map((due) => {
      const related = payments.filter((p) => p.dueId === due.id);
      const expectedFromPayments = related.reduce((s, p) => s + p.amountDue, 0);
      const expectedTarget = (due.targetCount || 0) * due.amount;
      const expected = Math.max(expectedFromPayments, expectedTarget);
      const paid = related.reduce((s, p) => s + p.amountPaid, 0);
      const lunasCount = related.filter((p) => p.status === 'Lunas').length;
      const partialCount = related.filter((p) => p.status === 'Sebagian').length;
      const unpaidCount = related.filter((p) => p.status === 'Belum Lunas').length;
      return {
        due,
        expected,
        paid,
        remaining: Math.max(0, expected - paid),
        pct: expected > 0 ? Math.min(100, (paid / expected) * 100) : 0,
        lunasCount,
        partialCount,
        unpaidCount,
      };
    });

    return { totalDue, totalPaid, totalRemaining, pct, byDue };
  }, [dues, payments]);

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Header & Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#1F2937]">Manajemen Iuran</h2>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Iuran belum lunas tidak otomatis dimasukkan ke pemasukan kas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canWrite && (
            <>
              <button
                type="button"
                onClick={openAddDue}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#E5E7EB] hover:bg-[#F9FAFB] text-[#1F2937] text-xs font-medium rounded-xl cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Jenis Iuran
              </button>
              <button
                type="button"
                disabled={dues.length === 0}
                onClick={() => openAddPayment()}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#65A30D] hover:bg-[#365314] text-white text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Catat Pembayaran
              </button>
            </>
          )}
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="inline-flex items-center gap-1 p-1 bg-[#E5E7EB]/60 rounded-xl">
        {(
          [
            { id: 'list', label: 'Data Iuran' },
            { id: 'payments', label: 'Pembayaran' },
            { id: 'recap', label: 'Rekap Iuran' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onTabChange(item.id)}
            className={`px-4 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              tab === item.id
                ? 'bg-white text-[#365314] shadow-sm'
                : 'text-[#6B7280] hover:text-[#1F2937]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4">
          <p className="text-xs text-[#6B7280]">Total Seharusnya Diterima</p>
          <p className="text-xl font-bold tabular-nums text-[#1F2937] mt-1">
            {formatRupiah(recap.totalDue)}
          </p>
        </div>
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4">
          <p className="text-xs text-[#6B7280]">Total Sudah Diterima</p>
          <p className="text-xl font-bold tabular-nums text-[#65A30D] mt-1">
            {formatRupiah(recap.totalPaid)}
          </p>
        </div>
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4">
          <p className="text-xs text-[#6B7280]">Total Belum Dibayar</p>
          <p className="text-xl font-bold tabular-nums text-red-600 mt-1">
            {formatRupiah(recap.totalRemaining)}
          </p>
        </div>
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-[#6B7280]">
            <span>Persentase Pembayaran</span>
            <span className="font-semibold text-[#365314] tabular-nums">{recap.pct.toFixed(1)}%</span>
          </div>
          <div className="w-full h-2.5 bg-[#F3F4F6] rounded-full overflow-hidden mt-3">
            <div
              className="h-full bg-[#65A30D] rounded-full transition-all duration-300"
              style={{ width: `${recap.pct}%` }}
            />
          </div>
        </div>
      </div>

      {/* TAB 1: Data Iuran */}
      {tab === 'list' && (
        <SectionCard title="Daftar Jenis Iuran" subtitle="Atur nominal, frekuensi, dan periode iuran organisasi" noPadding>
          {dues.length === 0 ? (
            <EmptyState
              icon={WalletCards}
              title="Belum ada jenis iuran"
              description="Tambahkan jenis iuran seperti Kas Bulanan atau Iuran Kegiatan untuk mulai melacak pembayaran."
              actionLabel={canWrite ? 'Tambah Jenis Iuran' : undefined}
              onAction={canWrite ? openAddDue : undefined}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[680px]">
                <thead>
                  <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-left text-xs font-medium text-[#6B7280]">
                    <th className="px-5 py-3">Nama Iuran</th>
                    <th className="px-4 py-3">Periode</th>
                    <th className="px-4 py-3">Frekuensi</th>
                    <th className="px-4 py-3">Jatuh Tempo</th>
                    <th className="px-4 py-3 text-right">Nominal</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F4F6]">
                  {dues.map((due) => (
                    <tr key={due.id} className="hover:bg-[#F8FAF7]">
                      <td className="px-5 py-3.5">
                        <p className="font-medium text-[#1F2937]">{due.name}</p>
                        {due.description && (
                          <p className="text-[11px] text-[#6B7280] max-w-[260px] truncate">
                            {due.description}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#4B5563]">{due.period}</td>
                      <td className="px-4 py-3.5 text-xs text-[#4B5563]">{due.frequency}</td>
                      <td className="px-4 py-3.5 text-xs text-[#6B7280]">
                        {due.dueDate ? formatDateID(due.dueDate) : '-'}
                      </td>
                      <td className="px-4 py-3.5 text-sm font-semibold text-[#365314] text-right tabular-nums">
                        {formatRupiah(due.amount)}
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        <span className={due.active ? 'text-[#65A30D] font-semibold' : 'text-[#9CA3AF] font-medium'}>
                          {due.active ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center justify-end gap-1">
                          {canWrite && (
                            <>
                              <button
                                type="button"
                                onClick={() => openAddPayment(due)}
                                className="px-2.5 py-1.5 text-xs font-medium text-[#365314] bg-[#F0F9DE] hover:bg-[#E4F4C5] rounded-lg cursor-pointer whitespace-nowrap mr-1"
                              >
                                Catat Bayar
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditDue(due)}
                                title="Edit iuran"
                                className="p-2 text-[#6B7280] hover:text-[#65A30D] hover:bg-[#F4FBE8] rounded-lg cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingDue(due)}
                                title="Hapus iuran"
                                className="p-2 text-[#6B7280] hover:text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      )}

      {/* TAB 2: Pembayaran */}
      {tab === 'payments' && (
        <div className="space-y-4">
          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Cari pembayar atau iuran..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#A3E635] focus:bg-white"
              />
            </div>
            <select
              value={dueFilter}
              onChange={(e) => setDueFilter(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#A3E635]"
            >
              <option value="">Semua Jenis Iuran</option>
              {dues.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as PaymentStatus | '')}
              className="px-3 py-2 text-xs bg-white border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#A3E635]"
            >
              <option value="">Semua Status</option>
              <option value="Lunas">Lunas</option>
              <option value="Sebagian">Sebagian</option>
              <option value="Belum Lunas">Belum Lunas</option>
            </select>
          </div>

          <SectionCard noPadding>
            {filteredPayments.length === 0 ? (
              <EmptyState
                icon={WalletCards}
                title="Belum ada pembayaran iuran"
                description="Catat pembayaran anggota atau tagihan iuran untuk mulai memantau status pelunasan."
                actionLabel={canWrite && dues.length > 0 ? 'Catat Pembayaran' : undefined}
                onAction={canWrite && dues.length > 0 ? () => openAddPayment() : undefined}
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[780px]">
                  <thead>
                    <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-left text-xs font-medium text-[#6B7280]">
                      <th className="px-5 py-3">Pembayar</th>
                      <th className="px-4 py-3">Jenis Iuran</th>
                      <th className="px-4 py-3">Periode</th>
                      <th className="px-4 py-3">Tanggal</th>
                      <th className="px-4 py-3 text-right">Tagihan</th>
                      <th className="px-4 py-3 text-right">Dibayar</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3F4F6]">
                    {filteredPayments.map((p) => (
                      <tr key={p.id} className="hover:bg-[#F8FAF7]">
                        <td className="px-5 py-3.5">
                          <p className="font-medium text-[#1F2937]">{p.payerName}</p>
                          <p className="text-[11px] text-[#6B7280]">{p.paymentMethod}</p>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-[#4B5563]">{getDueName(p.dueId)}</td>
                        <td className="px-4 py-3.5 text-xs text-[#6B7280]">{p.period}</td>
                        <td className="px-4 py-3.5 text-xs text-[#6B7280] whitespace-nowrap">
                          {formatDateID(p.paymentDate)}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-right tabular-nums text-[#4B5563]">
                          {formatRupiah(p.amountDue)}
                        </td>
                        <td className="px-4 py-3.5 text-sm font-semibold text-right tabular-nums text-[#65A30D]">
                          {formatRupiah(p.amountPaid)}
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-semibold ${
                              p.status === 'Lunas'
                                ? 'text-[#65A30D]'
                                : p.status === 'Sebagian'
                                ? 'text-amber-600'
                                : 'text-red-600'
                            }`}
                          >
                            {p.status === 'Lunas' ? (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            ) : p.status === 'Sebagian' ? (
                              <Clock className="w-3.5 h-3.5" />
                            ) : (
                              <AlertCircle className="w-3.5 h-3.5" />
                            )}
                            {p.status}
                          </span>
                        </td>
                        <td className="px-5 py-3.5">
                          {canWrite && (
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => openEditPayment(p)}
                                title="Edit / tambah cicilan"
                                className="p-2 text-[#6B7280] hover:text-[#65A30D] hover:bg-[#F4FBE8] rounded-lg cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingPayment(p)}
                                title="Hapus pembayaran"
                                className="p-2 text-[#6B7280] hover:text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>
        </div>
      )}

      {/* TAB 3: Rekap Iuran */}
      {tab === 'recap' && (
        <SectionCard title="Rekap Pembayaran per Jenis Iuran" subtitle="Perbandingan target penerimaan dan realisasi pembayaran" noPadding>
          {recap.byDue.length === 0 ? (
            <EmptyState
              icon={WalletCards}
              title="Belum ada data rekap iuran"
              description="Rekap akan otomatis tersedia setelah Anda menambahkan jenis iuran dan mencatat pembayaran."
            />
          ) : (
            <div className="divide-y divide-[#F3F4F6]">
              {recap.byDue.map((row) => (
                <div key={row.due.id} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-semibold text-[#1F2937]">{row.due.name}</h4>
                      <p className="text-xs text-[#6B7280] mt-0.5">
                        {row.due.period} · {row.due.frequency} · Nominal {formatRupiah(row.due.amount)}
                      </p>
                    </div>
                    <div className="text-xs text-[#6B7280] flex flex-wrap items-center gap-3 tabular-nums">
                      <span className="text-[#65A30D] font-semibold">Lunas: {row.lunasCount}</span>
                      <span className="text-amber-600 font-semibold">Sebagian: {row.partialCount}</span>
                      <span className="text-red-600 font-semibold">Belum: {row.unpaidCount}</span>
                    </div>
                  </div>
                  <div className="w-full h-2.5 bg-[#F3F4F6] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#65A30D] rounded-full transition-all"
                      style={{ width: `${row.pct}%` }}
                    />
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
                    <div>
                      <span className="text-[#6B7280]">Target</span>
                      <p className="font-semibold text-[#1F2937]">{formatRupiah(row.expected)}</p>
                    </div>
                    <div>
                      <span className="text-[#6B7280]">Diterima</span>
                      <p className="font-semibold text-[#65A30D]">{formatRupiah(row.paid)}</p>
                    </div>
                    <div>
                      <span className="text-[#6B7280]">Belum Dibayar</span>
                      <p className="font-semibold text-red-600">{formatRupiah(row.remaining)}</p>
                    </div>
                    <div>
                      <span className="text-[#6B7280]">Capaian</span>
                      <p className="font-semibold text-[#365314]">{row.pct.toFixed(1)}%</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      )}

      {/* Modal Add/Edit Due Type */}
      <Modal
        open={dueModalOpen}
        onClose={() => setDueModalOpen(false)}
        title={editingDue ? 'Edit Jenis Iuran' : 'Tambah Jenis Iuran'}
        subtitle="Tentukan nama, nominal standar, dan periode iuran."
      >
        <form onSubmit={handleSaveDue} className="space-y-4">
          {dueError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {dueError}
            </div>
          )}
          <div>
            <label htmlFor="due-name" className={labelClassName()}>
              Nama Iuran
            </label>
            <input
              id="due-name"
              type="text"
              required
              placeholder="Contoh: Iuran Kas Bulanan"
              value={dueName}
              onChange={(e) => setDueName(e.target.value)}
              className={inputClassName()}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="due-amount" className={labelClassName()}>
                Nominal Iuran
              </label>
              <CurrencyInput id="due-amount" required value={dueAmount} onChange={setDueAmount} />
            </div>
            <div>
              <label htmlFor="due-freq" className={labelClassName()}>
                Frekuensi
              </label>
              <select
                id="due-freq"
                value={dueFrequency}
                onChange={(e) => setDueFrequency(e.target.value as DueFrequency)}
                className={inputClassName()}
              >
                <option value="Bulanan">Bulanan</option>
                <option value="Tahunan">Tahunan</option>
                <option value="Insidental">Insidental</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="due-period" className={labelClassName()}>
                Periode Iuran
              </label>
              <input
                id="due-period"
                type="text"
                required
                placeholder="Contoh: 2026-12 atau Desember 2026"
                value={duePeriod}
                onChange={(e) => setDuePeriod(e.target.value)}
                className={inputClassName()}
              />
            </div>
            <div>
              <label htmlFor="due-date" className={labelClassName()}>
                Tanggal Jatuh Tempo
              </label>
              <input
                id="due-date"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className={inputClassName()}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="due-target" className={labelClassName()}>
                Target Jumlah Pembayar (Opsional)
              </label>
              <input
                id="due-target"
                type="number"
                min={0}
                value={dueTargetCount}
                onChange={(e) => setDueTargetCount(Number(e.target.value) || 0)}
                className={inputClassName()}
              />
            </div>
            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#374151] cursor-pointer">
                <input
                  type="checkbox"
                  checked={dueActive}
                  onChange={(e) => setDueActive(e.target.checked)}
                  className="w-4 h-4 accent-[#65A30D] rounded"
                />
                Jenis iuran aktif
              </label>
            </div>
          </div>
          <div>
            <label htmlFor="due-desc" className={labelClassName()}>
              Keterangan
            </label>
            <textarea
              id="due-desc"
              rows={2}
              value={dueDesc}
              onChange={(e) => setDueDesc(e.target.value)}
              className={inputClassName()}
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setDueModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-[#374151] border border-[#E5E7EB] rounded-xl cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={savingDue}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-[#65A30D] hover:bg-[#365314] rounded-xl cursor-pointer disabled:opacity-60"
            >
              {savingDue && <Loader2 className="w-4 h-4 animate-spin" />}
              Simpan
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Record/Edit Payment */}
      <Modal
        open={payModalOpen}
        onClose={() => setPayModalOpen(false)}
        title={editingPayment ? 'Edit Pembayaran Iuran' : 'Catat Pembayaran Iuran'}
        subtitle="Status dihitung otomatis: Lunas, Sebagian, atau Belum Lunas."
      >
        <form onSubmit={handleSavePayment} className="space-y-4">
          {payError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {payError}
            </div>
          )}
          <div>
            <label htmlFor="pay-due" className={labelClassName()}>
              Jenis Iuran
            </label>
            <select
              id="pay-due"
              required
              disabled={Boolean(editingPayment)}
              value={payDueId}
              onChange={(e) => {
                const val = e.target.value;
                setPayDueId(val);
                const found = dues.find((d) => d.id === val);
                if (found) {
                  setPayAmountDue(found.amount);
                  setPayAmountPaid(found.amount);
                  setPayPeriod(found.period);
                }
              }}
              className={inputClassName()}
            >
              <option value="">Pilih jenis iuran</option>
              {dues.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({formatRupiah(d.amount)})
                </option>
              ))}
            </select>
          </div>

          {settings.enableMembers && members.length > 0 && (
            <div>
              <label htmlFor="pay-member" className={labelClassName()}>
                Pilih dari Data Anggota (Opsional)
              </label>
              <select
                id="pay-member"
                value={payMemberId}
                onChange={(e) => {
                  const id = e.target.value;
                  setPayMemberId(id);
                  const found = members.find((m) => m.id === id);
                  if (found) setPayerName(found.fullName);
                }}
                className={inputClassName()}
              >
                <option value="">— Input manual nama pembayar —</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName} ({m.memberCode})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="pay-name" className={labelClassName()}>
                Nama Pembayar
              </label>
              <input
                id="pay-name"
                type="text"
                required
                placeholder="Nama anggota / pembayar"
                value={payerName}
                onChange={(e) => setPayerName(e.target.value)}
                className={inputClassName()}
              />
            </div>
            <div>
              <label htmlFor="pay-period" className={labelClassName()}>
                Periode
              </label>
              <input
                id="pay-period"
                type="text"
                required
                value={payPeriod}
                onChange={(e) => setPayPeriod(e.target.value)}
                className={inputClassName()}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="pay-amount-due" className={labelClassName()}>
                Nominal Tagihan
              </label>
              <CurrencyInput id="pay-amount-due" required value={payAmountDue} onChange={setPayAmountDue} />
            </div>
            <div>
              <label htmlFor="pay-amount-paid" className={labelClassName()}>
                Nominal Dibayar (0 jika belum)
              </label>
              <CurrencyInput id="pay-amount-paid" value={payAmountPaid} onChange={setPayAmountPaid} />
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[#F8FAF7] border border-[#E5E7EB] flex items-center justify-between text-xs">
            <span className="text-[#6B7280]">Status otomatis:</span>
            <span
              className={`font-semibold ${
                derivePaymentStatus(payAmountDue, payAmountPaid) === 'Lunas'
                  ? 'text-[#65A30D]'
                  : derivePaymentStatus(payAmountDue, payAmountPaid) === 'Sebagian'
                  ? 'text-amber-600'
                  : 'text-red-600'
              }`}
            >
              {derivePaymentStatus(payAmountDue, payAmountPaid)}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="pay-date" className={labelClassName()}>
                Tanggal Pembayaran
              </label>
              <input
                id="pay-date"
                type="date"
                required
                value={payDate}
                onChange={(e) => setPayDate(e.target.value)}
                className={inputClassName()}
              />
            </div>
            <div>
              <label htmlFor="pay-method" className={labelClassName()}>
                Metode Pembayaran
              </label>
              <select
                id="pay-method"
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                className={inputClassName()}
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="flex items-start gap-2.5 text-xs text-[#374151] cursor-pointer">
            <input
              type="checkbox"
              checked={syncToCash}
              onChange={(e) => setSyncToCash(e.target.checked)}
              className="w-4 h-4 accent-[#65A30D] rounded mt-0.5"
            />
            <span>
              Catat otomatis jumlah yang <strong>sudah dibayar</strong> sebagai pemasukan di buku kas.
              (Iuran belum lunas / Rp0 tidak akan pernah dimasukkan ke kas.)
            </span>
          </label>

          <div>
            <label htmlFor="pay-notes" className={labelClassName()}>
              Catatan (Opsional)
            </label>
            <textarea
              id="pay-notes"
              rows={2}
              value={payNotes}
              onChange={(e) => setPayNotes(e.target.value)}
              className={inputClassName()}
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setPayModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-[#374151] border border-[#E5E7EB] rounded-xl cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={savingPay}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-[#65A30D] hover:bg-[#365314] rounded-xl cursor-pointer disabled:opacity-60"
            >
              {savingPay && <Loader2 className="w-4 h-4 animate-spin" />}
              Simpan Pembayaran
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingDue)}
        onClose={() => setDeletingDue(null)}
        onConfirm={handleDeleteDue}
        loading={deleteBusy}
        title="Hapus Jenis Iuran?"
        description={`Jenis iuran "${deletingDue?.name}" akan dihapus. Catatan pembayaran lama tetap tersimpan di riwayat.`}
      />

      <ConfirmDialog
        open={Boolean(deletingPayment)}
        onClose={() => setDeletingPayment(null)}
        onConfirm={handleDeletePayment}
        loading={deleteBusy}
        title="Hapus Pembayaran Iuran?"
        description={`Catatan pembayaran oleh "${deletingPayment?.payerName}" (${formatRupiah(
          deletingPayment?.amountPaid || 0
        )}) akan dihapus.`}
      />
    </div>
  );
}
