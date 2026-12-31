import React, { useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { Loader2, Users } from 'lucide-react';
import { Modal, CurrencyInput, inputClassName, labelClassName } from './UI';
import { useApp } from '../context/AppContext';
import { useToast } from './Toast';
import { db, handleFirestoreError, OperationType, parseFirestoreErrorMessage } from '../lib/firebase';
import { PAYMENT_METHODS } from '../lib/defaults';
import { generateCode, todayISO, formatRupiah } from '../lib/format';
import { clampString, isValidPositiveAmount, isValidSafeUrl, VALIDATION_LIMITS } from '../lib/validation';
import { logAuditEvent } from '../lib/audit';
import type { PaymentMethod, PaymentStatus, TransactionRecord, TransactionType } from '../types';

const NEW_MEMBER_VALUE = '__NEW_MEMBER__';
const DEFAULT_MONTHLY_AMOUNT = 10000;

interface TransactionModalProps {
  open: boolean;
  onClose: () => void;
  defaultType?: TransactionType;
  editing?: TransactionRecord | null;
}

export function TransactionModal({
  open,
  onClose,
  defaultType = 'income',
  editing = null,
}: TransactionModalProps) {
  const { user, adminProfile, categories, members, dues, payments, settings } = useApp();
  const { showToast } = useToast();

  const [type, setType] = useState<TransactionType>(defaultType);
  const [date, setDate] = useState(todayISO());
  const [categoryId, setCategoryId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Tunai');
  const [memberId, setMemberId] = useState('');
  const [newMemberName, setNewMemberName] = useState('');
  const [selectedDueId, setSelectedDueId] = useState('');
  const [duePeriod, setDuePeriod] = useState(todayISO().slice(0, 7));
  const [autoAllocate, setAutoAllocate] = useState(true);
  const [proofUrl, setProofUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const availableCategories = useMemo(
    () => categories.filter((c) => c.active && c.type === type),
    [categories, type]
  );

  const activeDues = useMemo(() => dues.filter((d) => d.active), [dues]);

  const selectedCategory = useMemo(
    () => categories.find((c) => c.id === categoryId) || null,
    [categories, categoryId]
  );

  const isIuranCategory = useMemo(() => {
    if (type !== 'income' || !selectedCategory) return false;
    return (
      selectedCategory.id === 'cat_iuran_anggota' ||
      selectedCategory.name.toLowerCase().includes('iuran')
    );
  }, [type, selectedCategory]);

  const selectedDue = useMemo(
    () => activeDues.find((d) => d.id === selectedDueId) || null,
    [activeDues, selectedDueId]
  );

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editing) {
      setType(editing.type);
      setDate(editing.date);
      setCategoryId(editing.categoryId);
      setTitle(editing.title);
      setDescription(editing.description || '');
      setAmount(editing.amount);
      setPaymentMethod(editing.paymentMethod);
      setMemberId(editing.memberId || '');
      setNewMemberName('');
      setSelectedDueId(editing.dueId || '');
      setDuePeriod(editing.date.slice(0, 7));
      setAutoAllocate(false);
      setProofUrl(editing.proofUrl || '');
    } else {
      setType(defaultType);
      const today = todayISO();
      setDate(today);
      const firstCat = categories.find((c) => c.active && c.type === defaultType);
      setCategoryId(firstCat?.id || '');
      setTitle('');
      setDescription('');
      setAmount(0);
      setPaymentMethod('Tunai');
      setMemberId('');
      setNewMemberName('');
      const monthlyDue = activeDues.find((d) => d.frequency === 'Bulanan') || activeDues[0];
      setSelectedDueId(monthlyDue?.id || '');
      setDuePeriod(today.slice(0, 7));
      setAutoAllocate(true);
      setProofUrl('');
    }
  }, [open, editing, defaultType, categories, activeDues]);

  // Keep category synced if type toggles
  useEffect(() => {
    if (!open) return;
    if (!availableCategories.some((c) => c.id === categoryId)) {
      setCategoryId(availableCategories[0]?.id || '');
    }
  }, [type, availableCategories, categoryId, open]);

  // Keep default due selected when switching to iuran category
  useEffect(() => {
    if (!open || !isIuranCategory) return;
    if (!selectedDueId && activeDues.length > 0) {
      const monthlyDue = activeDues.find((d) => d.frequency === 'Bulanan') || activeDues[0];
      setSelectedDueId(monthlyDue.id);
    }
  }, [open, isIuranCategory, selectedDueId, activeDues]);

  // Auto-keep duePeriod aligned with date year-month on new entries
  useEffect(() => {
    if (!open || editing) return;
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setDuePeriod(date.slice(0, 7));
    }
  }, [date, open, editing]);

  const effectiveUnitAmount = selectedDue?.amount || DEFAULT_MONTHLY_AMOUNT;
  const shouldShowAllocateOption =
    !editing &&
    isIuranCategory &&
    amount > effectiveUnitAmount &&
    (!selectedDue || selectedDue.frequency === 'Bulanan');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!user?.email) {
      setError('Sesi login tidak ditemukan.');
      return;
    }
    const cleanTitle = clampString(title, VALIDATION_LIMITS.titleMax);
    if (!cleanTitle) {
      setError('Nama transaksi wajib diisi.');
      return;
    }
    if (!categoryId) {
      setError('Pilih kategori transaksi terlebih dahulu.');
      return;
    }
    if (!isValidPositiveAmount(amount)) {
      setError('Nominal transaksi harus berupa angka positif.');
      return;
    }
    if (proofUrl.trim() && !isValidSafeUrl(proofUrl)) {
      setError('URL bukti transaksi harus diawali dengan https:// atau http://');
      return;
    }

    const isCreatingLinkedIuran = !editing && isIuranCategory;
    const isUsingNewMember =
      isCreatingLinkedIuran && (memberId === NEW_MEMBER_VALUE || (members.length === 0 && !memberId));

    if (isCreatingLinkedIuran) {
      if (isUsingNewMember) {
        if (!newMemberName.trim()) {
          setError('Masukkan nama anggota untuk dicatat ke Data Iuran dan Daftar Anggota.');
          return;
        }
      } else if (!memberId) {
        setError('Pilih anggota atau tambahkan anggota baru agar iuran otomatis masuk ke Data Iuran & Anggota.');
        return;
      }
    }

    setSaving(true);
    const email = user.email.toLowerCase();
    const adminName = adminProfile?.name || user.displayName || email;
    const roundedAmount = Math.round(amount);

    try {
      if (editing) {
        const updatePayload: Record<string, unknown> = {
          date,
          type,
          categoryId,
          title: cleanTitle,
          description: clampString(description, VALIDATION_LIMITS.descriptionMax),
          amount: roundedAmount,
          paymentMethod,
          updatedBy: email,
          updatedAt: serverTimestamp(),
        };
        if (memberId && memberId !== NEW_MEMBER_VALUE) updatePayload.memberId = memberId;
        if (proofUrl.trim()) updatePayload.proofUrl = clampString(proofUrl, VALIDATION_LIMITS.urlMax);

        try {
          await updateDoc(doc(db, 'transactions', editing.id), updatePayload);
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `transactions/${editing.id}`);
        }

        // Keep directly linked single payment in sync if it exists
        if (editing.paymentId) {
          try {
            const payRef = doc(db, 'payments', editing.paymentId);
            const paySnap = await getDoc(payRef);
            if (paySnap.exists()) {
              const existingDue = Number(paySnap.data().amountDue) || roundedAmount;
              const status: PaymentStatus =
                roundedAmount >= existingDue ? 'Lunas' : roundedAmount > 0 ? 'Sebagian' : 'Belum Lunas';
              const targetMember = members.find((m) => m.id === memberId);
              await updateDoc(payRef, {
                ...(memberId && memberId !== NEW_MEMBER_VALUE
                  ? {
                      memberId,
                      payerName: targetMember?.fullName || paySnap.data().payerName,
                    }
                  : {}),
                amountPaid: roundedAmount,
                status,
                paymentDate: date,
                paymentMethod,
                updatedBy: email,
                updatedAt: serverTimestamp(),
              });
            }
          } catch {
            // Non-fatal if payment doc was already removed
          }
        }

        await logAuditEvent({
          action: 'UPDATE_TRANSACTION',
          entityType: 'transactions',
          entityId: editing.id,
          summary: `Mengubah transaksi ${editing.transactionId} (${cleanTitle}) menjadi ${formatRupiah(roundedAmount)}.`,
          adminName,
        });
        showToast('Transaksi berhasil diperbarui.');
        onClose();
        return;
      }

      // ---- CREATE FLOW ----
      let resolvedMemberId = memberId && memberId !== NEW_MEMBER_VALUE ? memberId : '';
      let resolvedMemberName = '';
      let createdNewMember = false;

      if (resolvedMemberId) {
        const existingMember = members.find((m) => m.id === resolvedMemberId);
        resolvedMemberName = existingMember?.fullName || '';
      }

      if (isCreatingLinkedIuran && isUsingNewMember) {
        const cleanMemberName = clampString(newMemberName, VALIDATION_LIMITS.nameMax);
        const matchExisting = members.find(
          (m) => m.fullName.trim().toLowerCase() === cleanMemberName.toLowerCase()
        );
        if (matchExisting) {
          resolvedMemberId = matchExisting.id;
          resolvedMemberName = matchExisting.fullName;
        } else {
          const memberCode = generateCode('AGT');
          const memRef = await addDoc(collection(db, 'members'), {
            memberCode,
            fullName: cleanMemberName,
            whatsapp: '',
            address: '',
            joinDate: date,
            status: 'Aktif',
            notes: 'Ditambahkan otomatis dari pencatatan transaksi iuran.',
            createdBy: email,
            updatedBy: email,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          resolvedMemberId = memRef.id;
          resolvedMemberName = cleanMemberName;
          createdNewMember = true;
          await logAuditEvent({
            action: 'CREATE_MEMBER',
            entityType: 'members',
            entityId: memRef.id,
            summary: `Menambah anggota baru otomatis ${memberCode}: ${cleanMemberName}.`,
            adminName,
          });
        }
      }

      // Ensure a valid due exists when recording an Iuran transaction
      let resolvedDueId = selectedDueId;
      let resolvedDueAmount = selectedDue?.amount || DEFAULT_MONTHLY_AMOUNT;
      let resolvedDueFreq = selectedDue?.frequency || 'Bulanan';
      const targetYear = /^\d{4}/.test(duePeriod) ? Number(duePeriod.slice(0, 4)) : Number(date.slice(0, 4));

      if (isCreatingLinkedIuran && !resolvedDueId) {
        resolvedDueId = `due_iuran_bulanan_${targetYear}`;
        const dueRef = doc(db, 'dues', resolvedDueId);
        const dueSnap = await getDoc(dueRef);
        if (!dueSnap.exists()) {
          await setDoc(dueRef, {
            name: `Iuran Bulanan ${targetYear}`,
            amount: DEFAULT_MONTHLY_AMOUNT,
            period: String(targetYear),
            frequency: 'Bulanan',
            description: `Iuran rutin bulanan anggota tahun ${targetYear}.`,
            active: true,
            targetCount: members.length + (createdNewMember ? 1 : 0),
            createdBy: email,
            updatedBy: email,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          resolvedDueAmount = Number(dueSnap.data().amount) || DEFAULT_MONTHLY_AMOUNT;
        }
        resolvedDueFreq = 'Bulanan';
      }

      // Save the Transaction first
      const txCode = generateCode(type === 'income' ? 'MSK' : 'KLR');
      const createPayload: Record<string, unknown> = {
        transactionId: txCode,
        date,
        type,
        categoryId,
        title: cleanTitle,
        description: clampString(description, VALIDATION_LIMITS.descriptionMax),
        amount: roundedAmount,
        paymentMethod,
        createdBy: email,
        createdByName: clampString(adminName, VALIDATION_LIMITS.nameMax),
        updatedBy: email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (resolvedMemberId) createPayload.memberId = resolvedMemberId;
      if (isCreatingLinkedIuran && resolvedDueId) createPayload.dueId = resolvedDueId;
      if (proofUrl.trim()) createPayload.proofUrl = clampString(proofUrl, VALIDATION_LIMITS.urlMax);

      let txDocId = '';
      try {
        const ref = await addDoc(collection(db, 'transactions'), createPayload);
        txDocId = ref.id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'transactions');
      }

      // Record into Data Iuran (payments) when category is Iuran
      let linkedPaymentCount = 0;
      if (isCreatingLinkedIuran && resolvedDueId && resolvedMemberId) {
        if (autoAllocate && resolvedDueFreq === 'Bulanan' && roundedAmount > resolvedDueAmount) {
          // Sequential monthly allocation across targetYear-01 .. targetYear-12
          const normalizedName = resolvedMemberName.trim().toLowerCase();
          const memberYearPayments = payments.filter(
            (p) =>
              p.dueId === resolvedDueId &&
              p.period.startsWith(`${targetYear}-`) &&
              (p.memberId === resolvedMemberId ||
                (!p.memberId && p.payerName.trim().toLowerCase() === normalizedName))
          );
          const byPeriod = new Map(memberYearPayments.map((p) => [p.period, p]));

          let remaining = roundedAmount;
          for (let m = 1; m <= 12 && remaining > 0; m++) {
            const periodKey = `${targetYear}-${String(m).padStart(2, '0')}`;
            const existingPay = byPeriod.get(periodKey);
            const alreadyPaid = existingPay ? Number(existingPay.amountPaid) || 0 : 0;
            const unitDue = existingPay ? Number(existingPay.amountDue) || resolvedDueAmount : resolvedDueAmount;
            const needed = m === 12 ? remaining : Math.max(0, unitDue - alreadyPaid);

            if (needed <= 0) continue;
            const addAmt = Math.min(remaining, needed);
            const newTotal = alreadyPaid + addAmt;
            const newStatus: PaymentStatus = newTotal >= unitDue ? 'Lunas' : 'Sebagian';

            if (existingPay) {
              await updateDoc(doc(db, 'payments', existingPay.id), {
                memberId: resolvedMemberId,
                payerName: resolvedMemberName,
                amountPaid: newTotal,
                status: newStatus,
                paymentDate: date,
                paymentMethod,
                transactionId: txDocId,
                updatedBy: email,
                updatedAt: serverTimestamp(),
              });
            } else {
              await addDoc(collection(db, 'payments'), {
                dueId: resolvedDueId,
                memberId: resolvedMemberId,
                payerName: resolvedMemberName,
                period: periodKey,
                amountDue: unitDue,
                amountPaid: newTotal,
                status: newStatus,
                paymentDate: date,
                paymentMethod,
                transactionId: txDocId,
                notes: clampString(
                  description || `Dicatat otomatis dari transaksi ${txCode}`,
                  VALIDATION_LIMITS.notesMax
                ),
                createdBy: email,
                updatedBy: email,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
            remaining -= addAmt;
            linkedPaymentCount += 1;
          }
        } else {
          // Single payment entry mapped to the selected period
          const status: PaymentStatus =
            roundedAmount >= resolvedDueAmount ? 'Lunas' : roundedAmount > 0 ? 'Sebagian' : 'Belum Lunas';
          const cleanPeriod = clampString(duePeriod || date.slice(0, 7), 40);
          const payRef = await addDoc(collection(db, 'payments'), {
            dueId: resolvedDueId,
            memberId: resolvedMemberId,
            payerName: resolvedMemberName,
            period: cleanPeriod,
            amountDue: resolvedDueAmount,
            amountPaid: roundedAmount,
            status,
            paymentDate: date,
            paymentMethod,
            transactionId: txDocId,
            notes: clampString(
              description || `Dicatat otomatis dari transaksi ${txCode}`,
              VALIDATION_LIMITS.notesMax
            ),
            createdBy: email,
            updatedBy: email,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          // Store direct link back on transaction so edits/deletes stay synced
          await updateDoc(doc(db, 'transactions', txDocId), {
            paymentId: payRef.id,
            updatedBy: email,
            updatedAt: serverTimestamp(),
          });
          linkedPaymentCount = 1;
        }

        await logAuditEvent({
          action: 'CREATE_PAYMENT',
          entityType: 'payments',
          entityId: txDocId,
          summary: `Sinkron otomatis iuran ${resolvedMemberName} (${formatRupiah(roundedAmount)}, ${linkedPaymentCount} entri) dari transaksi ${txCode}.`,
          adminName,
        });
      }

      await logAuditEvent({
        action: 'CREATE_TRANSACTION',
        entityType: 'transactions',
        entityId: txDocId,
        summary: `Menambah ${type === 'income' ? 'pemasukan' : 'pengeluaran'} ${txCode}: ${cleanTitle} (${formatRupiah(roundedAmount)}).`,
        adminName,
      });

      if (isCreatingLinkedIuran) {
        const extra = createdNewMember ? ' & anggota baru ditambahkan' : '';
        showToast(
          `Transaksi iuran dicatat, otomatis masuk ke Data Iuran (${linkedPaymentCount} bulan) & Anggota${extra}.`
        );
      } else {
        showToast(`${type === 'income' ? 'Pemasukan' : 'Pengeluaran'} berhasil dicatat.`);
      }

      onClose();
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Edit Transaksi' : 'Catat Transaksi Baru'}
      subtitle={
        editing
          ? `ID Transaksi: ${editing.transactionId}`
          : 'Semua transaksi tersimpan permanen dan langsung memperbarui saldo kas.'
      }
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
            {error}
          </div>
        )}

        {/* Segmented Type Selector */}
        <div>
          <label className={labelClassName()}>Jenis Transaksi</label>
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#F3F4F6] rounded-xl">
            <button
              type="button"
              onClick={() => setType('income')}
              className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                type === 'income'
                  ? 'bg-white text-[#365314] shadow-sm'
                  : 'text-[#6B7280] hover:text-[#1F2937]'
              }`}
            >
              Pemasukan
            </button>
            <button
              type="button"
              onClick={() => setType('expense')}
              className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                type === 'expense'
                  ? 'bg-white text-red-700 shadow-sm'
                  : 'text-[#6B7280] hover:text-[#1F2937]'
              }`}
            >
              Pengeluaran
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="tx-date" className={labelClassName()}>
              Tanggal Transaksi
            </label>
            <input
              id="tx-date"
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={inputClassName()}
            />
          </div>
          <div>
            <label htmlFor="tx-category" className={labelClassName()}>
              Kategori
            </label>
            <select
              id="tx-category"
              required
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className={inputClassName()}
            >
              {availableCategories.length === 0 && (
                <option value="">Tidak ada kategori aktif</option>
              )}
              {availableCategories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="tx-title" className={labelClassName()}>
            Nama Transaksi
          </label>
          <input
            id="tx-title"
            type="text"
            required
            maxLength={VALIDATION_LIMITS.titleMax}
            placeholder={
              isIuranCategory
                ? 'Contoh: Iuran Bulanan - Nama Anggota'
                : type === 'income'
                ? 'Contoh: Sumbangan Kegiatan Sosial'
                : 'Contoh: Pembelian Alat Kebersihan'
            }
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={inputClassName()}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="tx-amount" className={labelClassName()}>
              Nominal (IDR)
            </label>
            <CurrencyInput id="tx-amount" required value={amount} onChange={setAmount} />
          </div>
          <div>
            <label htmlFor="tx-method" className={labelClassName()}>
              Metode Pembayaran
            </label>
            <select
              id="tx-method"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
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

        {/* Auto-sync Iuran panel */}
        {isIuranCategory && !editing && (
          <div className="p-4 rounded-xl bg-[#FAFDF7] border border-[#BEF264] space-y-3">
            <div className="flex items-start gap-2.5">
              <Users className="w-4 h-4 text-[#65A30D] shrink-0 mt-0.5" />
              <p className="text-[11px] text-[#365314] leading-relaxed">
                <strong>Sinkron otomatis:</strong> Transaksi kategori Iuran akan langsung masuk ke{' '}
                <strong>Data Iuran</strong> dan memperbarui tabel klasemen <strong>Anggota</strong>.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="tx-member" className={labelClassName()}>
                  Nama Anggota (Wajib)
                </label>
                <select
                  id="tx-member"
                  value={members.length === 0 ? NEW_MEMBER_VALUE : memberId}
                  onChange={(e) => setMemberId(e.target.value)}
                  className={inputClassName()}
                >
                  {members.length > 0 && <option value="">— Pilih anggota —</option>}
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.fullName} ({m.memberCode})
                    </option>
                  ))}
                  <option value={NEW_MEMBER_VALUE}>+ Tambah anggota baru...</option>
                </select>
              </div>

              <div>
                <label htmlFor="tx-period" className={labelClassName()}>
                  Periode Bulan
                </label>
                <input
                  id="tx-period"
                  type="month"
                  value={/^\d{4}-\d{2}$/.test(duePeriod) ? duePeriod : date.slice(0, 7)}
                  onChange={(e) => setDuePeriod(e.target.value)}
                  className={inputClassName()}
                />
              </div>
            </div>

            {(memberId === NEW_MEMBER_VALUE || members.length === 0) && (
              <div>
                <label htmlFor="tx-new-member" className={labelClassName()}>
                  Nama Anggota Baru
                </label>
                <input
                  id="tx-new-member"
                  type="text"
                  required
                  maxLength={VALIDATION_LIMITS.nameMax}
                  placeholder="Ketik nama lengkap anggota baru"
                  value={newMemberName}
                  onChange={(e) => setNewMemberName(e.target.value)}
                  className={inputClassName()}
                />
              </div>
            )}

            {activeDues.length > 0 && (
              <div>
                <label htmlFor="tx-due" className={labelClassName()}>
                  Jenis Iuran
                </label>
                <select
                  id="tx-due"
                  value={selectedDueId}
                  onChange={(e) => setSelectedDueId(e.target.value)}
                  className={inputClassName()}
                >
                  {activeDues.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({formatRupiah(d.amount)}/{d.frequency})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {shouldShowAllocateOption && (
              <label className="flex items-start gap-2 text-[11px] text-[#365314] cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={autoAllocate}
                  onChange={(e) => setAutoAllocate(e.target.checked)}
                  className="mt-0.5 rounded border-[#9CA3AF] text-[#65A30D] focus:ring-[#A3E635]"
                />
                <span>
                  Alokasikan otomatis ke bulan yang belum lunas (nominal {formatRupiah(amount)} dibagi per{' '}
                  {formatRupiah(effectiveUnitAmount)}/bulan).
                </span>
              </label>
            )}
          </div>
        )}

        {/* Optional member link for non-iuran income or when editing */}
        {(!isIuranCategory || Boolean(editing)) &&
          settings.enableMembers &&
          members.length > 0 &&
          type === 'income' && (
          <div>
            <label htmlFor="tx-member-opt" className={labelClassName()}>
              Terkait Anggota (Opsional)
            </label>
            <select
              id="tx-member-opt"
              value={memberId}
              onChange={(e) => setMemberId(e.target.value)}
              className={inputClassName()}
            >
              <option value="">— Tanpa tautan anggota —</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName} ({m.memberCode})
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label htmlFor="tx-desc" className={labelClassName()}>
            Keterangan
          </label>
          <textarea
            id="tx-desc"
            rows={2}
            maxLength={VALIDATION_LIMITS.descriptionMax}
            placeholder="Catatan tambahan transaksi (opsional)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className={inputClassName()}
          />
        </div>

        <div>
          <label htmlFor="tx-proof" className={labelClassName()}>
            Tautan Bukti Transaksi (Opsional)
          </label>
          <input
            id="tx-proof"
            type="url"
            maxLength={VALIDATION_LIMITS.urlMax}
            placeholder="https://drive.google.com/..."
            value={proofUrl}
            onChange={(e) => setProofUrl(e.target.value)}
            className={inputClassName()}
          />
        </div>

        <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#F3F4F6]">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2.5 text-sm font-medium text-[#374151] bg-white border border-[#E5E7EB] hover:bg-[#F9FAFB] rounded-xl transition-colors cursor-pointer"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#65A30D] hover:bg-[#365314] rounded-xl transition-colors cursor-pointer disabled:opacity-60"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            {editing ? 'Simpan Perubahan' : 'Simpan Transaksi'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
