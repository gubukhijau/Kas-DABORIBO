import React, { useEffect, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  Save,
  Plus,
  Trash2,
  Pencil,
  Download,
  Database,
  Loader2,
  Scale,
  Upload,
  FileSpreadsheet,
  CheckCircle2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useToast } from '../components/Toast';
import {
  ConfirmDialog,
  CurrencyInput,
  inputClassName,
  labelClassName,
  Modal,
  SectionCard,
} from '../components/UI';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  parseFirestoreErrorMessage,
} from '../lib/firebase';
import {
  APP_LOGO_URL,
  emailToAdminId,
  formatRupiah,
  formatTimestampID,
  getRoleLabel,
} from '../lib/format';
import { clampString, isValidEmail, isValidSafeUrl, VALIDATION_LIMITS } from '../lib/validation';
import { logAuditEvent } from '../lib/audit';
import { exportFullBackupExcel, exportFullBackupJSON } from '../lib/exports';
import {
  fetchAttachedCsvText,
  importBukuKasCsvToFirestore,
  previewBukuKasCsv,
  type CsvImportResult,
} from '../lib/csvImport';
import type { Administrator, AdminRole, Category, FiscalPeriod, TransactionType } from '../types';

type SettingsTab = 'identity' | 'finance' | 'admins' | 'appearance' | 'data';

export function SettingsPage() {
  const {
    settings,
    categories,
    transactions,
    members,
    dues,
    payments,
    administrators,
    balanceAdjustments,
    backups,
    user,
    adminProfile,
    canWrite,
    isSuperAdmin,
  } = useApp();
  const { showToast } = useToast();

  const [tab, setTab] = useState<SettingsTab>('identity');
  const [saving, setSaving] = useState(false);

  // Identity & appearance form state
  const [orgName, setOrgName] = useState(settings.organizationName);
  const [appName, setAppName] = useState(settings.appName);
  const [appSubtitle, setAppSubtitle] = useState(settings.appSubtitle);
  const [logoUrl, setLogoUrl] = useState(settings.logoUrl);
  const [address, setAddress] = useState(settings.address);
  const [contactPhone, setContactPhone] = useState(settings.contactPhone);
  const [contactEmail, setContactEmail] = useState(settings.contactEmail);
  const [description, setDescription] = useState(settings.description);
  const [footerText, setFooterText] = useState(settings.footerText);
  const [primaryColor, setPrimaryColor] = useState(settings.primaryColor || '#65A30D');
  const [enableMembers, setEnableMembers] = useState(settings.enableMembers);
  const [bookkeepingStartDate, setBookkeepingStartDate] = useState(settings.bookkeepingStartDate);
  const [fiscalPeriod, setFiscalPeriod] = useState<FiscalPeriod>(settings.fiscalPeriod);
  const [fiscalYear, setFiscalYear] = useState(settings.fiscalYear);

  useEffect(() => {
    setOrgName(settings.organizationName);
    setAppName(settings.appName);
    setAppSubtitle(settings.appSubtitle);
    setLogoUrl(settings.logoUrl);
    setAddress(settings.address);
    setContactPhone(settings.contactPhone);
    setContactEmail(settings.contactEmail);
    setDescription(settings.description);
    setFooterText(settings.footerText);
    setPrimaryColor(settings.primaryColor || '#65A30D');
    setEnableMembers(settings.enableMembers);
    setBookkeepingStartDate(settings.bookkeepingStartDate);
    setFiscalPeriod(settings.fiscalPeriod);
    setFiscalYear(settings.fiscalYear);
  }, [settings]);

  // Balance adjustment modal
  const [balModalOpen, setBalModalOpen] = useState(false);
  const [newInitBalance, setNewInitBalance] = useState(settings.initialBalance);
  const [balReason, setBalReason] = useState('');
  const [balSaving, setBalSaving] = useState(false);

  // CSV import state
  const [csvBusy, setCsvBusy] = useState(false);
  const [csvResult, setCsvResult] = useState<CsvImportResult | null>(null);

  // Category modal
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [catName, setCatName] = useState('');
  const [catType, setCatType] = useState<TransactionType>('income');
  const [catDesc, setCatDesc] = useState('');
  const [catSaving, setCatSaving] = useState(false);
  const [deletingCat, setDeletingCat] = useState<Category | null>(null);

  // Admin modal
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [editingAdmin, setEditingAdmin] = useState<Administrator | null>(null);
  const [adminEmail, setAdminEmail] = useState('');
  const [adminNameInput, setAdminNameInput] = useState('');
  const [adminRole, setAdminRole] = useState<AdminRole>('admin');
  const [adminActive, setAdminActive] = useState(true);
  const [adminNotes, setAdminNotes] = useState('');
  const [adminSaving, setAdminSaving] = useState(false);
  const [deletingAdmin, setDeletingAdmin] = useState<Administrator | null>(null);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.email) return;
    if (logoUrl.trim() && !isValidSafeUrl(logoUrl)) {
      showToast('URL logo tidak valid.', 'error');
      return;
    }

    setSaving(true);
    const email = user.email.toLowerCase();
    try {
      await updateDoc(doc(db, 'settings', 'app'), {
        organizationName: clampString(orgName, 120),
        appName: clampString(appName, 80) || 'REMAKO DABORIBO',
        appSubtitle: clampString(appSubtitle, 120),
        logoUrl: clampString(logoUrl, 500) || APP_LOGO_URL,
        address: clampString(address, 300),
        contactPhone: clampString(contactPhone, 40),
        contactEmail: clampString(contactEmail, 160),
        description: clampString(description, 500),
        footerText: clampString(footerText, 200),
        primaryColor: /^#[0-9a-fA-F]{6}$/.test(primaryColor) ? primaryColor : '#65A30D',
        currency: 'IDR',
        enableMembers,
        initialBalance: Number(settings.initialBalance) || 0,
        bookkeepingStartDate,
        fiscalPeriod,
        fiscalYear: Math.max(2000, Math.min(2100, Number(fiscalYear) || new Date().getFullYear())),
        updatedBy: email,
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent({
        action: 'UPDATE_SETTINGS',
        entityType: 'settings',
        entityId: 'app',
        summary: `Memperbarui pengaturan sistem (${tab}).`,
      });
      showToast('Pengaturan sistem berhasil disimpan.');
    } catch (err) {
      showToast(parseFirestoreErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAdjustBalance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.email) return;
    const reason = clampString(balReason, 400);
    if (reason.length < 3) {
      showToast('Alasan koreksi saldo minimal 3 karakter.', 'error');
      return;
    }

    setBalSaving(true);
    const email = user.email.toLowerCase();
    const adminName = adminProfile?.name || user.displayName || email;
    const previousBalance = Number(settings.initialBalance) || 0;
    const nextBalance = Math.max(0, Math.round(newInitBalance));
    const delta = nextBalance - previousBalance;

    try {
      const batch = writeBatch(db);
      const adjRef = doc(collection(db, 'balance_adjustments'));
      batch.set(adjRef, {
        previousBalance,
        newBalance: nextBalance,
        delta,
        reason,
        createdBy: email,
        createdByName: clampString(adminName, 120),
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'settings', 'app'), {
        initialBalance: nextBalance,
        updatedBy: email,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      await logAuditEvent({
        action: 'ADJUST_BALANCE',
        entityType: 'settings',
        entityId: adjRef.id,
        summary: `Koreksi saldo awal dari ${formatRupiah(previousBalance)} menjadi ${formatRupiah(
          nextBalance
        )}. Alasan: ${reason}`,
        adminName,
      });
      showToast('Saldo awal berhasil dikoreksi dan tercatat di riwayat.');
      setBalModalOpen(false);
      setBalReason('');
    } catch (err) {
      showToast(parseFirestoreErrorMessage(err), 'error');
    } finally {
      setBalSaving(false);
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.email) return;
    const cleanName = clampString(catName, 80);
    if (!cleanName) return;
    setCatSaving(true);
    const email = user.email.toLowerCase();
    try {
      if (editingCat) {
        await updateDoc(doc(db, 'categories', editingCat.id), {
          name: cleanName,
          type: catType,
          description: clampString(catDesc, 240),
          active: true,
          isSystem: Boolean(editingCat.isSystem),
          updatedAt: serverTimestamp(),
        });
        await logAuditEvent({
          action: 'UPDATE_CATEGORY',
          entityType: 'categories',
          entityId: editingCat.id,
          summary: `Memperbarui kategori "${cleanName}".`,
        });
        showToast('Kategori diperbarui.');
      } else {
        const ref = await addDoc(collection(db, 'categories'), {
          name: cleanName,
          type: catType,
          description: clampString(catDesc, 240),
          active: true,
          isSystem: false,
          createdBy: email,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await logAuditEvent({
          action: 'CREATE_CATEGORY',
          entityType: 'categories',
          entityId: ref.id,
          summary: `Menambah kategori "${cleanName}" (${catType === 'income' ? 'Pemasukan' : 'Pengeluaran'}).`,
        });
        showToast('Kategori baru ditambahkan.');
      }
      setCatModalOpen(false);
    } catch (err) {
      showToast(parseFirestoreErrorMessage(err), 'error');
    } finally {
      setCatSaving(false);
    }
  };

  const handleDeleteCategory = async () => {
    if (!deletingCat) return;
    try {
      await deleteDoc(doc(db, 'categories', deletingCat.id));
      await logAuditEvent({
        action: 'DELETE_CATEGORY',
        entityType: 'categories',
        entityId: deletingCat.id,
        summary: `Menghapus kategori "${deletingCat.name}".`,
      });
      showToast('Kategori dihapus.');
      setDeletingCat(null);
    } catch (err) {
      showToast(parseFirestoreErrorMessage(err), 'error');
    }
  };

  const handleSaveAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.email) return;
    const cleanEmail = adminEmail.trim().toLowerCase();
    if (!isValidEmail(cleanEmail)) {
      showToast('Alamat email Google tidak valid.', 'error');
      return;
    }
    const cleanName = clampString(adminNameInput, 120);
    if (!cleanName) {
      showToast('Nama administrator wajib diisi.', 'error');
      return;
    }

    setAdminSaving(true);
    const currentEmail = user.email.toLowerCase();
    const docId = emailToAdminId(cleanEmail);
    try {
      if (editingAdmin) {
        await updateDoc(doc(db, 'administrators', editingAdmin.id), {
          name: cleanName,
          role: adminRole,
          active: adminActive,
          notes: clampString(adminNotes, 300),
          updatedAt: serverTimestamp(),
        });
        await logAuditEvent({
          action: 'UPDATE_ADMIN',
          entityType: 'administrators',
          entityId: editingAdmin.id,
          summary: `Memperbarui administrator ${cleanEmail} (${getRoleLabel(adminRole)}, ${
            adminActive ? 'Aktif' : 'Nonaktif'
          }).`,
        });
        showToast('Data administrator diperbarui.');
      } else {
        await setDoc(doc(db, 'administrators', docId), {
          email: cleanEmail,
          name: cleanName,
          role: adminRole,
          active: adminActive,
          photoURL: '',
          notes: clampString(adminNotes, 300),
          createdBy: currentEmail,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await logAuditEvent({
          action: 'CREATE_ADMIN',
          entityType: 'administrators',
          entityId: docId,
          summary: `Menambahkan email administrator baru: ${cleanEmail} (${getRoleLabel(adminRole)}).`,
        });
        showToast('Administrator baru berhasil didaftarkan.');
      }
      setAdminModalOpen(false);
    } catch (err) {
      showToast(parseFirestoreErrorMessage(err), 'error');
    } finally {
      setAdminSaving(false);
    }
  };

  const handleDeleteAdmin = async () => {
    if (!deletingAdmin) return;
    try {
      await deleteDoc(doc(db, 'administrators', deletingAdmin.id));
      await logAuditEvent({
        action: 'DELETE_ADMIN',
        entityType: 'administrators',
        entityId: deletingAdmin.id,
        summary: `Menghapus akses administrator ${deletingAdmin.email}.`,
      });
      showToast('Administrator berhasil dihapus.');
      setDeletingAdmin(null);
    } catch (err) {
      showToast(parseFirestoreErrorMessage(err), 'error');
    }
  };

  const handleBackup = async (format: 'JSON' | 'XLSX') => {
    if (!user?.email) return;
    const email = user.email.toLowerCase();
    const name = adminProfile?.name || user.displayName || email;
    const counts = {
      transactions: transactions.length,
      members: members.length,
      dues: dues.length,
      payments: payments.length,
      categories: categories.length,
    };

    try {
      if (format === 'JSON') {
        exportFullBackupJSON({ settings, categories, transactions, members, dues, payments });
      } else {
        exportFullBackupExcel({ categories, transactions, members, dues, payments });
      }
      await addDoc(collection(db, 'backups'), {
        format,
        label: `Backup Lengkap ${format} (${transactions.length} transaksi)`,
        recordCounts: counts,
        createdBy: email,
        createdByName: clampString(name, 120),
        createdAt: serverTimestamp(),
      });
      await logAuditEvent({
        action: 'CREATE_BACKUP',
        entityType: 'backups',
        summary: `Membuat backup lengkap database format ${format}.`,
        adminName: name,
      });
      showToast(`Backup ${format} berhasil diunduh dan tercatat.`);
    } catch (err) {
      showToast(parseFirestoreErrorMessage(err), 'error');
    }
  };

  const runCsvImport = async (csvText: string) => {
    if (!user?.email) return;
    setCsvBusy(true);
    setCsvResult(null);
    try {
      const preview = previewBukuKasCsv(csvText);
      if (preview.totalRows === 0) {
        showToast('Tidak ada baris data valid di dalam file CSV.', 'error');
        return;
      }
      const res = await importBukuKasCsvToFirestore({
        csvText,
        adminEmail: user.email,
        adminName: adminProfile?.name || user.displayName || user.email,
      });
      setCsvResult(res);
      showToast(
        `Impor selesai: ${res.createdMembers} anggota, ${res.createdTransactions} transaksi, ${res.createdPayments} iuran baru.`
      );
    } catch (err) {
      showToast(parseFirestoreErrorMessage(err), 'error');
    } finally {
      setCsvBusy(false);
    }
  };

  const handleImportAttachedCsv = async () => {
    try {
      const text = await fetchAttachedCsvText();
      await runCsvImport(text);
    } catch (err) {
      showToast(parseFirestoreErrorMessage(err), 'error');
    }
  };

  const handleImportCustomCsvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    await runCsvImport(text);
  };

  return (
    <div className="space-y-5 animate-fade-in">
      <div>
        <h2 className="text-xl font-bold text-[#1F2937]">Pengaturan Sistem</h2>
        <p className="text-xs text-[#6B7280] mt-0.5">
          Konfigurasi identitas aplikasi, saldo awal, periode buku, administrator, dan backup data.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 bg-white border border-[#E5E7EB] p-1.5 rounded-2xl w-fit max-w-full">
        {(
          [
            { id: 'identity', label: 'Identitas Aplikasi' },
            { id: 'finance', label: 'Keuangan & Saldo' },
            { id: 'admins', label: 'Administrator' },
            { id: 'appearance', label: 'Tampilan' },
            { id: 'data', label: 'Data & Backup' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap ${
              tab === item.id
                ? 'bg-[#365314] text-white'
                : 'text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#1F2937]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* A. Identitas Aplikasi */}
      {tab === 'identity' && (
        <SectionCard title="Identitas Organisasi & Aplikasi" subtitle="Ditampilkan pada sidebar, halaman laporan PDF, dan hasil cetak">
          <form onSubmit={handleSaveSettings} className="space-y-4 max-w-2xl">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelClassName()}>Nama Organisasi</label>
                <input
                  type="text"
                  disabled={!canWrite}
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  className={inputClassName()}
                />
              </div>
              <div>
                <label className={labelClassName()}>Nama Aplikasi</label>
                <input
                  type="text"
                  disabled={!canWrite}
                  value={appName}
                  onChange={(e) => setAppName(e.target.value)}
                  className={inputClassName()}
                />
              </div>
            </div>
            <div>
              <label className={labelClassName()}>Subjudul Aplikasi</label>
              <input
                type="text"
                disabled={!canWrite}
                value={appSubtitle}
                onChange={(e) => setAppSubtitle(e.target.value)}
                className={inputClassName()}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelClassName()}>Nomor Kontak</label>
                <input
                  type="text"
                  disabled={!canWrite}
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="08xx-xxxx-xxxx"
                  className={inputClassName()}
                />
              </div>
              <div>
                <label className={labelClassName()}>Email Kontak</label>
                <input
                  type="email"
                  disabled={!canWrite}
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  className={inputClassName()}
                />
              </div>
            </div>
            <div>
              <label className={labelClassName()}>Alamat</label>
              <input
                type="text"
                disabled={!canWrite}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className={inputClassName()}
              />
            </div>
            <div>
              <label className={labelClassName()}>Deskripsi</label>
              <textarea
                rows={3}
                disabled={!canWrite}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className={inputClassName()}
              />
            </div>
            {canWrite && (
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#65A30D] hover:bg-[#365314] text-white text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-60"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Simpan Identitas
              </button>
            )}
          </form>
        </SectionCard>
      )}

      {/* B. Keuangan & Saldo */}
      {tab === 'finance' && (
        <div className="space-y-5">
          {/* Saldo Awal Card with audited correction */}
          <SectionCard
            title="Saldo Awal & Koreksi Saldo"
            subtitle="Transaksi tidak mengubah saldo awal secara otomatis. Perubahan saldo awal selalu dicatat dalam riwayat."
            right={
              canWrite && (
                <button
                  type="button"
                  onClick={() => {
                    setNewInitBalance(settings.initialBalance);
                    setBalReason('');
                    setBalModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#65A30D] hover:bg-[#365314] text-white text-xs font-semibold rounded-xl cursor-pointer"
                >
                  <Scale className="w-3.5 h-3.5" />
                  Koreksi Saldo Awal
                </button>
              )
            }
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-[#F8FAF7] border border-[#E5E7EB]">
              <div>
                <p className="text-xs text-[#6B7280]">Saldo Awal Pembukuan Saat Ini</p>
                <p className="text-2xl font-bold font-display tabular-nums text-[#365314] mt-0.5">
                  {formatRupiah(settings.initialBalance)}
                </p>
              </div>
              <p className="text-xs text-[#6B7280] max-w-sm leading-relaxed">
                Rumus sistem: <strong className="text-[#1F2937]">Saldo Akhir = Saldo Awal + Total Pemasukan − Total Pengeluaran</strong>.
              </p>
            </div>

            {balanceAdjustments.length > 0 && (
              <div className="mt-5">
                <h4 className="text-xs font-semibold text-[#1F2937] mb-2.5">
                  Riwayat Koreksi Saldo
                </h4>
                <div className="divide-y divide-[#F3F4F6] border border-[#E5E7EB] rounded-xl overflow-hidden">
                  {balanceAdjustments.map((adj) => (
                    <div key={adj.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div>
                        <p className="font-medium text-[#1F2937]">{adj.reason}</p>
                        <p className="text-[#6B7280] mt-0.5">
                          {adj.createdByName || adj.createdBy} · {formatTimestampID(adj.createdAt)}
                        </p>
                      </div>
                      <div className="text-right tabular-nums">
                        <p className="font-semibold text-[#365314]">
                          {formatRupiah(adj.previousBalance)} → {formatRupiah(adj.newBalance)}
                        </p>
                        <p className={adj.delta >= 0 ? 'text-[#65A30D]' : 'text-red-600'}>
                          {adj.delta >= 0 ? '+' : ''}
                          {formatRupiah(adj.delta)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </SectionCard>

          {/* Periode & Modul */}
          <SectionCard title="Periode Pembukuan & Modul Sistem">
            <form onSubmit={handleSaveSettings} className="space-y-4 max-w-2xl">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className={labelClassName()}>Mata Uang</label>
                  <input type="text" disabled value="IDR (Rupiah)" className={inputClassName()} />
                </div>
                <div>
                  <label className={labelClassName()}>Tahun Keuangan</label>
                  <input
                    type="number"
                    min={2000}
                    max={2100}
                    disabled={!canWrite}
                    value={fiscalYear}
                    onChange={(e) => setFiscalYear(Number(e.target.value))}
                    className={inputClassName()}
                  />
                </div>
                <div>
                  <label className={labelClassName()}>Periode Pembukuan</label>
                  <select
                    disabled={!canWrite}
                    value={fiscalPeriod}
                    onChange={(e) => setFiscalPeriod(e.target.value as FiscalPeriod)}
                    className={inputClassName()}
                  >
                    <option value="bulanan">Bulanan</option>
                    <option value="triwulan">Triwulan</option>
                    <option value="tahunan">Tahunan</option>
                  </select>
                </div>
              </div>

              <div>
                <label className={labelClassName()}>Tanggal Mulai Pembukuan</label>
                <input
                  type="date"
                  disabled={!canWrite}
                  value={bookkeepingStartDate}
                  onChange={(e) => setBookkeepingStartDate(e.target.value)}
                  className={inputClassName()}
                />
              </div>

              <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#F8FAF7] border border-[#E5E7EB] cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canWrite}
                  checked={enableMembers}
                  onChange={(e) => setEnableMembers(e.target.checked)}
                  className="w-4 h-4 accent-[#65A30D] rounded mt-0.5"
                />
                <div className="text-xs">
                  <p className="font-semibold text-[#1F2937]">Aktifkan Modul Anggota</p>
                  <p className="text-[#6B7280] mt-0.5">
                    Jika dinonaktifkan, menu Anggota dan kartu statistik jumlah anggota akan disembunyikan.
                  </p>
                </div>
              </label>

              {canWrite && (
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#65A30D] hover:bg-[#365314] text-white text-xs font-semibold rounded-xl cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  Simpan Pengaturan Keuangan
                </button>
              )}
            </form>
          </SectionCard>

          {/* Categories Management */}
          <SectionCard
            title="Kategori Transaksi"
            subtitle="Kelola daftar kategori pemasukan dan pengeluaran"
            noPadding
            right={
              canWrite && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingCat(null);
                    setCatName('');
                    setCatType('income');
                    setCatDesc('');
                    setCatModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#F0F9DE] hover:bg-[#E4F4C5] text-[#365314] text-xs font-semibold rounded-xl cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah Kategori
                </button>
              )
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[540px]">
                <thead>
                  <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-left text-xs font-medium text-[#6B7280]">
                    <th className="px-5 py-3">Nama Kategori</th>
                    <th className="px-4 py-3">Jenis</th>
                    <th className="px-4 py-3">Keterangan</th>
                    <th className="px-5 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F4F6]">
                  {categories.map((cat) => (
                    <tr key={cat.id}>
                      <td className="px-5 py-3 text-xs font-semibold text-[#1F2937]">
                        {cat.name}
                        {cat.isSystem && (
                          <span className="ml-2 text-[10px] font-normal text-[#6B7280]">(Sistem)</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <span className={cat.type === 'income' ? 'text-[#65A30D] font-medium' : 'text-red-600 font-medium'}>
                          {cat.type === 'income' ? 'Pemasukan' : 'Pengeluaran'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#6B7280]">{cat.description || '-'}</td>
                      <td className="px-5 py-3">
                        {canWrite && (
                          <div className="flex justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCat(cat);
                                setCatName(cat.name);
                                setCatType(cat.type);
                                setCatDesc(cat.description || '');
                                setCatModalOpen(true);
                              }}
                              className="p-1.5 text-[#6B7280] hover:text-[#65A30D] hover:bg-[#F4FBE8] rounded-lg cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            {!cat.isSystem && (
                              <button
                                type="button"
                                onClick={() => setDeletingCat(cat)}
                                className="p-1.5 text-[#6B7280] hover:text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>
        </div>
      )}

      {/* C. Administrator */}
      {tab === 'admins' && (
        <SectionCard
          title="Daftar Administrator Google"
          subtitle="Hanya email Google aktif di daftar ini yang diizinkan masuk ke REMAKO DABORIBO"
          noPadding
          right={
            isSuperAdmin && (
              <button
                type="button"
                onClick={() => {
                  setEditingAdmin(null);
                  setAdminEmail('');
                  setAdminNameInput('');
                  setAdminRole('admin');
                  setAdminActive(true);
                  setAdminNotes('');
                  setAdminModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#65A30D] hover:bg-[#365314] text-white text-xs font-semibold rounded-xl cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Admin
              </button>
            )
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[660px]">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-left text-xs font-medium text-[#6B7280]">
                  <th className="px-5 py-3">Administrator</th>
                  <th className="px-4 py-3">Hak Akses</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Catatan</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6]">
                {administrators.map((adm) => {
                  const isOwner = adm.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
                  return (
                    <tr key={adm.id}>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          {adm.photoURL ? (
                            <img
                              src={adm.photoURL}
                              alt={adm.name}
                              referrerPolicy="no-referrer"
                              className="w-8 h-8 rounded-full object-cover border border-[#E5E7EB]"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-[#F0F9DE] text-[#365314] flex items-center justify-center text-xs font-bold">
                              {adm.name[0]?.toUpperCase() || 'A'}
                            </div>
                          )}
                          <div>
                            <p className="text-xs font-semibold text-[#1F2937]">{adm.name}</p>
                            <p className="text-[11px] text-[#6B7280]">{adm.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs font-medium text-[#365314]">
                        {getRoleLabel(adm.role)}
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        <span className={adm.active ? 'text-[#65A30D] font-semibold' : 'text-red-600 font-semibold'}>
                          {adm.active ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#6B7280]">{adm.notes || '-'}</td>
                      <td className="px-5 py-3.5">
                        {isSuperAdmin && (
                          <div className="flex justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingAdmin(adm);
                                setAdminEmail(adm.email);
                                setAdminNameInput(adm.name);
                                setAdminRole(adm.role);
                                setAdminActive(adm.active);
                                setAdminNotes(adm.notes || '');
                                setAdminModalOpen(true);
                              }}
                              className="p-2 text-[#6B7280] hover:text-[#65A30D] hover:bg-[#F4FBE8] rounded-lg cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            {!isOwner && (
                              <button
                                type="button"
                                onClick={() => setDeletingAdmin(adm)}
                                className="p-2 text-[#6B7280] hover:text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!isSuperAdmin && (
            <p className="px-5 py-3 text-xs text-[#6B7280] border-t border-[#F3F4F6]">
              Hanya Super Admin yang dapat menambah, mengubah hak akses, atau menghapus administrator.
            </p>
          )}
        </SectionCard>
      )}

      {/* D. Tampilan */}
      {tab === 'appearance' && (
        <SectionCard title="Pengaturan Tampilan" subtitle="Sesuaikan logo, warna aksen, dan teks footer">
          <form onSubmit={handleSaveSettings} className="space-y-4 max-w-xl">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-white border border-[#E5E7EB] flex items-center justify-center overflow-hidden shrink-0">
                <img
                  src={logoUrl || APP_LOGO_URL}
                  alt="Preview Logo"
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 object-contain"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = APP_LOGO_URL;
                  }}
                />
              </div>
              <div className="flex-1">
                <label className={labelClassName()}>URL Logo Aplikasi</label>
                <input
                  type="text"
                  disabled={!canWrite}
                  value={logoUrl}
                  onChange={(e) => setLogoUrl(e.target.value)}
                  className={inputClassName()}
                />
              </div>
            </div>
            <div>
              <label className={labelClassName()}>Warna Utama (Hex)</label>
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  disabled={!canWrite}
                  value={primaryColor}
                  onChange={(e) => setPrimaryColor(e.target.value)}
                  className="w-11 h-10 rounded-lg border border-[#E5E7EB] cursor-pointer"
                />
                <input
                  type="text"
                  disabled={!canWrite}
                  value={primaryColor}
                  onChange={(e) => setPrimaryColor(e.target.value)}
                  className={inputClassName()}
                />
              </div>
            </div>
            <div>
              <label className={labelClassName()}>Informasi Footer</label>
              <input
                type="text"
                disabled={!canWrite}
                value={footerText}
                onChange={(e) => setFooterText(e.target.value)}
                className={inputClassName()}
              />
            </div>
            {canWrite && (
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#65A30D] hover:bg-[#365314] text-white text-xs font-semibold rounded-xl cursor-pointer"
              >
                <Save className="w-4 h-4" />
                Simpan Tampilan
              </button>
            )}
          </form>
        </SectionCard>
      )}

      {/* E. Data & Backup */}
      {tab === 'data' && (
        <div className="space-y-5">
          <SectionCard title="Export & Backup Data" subtitle="Unduh salinan lengkap data Firestore ke perangkat Anda">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-5 rounded-2xl bg-[#F8FAF7] border border-[#E5E7EB] space-y-3">
                <div className="w-10 h-10 rounded-xl bg-white border border-[#E5E7EB] flex items-center justify-center text-[#65A30D]">
                  <Database className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-semibold text-[#1F2937]">Backup Lengkap (JSON)</h4>
                  <p className="text-xs text-[#6B7280] mt-0.5">
                    Mencakup pengaturan, kategori, {transactions.length} transaksi, {members.length} anggota, {dues.length} iuran, dan {payments.length} pembayaran.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleBackup('JSON')}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[#365314] hover:bg-[#1a2e05] text-white text-xs font-semibold rounded-xl cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Unduh Backup JSON
                </button>
              </div>

              <div className="p-5 rounded-2xl bg-[#F8FAF7] border border-[#E5E7EB] space-y-3">
                <div className="w-10 h-10 rounded-xl bg-white border border-[#E5E7EB] flex items-center justify-center text-[#65A30D]">
                  <Download className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-semibold text-[#1F2937]">Export Workbook (Excel)</h4>
                  <p className="text-xs text-[#6B7280] mt-0.5">
                    Workbook multi-sheet berisi Transaksi, Anggota, Jenis Iuran, dan Pembayaran Iuran dalam format .xlsx.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleBackup('XLSX')}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[#65A30D] hover:bg-[#365314] text-white text-xs font-semibold rounded-xl cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Unduh Backup Excel
                </button>
              </div>
            </div>
          </SectionCard>

          {canWrite && (
            <SectionCard
              title="Impor Data Buku Kas (CSV)"
              subtitle="Masukkan data anggota, seluruh transaksi, dan alokasi iuran 12 bulan ke database Firestore secara aman tanpa duplikasi"
            >
              <div className="space-y-4">
                <div className="p-5 rounded-2xl bg-[#FAFDF7] border border-[#BEF264] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-white border border-[#D9F99D] flex items-center justify-center text-[#65A30D] shrink-0">
                      <FileSpreadsheet className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="text-sm font-semibold text-[#365314]">
                        Buku Kas Remako Daboribo 2026 (Terlampir)
                      </h4>
                      <p className="text-xs text-[#4B5563] mt-0.5 leading-relaxed">
                        Otomatis membuat <strong>37 anggota</strong>, mengimpor <strong>70 transaksi</strong> asli, serta mengalokasikan iuran Rp10.000/bulan (Jan–Des 2026) untuk tampilan klasemen. Aman dijalankan ulang karena data yang sudah ada tidak akan diduplikasi.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={csvBusy}
                      onClick={handleImportAttachedCsv}
                      className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#65A30D] hover:bg-[#365314] text-white text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-60 whitespace-nowrap"
                    >
                      {csvBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      {csvBusy ? 'Mengimpor...' : 'Impor CSV 2026'}
                    </button>
                    <label className="inline-flex items-center gap-2 px-3.5 py-2.5 bg-white border border-[#E5E7EB] hover:bg-[#F9FAFB] text-[#374151] text-xs font-medium rounded-xl cursor-pointer whitespace-nowrap">
                      <Upload className="w-3.5 h-3.5 text-[#65A30D]" />
                      Pilih File CSV Lain
                      <input
                        type="file"
                        accept=".csv,text/csv"
                        disabled={csvBusy}
                        onChange={handleImportCustomCsvFile}
                        className="sr-only"
                      />
                    </label>
                  </div>
                </div>

                {csvResult && (
                  <div className="p-4 rounded-xl bg-[#F0F9DE] border border-[#BEF264] text-xs text-[#365314] space-y-1.5">
                    <p className="font-semibold flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-[#65A30D]" />
                      Hasil Impor Terakhir
                    </p>
                    <p className="tabular-nums">
                      Anggota baru: <strong>{csvResult.createdMembers}</strong> · Transaksi baru:{' '}
                      <strong>{csvResult.createdTransactions}</strong> · Alokasi iuran baru:{' '}
                      <strong>{csvResult.createdPayments}</strong> · Data dilewati (sudah ada):{' '}
                      <strong>{csvResult.skippedExisting}</strong>
                    </p>
                  </div>
                )}
              </div>
            </SectionCard>
          )}

          <SectionCard title="Riwayat Backup" subtitle="Catatan backup yang pernah dibuat oleh administrator" noPadding>
            {backups.length === 0 ? (
              <p className="p-8 text-center text-xs text-[#6B7280]">
                Belum ada riwayat backup tersimpan.
              </p>
            ) : (
              <div className="divide-y divide-[#F3F4F6]">
                {backups.map((b) => (
                  <div key={b.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-semibold text-[#1F2937]">{b.label}</p>
                      <p className="text-[#6B7280] mt-0.5">
                        {b.createdByName || b.createdBy} · {formatTimestampID(b.createdAt)}
                      </p>
                    </div>
                    <span className="font-mono font-semibold text-[#365314]">{b.format}</span>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>
        </div>
      )}

      {/* Balance Adjustment Modal */}
      <Modal
        open={balModalOpen}
        onClose={() => setBalModalOpen(false)}
        title="Koreksi Saldo Awal"
        subtitle="Perubahan saldo awal dicatat permanen beserta alasan koreksi."
      >
        <form onSubmit={handleAdjustBalance} className="space-y-4">
          <div className="p-3 rounded-xl bg-[#F8FAF7] border border-[#E5E7EB] text-xs flex justify-between">
            <span className="text-[#6B7280]">Saldo awal saat ini:</span>
            <span className="font-bold text-[#1F2937] tabular-nums">
              {formatRupiah(settings.initialBalance)}
            </span>
          </div>
          <div>
            <label className={labelClassName()}>Saldo Awal Baru</label>
            <CurrencyInput value={newInitBalance} onChange={setNewInitBalance} />
          </div>
          <div>
            <label className={labelClassName()}>Alasan Koreksi Saldo (Wajib)</label>
            <textarea
              required
              rows={3}
              maxLength={400}
              placeholder="Contoh: Penyesuaian saldo awal hasil rekonsiliasi buku kas fisik per 1 Januari 2026"
              value={balReason}
              onChange={(e) => setBalReason(e.target.value)}
              className={inputClassName()}
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setBalModalOpen(false)}
              className="px-4 py-2 text-sm border border-[#E5E7EB] rounded-xl cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={balSaving}
              className="inline-flex items-center gap-2 px-5 py-2 bg-[#65A30D] hover:bg-[#365314] text-white text-sm font-semibold rounded-xl cursor-pointer disabled:opacity-60"
            >
              {balSaving && <Loader2 className="w-4 h-4 animate-spin" />}
              Simpan Koreksi
            </button>
          </div>
        </form>
      </Modal>

      {/* Category Modal */}
      <Modal
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title={editingCat ? 'Edit Kategori' : 'Tambah Kategori Baru'}
      >
        <form onSubmit={handleSaveCategory} className="space-y-4">
          <div>
            <label className={labelClassName()}>Nama Kategori</label>
            <input
              type="text"
              required
              maxLength={80}
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              className={inputClassName()}
            />
          </div>
          <div>
            <label className={labelClassName()}>Jenis Transaksi</label>
            <select
              value={catType}
              onChange={(e) => setCatType(e.target.value as TransactionType)}
              className={inputClassName()}
            >
              <option value="income">Pemasukan</option>
              <option value="expense">Pengeluaran</option>
            </select>
          </div>
          <div>
            <label className={labelClassName()}>Keterangan</label>
            <textarea
              rows={2}
              maxLength={240}
              value={catDesc}
              onChange={(e) => setCatDesc(e.target.value)}
              className={inputClassName()}
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setCatModalOpen(false)}
              className="px-4 py-2 text-sm border border-[#E5E7EB] rounded-xl cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={catSaving}
              className="inline-flex items-center gap-2 px-5 py-2 bg-[#65A30D] hover:bg-[#365314] text-white text-sm font-semibold rounded-xl cursor-pointer disabled:opacity-60"
            >
              {catSaving && <Loader2 className="w-4 h-4 animate-spin" />}
              Simpan
            </button>
          </div>
        </form>
      </Modal>

      {/* Admin Modal */}
      <Modal
        open={adminModalOpen}
        onClose={() => setAdminModalOpen(false)}
        title={editingAdmin ? 'Edit Administrator' : 'Tambah Email Administrator'}
      >
        <form onSubmit={handleSaveAdmin} className="space-y-4">
          <div>
            <label className={labelClassName()}>Email Google</label>
            <input
              type="email"
              required
              disabled={Boolean(editingAdmin)}
              placeholder="nama@gmail.com"
              value={adminEmail}
              onChange={(e) => setAdminEmail(e.target.value)}
              className={inputClassName()}
            />
          </div>
          <div>
            <label className={labelClassName()}>Nama Lengkap</label>
            <input
              type="text"
              required
              maxLength={VALIDATION_LIMITS.nameMax}
              value={adminNameInput}
              onChange={(e) => setAdminNameInput(e.target.value)}
              className={inputClassName()}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClassName()}>Hak Akses</label>
              <select
                value={adminRole}
                onChange={(e) => setAdminRole(e.target.value as AdminRole)}
                className={inputClassName()}
              >
                <option value="super_admin">Super Admin</option>
                <option value="admin">Administrator</option>
                <option value="bendahara">Bendahara</option>
                <option value="viewer">Peninjau (Hanya Baca)</option>
              </select>
            </div>
            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#374151] cursor-pointer">
                <input
                  type="checkbox"
                  checked={adminActive}
                  onChange={(e) => setAdminActive(e.target.checked)}
                  className="w-4 h-4 accent-[#65A30D] rounded"
                />
                Akun Aktif
              </label>
            </div>
          </div>
          <div>
            <label className={labelClassName()}>Catatan</label>
            <input
              type="text"
              maxLength={300}
              value={adminNotes}
              onChange={(e) => setAdminNotes(e.target.value)}
              className={inputClassName()}
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setAdminModalOpen(false)}
              className="px-4 py-2 text-sm border border-[#E5E7EB] rounded-xl cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={adminSaving}
              className="inline-flex items-center gap-2 px-5 py-2 bg-[#65A30D] hover:bg-[#365314] text-white text-sm font-semibold rounded-xl cursor-pointer disabled:opacity-60"
            >
              {adminSaving && <Loader2 className="w-4 h-4 animate-spin" />}
              Simpan
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingCat)}
        onClose={() => setDeletingCat(null)}
        onConfirm={handleDeleteCategory}
        title="Hapus Kategori?"
        description={`Kategori "${deletingCat?.name}" akan dihapus dari daftar pilihan transaksi.`}
      />

      <ConfirmDialog
        open={Boolean(deletingAdmin)}
        onClose={() => setDeletingAdmin(null)}
        onConfirm={handleDeleteAdmin}
        title="Hapus Akses Administrator?"
        description={`Email ${deletingAdmin?.email} tidak akan bisa lagi masuk ke REMAKO DABORIBO.`}
      />
    </div>
  );
}
