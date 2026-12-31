import React, { useMemo, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  Eye,
  Users,
  MessageCircle,
  Loader2,
  Calendar,
  LayoutGrid,
  Table2,
  FileDown,
  RefreshCw,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useToast } from '../components/Toast';
import {
  ConfirmDialog,
  EmptyState,
  inputClassName,
  labelClassName,
  Modal,
  SectionCard,
} from '../components/UI';
import { db, parseFirestoreErrorMessage } from '../lib/firebase';
import { formatDateID, formatRupiah, generateCode, todayISO } from '../lib/format';
import { clampString, VALIDATION_LIMITS } from '../lib/validation';
import { logAuditEvent } from '../lib/audit';
import { exportMembersMatrixToPDF } from '../lib/exports';
import {
  findUnlinkedIuranTransactions,
  syncUnlinkedIuranTransactions,
} from '../lib/iuranSync';
import { MemberDuesMatrix, type MatrixMemberRow } from '../components/MemberDuesMatrix';
import type { MemberRecord, MemberStatus } from '../types';

export function MembersPage() {
  const { members, payments, dues, transactions, categories, user, adminProfile, canWrite, settings } = useApp();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<MemberStatus | ''>('');
  const [viewMode, setViewMode] = useState<'matrix' | 'table'>('matrix');
  const [selectedMatrixYear, setSelectedMatrixYear] = useState<number | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MemberRecord | null>(null);
  const [fullName, setFullName] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [address, setAddress] = useState('');
  const [joinDate, setJoinDate] = useState(todayISO());
  const [status, setStatus] = useState<MemberStatus>('Aktif');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [detail, setDetail] = useState<MemberRecord | null>(null);
  const [deleting, setDeleting] = useState<MemberRecord | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [syncingIuran, setSyncingIuran] = useState(false);

  const unlinkedIuran = useMemo(
    () => findUnlinkedIuranTransactions(transactions, categories, payments, members),
    [transactions, categories, payments, members]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const scoreMap = new Map<string, { lunasCount: number; totalPaid: number }>();

    members.forEach((m) => {
      const normalizedName = m.fullName.trim().toLowerCase();
      let lunasCount = 0;
      let totalPaid = 0;
      payments.forEach((p) => {
        if (
          p.memberId === m.id ||
          (!p.memberId && p.payerName.trim().toLowerCase() === normalizedName)
        ) {
          totalPaid += Number(p.amountPaid) || 0;
          if (p.status === 'Lunas') lunasCount += 1;
        }
      });
      scoreMap.set(m.id, { lunasCount, totalPaid });
    });

    return members
      .filter((m) => {
        if (statusFilter && m.status !== statusFilter) return false;
        if (q) {
          return (
            m.fullName.toLowerCase().includes(q) ||
            m.memberCode.toLowerCase().includes(q) ||
            m.whatsapp.toLowerCase().includes(q) ||
            m.address.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        const scoreA = scoreMap.get(a.id) || { lunasCount: 0, totalPaid: 0 };
        const scoreB = scoreMap.get(b.id) || { lunasCount: 0, totalPaid: 0 };
        if (scoreB.lunasCount !== scoreA.lunasCount) return scoreB.lunasCount - scoreA.lunasCount;
        if (scoreB.totalPaid !== scoreA.totalPaid) return scoreB.totalPaid - scoreA.totalPaid;
        return a.fullName.localeCompare(b.fullName, 'id');
      });
  }, [members, payments, search, statusFilter]);

  const openAdd = () => {
    setEditing(null);
    setFullName('');
    setWhatsapp('');
    setAddress('');
    setJoinDate(todayISO());
    setStatus('Aktif');
    setNotes('');
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (m: MemberRecord) => {
    setEditing(m);
    setFullName(m.fullName);
    setWhatsapp(m.whatsapp);
    setAddress(m.address);
    setJoinDate(m.joinDate);
    setStatus(m.status);
    setNotes(m.notes || '');
    setError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!user?.email) return;

    const cleanName = clampString(fullName, VALIDATION_LIMITS.nameMax);
    if (!cleanName) {
      setError('Nama lengkap anggota wajib diisi.');
      return;
    }

    setSaving(true);
    const email = user.email.toLowerCase();
    const adminName = adminProfile?.name || user.displayName || email;

    try {
      if (editing) {
        await updateDoc(doc(db, 'members', editing.id), {
          fullName: cleanName,
          whatsapp: clampString(whatsapp, VALIDATION_LIMITS.whatsappMax),
          address: clampString(address, VALIDATION_LIMITS.addressMax),
          joinDate,
          status,
          notes: clampString(notes, VALIDATION_LIMITS.notesMax),
          updatedBy: email,
          updatedAt: serverTimestamp(),
        });
        await logAuditEvent({
          action: 'UPDATE_MEMBER',
          entityType: 'members',
          entityId: editing.id,
          summary: `Memperbarui data anggota ${editing.memberCode} (${cleanName}).`,
          adminName,
        });
        showToast('Data anggota berhasil diperbarui.');
      } else {
        const code = generateCode('AGT');
        const ref = await addDoc(collection(db, 'members'), {
          memberCode: code,
          fullName: cleanName,
          whatsapp: clampString(whatsapp, VALIDATION_LIMITS.whatsappMax),
          address: clampString(address, VALIDATION_LIMITS.addressMax),
          joinDate,
          status,
          notes: clampString(notes, VALIDATION_LIMITS.notesMax),
          createdBy: email,
          updatedBy: email,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await logAuditEvent({
          action: 'CREATE_MEMBER',
          entityType: 'members',
          entityId: ref.id,
          summary: `Menambah anggota baru ${code}: ${cleanName}.`,
          adminName,
        });
        showToast('Anggota baru berhasil ditambahkan.');
      }
      setModalOpen(false);
    } catch (err) {
      setError(parseFirestoreErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await deleteDoc(doc(db, 'members', deleting.id));
      await logAuditEvent({
        action: 'DELETE_MEMBER',
        entityType: 'members',
        entityId: deleting.id,
        summary: `Menghapus anggota ${deleting.memberCode} (${deleting.fullName}).`,
      });
      showToast('Data anggota dihapus.');
      setDeleting(null);
    } catch (err) {
      showToast(parseFirestoreErrorMessage(err), 'error');
    } finally {
      setDeleteBusy(false);
    }
  };

  const memberPayments = (member: MemberRecord) => {
    const normalizedName = member.fullName.trim().toLowerCase();
    return payments.filter(
      (p) =>
        p.memberId === member.id ||
        (!p.memberId && p.payerName.trim().toLowerCase() === normalizedName)
    );
  };

  const matrixYear = selectedMatrixYear ?? (settings.fiscalYear || new Date().getFullYear());

  const yearOptions = useMemo(() => {
    const years = new Set<number>([
      new Date().getFullYear(),
      settings.fiscalYear || new Date().getFullYear(),
    ]);
    payments.forEach((p) => {
      const matchDate = p.paymentDate?.slice(0, 4);
      if (matchDate && /^20\d{2}$/.test(matchDate)) {
        years.add(Number(matchDate));
      }
      const matchPeriod = p.period?.match(/\b(20\d{2})\b/);
      if (matchPeriod) {
        years.add(Number(matchPeriod[1]));
      }
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [payments, settings.fiscalYear]);

  const monthlyTargetAmount = useMemo(() => {
    const activeDues = dues.filter((d) => d.active);
    const monthlyDue = activeDues.find((d) => d.frequency === 'Bulanan');
    return Number((monthlyDue || activeDues[0])?.amount) || 0;
  }, [dues]);

  const matrixRows: MatrixMemberRow[] = useMemo(() => {
    const dueNameMap = new Map(dues.map((d) => [d.id, d.name]));
    return filtered.map((m) => {
      const normalizedName = m.fullName.trim().toLowerCase();
      const matched = payments.filter(
        (p) =>
          p.memberId === m.id ||
          (!p.memberId && p.payerName.trim().toLowerCase() === normalizedName)
      );
      return {
        id: m.id,
        memberCode: m.memberCode,
        fullName: m.fullName,
        status: m.status,
        payments: matched.map((p) => ({
          dueName: dueNameMap.get(p.dueId) || 'Iuran',
          period: p.period,
          paymentDate: p.paymentDate,
          amountDue: p.amountDue,
          amountPaid: p.amountPaid,
          status: p.status,
        })),
      };
    });
  }, [filtered, payments, dues]);

  const formatWaLink = (num: string) => {
    const clean = num.replace(/\D/g, '');
    if (!clean) return '#';
    const intl = clean.startsWith('0') ? `62${clean.slice(1)}` : clean;
    return `https://wa.me/${intl}`;
  };

  const handleExportPdf = async () => {
    setExportingPdf(true);
    try {
      await exportMembersMatrixToPDF({
        settings,
        members: matrixRows,
        year: matrixYear,
        monthlyTargetAmount,
        generatedBy: adminProfile?.name || user?.displayName || user?.email || 'Admin',
      });
      showToast('Daftar anggota (PDF) berhasil diunduh.');
    } catch {
      showToast('Gagal mengekspor daftar anggota ke PDF.', 'error');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleSyncIuran = async () => {
    if (!user?.email) return;
    setSyncingIuran(true);
    try {
      const res = await syncUnlinkedIuranTransactions({
        transactions,
        categories,
        members,
        dues,
        payments,
        adminEmail: user.email,
        adminName: adminProfile?.name || user.displayName || user.email,
      });
      if (res.syncedTransactions > 0) {
        showToast(
          `Sinkron berhasil: ${res.syncedTransactions} transaksi iuran masuk ke Data Iuran & Klasemen (${res.createdMembers} anggota baru).`
        );
      } else {
        showToast('Semua transaksi iuran sudah tersinkronisasi.');
      }
    } catch (err) {
      showToast(parseFirestoreErrorMessage(err), 'error');
    } finally {
      setSyncingIuran(false);
    }
  };

  if (!settings.enableMembers) {
    return (
      <SectionCard>
        <EmptyState
          icon={Users}
          title="Modul Anggota Dinonaktifkan"
          description="Anda dapat mengaktifkan kembali modul data anggota melalui menu Pengaturan Sistem."
        />
      </SectionCard>
    );
  }

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#1F2937]">Manajemen Anggota</h2>
          <p className="text-xs text-[#6B7280] mt-0.5">
            {members.filter((m) => m.status === 'Aktif').length} anggota aktif dari total {members.length} anggota terdaftar
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canWrite && unlinkedIuran.length > 0 && (
            <button
              type="button"
              onClick={handleSyncIuran}
              disabled={syncingIuran}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#F0F9DE] border border-[#BEF264] hover:bg-[#E4F4C5] text-[#365314] text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingIuran ? 'animate-spin' : ''}`} />
              Sinkronkan Iuran ({unlinkedIuran.length})
            </button>
          )}
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={exportingPdf || matrixRows.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#E5E7EB] hover:bg-[#F8FAF7] text-[#374151] text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-50"
          >
            {exportingPdf ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#65A30D]" />
            ) : (
              <FileDown className="w-3.5 h-3.5 text-[#65A30D]" />
            )}
            Ekspor PDF
          </button>
          {canWrite && (
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#65A30D] hover:bg-[#365314] text-white text-xs font-semibold rounded-xl cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah Anggota
            </button>
          )}
        </div>
      </div>

      {/* Filters & View Toggle */}
      <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Cari nama, ID anggota, WhatsApp, alamat..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#A3E635] focus:bg-white"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as MemberStatus | '')}
            className="px-3 py-2 text-xs bg-white border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#A3E635] cursor-pointer"
          >
            <option value="">Semua Status</option>
            <option value="Aktif">Aktif</option>
            <option value="Nonaktif">Nonaktif</option>
          </select>

          {viewMode === 'matrix' && (
            <div className="relative">
              <Calendar className="w-3.5 h-3.5 text-[#65A30D] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                aria-label="Pilih tahun matriks iuran"
                value={matrixYear}
                onChange={(e) => setSelectedMatrixYear(Number(e.target.value))}
                className="pl-8 pr-3 py-2 text-xs font-semibold text-[#1F2937] bg-white border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#A3E635] cursor-pointer"
              >
                {yearOptions.map((yr) => (
                  <option key={yr} value={yr}>
                    Tahun {yr}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="inline-flex items-center gap-1 p-1 bg-[#F3F4F6] rounded-xl">
            <button
              type="button"
              onClick={() => setViewMode('matrix')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                viewMode === 'matrix'
                  ? 'bg-white text-[#365314] shadow-sm'
                  : 'text-[#6B7280] hover:text-[#1F2937]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Matriks 12 Bulan
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-white text-[#365314] shadow-sm'
                  : 'text-[#6B7280] hover:text-[#1F2937]'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              Tabel Detail
            </button>
          </div>
        </div>
      </div>

      <SectionCard noPadding>
        {viewMode === 'matrix' ? (
          <MemberDuesMatrix
            mode="admin"
            members={matrixRows}
            year={matrixYear}
            monthlyTargetAmount={monthlyTargetAmount}
            onViewMember={(id) => {
              const found = members.find((m) => m.id === id) || null;
              setDetail(found);
            }}
            onEditMember={
              canWrite
                ? (id) => {
                    const found = members.find((m) => m.id === id);
                    if (found) openEdit(found);
                  }
                : undefined
            }
            onDeleteMember={
              canWrite
                ? (id) => {
                    const found = members.find((m) => m.id === id) || null;
                    setDeleting(found);
                  }
                : undefined
            }
            emptyActionLabel={canWrite ? 'Tambah Anggota Pertama' : undefined}
            onEmptyAction={canWrite ? openAdd : undefined}
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Users}
            title="Belum ada data anggota"
            description="Tambahkan anggota organisasi untuk mempermudah pencatatan dan riwayat pembayaran iuran."
            actionLabel={canWrite ? 'Tambah Anggota Pertama' : undefined}
            onAction={canWrite ? openAdd : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[760px]">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-left text-xs font-medium text-[#6B7280]">
                  <th className="px-5 py-3">ID &amp; Nama Anggota</th>
                  <th className="px-4 py-3">WhatsApp</th>
                  <th className="px-4 py-3">Alamat</th>
                  <th className="px-4 py-3">Bergabung</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Total Iuran</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6]">
                {filtered.map((m) => {
                  const paidTotal = memberPayments(m).reduce((s, p) => s + p.amountPaid, 0);
                  return (
                    <tr key={m.id} className="hover:bg-[#F8FAF7]">
                      <td className="px-5 py-3.5">
                        <p className="font-medium text-[#1F2937]">{m.fullName}</p>
                        <p className="text-[11px] font-mono text-[#6B7280]">{m.memberCode}</p>
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        {m.whatsapp ? (
                          <a
                            href={formatWaLink(m.whatsapp)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#65A30D] hover:text-[#365314] font-medium"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            {m.whatsapp}
                          </a>
                        ) : (
                          <span className="text-[#9CA3AF]">-</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#4B5563] max-w-[220px] truncate">
                        {m.address || '-'}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#6B7280] whitespace-nowrap">
                        {formatDateID(m.joinDate)}
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        <span
                          className={`font-semibold ${
                            m.status === 'Aktif' ? 'text-[#65A30D]' : 'text-[#9CA3AF]'
                          }`}
                        >
                          {m.status}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-sm font-semibold text-right tabular-nums text-[#365314]">
                        {formatRupiah(paidTotal)}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setDetail(m)}
                            title="Detail & riwayat iuran"
                            className="p-2 text-[#6B7280] hover:text-[#1F2937] hover:bg-[#F3F4F6] rounded-lg cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {canWrite && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(m)}
                                title="Edit anggota"
                                className="p-2 text-[#6B7280] hover:text-[#65A30D] hover:bg-[#F4FBE8] rounded-lg cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleting(m)}
                                title="Hapus anggota"
                                className="p-2 text-[#6B7280] hover:text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {/* Add/Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Anggota' : 'Tambah Anggota Baru'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}
          <div>
            <label htmlFor="m-name" className={labelClassName()}>
              Nama Lengkap
            </label>
            <input
              id="m-name"
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className={inputClassName()}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="m-wa" className={labelClassName()}>
                Nomor WhatsApp
              </label>
              <input
                id="m-wa"
                type="tel"
                placeholder="0812xxxxxxxx"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                className={inputClassName()}
              />
            </div>
            <div>
              <label htmlFor="m-join" className={labelClassName()}>
                Tanggal Bergabung
              </label>
              <input
                id="m-join"
                type="date"
                required
                value={joinDate}
                onChange={(e) => setJoinDate(e.target.value)}
                className={inputClassName()}
              />
            </div>
          </div>
          <div>
            <label htmlFor="m-address" className={labelClassName()}>
              Alamat
            </label>
            <input
              id="m-address"
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className={inputClassName()}
            />
          </div>
          <div>
            <label htmlFor="m-status" className={labelClassName()}>
              Status Anggota
            </label>
            <select
              id="m-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as MemberStatus)}
              className={inputClassName()}
            >
              <option value="Aktif">Aktif</option>
              <option value="Nonaktif">Nonaktif</option>
            </select>
          </div>
          <div>
            <label htmlFor="m-notes" className={labelClassName()}>
              Keterangan
            </label>
            <textarea
              id="m-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={inputClassName()}
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-[#374151] border border-[#E5E7EB] rounded-xl cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-[#65A30D] hover:bg-[#365314] rounded-xl cursor-pointer disabled:opacity-60"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              Simpan
            </button>
          </div>
        </form>
      </Modal>

      {/* Member Detail & Payment History Modal */}
      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail?.fullName || 'Detail Anggota'}
        subtitle={detail ? `${detail.memberCode} · Status: ${detail.status}` : undefined}
        maxWidth="max-w-xl"
      >
        {detail && (
          <div className="space-y-5">
            <dl className="grid grid-cols-2 gap-3 text-xs bg-[#F8FAF7] border border-[#E5E7EB] rounded-xl p-4">
              <div>
                <dt className="text-[#6B7280]">WhatsApp</dt>
                <dd className="font-medium text-[#1F2937] mt-0.5">{detail.whatsapp || '-'}</dd>
              </div>
              <div>
                <dt className="text-[#6B7280]">Tanggal Bergabung</dt>
                <dd className="font-medium text-[#1F2937] mt-0.5">{formatDateID(detail.joinDate)}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-[#6B7280]">Alamat</dt>
                <dd className="font-medium text-[#1F2937] mt-0.5">{detail.address || '-'}</dd>
              </div>
              {detail.notes && (
                <div className="col-span-2">
                  <dt className="text-[#6B7280]">Keterangan</dt>
                  <dd className="text-[#1F2937] mt-0.5">{detail.notes}</dd>
                </div>
              )}
            </dl>

            <div>
              <h4 className="text-xs font-semibold text-[#1F2937] mb-2.5">Riwayat Pembayaran Iuran</h4>
              {memberPayments(detail).length === 0 ? (
                <p className="text-xs text-[#6B7280] py-4 text-center border border-dashed border-[#E5E7EB] rounded-xl">
                  Belum ada riwayat pembayaran iuran untuk anggota ini.
                </p>
              ) : (
                <div className="divide-y divide-[#F3F4F6] border border-[#E5E7EB] rounded-xl overflow-hidden">
                  {memberPayments(detail).map((p) => {
                    const dueName = dues.find((d) => d.id === p.dueId)?.name || 'Iuran';
                    return (
                      <div key={p.id} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                        <div>
                          <p className="font-medium text-[#1F2937]">{dueName}</p>
                          <p className="text-[#6B7280]">
                            {p.period} · {formatDateID(p.paymentDate)}
                          </p>
                        </div>
                        <div className="text-right tabular-nums">
                          <p className="font-semibold text-[#365314]">{formatRupiah(p.amountPaid)}</p>
                          <p
                            className={
                              p.status === 'Lunas'
                                ? 'text-[#65A30D]'
                                : p.status === 'Sebagian'
                                ? 'text-amber-600'
                                : 'text-red-600'
                            }
                          >
                            {p.status}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={handleDelete}
        loading={deleteBusy}
        title="Hapus Anggota?"
        description={`Data anggota "${deleting?.fullName}" akan dihapus dari direktori.`}
      />
    </div>
  );
}
