import React, { useMemo, useState } from 'react';
import { FileDown, FileSpreadsheet, Printer, FileBarChart2 } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { useApp } from '../context/AppContext';
import { useToast } from '../components/Toast';
import { EmptyState, SectionCard } from '../components/UI';
import { exportReportToExcel, exportReportToPDF } from '../lib/exports';
import {
  APP_LOGO_URL,
  formatDateID,
  formatRupiah,
  formatRupiahCompact,
  todayISO,
} from '../lib/format';
import { getCategoryName } from '../lib/defaults';
import { logAuditEvent } from '../lib/audit';

type ReportType =
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'yearly'
  | 'income'
  | 'expense'
  | 'dues'
  | 'balance';

const REPORT_TYPES: { id: ReportType; label: string }[] = [
  { id: 'daily', label: 'Laporan Harian' },
  { id: 'weekly', label: 'Laporan Mingguan' },
  { id: 'monthly', label: 'Laporan Bulanan' },
  { id: 'yearly', label: 'Laporan Tahunan' },
  { id: 'income', label: 'Laporan Pemasukan' },
  { id: 'expense', label: 'Laporan Pengeluaran' },
  { id: 'dues', label: 'Laporan Iuran' },
  { id: 'balance', label: 'Laporan Saldo Kas' },
];

export function ReportsPage() {
  const { transactions, categories, settings, user, adminProfile } = useApp();
  const { showToast } = useToast();

  const today = todayISO();
  const firstOfMonth = `${today.slice(0, 7)}-01`;

  const [reportType, setReportType] = useState<ReportType>('monthly');
  const [startDate, setStartDate] = useState(firstOfMonth);
  const [endDate, setEndDate] = useState(today);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [exportingPdf, setExportingPdf] = useState(false);

  const handleSelectReportType = (next: ReportType) => {
    setReportType(next);
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    if (next === 'daily') {
      setStartDate(today);
      setEndDate(today);
    } else if (next === 'weekly') {
      const weekAgo = new Date(now);
      weekAgo.setDate(now.getDate() - 6);
      setStartDate(weekAgo.toISOString().slice(0, 10));
      setEndDate(today);
    } else if (next === 'monthly') {
      setStartDate(`${y}-${m}-01`);
      setEndDate(today);
    } else if (next === 'yearly') {
      setStartDate(`${y}-01-01`);
      setEndDate(`${y}-12-31`);
    }
  };

  const reportData = useMemo(() => {
    // Calculate opening balance BEFORE startDate accurately
    let openingBalance = Number(settings.initialBalance) || 0;
    if (startDate) {
      transactions.forEach((tx) => {
        if (tx.date < startDate) {
          openingBalance += tx.type === 'income' ? tx.amount : -tx.amount;
        }
      });
    }

    const filtered = transactions
      .filter((tx) => {
        if (startDate && tx.date < startDate) return false;
        if (endDate && tx.date > endDate) return false;
        if (categoryFilter && tx.categoryId !== categoryFilter) return false;
        if (reportType === 'income' && tx.type !== 'income') return false;
        if (reportType === 'expense' && tx.type !== 'expense') return false;
        if (
          reportType === 'dues' &&
          !(tx.categoryId === 'cat_iuran_anggota' || Boolean(tx.dueId) || Boolean(tx.paymentId))
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.date.localeCompare(b.date));

    let totalIncome = 0;
    let totalExpense = 0;
    filtered.forEach((t) => {
      if (t.type === 'income') totalIncome += t.amount;
      else totalExpense += t.amount;
    });

    const closingBalance = openingBalance + totalIncome - totalExpense;

    // Chart buckets by date or month
    const byPeriod = new Map<string, { label: string; pemasukan: number; pengeluaran: number }>();
    filtered.forEach((tx) => {
      const key = reportType === 'yearly' ? tx.date.slice(0, 7) : tx.date;
      const existing = byPeriod.get(key) || { label: key, pemasukan: 0, pengeluaran: 0 };
      if (tx.type === 'income') existing.pemasukan += tx.amount;
      else existing.pengeluaran += tx.amount;
      byPeriod.set(key, existing);
    });

    return {
      rows: filtered,
      openingBalance,
      totalIncome,
      totalExpense,
      closingBalance,
      chartData: Array.from(byPeriod.values()),
    };
  }, [transactions, settings.initialBalance, startDate, endDate, categoryFilter, reportType]);

  const titleLabel = REPORT_TYPES.find((r) => r.id === reportType)?.label || 'Laporan Keuangan';
  const periodLabel = `${formatDateID(startDate)} s/d ${formatDateID(endDate)}`;
  const adminName = adminProfile?.name || user?.displayName || user?.email || 'Admin';

  const handleExportPDF = async () => {
    setExportingPdf(true);
    try {
      await exportReportToPDF({
        title: titleLabel,
        periodLabel,
        settings,
        categories,
        transactions: reportData.rows,
        openingBalance: reportData.openingBalance,
        totalIncome: reportData.totalIncome,
        totalExpense: reportData.totalExpense,
        closingBalance: reportData.closingBalance,
        generatedBy: adminName,
      });
      await logAuditEvent({
        action: 'EXPORT_REPORT',
        entityType: 'reports',
        summary: `Mengekspor ${titleLabel} (${periodLabel}) ke format PDF.`,
        adminName,
      });
      showToast('Laporan PDF berhasil diunduh.');
    } catch (err) {
      console.error(err);
      showToast('Gagal membuat file PDF laporan.', 'error');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportExcel = async () => {
    try {
      exportReportToExcel({
        title: titleLabel,
        periodLabel,
        settings,
        categories,
        transactions: reportData.rows,
        openingBalance: reportData.openingBalance,
        totalIncome: reportData.totalIncome,
        totalExpense: reportData.totalExpense,
        closingBalance: reportData.closingBalance,
        generatedBy: adminName,
      });
      await logAuditEvent({
        action: 'EXPORT_REPORT',
        entityType: 'reports',
        summary: `Mengekspor ${titleLabel} (${periodLabel}) ke format Excel.`,
        adminName,
      });
      showToast('Laporan Excel (XLSX) berhasil diunduh.');
    } catch (err) {
      console.error(err);
      showToast('Gagal mengekspor laporan Excel.', 'error');
    }
  };

  const handlePrint = async () => {
    await logAuditEvent({
      action: 'EXPORT_REPORT',
      entityType: 'reports',
      summary: `Mencetak ${titleLabel} (${periodLabel}).`,
      adminName,
    });
    window.print();
  };

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Print-only Official Letterhead */}
      <div className="print-only border-b-2 border-[#365314] pb-4 mb-5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src={settings.logoUrl || APP_LOGO_URL}
              alt="Logo"
              className="w-12 h-12 object-contain"
            />
            <div>
              <h1 className="text-lg font-bold text-[#365314]">{settings.organizationName}</h1>
              <p className="text-xs text-[#4B5563]">{settings.appSubtitle}</p>
              {settings.address && <p className="text-[11px] text-[#6B7280]">{settings.address}</p>}
            </div>
          </div>
          <div className="text-right text-[11px] text-[#6B7280]">
            <p className="font-semibold text-[#1F2937]">{titleLabel}</p>
            <p>Periode: {periodLabel}</p>
            <p>Dicetak: {formatDateID(today)}</p>
          </div>
        </div>
      </div>

      {/* Controls Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 no-print">
        <div>
          <h2 className="text-xl font-bold text-[#1F2937]">Laporan Keuangan</h2>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Periode aktif: {periodLabel} · Perhitungan berasal langsung dari data transaksi Firestore.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exportingPdf}
            onClick={handleExportPDF}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#65A30D] hover:bg-[#365314] text-white text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-60"
          >
            <FileDown className="w-3.5 h-3.5" />
            {exportingPdf ? 'Menyiapkan...' : 'Export PDF'}
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#E5E7EB] hover:bg-[#F9FAFB] text-[#1F2937] text-xs font-medium rounded-xl cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#65A30D]" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#E5E7EB] hover:bg-[#F9FAFB] text-[#1F2937] text-xs font-medium rounded-xl cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Cetak
          </button>
        </div>
      </div>

      {/* Report Type Selector & Filters */}
      <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 space-y-4 no-print">
        <div className="flex flex-wrap gap-1.5">
          {REPORT_TYPES.map((rt) => (
            <button
              key={rt.id}
              type="button"
              onClick={() => handleSelectReportType(rt.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                reportType === rt.id
                  ? 'bg-[#365314] text-white'
                  : 'bg-[#F3F4F6] text-[#4B5563] hover:bg-[#E5E7EB]'
              }`}
            >
              {rt.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-[#F3F4F6]">
          <div>
            <label className="block text-[11px] text-[#6B7280] mb-1">Tanggal Mulai</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#A3E635]"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[#6B7280] mb-1">Tanggal Selesai</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#A3E635]"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[#6B7280] mb-1">Filter Kategori</label>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#A3E635]"
            >
              <option value="">Semua Kategori</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Summary Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 print-card">
          <p className="text-xs text-[#6B7280]">Saldo Awal</p>
          <p className="text-xl font-bold tabular-nums text-[#1F2937] mt-1">
            {formatRupiah(reportData.openingBalance)}
          </p>
        </div>
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 print-card">
          <p className="text-xs text-[#6B7280]">Total Pemasukan</p>
          <p className="text-xl font-bold tabular-nums text-[#65A30D] mt-1">
            {formatRupiah(reportData.totalIncome)}
          </p>
        </div>
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 print-card">
          <p className="text-xs text-[#6B7280]">Total Pengeluaran</p>
          <p className="text-xl font-bold tabular-nums text-red-600 mt-1">
            {formatRupiah(reportData.totalExpense)}
          </p>
        </div>
        <div className="bg-[#365314] border border-[#365314] text-white rounded-2xl p-4 print-card">
          <p className="text-xs text-[#D9F99D]">Saldo Akhir</p>
          <p className="text-xl font-bold tabular-nums mt-1">
            {formatRupiah(reportData.closingBalance)}
          </p>
        </div>
      </div>

      {/* Chart */}
      {reportData.chartData.length > 0 && (
        <SectionCard title={`Grafik ${titleLabel}`} subtitle={periodLabel} className="no-print">
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={reportData.chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#F3F4F6" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6B7280' }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={formatRupiahCompact} tick={{ fontSize: 11, fill: '#6B7280' }} axisLine={false} tickLine={false} width={68} />
                <Tooltip formatter={(value: unknown) => formatRupiah(Number(value))} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="pemasukan" name="Pemasukan" fill="#65A30D" radius={[5, 5, 0, 0]} maxBarSize={36} />
                <Bar dataKey="pengeluaran" name="Pengeluaran" fill="#DC2626" radius={[5, 5, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>
      )}

      {/* Detail Table */}
      <SectionCard
        title="Rincian Transaksi Laporan"
        subtitle={`${reportData.rows.length} transaksi pada rentang ${periodLabel}`}
        noPadding
      >
        {reportData.rows.length === 0 ? (
          <EmptyState
            icon={FileBarChart2}
            title="Belum ada transaksi pada periode ini"
            description="Ubah rentang tanggal atau kategori untuk menampilkan data laporan lainnya."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[780px]">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-left text-xs font-medium text-[#6B7280]">
                  <th className="px-4 py-3 text-center w-10">No</th>
                  <th className="px-4 py-3">Tanggal</th>
                  <th className="px-4 py-3">ID</th>
                  <th className="px-4 py-3">Nama Transaksi</th>
                  <th className="px-4 py-3">Kategori</th>
                  <th className="px-4 py-3">Metode</th>
                  <th className="px-4 py-3 text-right">Pemasukan</th>
                  <th className="px-5 py-3 text-right">Pengeluaran</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6]">
                {reportData.rows.map((tx, idx) => (
                  <tr key={tx.id}>
                    <td className="px-4 py-3 text-center text-xs text-[#6B7280] tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#4B5563] whitespace-nowrap">
                      {formatDateID(tx.date)}
                    </td>
                    <td className="px-4 py-3 text-xs font-mono text-[#6B7280]">{tx.transactionId}</td>
                    <td className="px-4 py-3 text-xs font-medium text-[#1F2937]">{tx.title}</td>
                    <td className="px-4 py-3 text-xs text-[#4B5563]">
                      {getCategoryName(categories, tx.categoryId)}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#6B7280]">{tx.paymentMethod}</td>
                    <td className="px-4 py-3 text-xs font-semibold text-right tabular-nums text-[#65A30D]">
                      {tx.type === 'income' ? formatRupiah(tx.amount) : '-'}
                    </td>
                    <td className="px-5 py-3 text-xs font-semibold text-right tabular-nums text-red-600">
                      {tx.type === 'expense' ? formatRupiah(tx.amount) : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-[#F8FAF7] border-t border-[#E5E7EB] font-bold text-xs">
                  <td colSpan={6} className="px-4 py-3 text-right text-[#1F2937]">
                    TOTAL
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-[#65A30D]">
                    {formatRupiah(reportData.totalIncome)}
                  </td>
                  <td className="px-5 py-3 text-right tabular-nums text-red-600">
                    {formatRupiah(reportData.totalExpense)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
