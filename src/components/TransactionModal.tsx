import React, { useEffect, useMemo, useState } from 'react';
import { addDoc, collection, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { Loader2 } from 'lucide-react';
import { Modal, CurrencyInput, inputClassName, labelClassName } from './UI';
import { useApp } from '../context/AppContext';
import { useToast } from './Toast';
import { db, handleFirestoreError, OperationType, parseFirestoreErrorMessage } from '../lib/firebase';
import { PAYMENT_METHODS } from '../lib/defaults';
import { generateCode, todayISO, formatRupiah } from '../lib/format';
import { clampString, isValidPositiveAmount, isValidSafeUrl, VALIDATION_LIMITS } from '../lib/validation';
import { logAuditEvent } from '../lib/audit';
import type { PaymentMethod, TransactionRecord, TransactionType } from '../types';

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
  const { user, adminProfile, categories, members, settings } = useApp();
  const { showToast } = useToast();

  const [type, setType] = useState<TransactionType>(defaultType);
  const [date, setDate] = useState(todayISO());
  const [categoryId, setCategoryId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Tunai');
  const [memberId, setMemberId] = useState('');
  const [proofUrl, setProofUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const availableCategories = useMemo(
    () => categories.filter((c) => c.active && c.type === type),
    [categories, type]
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
      setProofUrl(editing.proofUrl || '');
    } else {
      setType(defaultType);
      setDate(todayISO());
      const firstCat = categories.find((c) => c.active && c.type === defaultType);
      setCategoryId(firstCat?.id || '');
      setTitle('');
      setDescription('');
      setAmount(0);
      setPaymentMethod('Tunai');
      setMemberId('');
      setProofUrl('');
    }
  }, [open, editing, defaultType, categories]);

  // Keep category synced if type toggles
  useEffect(() => {
    if (!open) return;
    if (!availableCategories.some((c) => c.id === categoryId)) {
      setCategoryId(availableCategories[0]?.id || '');
    }
  }, [type, availableCategories, categoryId, open]);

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

    setSaving(true);
    const email = user.email.toLowerCase();
    const adminName = adminProfile?.name || user.displayName || email;

    try {
      if (editing) {
        const updatePayload: Record<string, unknown> = {
          date,
          type,
          categoryId,
          title: cleanTitle,
          description: clampString(description, VALIDATION_LIMITS.descriptionMax),
          amount: Math.round(amount),
          paymentMethod,
          updatedBy: email,
          updatedAt: serverTimestamp(),
        };
        if (memberId) updatePayload.memberId = memberId;
        if (proofUrl.trim()) updatePayload.proofUrl = clampString(proofUrl, VALIDATION_LIMITS.urlMax);

        try {
          await updateDoc(doc(db, 'transactions', editing.id), updatePayload);
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `transactions/${editing.id}`);
        }

        await logAuditEvent({
          action: 'UPDATE_TRANSACTION',
          entityType: 'transactions',
          entityId: editing.id,
          summary: `Mengubah transaksi ${editing.transactionId} (${cleanTitle}) menjadi ${formatRupiah(amount)}.`,
          adminName,
        });
        showToast('Transaksi berhasil diperbarui.');
      } else {
        const txCode = generateCode(type === 'income' ? 'MSK' : 'KLR');
        const createPayload: Record<string, unknown> = {
          transactionId: txCode,
          date,
          type,
          categoryId,
          title: cleanTitle,
          description: clampString(description, VALIDATION_LIMITS.descriptionMax),
          amount: Math.round(amount),
          paymentMethod,
          createdBy: email,
          createdByName: clampString(adminName, VALIDATION_LIMITS.nameMax),
          updatedBy: email,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (memberId) createPayload.memberId = memberId;
        if (proofUrl.trim()) createPayload.proofUrl = clampString(proofUrl, VALIDATION_LIMITS.urlMax);

        let refId = '';
        try {
          const ref = await addDoc(collection(db, 'transactions'), createPayload);
          refId = ref.id;
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, 'transactions');
        }

        await logAuditEvent({
          action: 'CREATE_TRANSACTION',
          entityType: 'transactions',
          entityId: refId,
          summary: `Menambah ${type === 'income' ? 'pemasukan' : 'pengeluaran'} ${txCode}: ${cleanTitle} (${formatRupiah(amount)}).`,
          adminName,
        });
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
              type === 'income'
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

        {settings.enableMembers && members.length > 0 && type === 'income' && (
          <div>
            <label htmlFor="tx-member" className={labelClassName()}>
              Terkait Anggota (Opsional)
            </label>
            <select
              id="tx-member"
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
