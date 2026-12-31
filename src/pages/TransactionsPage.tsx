import React, { useMemo, useState } from 'react';
import { deleteDoc, doc } from 'firebase/firestore';
import {
  Search,
  Plus,
  Pencil,
  Trash2,
  Eye,
  ReceiptText,
  Download,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useToast } from '../components/Toast';
import { ConfirmDialog, EmptyState, Modal, SectionCard, SkeletonRows } from '../components/UI';
import { TransactionModal } from '../components/TransactionModal';
import { db, handleFirestoreError, OperationType, parseFirestoreErrorMessage } from '../lib/firebase';
import { formatDateID, formatRupiah, formatTimestampID } from '../lib/format';
import { getCategoryName } from '../lib/defaults';
import { logAuditEvent } from '../lib/audit';
import { exportReportToExcel } from '../lib/exports';
import type { TransactionRecord, TransactionType } from '../types';

const PAGE_SIZE = 10;

interface TransactionsPageProps {
  mode: 'all' | 'income' | 'expense';
  onModeChange: (mode: 'all' | 'income' | 'expense') => void;
}

export function TransactionsPage({ mode, onModeChange }: TransactionsPageProps) {
  const { transactions, categories, members, settings, summary, user, adminProfile, dataLoading, canWrite } = useApp();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'highest' | 'lowest'>('newest');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalType, setModalType] = useState<TransactionType>(mode === 'expense' ? 'expense' : 'income');
  const [editing, setEditing] = useState<TransactionRecord | null>(null);
  const [detail, setDetail] = useState<TransactionRecord | null>(null);
  const [deleting, setDeleting] = useState<TransactionRecord | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = transactions.filter((tx) => {
      if (mode !== 'all' && tx.type !== mode) return false;
      if (categoryFilter && tx.categoryId !== categoryFilter) return false;
      if (startDate && tx.date < startDate) return false;
      if (endDate && tx.date > endDate) return false;
      if (q) {
        const catName = getCategoryName(categories, tx.categoryId).toLowerCase();
        const hit =
          tx.title.toLowerCase().includes(q) ||
          tx.transactionId.toLowerCase().includes(q) ||
          (tx.description || '').toLowerCase().includes(q) ||
          catName.includes(q);
        if (!hit) return false;
      }
      return true;
    });

    return list.sort((a, b) => {
      if (sortBy === 'oldest') return a.date.localeCompare(b.date);
      if (sortBy === 'highest') return b.amount - a.amount;
      if (sortBy === 'lowest') return a.amount - b.amount;
      return b.date.localeCompare(a.date) || (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0);
    });
  }, [transactions, mode, categoryFilter, startDate, endDate, search, sortBy, categories]);

  const totals = useMemo(() => {
    let income = 0;
    let expense = 0;
    filtered.forEach((t) => {
      if (t.type === 'income') income += t.amount;
      else expense += t.amount;
    });
    return { income, expense };
  }, [filtered]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handleOpenAdd = (type: TransactionType) => {
    setEditing(null);
    setModalType(type);
    setModalOpen(true);
  };

  const handleDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      try {
        await deleteDoc(doc(db, 'transactions', deleting.id));
        if (deleting.paymentId) {
          try {
            await deleteDoc(doc(db, 'payments', deleting.paymentId));
          } catch {
            // Non-fatal if linked payment was already removed
          }
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `transactions/${deleting.id}`);
      }
      await logAuditEvent({
        action: 'DELETE_TRANSACTION',
        entityType: 'transactions',
        entityId: deleting.id,
        summary: `Menghapus transaksi ${deleting.transactionId}: ${deleting.title} (${formatRupiah(deleting.amount)}).`,
        adminName: adminProfile?.name || user?.displayName || undefined,
      });
      showToast('Transaksi berhasil dihapus.');
      setDeleting(null);
    } catch (err) {
      showToast(parseFirestoreErrorMessage(err), 'error');
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleQuickExport = async () => {
    exportReportToExcel({
      title:
        mode === 'income'
          ? 'Daftar Pemasukan'
          : mode === 'expense'
          ? 'Daftar Pengeluaran'
          : 'Semua Transaksi',
      periodLabel: startDate || endDate ? `${startDate || 'Awal'} s/d ${endDate || 'Sekarang'}` : 'Semua Periode',
      settings,
      categories,
      transactions: filtered,
      openingBalance: summary.initialBalance,
      totalIncome: totals.income,
      totalExpense: totals.expense,
      closingBalance: summary.initialBalance + totals.income - totals.expense,
      generatedBy: adminProfile?.name || user?.displayName || user?.email || 'Admin',
    });
    await logAuditEvent({
      action: 'EXPORT_REPORT',
      entityType: 'transactions',
      summary: `Mengekspor Excel (${filtered.length} transaksi, filter: ${mode}).`,
    });
    showToast('File Excel transaksi berhasil diunduh.');
  };

  const resetFilters = () => {
    setSearch('');
    setCategoryFilter('');
    setStartDate('');
    setEndDate('');
    setSortBy('newest');
    setPage(1);
  };

  const getMemberName = (memberId?: string) => {
    if (!memberId) return '-';
    return members.find((m) => m.id === memberId)?.fullName || '-';
  };

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#1F2937]">
            {mode === 'income'
              ? 'Transaksi Pemasukan'
              : mode === 'expense'
              ? 'Transaksi Pengeluaran'
              : 'Manajemen Transaksi'}
          </h2>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Total {filtered.length} transaksi · Pemasukan {formatRupiah(totals.income)} · Pengeluaran {formatRupiah(totals.expense)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleQuickExport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#E5E7EB] hover:bg-[#F9FAFB] text-[#374151] text-xs font-medium rounded-xl transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
          {canWrite && (
            <button
              type="button"
              onClick={() => handleOpenAdd(mode === 'expense' ? 'expense' : 'income')}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#65A30D] hover:bg-[#365314] text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {mode === 'expense' ? 'Tambah Pengeluaran' : 'Tambah Transaksi'}
            </button>
          )}
        </div>
      </div>

      {/* Mode Tabs & Filter Bar */}
      <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-[#F3F4F6] rounded-xl">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'income', label: 'Pemasukan' },
                { id: 'expense', label: 'Pengeluaran' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  onModeChange(tab.id);
                  setPage(1);
                }}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  mode === tab.id
                    ? 'bg-white text-[#365314] shadow-sm'
                    : 'text-[#6B7280] hover:text-[#1F2937]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Cari ID, nama, kategori..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full pl-9 pr-3 py-2 text-xs bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#A3E635] focus:bg-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-[#F3F4F6]">
          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs bg-white border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#A3E635]"
          >
            <option value="">Semua Kategori</option>
            {categories
              .filter((c) => mode === 'all' || c.type === mode)
              .map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
          </select>

          <input
            type="date"
            aria-label="Tanggal mulai"
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs bg-white border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#A3E635]"
          />

          <input
            type="date"
            aria-label="Tanggal selesai"
            value={endDate}
            onChange={(e) => {
              setEndDate(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs bg-white border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#A3E635]"
          />

          <div className="flex items-center gap-2">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="flex-1 px-3 py-2 text-xs bg-white border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#A3E635]"
            >
              <option value="newest">Terbaru</option>
              <option value="oldest">Terlama</option>
              <option value="highest">Nominal Tertinggi</option>
              <option value="lowest">Nominal Terendah</option>
            </select>
            {(search || categoryFilter || startDate || endDate) && (
              <button
                type="button"
                onClick={resetFilters}
                className="px-3 py-2 text-xs font-medium text-[#6B7280] hover:text-[#1F2937] bg-[#F3F4F6] rounded-xl cursor-pointer whitespace-nowrap"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Table Card */}
      <SectionCard noPadding>
        {!dataLoading && filtered.length === 0 ? (
          <EmptyState
            icon={ReceiptText}
            title="Tidak ada transaksi ditemukan"
            description="Belum ada transaksi yang sesuai filter atau buku kas masih kosong."
            actionLabel={canWrite ? 'Tambah Transaksi' : undefined}
            onAction={canWrite ? () => handleOpenAdd(mode === 'expense' ? 'expense' : 'income') : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[780px]">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-left text-xs font-medium text-[#6B7280]">
                  <th className="px-5 py-3">ID &amp; Tanggal</th>
                  <th className="px-4 py-3">Nama Transaksi</th>
                  <th className="px-4 py-3">Kategori</th>
                  <th className="px-4 py-3">Jenis</th>
                  <th className="px-4 py-3">Metode</th>
                  <th className="px-4 py-3 text-right">Nominal</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6]">
                {dataLoading ? (
                  <SkeletonRows rows={6} cols={7} />
                ) : (
                  paginated.map((tx) => (
                    <tr key={tx.id} className="hover:bg-[#F8FAF7] transition-colors">
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <p className="text-xs font-mono font-medium text-[#1F2937]">
                          {tx.transactionId}
                        </p>
                        <p className="text-[11px] text-[#6B7280] mt-0.5">{formatDateID(tx.date)}</p>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="text-sm font-medium text-[#1F2937] max-w-[220px] truncate">
                          {tx.title}
                        </p>
                        {tx.description && (
                          <p className="text-[11px] text-[#6B7280] max-w-[220px] truncate">
                            {tx.description}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#4B5563]">
                        {getCategoryName(categories, tx.categoryId)}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`text-xs font-semibold ${
                            tx.type === 'income' ? 'text-[#65A30D]' : 'text-red-600'
                          }`}
                        >
                          {tx.type === 'income' ? 'Pemasukan' : 'Pengeluaran'}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#6B7280] whitespace-nowrap">
                        {tx.paymentMethod}
                      </td>
                      <td
                        className={`px-4 py-3.5 text-sm font-semibold text-right tabular-nums whitespace-nowrap ${
                          tx.type === 'income' ? 'text-[#65A30D]' : 'text-red-600'
                        }`}
                      >
                        {tx.type === 'income' ? '+' : '-'}
                        {formatRupiah(tx.amount)}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setDetail(tx)}
                            title="Lihat detail"
                            className="p-2 text-[#6B7280] hover:text-[#1F2937] hover:bg-[#F3F4F6] rounded-lg cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {canWrite && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditing(tx);
                                  setModalType(tx.type);
                                  setModalOpen(true);
                                }}
                                title="Edit transaksi"
                                className="p-2 text-[#6B7280] hover:text-[#65A30D] hover:bg-[#F4FBE8] rounded-lg cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleting(tx)}
                                title="Hapus transaksi"
                                className="p-2 text-[#6B7280] hover:text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {filtered.length > PAGE_SIZE && (
          <div className="px-5 py-3.5 border-t border-[#F3F4F6] flex items-center justify-between gap-4 text-xs text-[#6B7280]">
            <span>
              Menampilkan {(safePage - 1) * PAGE_SIZE + 1}–
              {Math.min(safePage * PAGE_SIZE, filtered.length)} dari {filtered.length} transaksi
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded-lg border border-[#E5E7EB] hover:bg-[#F9FAFB] disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2 font-medium text-[#1F2937] tabular-nums">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="p-1.5 rounded-lg border border-[#E5E7EB] hover:bg-[#F9FAFB] disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </SectionCard>

      {/* Add / Edit Modal */}
      <TransactionModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        defaultType={modalType}
        editing={editing}
      />

      {/* Detail Modal */}
      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title="Detail Transaksi"
        subtitle={detail ? detail.transactionId : undefined}
      >
        {detail && (
          <div className="space-y-4 text-sm">
            <div className="p-4 rounded-xl bg-[#F8FAF7] border border-[#E5E7EB] flex items-center justify-between">
              <div>
                <p className="text-xs text-[#6B7280]">
                  {detail.type === 'income' ? 'Pemasukan' : 'Pengeluaran'}
                </p>
                <p
                  className={`text-2xl font-bold font-display tabular-nums ${
                    detail.type === 'income' ? 'text-[#65A30D]' : 'text-red-600'
                  }`}
                >
                  {detail.type === 'income' ? '+' : '-'}
                  {formatRupiah(detail.amount)}
                </p>
              </div>
              <span className="text-xs font-medium text-[#6B7280]">{detail.paymentMethod}</span>
            </div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
              <div>
                <dt className="text-[#6B7280]">Nama Transaksi</dt>
                <dd className="font-medium text-[#1F2937] mt-0.5">{detail.title}</dd>
              </div>
              <div>
                <dt className="text-[#6B7280]">Tanggal</dt>
                <dd className="font-medium text-[#1F2937] mt-0.5">{formatDateID(detail.date)}</dd>
              </div>
              <div>
                <dt className="text-[#6B7280]">Kategori</dt>
                <dd className="font-medium text-[#1F2937] mt-0.5">
                  {getCategoryName(categories, detail.categoryId)}
                </dd>
              </div>
              <div>
                <dt className="text-[#6B7280]">Dicatat Oleh</dt>
                <dd className="font-medium text-[#1F2937] mt-0.5">
                  {detail.createdByName || detail.createdBy}
                </dd>
              </div>
              <div>
                <dt className="text-[#6B7280]">Waktu Pencatatan</dt>
                <dd className="font-medium text-[#1F2937] mt-0.5">
                  {formatTimestampID(detail.createdAt)}
                </dd>
              </div>
              {detail.memberId && (
                <div>
                  <dt className="text-[#6B7280]">Anggota Terkait</dt>
                  <dd className="font-medium text-[#1F2937] mt-0.5">
                    {getMemberName(detail.memberId)}
                  </dd>
                </div>
              )}
              <div className="col-span-2">
                <dt className="text-[#6B7280]">Keterangan</dt>
                <dd className="text-[#1F2937] mt-0.5 leading-relaxed">
                  {detail.description || 'Tidak ada keterangan tambahan.'}
                </dd>
              </div>
              {detail.proofUrl && (
                <div className="col-span-2">
                  <dt className="text-[#6B7280]">Bukti Transaksi</dt>
                  <dd className="mt-1">
                    <a
                      href={detail.proofUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-[#65A30D] hover:text-[#365314] font-medium"
                    >
                      Buka Bukti Transaksi
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </dd>
                </div>
              )}
            </dl>
          </div>
        )}
      </Modal>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={handleDelete}
        loading={deleteBusy}
        title="Hapus Transaksi?"
        description={
          deleting
            ? `Transaksi "${deleting.title}" (${formatRupiah(deleting.amount)}) akan dihapus permanen dari buku kas dan tercatat dalam audit log.`
            : ''
        }
      />
    </div>
  );
}
